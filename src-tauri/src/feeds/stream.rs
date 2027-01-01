use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::Duration;
use base64::Engine;
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tokio::time::Instant;
use tokio_tungstenite::tungstenite::Message;
use crate::feeds::alpaca::{self, AlpacaCreds, Trade};
use crate::feeds::live::{self, Price};
use crate::feeds::provider::{eligible, Feed};
use crate::state::{lock, Shared};

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "lowercase")]
pub enum Status { Off, Connecting, Live, Retrying, Error(String) }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source { Alpaca, Coinbase, Yahoo }

#[derive(Debug, PartialEq)]
pub enum Event { Connected, Authenticated, Trade(String, Trade), Active(Vec<String>), Unlisted(String), Error(u64) }

const PING_EVERY: Duration = Duration::from_secs(20);
const SILENT_AFTER: Duration = Duration::from_secs(60);
const SLOW_FLUSH: Duration = Duration::from_millis(500);
const ALPACA_MAX: usize = 30;
const COINBASE_URL: &str = "wss://ws-feed.exchange.coinbase.com";
const YAHOO_URL: &str = "wss://streamer.finance.yahoo.com/?version=2";
const CRYPTO_QUOTES: [&str; 5] = ["USD", "USDT", "USDC", "EUR", "GBP"];

fn parse_alpaca(v: &Value, events: &mut Vec<Event>) -> Result<(), String> {
    match v["T"].as_str() {
        Some("success") => match v["msg"].as_str() {
            Some("connected") => events.push(Event::Connected),
            Some("authenticated") => events.push(Event::Authenticated), _ => {},
        },
        Some("error") => events.push(Event::Error(v["code"].as_u64().ok_or("Missing error code")?)),
        Some("t") => {
            let symbol = v["S"].as_str().ok_or("Missing trade symbol")?.to_string();
            let p = v["p"].as_f64().filter(|p| p.is_finite() && *p > 0.0).ok_or("Invalid trade price")?;
            let t = v["t"].as_str().and_then(alpaca::parse_time_ms).ok_or("Invalid trade time")?;
            events.push(Event::Trade(symbol, Trade { t, p, s: v["s"].as_f64().unwrap_or(0.0), i: v["i"].as_u64().unwrap_or(0), buy: None }));
        }
        _ => {},
    }
    Ok(())
}

fn text_number(v: &Value) -> Option<f64> { v.as_str()?.parse::<f64>().ok().filter(|n| n.is_finite() && *n > 0.0) }

fn parse_coinbase(v: &Value, events: &mut Vec<Event>) -> Result<(), String> {
    match v["type"].as_str() {
        Some("match") => {
            let symbol = v["product_id"].as_str().ok_or("Missing product")?.to_string();
            let p = text_number(&v["price"]).ok_or("Invalid trade price")?;
            let t = v["time"].as_str().and_then(alpaca::parse_time_ms).ok_or("Invalid trade time")?;
            events.push(Event::Trade(symbol, Trade { t, p, s: text_number(&v["size"]).unwrap_or(0.0), i: v["trade_id"].as_u64().unwrap_or(0), buy: v["side"].as_str().map(|s| s == "sell") }));
        }
        Some("subscriptions") => {
            let ids = v["channels"].as_array().into_iter().flatten().filter_map(|c| c["product_ids"].as_array()).flatten();
            events.push(Event::Active(ids.filter_map(|p| p.as_str().map(str::to_string)).collect()));
        }
        Some("error") => match v["reason"].as_str().and_then(|r| r.strip_suffix(" is not a valid product")) {
            Some(product) => events.push(Event::Unlisted(product.to_string())),
            None => return Err("Coinbase stream error".into()),
        },
        _ => {},
    }
    Ok(())
}

fn varint(b: &[u8], i: &mut usize) -> Option<u64> {
    let mut out = 0u64;
    for shift in (0..64).step_by(7) {
        let x = *b.get(*i)?;
        *i += 1;
        out |= u64::from(x & 127) << shift;
        if x & 128 == 0 { return Some(out); }
    }
    None
}

