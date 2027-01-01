use std::path::Path;
use std::sync::Arc;
use serde_json::Value;
use crate::feeds::provider::Feed;
use crate::feeds::quote::{Candle, Chart, Periods, Quote, Session};
use crate::state::{lock, Shared};

const KEY_ID: &str = "TICKR_ALPACA_KEY_ID";
const SECRET: &str = "TICKR_ALPACA_SECRET";

#[derive(Clone, PartialEq, Eq)]
pub struct AlpacaCreds { pub key_id: String, pub secret: String }

pub fn validate_key(value: &str) -> Result<(), String> {
    if (1..=128).contains(&value.len()) && value.bytes().all(|b| b.is_ascii_alphanumeric()) { Ok(()) }
    else { Err("Keys must contain 1 to 128 ASCII letters or digits".into()) }
}

pub fn load_keys(path: &Path) -> Option<AlpacaCreds> {
    let text = std::fs::read_to_string(path).ok()?;
    let keys = AlpacaCreds { key_id: crate::ai::env_get(&text, KEY_ID)?, secret: crate::ai::env_get(&text, SECRET)? };
    validate_key(&keys.key_id).ok()?;
    validate_key(&keys.secret).ok()?;
    Some(keys)
}

pub fn save_keys(path: &Path, keys: Option<&AlpacaCreds>) -> std::io::Result<()> {
    crate::ai::save_env(path, &[(KEY_ID, keys.map_or("", |k| k.key_id.as_str())), (SECRET, keys.map_or("", |k| k.secret.as_str()))])
}

async fn get(client: &reqwest::Client, keys: &AlpacaCreds, path: &str, query: &[(&str, &str)]) -> Result<Value, String> {
    let response = client.get(format!("https://data.alpaca.markets{path}"))
        .header("APCA-API-KEY-ID", &keys.key_id).header("APCA-API-SECRET-KEY", &keys.secret)
        .query(query).send().await.map_err(|_| "Alpaca network error")?;
    let status = response.status();
    if !status.is_success() { return Err(format!("Alpaca HTTP {}", status.as_u16())); }
    let body = response.bytes().await.map_err(|_| "Alpaca response error")?;
    serde_json::from_slice(&body).map_err(|_| "Invalid Alpaca response".into())
}

pub async fn snapshot(client: &reqwest::Client, keys: &AlpacaCreds, feed: Feed, symbol: &str) -> Result<Value, String> {
    get(client, keys, &format!("/v2/stocks/{symbol}/snapshot"), &[("feed", feed.name())]).await
}

pub async fn snapshots(client: &reqwest::Client, keys: &AlpacaCreds, feed: Feed, symbols: &[String]) -> Result<Value, String> {
    get(client, keys, "/v2/stocks/snapshots", &[("feed", feed.name()), ("symbols", &symbols.join(","))]).await
}

fn number(v: &Value) -> Option<f64> { v.as_f64().filter(|n| n.is_finite()) }

pub fn trade(quote: &mut Quote, price: f64, t: i64, feed: Feed) {
    crate::feeds::live::trade(quote, price, t);
    quote.source = feed.source().into();
    quote.delay_secs = Some(0);
}

pub fn overlay(quote: &mut Quote, v: &Value, feed: Feed) -> Result<(), String> {
    let price = number(&v["latestTrade"]["p"]).filter(|p| *p > 0.0).ok_or("Missing Alpaca trade")?;
    let t = v["latestTrade"]["t"].as_str().and_then(parse_time).unwrap_or(quote.market_time);
    let day = |t: i64| (t + new_york_offset(t)).div_euclid(86400);
    let shown = day(if quote.session == Session::Regular { t } else { quote.market_time });
    if v["dailyBar"]["t"].as_str().and_then(parse_time).is_none_or(|bar| day(bar) == shown) {
        quote.open = number(&v["dailyBar"]["o"]).or(quote.open);
        quote.day_high = number(&v["dailyBar"]["h"]).or(quote.day_high);
        quote.day_low = number(&v["dailyBar"]["l"]).or(quote.day_low);
        quote.prev_close = number(&v["prevDailyBar"]["c"]).or(quote.prev_close);
    }
    quote.change = quote.prev_close.map(|p| quote.price - p);
    quote.change_pct = quote.prev_close.filter(|p| *p != 0.0).map(|p| (quote.price - p) / p * 100.0);
    quote.bid = number(&v["latestQuote"]["bp"]);
    quote.ask = number(&v["latestQuote"]["ap"]);
    quote.bid_size = number(&v["latestQuote"]["bs"]);
    quote.ask_size = number(&v["latestQuote"]["as"]);
    trade(quote, price, t, feed);
    Ok(())
}

