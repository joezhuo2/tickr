use std::collections::{BTreeMap, HashMap};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tokio::time::{interval, sleep, sleep_until, timeout, Instant, MissedTickBehavior};
use tokio_tungstenite::{connect_async, tungstenite::Message};

use crate::state::lock;
use crate::feeds::stream::{backoff, retry_failures};

const URL: &str = "wss://ws-feed.exchange.coinbase.com";
const MAX_ROWS: usize = 40;
const SEND_EVERY: Duration = Duration::from_millis(250);
const PING_EVERY: Duration = Duration::from_secs(20);
const SILENT_AFTER: Duration = Duration::from_secs(60);
const START_WITHIN: Duration = Duration::from_secs(15);

type Row = (f64, f64);

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum Frame {
    Live { bid: Option<f64>, ask: Option<f64>, bids: Vec<Row>, asks: Vec<Row> },
    Retrying,
    Failed { message: String },
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
enum Feed {
    Snapshot { bids: Vec<(String, String)>, asks: Vec<(String, String)> },
    L2update { changes: Vec<(String, String, String)> },
    Error { message: String, reason: Option<String> },
    #[serde(other)]
    Other,
}

#[derive(Default)]
struct Book {
    bids: BTreeMap<u64, f64>,
    asks: BTreeMap<u64, f64>,
}

impl Book {
    fn new(bids: &[(String, String)], asks: &[(String, String)]) -> Self {
        let mut book = Self::default();
        for (price, size) in bids { book.set("buy", price, size); }
        for (price, size) in asks { book.set("sell", price, size); }
        book
    }

    fn set(&mut self, side: &str, price: &str, size: &str) {
        let (Ok(price), Ok(size)) = (price.parse::<f64>(), size.parse::<f64>()) else { return };
        if !(price > 0.0 && price.is_finite() && size.is_finite()) { return; }
        let levels = if side == "buy" { &mut self.bids } else { &mut self.asks };
        if size > 0.0 { levels.insert(price.to_bits(), size); } else { levels.remove(&price.to_bits()); }
    }

    fn frame(&self, step: f64) -> Frame {
        let bids = || self.bids.iter().rev().map(|(p, s)| (f64::from_bits(*p), *s));
        let asks = || self.asks.iter().map(|(p, s)| (f64::from_bits(*p), *s));
        Frame::Live { bid: bids().next().map(|r| r.0), ask: asks().next().map(|r| r.0), bids: grouped(bids(), step, f64::floor, 1e-9), asks: grouped(asks(), step, f64::ceil, -1e-9) }
    }
}

fn grouped(levels: impl Iterator<Item = Row>, step: f64, round: fn(f64) -> f64, slack: f64) -> Vec<Row> {
    let mut out: Vec<Row> = Vec::new();
    for (price, size) in levels {
        let row = if step > 0.0 { round(price / step + slack) * step } else { price };
        if let Some(last) = out.last_mut().filter(|last| last.0 == row) {
            last.1 += size;
        } else if out.len() < MAX_ROWS {
            out.push((row, size));
        } else {
            break;
        }
    }
    out
}

struct Watch {
    id: u64,
    step: Arc<AtomicU64>,
    task: tauri::async_runtime::JoinHandle<()>,
}

#[derive(Default)]
pub struct Depth(Mutex<HashMap<String, Watch>>);

fn valid(symbol: &str) -> bool {
    symbol.len() <= 24 && symbol.contains('-') && symbol.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'-')
}

