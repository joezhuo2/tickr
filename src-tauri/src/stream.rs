use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tokio_tungstenite::tungstenite::Message;
use crate::alpaca::{self, AlpacaCreds};
use crate::provider::{eligible, Feed, Provider};
use crate::quote::Quote;
use crate::state::{lock, now_secs, QuoteState, Shared};

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "lowercase")]
pub enum Status { Off, Connecting, Live, Retrying, Error(String) }

#[derive(Debug, PartialEq)]
pub enum Event { Connected, Authenticated, Trade { symbol: String, price: f64, t: i64 }, Error(u64) }

pub fn parse(text: &str) -> Result<Vec<Event>, String> {
    let value: Value = serde_json::from_str(text).map_err(|_| "Invalid stream JSON")?;
    let values = if let Some(array) = value.as_array() { array.clone() } else { vec![value] };
    let mut events = Vec::new();
    for v in values {
        match v["T"].as_str() {
            Some("success") => match v["msg"].as_str() {
                Some("connected") => events.push(Event::Connected),
                Some("authenticated") => events.push(Event::Authenticated), _ => {},
            },
            Some("error") => events.push(Event::Error(v["code"].as_u64().ok_or("Missing error code")?)),
            Some("t") => {
                let symbol = v["S"].as_str().ok_or("Missing trade symbol")?.to_string();
                let price = v["p"].as_f64().filter(|p| p.is_finite() && *p > 0.0).ok_or("Invalid trade price")?;
                let t = v["t"].as_str().and_then(alpaca::parse_time).ok_or("Invalid trade time")?;
                events.push(Event::Trade { symbol, price, t });
            }
            _ => {},
        }
    }
    Ok(events)
}

const PING_EVERY: Duration = Duration::from_secs(20);
const SILENT_AFTER: Duration = Duration::from_secs(60);

pub fn backoff(failures: u32) -> Duration { Duration::from_secs((1u64 << failures.min(6)).min(60)) }
pub fn retry_failures(failures: u32, healthy: Duration) -> u32 { if healthy >= Duration::from_secs(60) { 0 } else { failures } }
pub fn terminal(code: u64) -> bool { matches!(code, 402 | 409) }
fn error_message(code: u64) -> String {
    match code { 402 => "Authentication failed", 406 => "Connection limit reached", 409 => "Insufficient subscription", _ => "Stream error" }.to_string() + &format!(" ({code})")
}

pub fn set_status(app: &AppHandle, shared: &Shared, status: Status) {
    let mut current = lock(&shared.stream_status);
    if *current != status {
        *current = status.clone();
        let _ = app.emit("stream-status", status);
    }
}

/// The selected symbol first, then chart window symbols, each once; only symbols Alpaca streams.
pub fn stream_symbols<'a>(selected: &'a str, charts: impl IntoIterator<Item = &'a String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for s in std::iter::once(selected).chain(charts.into_iter().map(String::as_str)) {
        if eligible(s) && !out.iter().any(|o| o == s) {
            out.push(s.to_string());
        }
    }
    out
}

/// Applies a streamed trade to a chart window's quote, the way the selected quote takes one.
pub fn chart_trade(quotes: &mut HashMap<String, Quote>, symbol: &str, price: f64, t: i64, feed: Feed, now: i64) -> Option<QuoteState> {
    let q = quotes.get_mut(symbol)?;
    q.session = crate::quote::session_at(q.periods.as_ref(), now);
    alpaca::trade(q, price, t, feed);
    Some(QuoteState { quote: Some(q.clone()), error: None, updated_at: now })
}

const CLOSED: u64 = u64::MAX;

pub fn unwatch_chart(shared: &Shared, label: &str) {
    let mut watch = lock(&shared.chart_watch);
    if watch.insert(label.to_string(), (CLOSED, String::new())).is_some() {
        lock(&shared.chart_quotes).retain(|s, _| watch.values().any(|(_, w)| w == s));
        shared.stream_wake.notify_one();
    }
}