fn leap(y: i64) -> bool { y % 4 == 0 && (y % 100 != 0 || y % 400 == 0) }
fn month_days(y: i64, m: i64) -> i64 { match m { 2 => if leap(y) { 29 } else { 28 }, 4 | 6 | 9 | 11 => 30, _ => 31 } }
fn days_before_year(y: i64) -> i64 { let y = y - 1; 365 * y + y / 4 - y / 100 + y / 400 }

pub fn parse_time(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() < 20 || !s.is_ascii() || b[4] != b'-' || b[7] != b'-' || b[10] != b'T' || b[13] != b':' || b[16] != b':' { return None; }
    let n = |a: usize, z: usize| -> Option<i64> {
        if !b[a..z].iter().all(u8::is_ascii_digit) { return None; }
        s[a..z].parse().ok()
    };
    let (y, m, d, h, min, sec) = (n(0,4)?, n(5,7)?, n(8,10)?, n(11,13)?, n(14,16)?, n(17,19)?);
    if y < 1 || !(1..=12).contains(&m) || !(1..=month_days(y,m)).contains(&d) || h > 23 || min > 59 || sec > 59 { return None; }
    let tail = &s[19..];
    let zone = if let Some(fraction) = tail.strip_prefix('.') {
        let len = fraction.bytes().take_while(u8::is_ascii_digit).count();
        if len == 0 { return None; }
        &fraction[len..]
    } else { tail };
    let offset = if zone == "Z" { 0 } else {
        let z = zone.as_bytes();
        if z.len() != 6 || !matches!(z[0], b'+' | b'-') || z[3] != b':' || ![z[1],z[2],z[4],z[5]].iter().all(u8::is_ascii_digit) { return None; }
        let h: i64 = zone[1..3].parse().ok()?;
        let m: i64 = zone[4..6].parse().ok()?;
        if h > 23 || m > 59 { return None; }
        (h*3600 + m*60) * if z[0] == b'+' { 1 } else { -1 }
    };
    let days = days_before_year(y) - days_before_year(1970) + (1..m).map(|m| month_days(y,m)).sum::<i64>() + d - 1;
    Some(days*86400 + h*3600 + min*60 + sec - offset)
}

pub fn format_time(t: i64) -> String {
    let mut days = t.div_euclid(86400);
    let mut y = 1970;
    while days < 0 { y -= 1; days += if leap(y) {366} else {365}; }
    while days >= if leap(y) {366} else {365} { days -= if leap(y) {366} else {365}; y += 1; }
    let mut m = 1;
    while days >= month_days(y,m) { days -= month_days(y,m); m += 1; }
    let seconds = t.rem_euclid(86400);
    format!("{y:04}-{m:02}-{:02}T{:02}:{:02}:{:02}Z", days+1, seconds/3600, seconds/60%60, seconds%60)
}

pub fn parse_bars(v: &Value) -> Result<Vec<Candle>, String> {
    v["bars"].as_array().ok_or_else(|| "Missing Alpaca bars".to_string())?.iter().map(|b| {
        let candle = || Some(Candle { t: parse_time(b["t"].as_str()?)?, o: number(&b["o"])?, h: number(&b["h"])?, l: number(&b["l"])?, c: number(&b["c"])?, v: number(&b["v"])? });
        candle().ok_or_else(|| "Invalid Alpaca bar".into())
    }).collect()
}