async fn session(symbol: &str, step: &AtomicU64, live_since: &mut Option<Instant>, send: &(impl Fn(Frame) -> bool + Sync)) -> Result<(), Option<String>> {
    let deadline = Instant::now() + START_WITHIN;
    let (mut socket, _) = timeout(START_WITHIN, connect_async(URL)).await.map_err(|_| None)?.map_err(|_| None)?;
    let subscribe = json!({"type": "subscribe", "product_ids": [symbol], "channels": ["level2_batch"]});
    socket.send(Message::Text(subscribe.to_string().into())).await.map_err(|_| None)?;
    let mut book: Option<Book> = None;
    let mut changed = false;
    let mut sent = 0;
    let mut tick = interval(SEND_EVERY);
    tick.set_missed_tick_behavior(MissedTickBehavior::Skip);
    let mut ping = interval(PING_EVERY);
    let mut heard = Instant::now();
    loop {
        tokio::select! {
            _ = sleep_until(deadline), if book.is_none() => return Err(None),
            _ = tick.tick() => {
                let bits = step.load(Ordering::Relaxed);
                let Some(book) = book.as_ref().filter(|_| changed || bits != sent) else { continue };
                changed = false;
                sent = bits;
                if !send(book.frame(f64::from_bits(bits))) { return Ok(()); }
            }
            _ = ping.tick() => {
                if heard.elapsed() > SILENT_AFTER { return Err(None); }
                socket.send(Message::Ping(Default::default())).await.map_err(|_| None)?;
            }
            message = socket.next() => {
                heard = Instant::now();
                match message {
                    Some(Ok(Message::Text(text))) => match serde_json::from_str(&text).map_err(|_| None)? {
                        Feed::Snapshot { bids, asks } => {
                            book = Some(Book::new(&bids, &asks));
                            changed = true;
                            *live_since = Some(Instant::now());
                        }
                        Feed::L2update { changes } => if let Some(book) = book.as_mut() {
                            for (side, price, size) in &changes { book.set(side, price, size); }
                            changed = true;
                        },
                        Feed::Error { message, reason } => return Err(Some(reason.unwrap_or(message))),
                        Feed::Other => {}
                    },
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => return Err(None),
                    _ => {}
                }
            }
        }
    }
}

async fn watch(symbol: String, step: Arc<AtomicU64>, send: impl Fn(Frame) -> bool + Sync) {
    let mut failures = 0;
    loop {
        let mut live_since = None;
        match session(&symbol, &step, &mut live_since, &send).await {
            Ok(()) => return,
            Err(Some(message)) => { send(Frame::Failed { message }); return; }
            Err(None) => log::warn!("order book for {symbol} disconnected"),
        }
        if !send(Frame::Retrying) { return; }
        failures = retry_failures(failures, live_since.map(|t| t.elapsed()).unwrap_or_default());
        sleep(backoff(failures)).await;
        failures = failures.saturating_add(1);
    }
}

#[tauri::command]
pub fn depth_open(app: AppHandle, window: WebviewWindow, depth: State<'_, Depth>, id: u64, symbol: String, step: f64, on_frame: Channel<Frame>) -> Result<(), String> {
    if !valid(&symbol) { return Err(format!("{symbol} has no Coinbase order book")); }
    let label = window.label().to_string();
    let step = Arc::new(AtomicU64::new(step.to_bits()));
    let shown = label.clone();
    let send = move |frame| app.get_webview_window(&shown).is_some() && on_frame.send(frame).is_ok();
    let task = tauri::async_runtime::spawn(watch(symbol, step.clone(), send));
    if let Some(old) = lock(&depth.0).insert(label, Watch { id, step, task }) { old.task.abort(); }
    Ok(())
}

#[tauri::command]
pub fn depth_step(window: WebviewWindow, depth: State<'_, Depth>, id: u64, step: f64) {
    if let Some(w) = lock(&depth.0).get(window.label()).filter(|w| w.id == id) { w.step.store(step.to_bits(), Ordering::Relaxed); }
}

