use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Notify;

use crate::feeds::quote::{self, Extended, Quote, Session};
use crate::state::{lock, now_secs, QuoteState, Shared};

const POLL_EVERY: Duration = Duration::from_secs(1);
const POLL_SLOWEST: u32 = 15;
const SEED_AT_ONCE: usize = 4;

#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct View {
    #[serde(default)]
    pub chart: String,
    #[serde(default)]
    pub grid: Vec<String>,
    #[serde(default)]
    pub list: Vec<String>,
    #[serde(default)]
    pub tape: Vec<String>,
}

#[derive(Default)]
pub struct Live {
    pub views: Mutex<HashMap<String, View>>,
    pub quotes: Mutex<HashMap<String, Quote>>,
    pub wakes: [Notify; 3],
    pub poll_wake: Notify,
    pub on_coinbase: Mutex<HashSet<String>>,
    pub unlisted: Mutex<HashSet<String>>,
}

impl Live {
    pub fn wake(&self) {
        self.wakes.iter().for_each(Notify::notify_one);
        self.poll_wake.notify_one();
    }

    pub fn unwatch(&self, label: &str) {
        if lock(&self.views).remove(label).is_some() { self.wake(); }
    }
    pub fn seed(&self, quote: &mut Quote) {
        let mut quotes = lock(&self.quotes);
        let new = match quotes.get(&quote.symbol) {
            Some(old) => { carry(quote, old, now_secs()); false }
            None => true,
        };
        quotes.insert(quote.symbol.clone(), quote.clone());
        drop(quotes);
        if new { self.wake(); }
    }
}

fn push(out: &mut Vec<String>, symbol: &str) {
    if !symbol.is_empty() && !out.iter().any(|s| s == symbol) { out.push(symbol.to_string()); }
}
pub fn order<'a>(views: impl Iterator<Item = &'a View> + Clone, tray: Option<&str>, alerts: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    for v in views.clone() { push(&mut out, &v.chart); }
    if let Some(s) = tray { push(&mut out, s); }
    for v in views.clone() { v.tape.iter().chain(&v.grid).for_each(|s| push(&mut out, s)); }
    alerts.iter().for_each(|s| push(&mut out, s));
    for v in views { v.list.iter().for_each(|s| push(&mut out, s)); }
    out
}

pub fn alert_symbols(shared: &Shared) -> Vec<String> {
    let settings = lock(&shared.settings);
    if settings.alert_mode.paused { return Vec::new(); }
    settings.alerts.iter().filter(|a| a.enabled && !a.kind.is_event()).map(|a| a.symbol.clone()).collect()
}

pub fn wanted(shared: &Shared) -> Vec<String> {
    let alerts = alert_symbols(shared);
    let tray = matches!(crate::feeds::provider::Provider::current(shared), crate::feeds::provider::Provider::Alpaca(..)).then(|| shared.symbol());
    order(lock(&shared.live.views).values(), tray.as_deref(), &alerts)
}
pub fn fast(shared: &Shared) -> HashSet<String> {
    let mut out: HashSet<String> = lock(&shared.live.views).values().flat_map(|v| v.grid.iter().chain(&v.tape).chain([&v.chart]).cloned()).collect();
    out.insert(shared.symbol());
    out
}

pub fn taped(shared: &Shared, symbol: &str) -> bool {
    lock(&shared.live.views).values().any(|v| v.tape.iter().any(|s| s == symbol))
}