pub fn yahoo_price(b: &[u8]) -> Option<(String, Trade)> {
    let (mut i, mut symbol, mut price, mut time) = (0, None, None, None);
    while i < b.len() {
        let key = varint(b, &mut i)?;
        match (key >> 3, key & 7) {
            (field, 0) => {
                let v = varint(b, &mut i)?;
                if field == 3 { time = Some((v >> 1) as i64 ^ -((v & 1) as i64)); }
            }
            (_, 1) => i = i.checked_add(8)?,
            (field, 2) => {
                let n = usize::try_from(varint(b, &mut i)?).ok()?;
                let end = i.checked_add(n)?;
                let bytes = b.get(i..end)?;
                if field == 1 { symbol = Some(std::str::from_utf8(bytes).ok()?.to_string()); }
                i = end;
            }
            (field, 5) => {
                let bytes = b.get(i..i.checked_add(4)?)?;
                if field == 2 { price = f32::from_le_bytes(bytes.try_into().ok()?).to_string().parse::<f64>().ok(); }
                i += 4;
            }
            _ => return None,
        }
    }
    let p = price.filter(|p| p.is_finite() && *p > 0.0)?;
    Some((symbol.filter(|s| !s.is_empty())?, Trade { t: time.filter(|t| *t > 0)?, p, s: 0.0, i: 0, buy: None }))
}

fn parse_yahoo(v: &Value, events: &mut Vec<Event>) -> Result<(), String> {
    let Some(text) = v["message"].as_str().filter(|_| v["type"] == "pricing") else { return Ok(()) };
    let bytes = base64::engine::general_purpose::STANDARD.decode(text).unwrap_or_default();
    events.extend(yahoo_price(&bytes).map(|(symbol, trade)| Event::Trade(symbol, trade)));
    Ok(())
}

pub fn parse(source: Source, text: &str) -> Result<Vec<Event>, String> {
    let value: Value = serde_json::from_str(text).map_err(|_| "Invalid stream JSON")?;
    let values = if let Value::Array(array) = value { array } else { vec![value] };
    let mut events = Vec::new();
    for v in &values {
        match source {
            Source::Alpaca => parse_alpaca(v, &mut events)?,
            Source::Coinbase => parse_coinbase(v, &mut events)?,
            Source::Yahoo => parse_yahoo(v, &mut events)?,
        }
    }
    Ok(events)
}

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

pub fn is_crypto(symbol: &str) -> bool {
    symbol.split_once('-').is_some_and(|(base, quote)| CRYPTO_QUOTES.contains(&quote) && !base.is_empty() && base.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit()))
}

pub fn assign(source: Source, wanted: &[String], unlisted: &HashSet<String>, on_coinbase: &HashSet<String>, keys: bool) -> Vec<String> {
    let pick = |s: &&String| match source {
        Source::Alpaca => keys && eligible(s),
        Source::Coinbase => is_crypto(s) && !unlisted.contains(*s),
        Source::Yahoo => !on_coinbase.contains(*s),
    };
    wanted.iter().filter(pick).take(if source == Source::Alpaca { ALPACA_MAX } else { usize::MAX }).cloned().collect()
}

pub fn route(symbol: &str, unlisted: &HashSet<String>, keys: bool) -> Source {
    if is_crypto(symbol) && !unlisted.contains(symbol) { Source::Coinbase } else if keys && eligible(symbol) { Source::Alpaca } else { Source::Yahoo }
}

fn subscription(source: Source, on: bool, symbols: &[String]) -> Vec<String> {
    let word = if on { "subscribe" } else { "unsubscribe" };
    match source {
        _ if symbols.is_empty() => Vec::new(),
        Source::Alpaca => vec![json!({"action": word, "trades": symbols}).to_string()],
        Source::Coinbase => symbols.iter().map(|s| json!({"type": word, "product_ids": [s], "channels": ["matches"]}).to_string()).collect(),
        Source::Yahoo => vec![json!({word: symbols}).to_string()],
    }
}

type Login = Option<(AlpacaCreds, Feed)>;

fn login(shared: &Shared) -> Login {
    let feed = Feed::parse(&lock(&shared.settings).alpaca_feed).unwrap_or(Feed::Iex);
    Some((alpaca::load_keys(&crate::ai::env_path())?, feed))
}

struct Runner { app: AppHandle, shared: Arc<Shared>, source: Source }

#[derive(Serialize, Clone)]
struct Tape { symbol: String, trades: Vec<Trade> }

impl Runner {
    fn symbols(&self, keys: bool) -> Vec<String> {
        assign(self.source, &live::wanted(&self.shared), &lock(&self.shared.live.unlisted), &lock(&self.shared.live.on_coinbase), keys)
    }

    fn report(&self, status: &Status, keys: bool) {
        let mine = route(&self.shared.symbol(), &lock(&self.shared.live.unlisted), keys) == self.source;
        if mine { set_status(&self.app, &self.shared, status.clone()); }
    }

    fn coinbase(&self, active: Vec<String>) {
        if self.source != Source::Coinbase { return; }
        let active: HashSet<String> = active.into_iter().collect();
        let mut current = lock(&self.shared.live.on_coinbase);
        if *current == active { return; }
        *current = active;
        drop(current);
        self.shared.live.wake();
    }