fn first_sunday(t: i64, month: i64) -> i64 {
    let y = 1970 + t.div_euclid(86400) * 400 / 146097;
    let day = days_before_year(y) - days_before_year(1970) + (1..month).map(|k| month_days(y, k)).sum::<i64>();
    day + (7 - (day + 4).rem_euclid(7)) % 7
}

pub fn new_york_offset(t: i64) -> i64 {
    let start = (first_sunday(t, 3) + 7) * 86400 + 7 * 3600;
    let end = first_sunday(t, 11) * 86400 + 6 * 3600;
    if (start..end).contains(&t) { -14400 } else { -18000 }
}

pub fn zone_offset(timezone: &str, t: i64) -> Option<i64> {
    let winter = match timezone {
        "America/New_York" | "America/Toronto" => return Some(new_york_offset(t)),
        "Europe/London" | "Europe/Dublin" | "Europe/Lisbon" => 0,
        "Europe/Athens" | "Europe/Helsinki" | "Europe/Bucharest" | "Europe/Sofia" | "Europe/Riga" | "Europe/Tallinn" | "Europe/Vilnius" | "Europe/Kiev" | "Europe/Kyiv" => 7200,
        "Europe/Istanbul" | "Europe/Moscow" | "Europe/Minsk" => return None,
        z if z.starts_with("Europe/") => 3600,
        _ => return None,
    };
    let summer = (first_sunday(t, 4) - 7) * 86400 + 3600..(first_sunday(t, 11) - 7) * 86400 + 3600;
    Some(winter + if summer.contains(&t) { 3600 } else { 0 })
}

pub fn regular_hour(t: i64) -> i64 {
    let hour = t - t.rem_euclid(3600);
    if regular_bar(hour, None) { hour } else { hour + 1800 }
}

pub fn regular_bar(t: i64, periods: Option<Periods>) -> bool {
    let offset = new_york_offset(t);
    if let Some(p) = periods {
        if (t + offset).div_euclid(86400) == (p.regular.start + offset).div_euclid(86400) {
            return t >= p.regular.start && t < p.regular.end;
        }
    }
    let seconds = (t + offset).rem_euclid(86400);
    (34200..57600).contains(&seconds)
}

pub fn next_page(v: &Value, page: usize) -> Option<&str> {
    if page >= 9 { return None; }
    v["next_page_token"].as_str().filter(|s| !s.is_empty())
}

fn timeframe(interval: &str) -> Result<&'static str, String> {
    Ok(match interval {
        "1m" => "1Min", "5m" => "5Min", "15m" => "15Min", "30m" => "30Min", "60m" => "1Hour", "1d" => "1Day", "1wk" => "1Week", "1mo" => "1Month", _ => return Err("Unknown interval".into()),
    })
}

async fn fetch_bars(client: &reqwest::Client, keys: &AlpacaCreds, feed: &str, symbol: &str, timeframe: &str, window: &[(&str, &str)], keep: impl Fn(i64) -> bool) -> Result<Vec<Candle>, String> {
    let mut token = String::new();
    let mut candles = Vec::new();
    for page in 0..10 {
        let mut query = vec![("timeframe", timeframe), ("adjustment", "split"), ("limit", "10000"), ("feed", feed)];
        query.extend_from_slice(window);
        if !token.is_empty() { query.push(("page_token", &token)); }
        let v = get(client, keys, &format!("/v2/stocks/{symbol}/bars"), &query).await?;
        candles.extend(parse_bars(&v)?.into_iter().filter(|b| keep(b.t)));
        match next_page(&v, page) { Some(next) if next != token => token = next.to_string(), _ => break }
    }
    candles.sort_by_key(|b| b.t);
    candles.dedup_by_key(|b| b.t);
    Ok(candles)
}