fn last_time(q: &Quote) -> i64 {
    q.extended.as_ref().map_or(q.market_time, |e| e.t.max(q.market_time))
}
pub fn trade(quote: &mut Quote, price: f64, t: i64) {
    let after_close = quote.session == Session::Closed && (quote.extended.is_some() || (quote.periods.is_some() && t > quote.market_time));
    if matches!(quote.session, Session::Pre | Session::Post) || after_close {
        let change = price - quote.price;
        quote.extended = Some(Extended {
            label: if quote.session == Session::Pre { "Pre-market" } else { "After hours" },
            price, change, change_pct: if quote.price != 0.0 { change / quote.price * 100.0 } else { 0.0 }, t,
        });
    } else {
        quote.extended = None;
        quote.price = price;
        quote.change = quote.prev_close.map(|p| price - p);
        quote.change_pct = quote.prev_close.filter(|p| *p != 0.0).map(|p| (price - p) / p * 100.0);
        quote.market_time = t;
        quote.day_high = quote.day_high.map(|h| h.max(price));
        quote.day_low = quote.day_low.map(|l| l.min(price));
    }
}
pub fn move_price(quote: &mut Quote, price: f64, t: i64, now: i64) -> bool {
    if !(price.is_finite() && price > 0.0) || t < last_time(quote) || t > now + 60 { return false; }
    quote.session = quote::session_at(quote.periods.as_ref(), now);
    trade(quote, price, t);
    true
}
pub fn carry(new: &mut Quote, old: &Quote, now: i64) {
    if new.symbol != old.symbol || new.prev_close != old.prev_close || last_time(old) <= last_time(new) { return; }
    let (price, t) = old.extended.as_ref().filter(|e| e.t >= old.market_time).map_or((old.price, old.market_time), |e| (e.price, e.t));
    if new.session == Session::Regular && old.extended.is_some() { return; }
    move_price(new, price, t, now);
}
fn change(app: &AppHandle, shared: &Shared, symbol: &str, apply: impl Fn(&mut Quote) -> bool) -> Option<Quote> {
    let selected = {
        let settings = lock(&shared.settings);
        let mut state = lock(&shared.quote);
        settings.symbol == symbol && state.quote.as_mut().filter(|q| q.symbol == symbol).is_some_and(&apply) && {
            state.error = None;
            state.updated_at = now_secs();
            true
        }
    };
    if selected {
        crate::desktop::tray::update(app, shared);
        crate::feeds::poller::emit(app, shared);
        crate::alerts::observe_selected(app, shared, symbol);
    }
    let moved = lock(&shared.live.quotes).get_mut(symbol).and_then(|q| apply(q).then(|| q.clone()));
    if let Some(q) = moved.as_ref().filter(|_| shared.symbol() != symbol && alert_symbols(shared).iter().any(|s| s == symbol)) {
        crate::alerts::observe(app, shared, symbol, q);
    }
    moved
}

pub struct Price { pub price: f64, pub t: i64, pub realtime: bool }

pub fn publish(app: &AppHandle, shared: &Shared, prices: Vec<(String, Price)>) {
    let now = now_secs();
    let moved: Vec<Quote> = prices.into_iter().filter_map(|(symbol, p)| {
        change(app, shared, &symbol, |q| {
            let done = move_price(q, p.price, p.t, now);
            if done && p.realtime { q.delay_secs = Some(0); }
            done
        })
    }).collect();
    if !moved.is_empty() { let _ = app.emit("live-quotes", moved); }
}
#[tauri::command]
pub async fn chart_quote(shared: tauri::State<'_, Arc<Shared>>, symbol: String) -> Result<QuoteState, String> {
    let symbol = symbol.trim().to_uppercase();
    if symbol.is_empty() { return Err("empty symbol".into()); }
    let mut q = crate::feeds::provider::Provider::current(&shared).fetch_quote(&shared.http, &symbol, now_secs()).await?;
    shared.live.seed(&mut q);
    Ok(QuoteState { quote: Some(q), error: None, updated_at: now_secs() })
}
#[tauri::command]
pub fn live_watch(window: tauri::WebviewWindow, shared: tauri::State<'_, Arc<Shared>>, view: View) {
    let changed = lock(&shared.live.views).insert(window.label().to_string(), view.clone()).as_ref() != Some(&view);
    if !changed { return; }
    let keep: HashSet<String> = wanted(&shared).into_iter().collect();
    lock(&shared.live.quotes).retain(|s, _| keep.contains(s));
    shared.live.wake();
    let missing: Vec<String> = {
        let have = lock(&shared.live.quotes);
        std::iter::once(&view.chart).chain(&view.grid).filter(|s| !s.is_empty() && !have.contains_key(*s)).cloned().collect()
    };
    if missing.is_empty() { return; }
    let (app, shared) = (window.app_handle().clone(), shared.inner().clone());
    tauri::async_runtime::spawn(async move {
        use futures_util::StreamExt;
        let quotes: Vec<Quote> = futures_util::stream::iter(missing)
            .map(|s| { let shared = shared.clone(); async move { crate::feeds::provider::Provider::current(&shared).fetch_quote(&shared.http, &s, now_secs()).await.ok() } })
            .buffer_unordered(SEED_AT_ONCE)
            .filter_map(|q| async { q })
            .collect().await;
        let quotes: Vec<Quote> = quotes.into_iter().map(|mut q| { shared.live.seed(&mut q); q }).collect();
        if !quotes.is_empty() { let _ = app.emit("live-quotes", quotes); }
    });
}