#[tauri::command]
pub fn depth_close(window: WebviewWindow, depth: State<'_, Depth>, id: u64) {
    let mut watches = lock(&depth.0);
    if watches.get(window.label()).is_some_and(|w| w.id == id) {
        if let Some(w) = watches.remove(window.label()) { w.task.abort(); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rows(list: &[(&str, &str)]) -> Vec<(String, String)> {
        list.iter().map(|(p, s)| (p.to_string(), s.to_string())).collect()
    }

    #[test]
    fn keeps_the_best_prices_first_and_drops_empty_levels() {
        let mut book = Book::new(&rows(&[("99.5", "2"), ("100.25", "1"), ("9.75", "8")]), &rows(&[("101", "3"), ("100.5", "4"), ("bad", "1"), ("-1", "1")]));
        book.set("buy", "99.5", "0.00000000");
        book.set("buy", "100.25", "6");
        book.set("sell", "100.75", "5");
        assert_eq!(book.frame(0.0), Frame::Live { bid: Some(100.25), ask: Some(100.5), bids: vec![(100.25, 6.0), (9.75, 8.0)], asks: vec![(100.5, 4.0), (100.75, 5.0), (101.0, 3.0)] });
    }

    #[test]
    fn groups_bids_down_and_asks_up() {
        let book = Book::new(&rows(&[("0.3", "1"), ("0.29", "2"), ("0.2", "4")]), &rows(&[("0.3", "1"), ("0.31", "2"), ("0.4", "4")]));
        let Frame::Live { bids, asks, bid, ask } = book.frame(0.1) else { panic!() };
        let sizes = |r: &[Row]| r.iter().map(|x| (format!("{:.1}", x.0), x.1)).collect::<Vec<_>>();
        assert_eq!(sizes(&bids), [("0.3".to_string(), 1.0), ("0.2".to_string(), 6.0)]);
        assert_eq!(sizes(&asks), [("0.3".to_string(), 1.0), ("0.4".to_string(), 6.0)]);
        assert_eq!((bid, ask), (Some(0.3), Some(0.3)));
    }

    #[test]
    fn sends_a_limited_number_of_rows() {
        let many: Vec<(String, String)> = (1..=500).map(|p| (p.to_string(), "1".to_string())).collect();
        let Frame::Live { bids, asks, .. } = Book::new(&many, &many).frame(10.0) else { panic!() };
        assert_eq!((bids.len(), asks.len()), (MAX_ROWS, MAX_ROWS));
        assert_eq!((bids[0], bids[1], asks[0]), ((500.0, 1.0), (490.0, 10.0), (10.0, 10.0)));
    }

    #[test]
    fn reads_coinbase_messages() {
        let read = |t: &str| serde_json::from_str::<Feed>(t).unwrap();
        assert!(matches!(read(r#"{"type":"snapshot","product_id":"BTC-USD","bids":[["1","2"]],"asks":[]}"#), Feed::Snapshot { bids, .. } if bids.len() == 1));
        assert!(matches!(read(r#"{"type":"l2update","product_id":"BTC-USD","changes":[["buy","1","0"]],"time":"x"}"#), Feed::L2update { changes } if changes[0].0 == "buy"));
        assert!(matches!(read(r#"{"type":"error","message":"Failed to subscribe","reason":"X is not a valid product"}"#), Feed::Error { reason: Some(r), .. } if r.contains("valid product")));
        assert!(matches!(read(r#"{"type":"subscriptions","channels":[]}"#), Feed::Other));
    }

    #[test]
    fn accepts_only_plain_pairs() {
        assert!(valid("BTC-USD") && valid("1INCH-USD"));
        for bad in ["AAPL", "btc-usd", "BTC-USD\"", "BTC-USD/ETH-USD", "", "A-AAAAAAAAAAAAAAAAAAAAAAAAA"] { assert!(!valid(bad), "{bad}"); }
    }

    #[test]
    #[ignore = "live network"]
    fn live_book_arrives_without_a_key() {
        tauri::async_runtime::block_on(async {
            let step = Arc::new(AtomicU64::new(1f64.to_bits()));
            let seen = Mutex::new(Vec::new());
            watch("BTC-USD".into(), step, |f| { let mut s = lock(&seen); s.push(f); s.len() < 4 }).await;
            for frame in lock(&seen).iter() {
                let Frame::Live { bid: Some(bid), ask: Some(ask), bids, asks } = frame else { panic!("{frame:?}") };
                assert!(bid < ask && bids.len() == MAX_ROWS && asks.len() == MAX_ROWS);
            }
            let failed = Mutex::new(Vec::new());
            watch("ZZZ-USD".into(), Arc::default(), |f| { lock(&failed).push(f); true }).await;
            assert_eq!(lock(&failed)[0], Frame::Failed { message: "ZZZ-USD is not a valid product".into() });
        });
    }
}