fn watch_chart(shared: &Shared, label: &str, pick: u64, symbol: &str, q: &Quote) {
    let mut watch = lock(&shared.chart_watch);
    if watch.get(label).is_some_and(|(last, _)| *last > pick) { return; }
    let changed = watch.insert(label.to_string(), (pick, symbol.to_string())).is_none_or(|(_, old)| old != symbol);
    let mut quotes = lock(&shared.chart_quotes);
    quotes.insert(symbol.to_string(), q.clone());
    if changed {
        quotes.retain(|s, _| watch.values().any(|(_, w)| w == s));
        shared.stream_wake.notify_one();
    }
}

/// A chart window's quote; registering its symbol lets the stream feed that window.
#[tauri::command]
pub async fn chart_quote(window: tauri::WebviewWindow, shared: tauri::State<'_, Arc<Shared>>, symbol: String) -> Result<QuoteState, String> {
    let symbol = symbol.trim().to_uppercase();
    if symbol.is_empty() {
        return Err("empty symbol".into());
    }
    let pick = shared.pick();
    let q = Provider::current(&shared).fetch_quote(&shared.http, &symbol, now_secs()).await?;
    watch_chart(&shared, window.label(), pick, &symbol, &q);
    Ok(QuoteState { quote: Some(q), error: None, updated_at: now_secs() })
}

struct Config<'a> { keys: &'a AlpacaCreds, feed: Feed, symbol: &'a str, symbols: &'a [String], revision: u64 }

async fn connection(app: &AppHandle, shared: &Shared, config: &Config<'_>, live_since: &mut Option<tokio::time::Instant>) -> Result<(), Option<u64>> {
    let Config { keys, feed, symbol, symbols, revision } = *config;
    let (mut socket, _) = tokio::time::timeout(Duration::from_secs(15), tokio_tungstenite::connect_async(feed.stream_url())).await.map_err(|_| None)?.map_err(|_| None)?;
    let mut stage = 0;
    let mut pending: HashMap<String, (f64, i64)> = HashMap::new();
    let every = lock(&shared.settings).stream_ms.clamp(100, 2000);
    let mut tick = tokio::time::interval(Duration::from_millis(every));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let deadline = tokio::time::Instant::now() + Duration::from_secs(15);
    let mut ping = tokio::time::interval(PING_EVERY);
    let mut heard = tokio::time::Instant::now();
    loop {
        tokio::select! {
            _ = tokio::time::sleep_until(deadline), if stage < 2 => return Err(None),
            _ = tick.tick(), if stage == 2 => {
                if lock(&shared.settings).symbol != symbol || shared.revision() != revision { return Ok(()); }
                for (s, (price, t)) in pending.drain() {
                    if s != symbol {
                        let update = chart_trade(&mut lock(&shared.chart_quotes), &s, price, t, feed, now_secs());
                        if let Some(update) = update { let _ = app.emit("chart-quote", update); }
                        continue;
                    }
                    let settings = lock(&shared.settings);
                    if settings.symbol != symbol || shared.revision() != revision { return Ok(()); }
                    let mut state = lock(&shared.quote);
                    if let Some(q) = state.quote.as_mut().filter(|q| q.symbol == symbol) {
                        q.session = crate::quote::session_at(q.periods.as_ref(), now_secs());
                        alpaca::trade(q, price, t, feed);
                        state.error = None;
                        state.updated_at = now_secs();
                    }
                    drop(state);
                    drop(settings);
                    crate::tray::update(app, shared);
                    crate::poller::emit(app, shared);
                    crate::alerts::observe_selected(app, shared, symbol);
                }
            }
            _ = ping.tick(), if stage == 2 => {
                if heard.elapsed() > SILENT_AFTER { return Err(None); }
                socket.send(Message::Ping(Default::default())).await.map_err(|_| None)?;
            }
            message = socket.next() => {
                heard = tokio::time::Instant::now();
                match message {
                    Some(Ok(Message::Text(text))) => {
                        for event in parse(&text).map_err(|_| None)? {
                            match event {
                                Event::Connected if stage == 0 => {
                                    let auth = json!({"action":"auth", "key":keys.key_id, "secret":keys.secret});
                                    socket.send(Message::Text(auth.to_string().into())).await.map_err(|_| None)?;
                                    stage = 1;
                                }
                                Event::Authenticated if stage == 1 => {
                                    socket.send(Message::Text(json!({"action":"subscribe", "trades":symbols}).to_string().into())).await.map_err(|_| None)?;
                                    stage = 2;
                                    *live_since = Some(tokio::time::Instant::now());
                                    set_status(app, shared, Status::Live);
                                }
                                Event::Trade { symbol: s, price, t } if stage == 2 && symbols.contains(&s) => {
                                    if pending.get(&s).is_none_or(|(_, last)| t >= *last) { pending.insert(s, (price, t)); }
                                }
                                Event::Error(code) => return Err(Some(code)),
                                _ => {},
                            }
                        }
                    }
                    Some(Ok(Message::Ping(data))) => socket.send(Message::Pong(data)).await.map_err(|_| None)?,
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => return Err(None),
                    _ => {},
                }
            }
        }
    }
}