    fn flush(&self, pending: &mut HashMap<String, Trade>, tape: &mut HashMap<String, Vec<Trade>>, all: bool) {
        for (symbol, trades) in tape.drain() { let _ = self.app.emit("live-trades", Tape { symbol, trades }); }
        if pending.is_empty() { return; }
        let fast = live::fast(&self.shared);
        let ready: Vec<String> = pending.keys().filter(|s| all || fast.contains(*s)).cloned().collect();
        let realtime = self.source != Source::Yahoo;
        let prices = ready.into_iter().filter_map(|s| {
            let x = pending.remove(&s)?;
            Some((s, Price { price: x.p, t: x.t.div_euclid(1000), realtime }))
        }).collect();
        live::publish(&self.app, &self.shared, prices);
    }

    async fn connection(&self, login: &Login, live_since: &mut Option<Instant>) -> Result<(), Option<u64>> {
        let keys = login.is_some();
        let url = match (self.source, login) {
            (Source::Alpaca, Some((_, feed))) => feed.stream_url(),
            (Source::Alpaca, None) => return Ok(()),
            (Source::Coinbase, _) => COINBASE_URL,
            (Source::Yahoo, _) => YAHOO_URL,
        };
        let (mut socket, _) = tokio::time::timeout(Duration::from_secs(15), tokio_tungstenite::connect_async(url)).await.map_err(|_| None)?.map_err(|_| None)?;
        let mut on: Vec<String> = Vec::new();
        let mut open = self.source != Source::Alpaca;
        let mut sync = open;
        let mut greeted = false;
        let mut pending: HashMap<String, Trade> = HashMap::new();
        let mut tape: HashMap<String, Vec<Trade>> = HashMap::new();
        let mut every = Duration::from_millis(250);
        let deadline = Instant::now() + Duration::from_secs(15);
        let mut ping = tokio::time::interval(PING_EVERY);
        let mut heard = Instant::now();
        let mut flush_at: Option<Instant> = None;
        let mut slow_at = Instant::now();
        loop {
            if open && live_since.is_none() {
                *live_since = Some(Instant::now());
                self.report(&Status::Live, keys);
            }
            if std::mem::take(&mut sync) {
                let want = self.symbols(keys);
                every = Duration::from_millis(lock(&self.shared.settings).stream_ms.clamp(100, 2000));
                if want.is_empty() { return Ok(()); }
                let gone: Vec<String> = on.iter().filter(|s| !want.contains(s)).cloned().collect();
                let new: Vec<String> = want.iter().filter(|s| !on.contains(s)).cloned().collect();
                for text in subscription(self.source, false, &gone).into_iter().chain(subscription(self.source, true, &new)) {
                    socket.send(Message::Text(text.into())).await.map_err(|_| None)?;
                }
                on = want;
                self.report(&Status::Live, keys);
            }
            tokio::select! {
                _ = tokio::time::sleep_until(deadline), if !open => return Err(None),
                _ = tokio::time::sleep_until(flush_at.unwrap_or(deadline)), if flush_at.is_some() => {
                    let all = slow_at.elapsed() >= SLOW_FLUSH;
                    if all { slow_at = Instant::now(); }
                    self.flush(&mut pending, &mut tape, all);
                    flush_at = (!pending.is_empty()).then(|| Instant::now() + every);
                }
                _ = self.shared.live.wakes[self.source as usize].notified() => {
                    if self.source == Source::Alpaca && crate::feeds::stream::login(&self.shared) != *login { return Ok(()); }
                    sync = open;
                }
                _ = ping.tick(), if open => {
                    if heard.elapsed() > SILENT_AFTER { return Err(None); }
                    socket.send(Message::Ping(Default::default())).await.map_err(|_| None)?;
                }
                message = socket.next() => {
                    heard = Instant::now();
                    match message {
                        Some(Ok(Message::Text(text))) => {
                            for event in parse(self.source, &text).map_err(|_| None)? {
                                match event {
                                    Event::Connected if !greeted => {
                                        let Some((creds, _)) = login else { return Ok(()) };
                                        greeted = true;
                                        let auth = json!({"action":"auth", "key":creds.key_id, "secret":creds.secret});
                                        socket.send(Message::Text(auth.to_string().into())).await.map_err(|_| None)?;
                                    }
                                    Event::Authenticated if greeted => { open = true; sync = true; }
                                    Event::Trade(symbol, trade) if on.contains(&symbol) => {
                                        if self.source != Source::Yahoo && live::taped(&self.shared, &symbol) { tape.entry(symbol.clone()).or_default().push(trade); }
                                        if pending.get(&symbol).is_none_or(|last| trade.t >= last.t) { pending.insert(symbol, trade); }
                                        flush_at = flush_at.or(Some(Instant::now() + every));
                                    }
                                    Event::Active(products) => self.coinbase(products),
                                    Event::Unlisted(product) => {
                                        on.retain(|s| *s != product);
                                        lock(&self.shared.live.unlisted).insert(product);
                                        self.shared.live.wake();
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

    async fn run(self) {
        let mut failures = 0;
        let mut refused: Login = None;
        let mut status = Status::Off;
        let wake = &self.shared.live.wakes[self.source as usize];
        loop {
            let login = login(&self.shared);
            let keys = login.is_some();
            let blocked = self.source == Source::Alpaca && refused.is_some() && refused == login;
            if blocked || self.symbols(keys).is_empty() {
                self.report(if blocked { &status } else { &Status::Off }, keys);
                wake.notified().await;
                continue;
            }
            self.report(&Status::Connecting, keys);
            let mut live_since = None;
            let result = self.connection(&login, &mut live_since).await;
            self.coinbase(Vec::new());
            let Err(code) = result else { failures = 0; continue };
            log::warn!("{:?} stream disconnected", self.source);
            status = code.map_or(Status::Retrying, |c| Status::Error(error_message(c)));
            self.report(&status, keys);
            if code.is_some_and(terminal) { refused = login; continue; }
            failures = retry_failures(failures, live_since.map(|t| t.elapsed()).unwrap_or_default());
            tokio::time::sleep(backoff(failures)).await;
            failures = failures.saturating_add(1);
        }
    }
}

pub fn spawn(app: AppHandle, shared: Arc<Shared>) {
    for source in [Source::Alpaca, Source::Coinbase, Source::Yahoo] {
        tauri::async_runtime::spawn(Runner { app: app.clone(), shared: shared.clone(), source }.run());
    }
    live::spawn_poll(app, shared);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn set(items: &[&str]) -> HashSet<String> { items.iter().map(|s| s.to_string()).collect() }
    fn list(items: &[&str]) -> Vec<String> { items.iter().map(|s| s.to_string()).collect() }

    #[test]
    fn alpaca_protocol() {
        let parse = |s: &str| parse(Source::Alpaca, s);
        assert_eq!(parse(r#"[{"T":"success","msg":"connected"},{"T":"success","msg":"authenticated"}]"#).unwrap(), vec![Event::Connected, Event::Authenticated]);
        let trade = Trade { t: alpaca::parse_time_ms("2026-01-02T15:00:00.123Z").unwrap(), p: 123.5, s: 1.0, i: 7, buy: None };
        assert_eq!(parse(r#"[{"T":"t","S":"AAPL","p":123.5,"s":1,"i":7,"t":"2026-01-02T15:00:00.123Z"}]"#).unwrap(), vec![Event::Trade("AAPL".into(), trade)]);
        assert_eq!(parse(r#"{"T":"error","code":402,"msg":"auth failed"}"#).unwrap(), vec![Event::Error(402)]);
        assert!(parse("garbage").is_err());
        assert!(parse(r#"[{"T":"t","S":"AAPL","p":0,"t":"bad"}]"#).is_err());
    }

    #[test]
    fn coinbase_protocol() {
        let parse = |s: &str| parse(Source::Coinbase, s);
        let row = r#"{"type":"match","trade_id":1206716894,"side":"sell","size":"0.00020987","price":"48860.37","product_id":"BTC-USD","time":"2026-12-30T21:53:55.762284Z"}"#;
        let trade = Trade { t: alpaca::parse_time_ms("2026-12-30T21:53:55.762Z").unwrap(), p: 48860.37, s: 0.00020987, i: 1206716894, buy: Some(true) };
        assert_eq!(parse(row).unwrap(), vec![Event::Trade("BTC-USD".into(), trade)]);
        assert_eq!(parse(&row.replace("\"match\"", "\"last_match\"")).unwrap(), vec![]);
        assert_eq!(parse(r#"{"type":"error","message":"Failed to subscribe","reason":"ZZZZ-USD is not a valid product"}"#).unwrap(), vec![Event::Unlisted("ZZZZ-USD".into())]);
        assert_eq!(parse(r#"{"type":"subscriptions","channels":[{"name":"matches","product_ids":["BTC-USD","ETH-USD"]}]}"#).unwrap(), vec![Event::Active(list(&["BTC-USD", "ETH-USD"]))]);
        assert!(parse(r#"{"type":"error","message":"slow down"}"#).is_err());
    }

    fn message(price: f32) -> Vec<u8> {
        let mut b = vec![0x0a, 4];
        b.extend(b"NVDA");
        b.push(0x15);
        b.extend(price.to_le_bytes());
        b.push(0x18);
        let mut v = 1_798_667_997_000u64 << 1;
        while v > 127 { b.push((v & 127) as u8 | 128); v >>= 7; }
        b.push(v as u8);
        b
    }

    #[test]
    fn yahoo_protocol() {
        let (symbol, trade) = yahoo_price(&message(136.41)).unwrap();
        assert_eq!((symbol.as_str(), trade.p, trade.t), ("NVDA", 136.41, 1_798_667_997_000));
        let text = json!({"type": "pricing", "message": base64::engine::general_purpose::STANDARD.encode(message(136.41))}).to_string();
        assert_eq!(parse(Source::Yahoo, &text).unwrap(), vec![Event::Trade("NVDA".into(), trade)]);
        assert_eq!(parse(Source::Yahoo, r#"{"type":"pricing","message":"AAAA"}"#).unwrap(), vec![]);
        assert!(yahoo_price(&message(0.0)).is_none());
        let whole = message(5.0);
        for n in 0..whole.len() { assert!(yahoo_price(&whole[..n]).is_none()); }
        assert!(yahoo_price(&[0x0a, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01]).is_none());
        assert_eq!(parse(Source::Yahoo, "{}").unwrap(), vec![]);
    }

    #[test]
    fn symbols_go_to_the_right_stream() {
        let wanted = list(&["MU", "BTC-USD", "ZZZZ-USD", "ES=F", "BRK-B"]);
        let (unlisted, active) = (set(&["ZZZZ-USD"]), set(&["BTC-USD"]));
        let go = |source, keys| assign(source, &wanted, &unlisted, &active, keys);
        assert_eq!(go(Source::Alpaca, true), ["MU"]);
        assert!(go(Source::Alpaca, false).is_empty());
        assert_eq!(go(Source::Coinbase, true), ["BTC-USD"]);
        assert_eq!(go(Source::Yahoo, true), ["MU", "ZZZZ-USD", "ES=F", "BRK-B"]);
        let many: Vec<String> = (0..40).map(|i| format!("A{}", (b'A' + i % 26) as char).repeat(1 + i as usize / 26)).collect();
        assert_eq!(assign(Source::Alpaca, &many, &unlisted, &active, true).len(), ALPACA_MAX);
        assert_eq!([route("MU", &unlisted, true), route("MU", &unlisted, false), route("BTC-USD", &unlisted, true), route("ZZZZ-USD", &unlisted, true)], [Source::Alpaca, Source::Yahoo, Source::Coinbase, Source::Yahoo]);
    }

    #[test]
    fn subscriptions() {
        let two = list(&["A", "B"]);
        assert_eq!(subscription(Source::Alpaca, true, &two), [r#"{"action":"subscribe","trades":["A","B"]}"#]);
        assert_eq!(subscription(Source::Yahoo, false, &two), [r#"{"unsubscribe":["A","B"]}"#]);
        assert_eq!(subscription(Source::Coinbase, true, &two).len(), 2);
        assert!(subscription(Source::Coinbase, true, &[]).is_empty());
    }

    #[test]
    fn retries() {
        assert_eq!([backoff(0), backoff(3), backoff(9)], [1, 8, 60].map(Duration::from_secs));
        assert_eq!(retry_failures(6, Duration::from_secs(59)), 6);
        assert_eq!(retry_failures(6, Duration::from_secs(60)), 0);
        assert!(terminal(402) && terminal(409) && !terminal(406));
    }

    #[test]
    #[ignore = "live network"]
    fn live_stream_rejects_bad_keys() {
        tauri::async_runtime::block_on(async {
            let (mut socket, _) = tokio_tungstenite::connect_async(Feed::Iex.stream_url()).await.unwrap();
            let first = socket.next().await.unwrap().unwrap().into_text().unwrap();
            assert_eq!(parse(Source::Alpaca, &first).unwrap(), vec![Event::Connected]);
            socket.send(Message::Text(json!({"action":"auth", "key":"bad", "secret":"bad"}).to_string().into())).await.unwrap();
            let reply = socket.next().await.unwrap().unwrap().into_text().unwrap();
            assert!(matches!(parse(Source::Alpaca, &reply).unwrap()[0], Event::Error(code) if terminal(code)), "{reply}");
        });
    }
}