pub async fn bars(client: &reqwest::Client, keys: &AlpacaCreds, feed: Feed, chart: &Chart) -> Result<Vec<Candle>, String> {
    let start = format_time(chart.candles.first().ok_or("No Yahoo candles")?.t);
    let (prepost, periods, intraday) = (chart.extended, chart.meta.periods, chart.interval.ends_with('m'));
    let bars = fetch_bars(client, keys, feed.name(), &chart.meta.symbol, source_timeframe(&chart.interval, prepost)?, &[("start", start.as_str())], move |t| !intraday || prepost || regular_bar(t, periods)).await?;
    Ok(whole_hours(bars, &chart.interval, prepost))
}

fn source_timeframe(interval: &str, prepost: bool) -> Result<&'static str, String> {
    timeframe(if interval == "60m" && !prepost { "30m" } else { interval })
}

fn whole_hours(bars: Vec<Candle>, interval: &str, prepost: bool) -> Vec<Candle> {
    if interval == "60m" && !prepost { crate::bars::barimport::fold(&bars, regular_hour) } else { bars }
}

pub async fn older_bars(client: &reqwest::Client, keys: &AlpacaCreds, feed: Feed, symbol: &str, interval: &str, prepost: bool, (start, end): (i64, i64)) -> Result<Vec<Candle>, String> {
    if end <= start { return Err("bad date range".into()); }
    let (from, to) = (format_time(start), format_time(end - 1));
    let intraday = interval.ends_with('m');
    let bars = fetch_bars(client, keys, feed.name(), symbol, source_timeframe(interval, prepost)?, &[("start", from.as_str()), ("end", to.as_str())], move |t| !intraday || prepost || regular_bar(t, None)).await?;
    let mut candles = whole_hours(bars, interval, prepost);
    candles.retain(|c| c.t >= start && c.t < end);
    Ok(candles)
}

pub fn overnight_bar(t: i64) -> bool {
    !(14_400..72_000).contains(&(t + new_york_offset(t)).rem_euclid(86_400))
}

const BOATS_DELAY_SECS: i64 = 16 * 60;

pub async fn overnight_bars(client: &reqwest::Client, keys: &AlpacaCreds, symbol: &str, interval: &str, start: i64) -> Result<Vec<Candle>, String> {
    let end = crate::state::now_secs() - BOATS_DELAY_SECS;
    if end <= start { return Ok(Vec::new()); }
    let (from, to) = (format_time(start), format_time(end));
    fetch_bars(client, keys, "boats", symbol, timeframe(interval)?, &[("start", from.as_str()), ("end", to.as_str())], overnight_bar).await
}

pub fn merge_bars(candles: &mut Vec<Candle>, extra: Vec<Candle>) {
    candles.extend(extra);
    candles.sort_by_key(|b| b.t);
    candles.dedup_by_key(|b| b.t);
}

#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize)]
pub struct Trade {
    pub t: i64,
    pub p: f64,
    pub s: f64,
    pub i: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub buy: Option<bool>,
}

pub fn parse_time_ms(s: &str) -> Option<i64> {
    let secs = parse_time(s)?;
    let fraction = s[19..].strip_prefix('.').unwrap_or("");
    let digits = &fraction[..fraction.bytes().take_while(u8::is_ascii_digit).count().min(3)];
    Some(secs * 1000 + format!("{digits:0<3}").parse::<i64>().ok()?)
}

pub fn parse_trades(v: &Value) -> Result<Vec<Trade>, String> {
    let Some(trades) = v["trades"].as_array() else {
        return if v["trades"].is_null() { Ok(Vec::new()) } else { Err("Missing Alpaca trades".into()) };
    };
    trades.iter().map(|x| {
        let trade = || Some(Trade { t: parse_time_ms(x["t"].as_str()?)?, p: number(&x["p"]).filter(|p| *p > 0.0)?, s: number(&x["s"]).filter(|n| *n >= 0.0)?, i: x["i"].as_u64().unwrap_or(0), buy: None });
        trade().ok_or_else(|| "Invalid Alpaca trade".into())
    }).collect()
}