fn due(shared: &Shared, turn: usize) -> Vec<String> {
    let views = lock(&shared.live.views);
    let mut out = Vec::new();
    views.values().for_each(|v| push(&mut out, &v.chart));
    let mut grid = Vec::new();
    views.values().flat_map(|v| &v.grid).filter(|s| !out.contains(s)).for_each(|s| push(&mut grid, s));
    if !grid.is_empty() { out.push(grid[turn % grid.len()].clone()); }
    drop(views);
    let coinbase = lock(&shared.live.on_coinbase);
    let quotes = lock(&shared.live.quotes);
    let now = now_secs();
    out.retain(|s| !coinbase.contains(s) && quotes.get(s).is_some_and(|q| quote::session_at(q.periods.as_ref(), now) != Session::Closed));
    out
}

fn apply_poll(q: &mut Quote, fresh: &Quote, before: Option<f64>, now: i64) -> bool {
    let regular = fresh.session == Session::Regular;
    let volume = fresh.volume.filter(|v| q.volume.is_none_or(|old| *v > old || !regular));
    let stats = regular && (volume.is_some() || q.day_high != fresh.day_high || q.day_low != fresh.day_low);
    if stats {
        q.volume = volume.or(q.volume);
        q.day_high = fresh.day_high.or(q.day_high);
        q.day_low = fresh.day_low.or(q.day_low);
    }
    let moved = match &fresh.extended {
        Some(e) if !regular => {
            let changed = before.is_some_and(|b| b != e.price);
            move_price(q, e.price, if changed { now - 1 } else { e.t }, now)
        }
        _ => move_price(q, fresh.price, fresh.market_time, now),
    };
    stats || moved
}