pub fn spawn(app: AppHandle, shared: Arc<Shared>) {
    tauri::async_runtime::spawn(async move {
        loop {
            let notified = shared.stream_wake.notified();
            let provider = Provider::current(&shared);
            let symbol = shared.symbol();
            let revision = shared.revision();
            let Provider::Alpaca(keys, feed) = provider else {
                set_status(&app, &shared, Status::Off);
                notified.await;
                continue;
            };
            let symbols = stream_symbols(&symbol, lock(&shared.chart_watch).values().map(|(_, s)| s));
            if symbols.is_empty() {
                set_status(&app, &shared, Status::Off);
                notified.await;
                continue;
            }
            let session = async {
                let mut failures = 0;
                loop {
                    set_status(&app, &shared, Status::Connecting);
                    let mut live_since = None;
                    let config = Config { keys: &keys, feed, symbol: &symbol, symbols: &symbols, revision };
                    let result = connection(&app, &shared, &config, &mut live_since).await;
                    if result.is_ok() { return; }
                    log::warn!("Alpaca stream disconnected");
                    if let Err(Some(code)) = result {
                        if terminal(code) {
                            set_status(&app, &shared, Status::Error(error_message(code)));
                            std::future::pending::<()>().await;
                        }
                    }
                    failures = retry_failures(failures, live_since.map(|t| t.elapsed()).unwrap_or_default());
                    set_status(&app, &shared, match result { Err(Some(code @ 406)) => Status::Error(error_message(code)), _ => Status::Retrying });
                    tokio::time::sleep(backoff(failures)).await;
                    failures = failures.saturating_add(1);
                }
            };
            tokio::select! { _ = notified => {}, _ = session => {} }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn protocol() {
        assert_eq!(parse(r#"[{"T":"success","msg":"connected"},{"T":"success","msg":"authenticated"}]"#).unwrap(), vec![Event::Connected, Event::Authenticated]);
        assert_eq!(parse(r#"[{"T":"t","S":"AAPL","p":123.5,"s":1,"t":"2026-01-02T15:00:00.123Z"}]"#).unwrap(), vec![Event::Trade { symbol: "AAPL".into(), price: 123.5, t: alpaca::parse_time("2026-01-02T15:00:00Z").unwrap() }]);
        assert_eq!(parse(r#"{"T":"error","code":402,"msg":"auth failed"}"#).unwrap(), vec![Event::Error(402)]);
        assert!(parse("garbage").is_err());
        assert!(parse(r#"[{"T":"t","S":"AAPL","p":0,"t":"bad"}]"#).is_err());
    }
    #[test]
    #[ignore = "live network"]
    fn live_stream_rejects_bad_keys() {
        tauri::async_runtime::block_on(async {
            let (mut socket, _) = tokio_tungstenite::connect_async(Feed::Iex.stream_url()).await.unwrap();
            let first = socket.next().await.unwrap().unwrap().into_text().unwrap();
            assert_eq!(parse(&first).unwrap(), vec![Event::Connected]);
            socket.send(Message::Text(json!({"action":"auth", "key":"bad", "secret":"bad"}).to_string().into())).await.unwrap();
            let reply = socket.next().await.unwrap().unwrap().into_text().unwrap();
            assert!(matches!(parse(&reply).unwrap()[0], Event::Error(code) if terminal(code)), "{reply}");
        });
    }

    #[test]
    fn subscribes_selected_then_chart_symbols() {
        let charts = ["MSFT".to_string(), "AAPL".to_string(), "BTC-USD".to_string(), "MSFT".to_string()];
        assert_eq!(stream_symbols("AAPL", &charts), ["AAPL", "MSFT"]);
        assert_eq!(stream_symbols("^GSPC", &charts), ["MSFT", "AAPL"]);
        assert!(stream_symbols("^GSPC", &Vec::<String>::new()).is_empty());
    }

    #[test]
    fn chart_trades_merge_into_window_quotes() {
        let c = crate::quote::parse_chart(include_bytes!("../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
        let periods = c.meta.periods.unwrap();
        let now = periods.regular.start + 600;
        let base = Quote { symbol: "MSFT".into(), ..crate::quote::quote_from(&c, now) };
        let prev = base.prev_close.unwrap();
        let mut quotes = HashMap::from([("MSFT".to_string(), base)]);
        let update = chart_trade(&mut quotes, "MSFT", prev * 1.1, now, Feed::Iex, now).unwrap();
        let q = update.quote.unwrap();
        assert_eq!(q.price, prev * 1.1);
        assert!((q.change_pct.unwrap() - 10.0).abs() < 1e-9);
        assert_eq!(q.source, "alpaca-iex");
        assert_eq!(q.delay_secs, Some(0));
        assert_eq!(quotes["MSFT"].price, prev * 1.1);
        assert!(chart_trade(&mut quotes, "NVDA", 1.0, now, Feed::Iex, now).is_none());
        let after = periods.post.start + 60;
        let ext = chart_trade(&mut quotes, "MSFT", prev, after, Feed::Iex, after).unwrap().quote.unwrap();
        assert_eq!(ext.price, prev * 1.1, "after-hours trades go to the extended quote");
        assert_eq!(ext.extended.unwrap().price, prev);
    }

    #[test]
    fn a_late_answer_does_not_move_a_chart_window_back() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        let c = crate::quote::parse_chart(include_bytes!("../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
        let q = crate::quote::quote_from(&c, 0);
        let (old, new, next) = (shared.pick(), shared.pick(), shared.pick());
        let watched = || lock(&shared.chart_watch)["chart-1"].1.clone();
        watch_chart(&shared, "chart-1", new, "MSFT", &q);
        watch_chart(&shared, "chart-1", old, "AAPL", &q);
        assert_eq!(watched(), "MSFT");
        assert!(!lock(&shared.chart_quotes).contains_key("AAPL"));
        watch_chart(&shared, "chart-2", old, "AAPL", &q);
        watch_chart(&shared, "chart-1", next, "NVDA", &q);
        assert_eq!(watched(), "NVDA");
        assert!(!lock(&shared.chart_quotes).contains_key("MSFT") && lock(&shared.chart_quotes).contains_key("AAPL"));
    }

    #[test]
    fn an_answer_after_a_chart_window_closed_is_not_streamed() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        let c = crate::quote::parse_chart(include_bytes!("../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
        let q = crate::quote::quote_from(&c, 0);
        let streamed = || stream_symbols("^GSPC", lock(&shared.chart_watch).values().map(|(_, s)| s));
        watch_chart(&shared, "chart-1", shared.pick(), "AAPL", &q);
        assert_eq!(streamed(), ["AAPL"]);
        let late = shared.pick();
        unwatch_chart(&shared, "chart-1");
        watch_chart(&shared, "chart-1", late, "AAPL", &q);
        unwatch_chart(&shared, "chart-2");
        watch_chart(&shared, "chart-2", late, "MSFT", &q);
        assert!(streamed().is_empty() && lock(&shared.chart_quotes).is_empty());
        watch_chart(&shared, "chart-3", shared.pick(), "NVDA", &q);
        assert_eq!(streamed(), ["NVDA"]);
    }

    #[test]
    fn retry_policy() {
        assert_eq!((0..8).map(|n| backoff(n).as_secs()).collect::<Vec<_>>(), [1,2,4,8,16,32,60,60]);
        assert_eq!(retry_failures(6, Duration::from_secs(59)), 6);
        assert_eq!(retry_failures(6, Duration::from_secs(60)), 0);
        for code in [402,409] { assert!(terminal(code)); }
        for code in [400,401,403,406,500] { assert!(!terminal(code)); }
    }
}