#[tauri::command]
pub async fn get_trades(shared: tauri::State<'_, Arc<Shared>>, symbol: String, start: i64, end: i64) -> Result<Vec<Trade>, String> {
    let symbol = symbol.trim().to_uppercase();
    if !crate::feeds::provider::eligible(&symbol) { return Err("Alpaca has no trades for this symbol".into()); }
    if start <= 0 || end <= start { return Err("bad date range".into()); }
    let keys = load_keys(&crate::ai::env_path()).ok_or("Needs Alpaca keys (Settings)")?;
    let feed = Feed::parse(&lock(&shared.settings).alpaca_feed).unwrap_or(Feed::Iex);
    let (from, to) = (format_time(start), format_time(end));
    let mut token = String::new();
    let mut trades = Vec::new();
    for page in 0..5 {
        let mut query = vec![("start", from.as_str()), ("end", to.as_str()), ("limit", "10000"), ("sort", "desc"), ("feed", feed.name())];
        if !token.is_empty() { query.push(("page_token", &token)); }
        let v = get(&shared.http, &keys, &format!("/v2/stocks/{symbol}/trades"), &query).await?;
        trades.extend(parse_trades(&v)?);
        match next_page(&v, page) { Some(next) if next != token => token = next.to_string(), _ => break }
    }
    Ok(trades)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn regular_hours_keep_the_first_half_hour() {
        let bar = |time: &str, v: f64| Candle { t: parse_time(time).unwrap(), o: 1.0, h: 1.0, l: 1.0, c: 1.0, v };
        let half = vec![bar("2026-01-05T14:30:00Z", 1.0), bar("2026-01-05T15:30:00Z", 2.0), bar("2026-01-05T16:00:00Z", 3.0), bar("2026-01-05T16:30:00Z", 4.0)];
        let hours = whole_hours(half.clone(), "60m", false);
        assert_eq!(hours.iter().map(|b| (format_time(b.t), b.v)).collect::<Vec<_>>(), [("2026-01-05T14:30:00Z".into(), 1.0), ("2026-01-05T15:00:00Z".into(), 2.0), ("2026-01-05T16:00:00Z".into(), 7.0)]);
        assert_eq!(whole_hours(half.clone(), "60m", true), half);
        assert_eq!((source_timeframe("60m", false).unwrap(), source_timeframe("60m", true).unwrap(), source_timeframe("5m", false).unwrap()), ("30Min", "1Hour", "5Min"));
    }

    #[test]
    fn europe_changes_its_clocks_at_one_utc() {
        let at = |zone: &str, time: &str| zone_offset(zone, parse_time(time).unwrap());
        assert_eq!(at("Europe/London", "2026-03-29T00:59:59Z"), Some(0));
        assert_eq!(at("Europe/London", "2026-03-29T01:00:00Z"), Some(3600));
        assert_eq!(at("Europe/Berlin", "2026-10-25T00:59:59Z"), Some(7200));
        assert_eq!(at("Europe/Berlin", "2026-10-25T01:00:00Z"), Some(3600));
        assert_eq!(at("America/New_York", "2026-07-01T00:00:00Z"), Some(-14400));
        assert_eq!(at("Asia/Tokyo", "2026-07-01T00:00:00Z"), None);
    }
    fn chart() -> Chart { crate::feeds::quote::parse_chart(include_bytes!("../../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap() }
    const SNAPSHOT: &str = r#"{"latestTrade":{"p":340,"t":"2026-01-02T21:30:00.123456789Z"},"dailyBar":{"o":330,"h":345,"l":325,"c":339,"v":10},"prevDailyBar":{"c":320}}"#;

    #[test]
    fn snapshot_sessions_and_volume() {
        let c = chart();
        let periods = c.meta.periods.unwrap();
        for (now, extended) in [(periods.regular.start, false), (periods.post.start, true), (periods.pre.start, true)] {
            let mut q = crate::feeds::quote::quote_from(&c, now);
            let original_price = q.price;
            let original_volume = q.volume;
            overlay(&mut q, &serde_json::from_str(SNAPSHOT).unwrap(), Feed::Iex).unwrap();
            assert_eq!(q.volume, original_volume);
            assert_eq!(q.open, Some(330.0));
            assert_eq!(q.day_high, Some(345.0));
            assert_eq!(q.day_low, Some(325.0));
            assert_eq!(q.prev_close, Some(320.0));
            assert_eq!(q.source, "alpaca-iex");
            assert_eq!(q.delay_secs, Some(0));
            if extended {
                assert_eq!(q.price, original_price);
                let ext = q.extended.unwrap();
                assert_eq!(ext.price, 340.0);
                assert_eq!(ext.change, 340.0-original_price);
            } else {
                assert_eq!(q.price, 340.0);
                assert_eq!(q.change, Some(20.0));
                assert_eq!(q.change_pct, Some(6.25));
            }
        }
    }

    #[test]
    fn a_daily_bar_from_another_day_does_not_change_the_previous_close() {
        let c = chart();
        let regular = c.meta.periods.unwrap().regular;
        let snapshot = |trade: i64, bar: i64| serde_json::json!({"latestTrade":{"p":340,"t":format_time(trade)},"dailyBar":{"t":format_time(bar),"o":330,"h":345,"l":325,"c":339},"prevDailyBar":{"c":320}});
        let (today, tomorrow) = (regular.start - 34200, regular.start - 34200 + 86400);
        for (session, trade, bar, prev) in [
            (Session::Pre, tomorrow + 8 * 3600, today, Some(320.0)),
            (Session::Pre, tomorrow + 8 * 3600, tomorrow, c.meta.prev_close),
            (Session::Regular, tomorrow + 34300, tomorrow, Some(320.0)),
            (Session::Regular, regular.start + 60, today - 86400, c.meta.prev_close),
        ] {
            let mut q = Quote { session, ..crate::feeds::quote::quote_from(&c, regular.start) };
            let open = q.open;
            overlay(&mut q, &snapshot(trade, bar), Feed::Iex).unwrap();
            assert_eq!(q.prev_close, prev);
            assert_eq!(q.open, if prev == Some(320.0) { Some(330.0) } else { open });
            assert_eq!(q.change, prev.map(|p| q.price - p));
        }
    }

    #[test]
    fn stream_trade_session_transition() {
        let c = chart();
        let p = c.meta.periods.unwrap();
        let mut q = crate::feeds::quote::quote_from(&c, p.pre.start);
        trade(&mut q, 340.0, p.pre.start, Feed::Sip);
        assert!(q.extended.is_some());
        q.session = Session::Regular;
        trade(&mut q, 341.0, p.regular.start, Feed::Sip);
        assert_eq!(q.price, 341.0);
        assert!(q.extended.is_none());
        assert_eq!(q.source, "alpaca-sip");
        q.session = Session::Post;
        trade(&mut q, 342.0, p.post.start, Feed::Sip);
        assert_eq!(q.price, 341.0);
        assert_eq!(q.extended.unwrap().change, 1.0);
    }

    #[test]
    fn overnight_quote_keeps_the_official_close() {
        let c = chart();
        let mut q = crate::feeds::quote::quote_from(&c, c.meta.periods.unwrap().pre.start - 3600);
        assert_eq!((q.session, q.extended.is_none()), (Session::Closed, true));
        let close = q.price;
        let late = q.market_time + 7200;
        trade(&mut q, close + 5.0, late, Feed::Iex);
        assert_eq!(q.price, close);
        assert_eq!(q.extended.unwrap().price, close + 5.0);
    }

    #[test]
    fn failed_overlay_preserves_yahoo_source_and_values() {
        let c = chart();
        let mut q = crate::feeds::quote::quote_from(&c, c.meta.market_time);
        let original = q.clone();
        assert!(overlay(&mut q, &serde_json::json!({"latestTrade":null,"dailyBar":{"o":1}}), Feed::Sip).is_err());
        assert_eq!(q, original);
        assert_eq!(q.source, "yahoo");
        assert_eq!(c.source, "yahoo");
    }

    #[test]
    fn timestamps() {
        for (text, t) in [("1970-01-01T00:00:00Z",0), ("1969-12-31T23:59:59Z",-1), ("2000-02-29T12:34:56Z",951827696), ("2026-01-02T15:00:00Z",1767366000)] {
            assert_eq!(parse_time(text), Some(t));
            assert_eq!(format_time(t), text);
        }
        assert_eq!(parse_time("1970-01-01T00:00:00.123456789Z"), Some(0));
        assert_eq!(parse_time("1970-01-01T01:30:00+01:30"), Some(0));
        for text in ["", "garbage", "1970-01-01T00:00:00Zgarbage", "1970-01-01T00:00:00.Z", "2025-02-29T00:00:00Z", "1900-02-29T00:00:00Z", "2026-00-01T00:00:00Z", "2026-01-00T00:00:00Z", "2026-01-01T24:00:00Z", "2026-01-01T00:60:00Z", "2026-01-01T00:00:60Z", "2026-01-01T00:00:00+24:00", "2026-01-01T00:00:00", "??????????"] { assert!(parse_time(text).is_none(), "{text}"); }
    }

    #[test]
    fn bars_and_page_limit() {
        let v: Value = serde_json::from_str(r#"{"bars":[{"t":"2026-01-02T15:00:00Z","o":1,"h":3,"l":1,"c":2,"v":42}],"next_page_token":"next"}"#).unwrap();
        let parsed = parse_bars(&v).unwrap();
        assert_eq!(parsed, vec![Candle { t: parse_time("2026-01-02T15:00:00Z").unwrap(), o:1.0,h:3.0,l:1.0,c:2.0,v:42.0 }]);
        assert_eq!(next_page(&v,0), Some("next"));
        assert_eq!(next_page(&v,8), Some("next"));
        assert_eq!(next_page(&v,9), None);
        assert_eq!(next_page(&serde_json::json!({"next_page_token": null}),0), None);
        assert_eq!(next_page(&serde_json::json!({"next_page_token": ""}),0), None);
        assert!(parse_bars(&serde_json::json!({"bars":[]})).unwrap().is_empty());
        assert!(parse_bars(&serde_json::json!({"bars":[{"t":"bad"}]})).is_err());
    }

    #[test]
    fn session_filter() {
        let c = chart();
        let p = c.meta.periods.unwrap();
        assert!(!regular_bar(p.regular.start-1, c.meta.periods));
        assert!(regular_bar(p.regular.start, c.meta.periods));
        assert!(regular_bar(p.regular.end-1, c.meta.periods));
        assert!(!regular_bar(p.regular.end, c.meta.periods));
        for (time, keep) in [("2020-01-02T14:29:59Z",false),("2020-01-02T14:30:00Z",true),("2020-01-02T20:59:59Z",true),("2020-01-02T21:00:00Z",false),
            ("2026-07-01T13:29:59Z",false),("2026-07-01T13:30:00Z",true),("2026-07-01T19:59:59Z",true),("2026-07-01T20:00:00Z",false)] {
            assert_eq!(regular_bar(parse_time(time).unwrap(), c.meta.periods),keep, "{time}");
            assert_eq!(regular_bar(parse_time(time).unwrap(), None),keep, "{time}");
        }
        let mut early = p;
        early.regular.end = p.regular.start + 3600;
        assert!(!regular_bar(p.regular.start+3600,Some(early)));
    }

    #[test]
    fn overnight_window_and_merge() {
        for (time, keep) in [("2026-01-06T00:59:00Z",false),("2026-01-06T01:00:00Z",true),("2026-01-06T05:00:00Z",true),("2026-01-06T08:59:00Z",true),("2026-01-06T09:00:00Z",false),("2026-01-06T15:00:00Z",false),
            ("2026-07-07T23:59:00Z",false),("2026-07-08T00:00:00Z",true),("2026-07-08T07:59:00Z",true),("2026-07-08T08:00:00Z",false)] {
            assert_eq!(overnight_bar(parse_time(time).unwrap()), keep, "{time}");
        }
        let bar = |t: i64, c: f64| Candle { t, o: c, h: c, l: c, c, v: 1.0 };
        let mut candles = vec![bar(100, 1.0), bar(300, 3.0)];
        merge_bars(&mut candles, vec![bar(400, 4.0), bar(300, 9.0), bar(50, 0.5), bar(200, 2.0)]);
        assert_eq!(candles, vec![bar(50, 0.5), bar(100, 1.0), bar(200, 2.0), bar(300, 3.0), bar(400, 4.0)]);
    }

    #[test]
    fn trades_and_quote_fields() {
        let v: Value = serde_json::from_str(r#"{"trades":[{"t":"2026-01-02T15:00:00.123456789Z","p":101.5,"s":200,"i":52983525029461,"x":"V"},{"t":"2026-01-02T15:00:01Z","p":101.4,"s":0,"i":7}],"next_page_token":null}"#).unwrap();
        let start = parse_time("2026-01-02T15:00:00Z").unwrap() * 1000;
        assert_eq!(parse_trades(&v).unwrap(), vec![Trade { t: start + 123, p: 101.5, s: 200.0, i: 52983525029461, buy: None }, Trade { t: start + 1000, p: 101.4, s: 0.0, i: 7, buy: None }]);
        assert!(parse_trades(&serde_json::json!({"trades": null})).unwrap().is_empty());
        assert!(parse_trades(&serde_json::json!({"trades": 3})).is_err());
        assert!(parse_trades(&serde_json::json!({"trades": [{"t":"2026-01-02T15:00:00Z","p":0,"s":1}]})).is_err());
        assert_eq!(parse_time_ms("2026-01-02T15:00:00.5Z"), Some(start + 500));
        assert_eq!(parse_time_ms("2026-01-02T15:00:00.04Z"), Some(start + 40));
        assert_eq!(parse_time_ms("bad"), None);
        let c = chart();
        let mut q = crate::feeds::quote::quote_from(&c, c.meta.market_time);
        overlay(&mut q, &serde_json::from_str(r#"{"latestTrade":{"p":340,"t":"2026-01-02T21:30:00Z"},"latestQuote":{"bp":339.9,"ap":340.1,"bs":3,"as":5}}"#).unwrap(), Feed::Iex).unwrap();
        assert_eq!((q.bid, q.ask, q.bid_size, q.ask_size), (Some(339.9), Some(340.1), Some(3.0), Some(5.0)));
    }

    #[test]
    fn new_york_daylight_saving() {
        for (time, offset) in [("2026-03-08T06:59:59Z",-18000),("2026-03-08T07:00:00Z",-14400),("2026-11-01T05:59:59Z",-14400),("2026-11-01T06:00:00Z",-18000),
            ("2024-03-10T07:00:00Z",-14400),("2024-11-03T06:00:00Z",-18000),("2025-12-31T23:59:59Z",-18000),("2026-01-01T00:00:00Z",-18000),("2016-06-15T12:00:00Z",-14400)] {
            assert_eq!(new_york_offset(parse_time(time).unwrap()), offset, "{time}");
        }
    }

    #[test]
    fn keys_validation_and_env_preservation() {
        for value in ["", "a b", "a\nb", "a\rb", "a=b", "é", &"x".repeat(129)] { assert!(validate_key(value).is_err()); }
        for value in ["a", "TESTONLY", &"x".repeat(128)] { assert!(validate_key(value).is_ok()); }
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(".env.local");
        let ai = crate::ai::AiConfig { provider: "openai_compatible".into(), api_key: "test only AI secret".into(), model: "test".into(), ..Default::default() };
        crate::ai::save_config(&path,&ai).unwrap();
        let keys = AlpacaCreds { key_id: "TESTONLY".into(), secret: "TESTONLYSECRET".into() };
        save_keys(&path,Some(&keys)).unwrap();
        assert_eq!(crate::ai::load_config(&path),ai);
        crate::ai::save_config(&path,&ai).unwrap();
        assert!(load_keys(&path).is_some_and(|k| k == keys));
        save_keys(&path,None).unwrap();
        assert!(load_keys(&path).is_none());
        assert_eq!(crate::ai::load_config(&path),ai);
    }
}