pub fn slower(pace: u32) -> u32 { (pace * 2).min(POLL_SLOWEST) }
pub fn spawn_poll(app: AppHandle, shared: Arc<Shared>) {
    tauri::async_runtime::spawn(async move {
        let mut seen: HashMap<String, f64> = HashMap::new();
        let (mut pace, mut good, mut turn) = (1u32, 0u32, 0usize);
        loop {
            if lock(&shared.live.views).values().all(|v| v.chart.is_empty() && v.grid.is_empty()) {
                seen.clear();
                shared.live.poll_wake.notified().await;
                continue;
            }
            let started = tokio::time::Instant::now();
            turn = turn.wrapping_add(1);
            let symbols = due(&shared, turn);
            let idle = symbols.is_empty();
            let results = futures_util::future::join_all(symbols.into_iter().map(|s| { let shared = &shared; async move {
                let r = quote::fetch_recent(&shared.http, &s, now_secs()).await;
                (s, r)
            } })).await;
            let mut failed = false;
            let mut moved = Vec::new();
            for (symbol, result) in results {
                let Ok(fresh) = result else { failed = true; continue };
                let now = now_secs();
                let price = fresh.extended.as_ref().map_or(fresh.price, |e| e.price);
                let before = seen.insert(symbol.clone(), price);
                moved.extend(change(&app, &shared, &symbol, |q| apply_poll(q, &fresh, before, now)));
            }
            if !moved.is_empty() { let _ = app.emit("live-quotes", moved); }
            if failed { pace = slower(pace); good = 0; } else if pace > 1 { good += 1; if good >= 20 { pace -= 1; good = 0; } }
            let wait = if idle { Duration::from_secs(30) } else { POLL_EVERY * pace };
            tokio::select! {
                _ = tokio::time::sleep_until(started + wait) => {}
                _ = shared.live.poll_wake.notified(), if idle => {}
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn quote() -> Quote {
        let chart = quote::parse_chart(include_bytes!("../../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
        quote::quote_from(&chart, chart.meta.periods.unwrap().post.start + 60)
    }

    fn regular() -> (Quote, i64) {
        let mut q = quote();
        let now = q.periods.unwrap().regular.start + 600;
        q.session = Session::Regular;
        q.extended = None;
        q.market_time = now - 30;
        (q, now)
    }

    #[test]
    fn order_puts_visible_charts_first() {
        let v = |chart: &str, grid: &[&str], list: &[&str]| View { chart: chart.into(), grid: grid.iter().map(|s| s.to_string()).collect(), list: list.iter().map(|s| s.to_string()).collect(), tape: vec![] };
        let views = [v("MU", &["QQQ"], &["AAPL", "MU"]), v("NVDA", &[], &[])];
        assert_eq!(order(views.iter(), Some("SPY"), &["TSLA".into()]), ["MU", "NVDA", "SPY", "QQQ", "TSLA", "AAPL"]);
        assert!(order([].iter(), None, &[]).is_empty());
    }

    #[test]
    fn newest_price_wins() {
        let (mut q, now) = regular();
        assert!(move_price(&mut q, 200.0, now - 2, now));
        assert!(!move_price(&mut q, 100.0, now - 3, now));
        assert_eq!((q.price, q.market_time), (200.0, now - 2));
        for bad in [0.0, -1.0, f64::NAN] { assert!(!move_price(&mut q, bad, now, now)); }
        assert!(!move_price(&mut q, 100.0, now + 3600, now));
    }

    #[test]
    fn a_slower_refresh_keeps_the_live_price() {
        let (mut live, now) = regular();
        let mut fetched = live.clone();
        fetched.volume = Some(5e9);
        assert!(move_price(&mut live, 200.0, now - 1, now));
        carry(&mut fetched, &live, now);
        assert_eq!((fetched.price, fetched.volume), (200.0, Some(5e9)));
        let mut newer = fetched.clone();
        newer.price = 201.0;
        newer.market_time = now;
        carry(&mut newer, &live, now);
        assert_eq!(newer.price, 201.0);
    }

    #[test]
    fn a_premarket_price_does_not_leak_into_regular_hours() {
        let (fetched, now) = regular();
        let mut old = fetched.clone();
        old.session = Session::Pre;
        old.extended = Some(Extended { label: "Pre-market", price: 1.0, change: 0.0, change_pct: 0.0, t: now - 5 });
        let mut new = fetched.clone();
        carry(&mut new, &old, now);
        assert_eq!(new.price, fetched.price);
    }

    #[test]
    fn poll_updates_volume_and_price() {
        let (mut q, now) = regular();
        let mut fresh = q.clone();
        fresh.price = q.price + 1.0;
        fresh.market_time = now;
        fresh.volume = q.volume.map(|v| v + 100.0);
        assert!(apply_poll(&mut q, &fresh, None, now));
        assert_eq!((q.price, q.volume), (fresh.price, fresh.volume));
        assert!(!apply_poll(&mut q, &Quote { market_time: now - 9, ..fresh.clone() }, None, now));
    }

    #[test]
    fn an_after_hours_change_counts_as_new() {
        let mut q = quote();
        let now = q.periods.unwrap().post.start + 600;
        q.extended = None;
        q.market_time = now - 600;
        assert!(move_price(&mut q, 10.0, now - 20, now));
        let fresh = Quote { extended: Some(Extended { label: "After hours", price: 11.0, change: 0.0, change_pct: 0.0, t: now - 50 }), ..q.clone() };
        assert!(!apply_poll(&mut q.clone(), &fresh, Some(11.0), now));
        assert!(apply_poll(&mut q, &fresh, Some(10.5), now));
        assert_eq!(q.extended.unwrap().price, 11.0);
    }

    #[test]
    fn pace_slows_to_a_limit() {
        assert_eq!([slower(1), slower(8), slower(15)], [2, 15, 15]);
    }
}
