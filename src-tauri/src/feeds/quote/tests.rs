use std::sync::atomic::Ordering;

use crate::state::now_secs;
use super::http::{get_with, COOLDOWN_SECS};
use super::intervals::custom_bases;
use super::yahoo::{chart_url, merge_live_bar, CHART_URL};
use super::*;

fn serve(status: &'static str, body: &'static str) -> (String, std::sync::Arc<std::sync::atomic::AtomicUsize>) {
    serve_with(move |_| (status.into(), body.into()))
}

pub(crate) fn serve_with(answer: impl Fn(&str) -> (String, String) + Send + 'static) -> (String, std::sync::Arc<std::sync::atomic::AtomicUsize>) {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/x", listener.local_addr().unwrap());
    let hits = std::sync::Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let count = hits.clone();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            count.fetch_add(1, Ordering::SeqCst);
            let mut request = [0; 2048];
            let read = stream.read(&mut request).unwrap_or(0);
            let (status, body) = answer(&String::from_utf8_lossy(&request[..read]));
            let _ = write!(stream, "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        }
    });
    (url, hits)
}

#[test]
fn rate_limit_stops_further_requests() {
    let (url, hits) = serve("429 Too Many Requests", "Too Many Requests");
    let (cooldown, http) = (Cooldown::new(), client());
    for _ in 0..5 {
        assert_eq!(tauri::async_runtime::block_on(get_with(&cooldown, &http, &url, &[])).unwrap_err(), RATE_LIMITED);
    }
    assert_eq!(hits.load(Ordering::SeqCst), 1);
    cooldown.0.store(now_secs() - COOLDOWN_SECS, Ordering::Relaxed);
    assert!(cooldown.check().is_ok());
}

#[test]
fn unreadable_answers_and_lost_connections_read_as_plain_text() {
    let http = client();
    for body in ["", "<html>consent</html>", "Not Found"] {
        let (url, _) = serve("200 OK", body);
        let e = tauri::async_runtime::block_on(get_with(&Cooldown::new(), &http, &url, &[])).unwrap_err();
        assert_eq!(e, "Yahoo sent an unreadable answer, try again later");
    }
    let e = tauri::async_runtime::block_on(get_with(&Cooldown::new(), &http, "http://127.0.0.1:1/x", &[("crumb", "secret")])).unwrap_err();
    assert_eq!(e, "could not connect, check your network");
}

#[test]
fn the_live_day_joins_its_week_and_month() {
    let bar = |t: i64, h: f64, l: f64, c: f64, v: f64| Candle { t, o: 1.0, h, l, c, v };
    let (week, live) = (bar(1_797_829_200, 345.83, 336.0, 345.67, 109.0), bar(1_798_135_201, 345.83, 342.6, 345.67, 13.0));
    let mut done = vec![bar(1_797_224_400, 340.0, 323.0, 337.0, 350.0), week, live];
    merge_live_bar(&mut done, "1wk", -18_000, None);
    assert_eq!(done[1..], [week]);
    let mut open = vec![bar(1_797_811_200, 50.0, 44.0, 49.0, 150.0), bar(1_798_380_134, 51.0, 48.0, 49.5, 12.0)];
    merge_live_bar(&mut open, "1wk", 0, None);
    assert_eq!(open, [bar(1_797_811_200, 51.0, 44.0, 49.5, 162.0)]);
    let mut month = vec![bar(1_793_505_600, 2.0, 1.0, 2.0, 1.0), bar(1_795_000_000, 3.0, 1.0, 2.5, 1.0)];
    merge_live_bar(&mut month, "1mo", -18_000, None);
    assert_eq!((month.len(), month[0].c), (1, 2.5));
    let mut next = vec![week, bar(1_798_434_000, 1.0, 1.0, 1.0, 1.0)];
    merge_live_bar(&mut next, "1wk", -18_000, None);
    assert_eq!(next.len(), 2);
    let mut daily = vec![week, live];
    merge_live_bar(&mut daily, "1d", -18_000, None);
    assert_eq!(daily.len(), 2);
}

#[test]
fn the_last_trade_is_not_an_extra_intraday_bar() {
    let bar = |t: i64, c: f64, v: f64| Candle { t, o: c, h: c, l: c, c, v };
    let open = 1_798_727_400;
    let close = open + 6 * 3600 + 1800;
    let after = |list: &[Candle], interval: &str| { let mut list = list.to_vec(); merge_live_bar(&mut list, interval, -18_000, Some(close)); list };
    let five = after(&[bar(open, 10.0, 5.0), bar(open + 300, 11.0, 5.0), bar(open + 427, 12.0, 0.0)], "5m");
    assert_eq!((five.len(), five[1].c, five[1].h, five[1].l, five[1].v), (2, 12.0, 12.0, 11.0, 5.0));
    let next = after(&[bar(open, 10.0, 5.0), bar(open + 310, 12.0, 0.0)], "5m");
    assert_eq!(next.iter().map(|b| b.t).collect::<Vec<_>>(), [open, open + 300]);
    assert_eq!(after(&[bar(close - 300, 10.0, 5.0), bar(close, 12.0, 0.0)], "5m").len(), 1);
    assert_eq!(after(&[bar(close - 1800, 10.0, 5.0), bar(close, 12.0, 0.0)], "60m").len(), 1);
    assert_eq!(after(&[bar(open - 1800, 10.0, 5.0), bar(open, 12.0, 5.0)], "60m").len(), 2);
    assert_eq!(after(&[bar(open, 10.0, 5.0), bar(open + 300, 10.0, 0.0)], "5m").len(), 2);
}

#[test]
fn the_last_session_keeps_its_own_clock() {
    let bar = |t| Candle { t, o: 1.0, h: 1.0, l: 1.0, c: 1.0, v: 1.0 };
    let at = |s: &str| crate::feeds::alpaca::parse_time(s).unwrap();
    let session = |day: &str, pre: &str, open: &str, close: &str, post: &str| {
        let t = |clock: &str| at(&format!("{day}T{clock}:00Z"));
        Periods { pre: Period { start: t(pre), end: t(open) }, regular: Period { start: t(open), end: t(close) }, post: Period { start: t(close), end: t(post) } }
    };
    for (monday, friday, first, last) in [
        (session("2026-03-09", "08:00", "13:30", "20:00", "23:59"), session("2026-03-06", "09:00", "14:30", "21:00", "23:59"), "2026-03-06T09:00:00Z", "2026-03-06T23:55:00Z"),
        (session("2026-11-02", "09:00", "14:30", "21:00", "23:59"), session("2026-10-30", "08:00", "13:30", "20:00", "23:59"), "2026-10-30T08:00:00Z", "2026-10-30T23:55:00Z"),
    ] {
        let mut c = day();
        c.candles.clear();
        c.meta.timezone = "America/New_York".into();
        c.meta.periods = Some(monday);
        fill_last_session(&mut c, vec![bar(at(first) - 86_400), bar(at(first)), bar(at(last))]);
        assert_eq!(c.candles.len(), 2);
        assert_eq!(c.meta.periods.unwrap().regular, friday.regular);
        assert_eq!(c.meta.periods.unwrap().pre, friday.pre);
    }
}

#[test]
fn symbols_stay_inside_the_chart_path() {
    assert_eq!(chart_url(" btc/usd"), format!("{CHART_URL}/BTC%2FUSD"));
    assert_eq!(chart_url("AAPL?x#y"), format!("{CHART_URL}/AAPL%3FX%23Y"));
    assert_eq!(chart_url("EURUSD=X"), format!("{CHART_URL}/EURUSD=X"));
}

const DAY: &[u8] = include_bytes!("../../../../fixtures/chart-1d-post.json");
const MONTH: &[u8] = include_bytes!("../../../../fixtures/chart-1mo.json");
const MISSING: &[u8] = include_bytes!("../../../../fixtures/chart-notfound.json");

fn day() -> Chart {
    parse_chart(DAY, "1d", "5m").unwrap()
}

#[test]
fn parses_meta_and_candles() {
    let c = day();
    assert_eq!(c.meta.symbol, "AAPL");
    assert_eq!(c.meta.name, "Apple Inc.");
    assert_eq!(c.meta.currency, "USD");
    assert_eq!(c.meta.prev_close, Some(329.4));
    assert!(c.meta.periods.is_some());
    assert!(!c.candles.is_empty());
    assert!(c.candles.windows(2).all(|w| w[0].t < w[1].t));
    assert!(c.candles.iter().all(|k| k.h >= k.l));
}

#[test]
fn parses_dividends_and_splits() {
    let c = parse_chart(include_bytes!("../../../../fixtures/chart-5y-events.json"), "5y", "1wk").unwrap();
    assert_eq!(c.dividends.len(), 20);
    assert!(c.dividends.windows(2).all(|w| w[0].t < w[1].t));
    assert_eq!(c.dividends[0], Dividend { t: 1636119000, amount: 0.22 });
    assert!(c.splits.is_empty());
    let body = br#"{"chart":{"result":[{"meta":{"regularMarketPrice":1},"events":{"splits":{
        "1598880600":{"date":1598880600,"numerator":4,"denominator":1,"splitRatio":"4:1"}}}}]}}"#;
    let c = parse_chart(body, "max", "1mo").unwrap();
    assert_eq!(c.splits, [Split { t: 1598880600, ratio: "4:1".into() }]);
    assert!(day().dividends.is_empty());
}

#[test]
fn parses_daily_range() {
    let c = parse_chart(MONTH, "1mo", "1d").unwrap();
    assert!(c.candles.len() >= 15);
}

#[test]
fn carries_bar_time_and_delay() {
    let c = day();
    assert_eq!(c.last_bar_time, c.candles.last().map(|k| k.t));
    assert_eq!(c.delay_secs, Some(0));
    let p = c.meta.periods.unwrap();
    let q = quote_from(&c, p.regular.start + 600);
    assert_eq!(q.market_time, c.meta.market_time);
    assert_eq!(q.delay_secs, Some(0));
    let body = br#"{"chart":{"result":[{"meta":{"regularMarketPrice":1,"symbol":"X"}}]}}"#;
    let empty = parse_chart(body, "1d", "5m").unwrap();
    assert_eq!(empty.last_bar_time, None);
    assert_eq!(empty.meta.market_time, 0);
}

#[test]
fn yahoo_delay_only_when_published() {
    assert_eq!(yahoo_delay("AAPL", "NasdaqGS"), Some(0));
    assert_eq!(yahoo_delay("VOD.L", "LSE"), Some(1200));
    assert_eq!(yahoo_delay("SAP.DE", "XETRA"), Some(900));
    assert_eq!(yahoo_delay("SHOP.TO", "Toronto"), Some(0));
    assert_eq!(yahoo_delay("IBM", "NYSE"), None);
    assert_eq!(yahoo_delay("ES=F", "CME"), Some(600));
    assert_eq!(yahoo_delay("CL=F", "NY Mercantile"), Some(1800));
    assert_eq!(yahoo_delay("ZZ=F", "Other"), None);
    assert_eq!(yahoo_delay("ZZZ.QQ", "Unknown"), None);
    assert_eq!(yahoo_delay("^IXIC", "Nasdaq GIDS"), None);
    assert_eq!(yahoo_delay("EURUSD=X", "CCY"), Some(0));
}

#[test]
fn parses_a_date_range() {
    let body: &[u8] = include_bytes!("../../../../fixtures/chart-period-1d.json");
    let c = parse_period(body, "1d", 1735689600, 1743465600).unwrap();
    assert_eq!(c.range, PERIOD_RANGE);
    assert_eq!(c.interval, "1d");
    assert!(!c.extended);
    assert_eq!(c.meta.symbol, "AAPL");
    assert_eq!(c.candles.len(), 60);
    assert_eq!(c.candles[0].t, 1735828200);
    assert_eq!(c.last_bar_time, Some(1743427800));
    assert!(c.candles.windows(2).all(|w| w[0].t < w[1].t));
    assert_eq!(c.dividends, [Dividend { t: 1739197800, amount: 0.25 }]);
    let trimmed = parse_period(body, "1d", 1736000000, 1739197800).unwrap();
    assert!(trimmed.candles.iter().all(|k| k.t >= 1736000000 && k.t < 1739197800));
    assert!(trimmed.candles.len() < 60 && !trimmed.candles.is_empty());
    assert!(trimmed.dividends.is_empty());
    assert_eq!(trimmed.last_bar_time, trimmed.candles.last().map(|k| k.t));
    let json = serde_json::to_value(&c).unwrap();
    assert_eq!(json["range"], "period");
    assert!(json["candles"][0]["o"].is_f64());
}

#[test]
fn date_range_query() {
    let q = period_query("1d", 100, 200).unwrap();
    assert_eq!(q[0], ("period1", "100".to_string()));
    assert_eq!(q[1], ("period2", "200".to_string()));
    assert_eq!(q[2], ("interval", "1d".to_string()));
    assert_eq!(q[3], ("includePrePost", "false".to_string()));
    for i in PERIOD_INTERVALS { assert!(period_query(i, 1, 2).is_ok()); }
    assert!(period_query("5m", 100, 200).is_err());
    assert!(period_query("1d", 200, 200).is_err());
    assert_eq!(period_query("1mo", -2_208_988_800, 200).unwrap()[0].1, "-2208988800");
    assert!(resolve_interval(PERIOD_RANGE, "1d", false).is_none());
}

#[test]
fn unknown_symbol_is_an_error() {
    let e = parse_chart(MISSING, "1d", "5m").unwrap_err();
    assert!(e.contains("No data found"), "{e}");
}

#[test]
fn futures_without_extended_periods_are_regular_then_closed() {
    let body = br#"{"chart":{"result":[{"meta":{"regularMarketPrice":5000,"symbol":"ES=F","currentTradingPeriod":{
        "regular":{"start":1000,"end":83800}}}}]}}"#;
    let c = parse_chart(body, "1d", "5m").unwrap();
    let p = c.meta.periods.unwrap();
    assert_eq!(session_at(Some(&p), 5000), Session::Regular);
    assert_eq!(session_at(Some(&p), 83800), Session::Closed);
    assert_eq!(session_at(Some(&p), 999), Session::Closed);
    let q = quote_from(&c, 90000);
    assert_eq!(q.session, Session::Closed);
    assert!(q.extended.is_none());
}

#[test]
fn a_day_without_bars_yet_shows_the_last_session() {
    let bar = |t| Candle { t, o: 1.0, h: 1.0, l: 1.0, c: 1.0, v: 1.0 };
    let sunday = 1_798_347_600;
    let thursday = sunday - 3 * 86_400;
    let whole = |start| Period { start, end: start + 86_340 };
    let mut c = day();
    c.candles.clear();
    assert!(needs_last_session(&c));
    c.meta.periods = Some(Periods { pre: Period { start: sunday, end: sunday }, regular: whole(sunday), post: Period { start: sunday + 86_340, end: sunday + 86_340 } });
    let empty = c.clone();
    fill_last_session(&mut c, vec![]);
    assert_eq!(c, empty);
    fill_last_session(&mut c, vec![bar(thursday - 300), bar(thursday), bar(thursday + 47_640)]);
    assert_eq!(c.candles.iter().map(|b| b.t).collect::<Vec<_>>(), [thursday, thursday + 47_640]);
    assert_eq!(c.meta.periods.unwrap().regular, whole(thursday));
    assert_eq!(c.last_bar_time, Some(thursday + 47_640));
    assert!(!needs_last_session(&c));
}

#[test]
fn sessions() {
    let c = day();
    let p = c.meta.periods.unwrap();
    assert_eq!(session_at(Some(&p), p.pre.start), Session::Pre);
    assert_eq!(session_at(Some(&p), p.regular.start + 60), Session::Regular);
    assert_eq!(session_at(Some(&p), p.post.start), Session::Post);
    assert_eq!(session_at(Some(&p), p.post.end + 1), Session::Closed);
    assert_eq!(session_at(None, 0), Session::Closed);
}

#[test]
fn regular_hours_have_no_extended_price() {
    let c = day();
    let p = c.meta.periods.unwrap();
    let q = quote_from(&c, p.regular.start + 600);
    assert_eq!(q.session, Session::Regular);
    assert!(q.extended.is_none());
    let change = q.change.unwrap();
    assert!((change - (333.02 - 329.4)).abs() < 1e-9);
    assert!(q.open.is_some());
}

#[test]
fn after_hours_uses_last_post_candle() {
    let c = day();
    let p = c.meta.periods.unwrap();
    let last_post = c.candles.iter().rev().find(|k| p.post.contains(k.t)).unwrap();
    for now in [p.post.end - 1, p.post.end + 3600] {
        let q = quote_from(&c, now);
        let ext = q.extended.expect("after-hours price");
        assert_eq!(ext.label, "After hours");
        assert_eq!(ext.price, last_post.c);
        assert!((ext.change - (last_post.c - 333.02)).abs() < 1e-9);
    }
}

#[test]
fn pre_market_uses_last_pre_candle() {
    let c = day();
    let p = c.meta.periods.unwrap();
    let q = quote_from(&c, p.pre.end - 1);
    let ext = q.extended.expect("pre-market price");
    assert_eq!(ext.label, "Pre-market");
    assert!(p.pre.contains(ext.t));
}

#[test]
fn intervals() {
    for r in RANGES {
        assert!(interval_for(r).is_some(), "{r}");
    }
    assert_eq!(interval_for("1d"), Some(("5m", true)));
    assert!(interval_for("2h").is_none());
}

#[test]
fn supported_intervals() {
    for range in ["1d", "5d"] {
        assert_eq!(intervals_for(range), ["1m", "5m", "15m", "30m", "60m"]);
    }
    assert_eq!(intervals_for("1mo"), ["5m", "15m", "30m", "60m", "1d"]);
    for range in ["6mo", "ytd", "1y"] {
        assert_eq!(intervals_for(range), ["60m", "1d", "1wk"]);
    }
    for range in ["5y", "max"] {
        assert_eq!(intervals_for(range), ["1d", "1wk", "1mo"]);
    }
    assert!(intervals_for("2h").is_empty());
}

#[test]
fn custom_intervals_need_a_base_the_range_serves() {
    for range in RANGES {
        for &interval in intervals_for(range) {
            assert!(interval_supported(range, interval), "{range} {interval}");
        }
        assert!(!interval_supported(range, "auto"));
    }
    for (range, interval) in [("1d", "2m"), ("5d", "7m"), ("1d", "45m"), ("1mo", "45m"), ("1mo", "10m"), ("1d", "90m"), ("1d", "4h"), ("1mo", "2h"), ("1y", "4h"), ("6mo", "24h"),
        ("1d", "1440m"), ("ytd", "2d"), ("1y", "3d"), ("max", "30d"), ("1y", "2wk"), ("5y", "8wk"), ("max", "12mo"), ("5y", "3mo")] {
        assert!(interval_supported(range, interval), "{range} {interval}");
    }
    for (range, interval) in [("1mo", "2m"), ("1y", "45m"), ("5y", "4h"), ("1mo", "2d"), ("6mo", "2d"), ("5d", "2d"), ("5d", "2wk"), ("1y", "2mo"), ("1d", "0m"), ("1d", "07m"),
        ("1d", "1441m"), ("1d", "25h"), ("1y", "31d"), ("1y", "9wk"), ("max", "13mo"), ("1d", "2x"), ("1d", "m"), ("1d", ""), ("1d", "99999999999m"), ("1y", "1d5")] {
        assert!(!interval_supported(range, interval), "{range} {interval}");
    }
    assert_eq!(custom_bases("4h"), ["30m", "60m"]);
    assert_eq!(custom_bases("45m"), ["15m", "5m", "1m"]);
    assert_eq!(custom_bases("7m"), ["1m"]);
    for interval in ["1s", "2s", "45s", "59s", "10t", "1000t"] {
        assert!(interval_supported("1d", interval) && interval_supported("5d", interval), "{interval}");
        assert!(!interval_supported("1mo", interval), "{interval}");
    }
    for interval in ["60s", "0s", "05s", "+5s", "s", "1t", "2000t"] {
        assert!(!interval_supported("1d", interval), "{interval}");
    }
}

#[test]
fn candles_round_trip_through_json() {
    let k = Candle { t: 1, o: 2.0, h: 3.0, l: 1.0, c: 2.5, v: 10.0 };
    assert_eq!(serde_json::from_value::<Vec<Candle>>(serde_json::json!([{"t":1,"o":2,"h":3,"l":1,"c":2.5,"v":10}])).unwrap(), [k]);
}

#[test]
fn resolves_intervals_and_falls_back_to_auto() {
    for (range, expected) in RANGES.into_iter().zip(["5m", "15m", "60m", "1d", "1d", "1d", "1wk", "1mo"]) {
        assert_eq!(resolve_interval(range, "auto", true), Some((expected, range == "1d")));
        assert_eq!(resolve_interval(range, "invalid", true), interval_for(range));
        for &interval in intervals_for(range) {
            assert_eq!(resolve_interval(range, interval, true), Some((interval, range == "1d")));
        }
    }
    assert_eq!(resolve_interval("1y", "5m", true), Some(("1d", false)));
    assert_eq!(resolve_interval("1d", "1d", true), Some(("5m", true)));
    assert_eq!(resolve_interval("2h", "auto", true), None);
    assert_eq!(resolve_interval("2h", "1m", true), None);
}

#[test]
fn extended_hours_off_drops_prepost_everywhere() {
    for range in RANGES {
        assert_eq!(resolve_interval(range, "auto", false).map(|(i, _)| i), interval_for(range).map(|(i, _)| i));
        for interval in ["auto", "invalid"].into_iter().chain(intervals_for(range).iter().copied()) {
            assert!(!resolve_interval(range, interval, false).unwrap().1, "{range} {interval}");
        }
    }
    assert_eq!(resolve_interval("1d", "1m", false), Some(("1m", false)));
    assert_eq!(resolve_interval("1d", "1m", true), Some(("1m", true)));
}

#[test]
fn carries_exchange_timezone() {
    let c = day();
    assert_eq!(c.meta.timezone, "America/New_York");
    assert!(!c.extended);
    let body = br#"{"chart":{"result":[{"meta":{"regularMarketPrice":1,"symbol":"X"}}]}}"#;
    assert_eq!(parse_chart(body, "1d", "5m").unwrap().meta.timezone, "");
}

#[test]
fn search_parses() {
    let body = br#"{"quotes":[{"symbol":"AAPL","longname":"Apple Inc.","exchDisp":"NASDAQ","typeDisp":"Equity"},{"shortname":"no symbol"}]}"#;
    let hits = parse_search(body).unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].name, "Apple Inc.");
    assert_eq!(hits[0].exchange, "NASDAQ");
    assert_eq!(hits[0].quote_type, "");
    assert_eq!(hits[0].currency, "");
}

#[test]
fn search_carries_type_and_listing_fields() {
    let hits = parse_search(include_bytes!("../../../../fixtures/search-shop.json")).unwrap();
    let rows: Vec<_> = hits.iter().map(|h| (h.symbol.as_str(), h.exchange.as_str(), h.quote_type.as_str(), h.kind.as_str())).collect();
    assert_eq!(rows.len(), 7);
    assert_eq!(rows[0], ("SHOP", "NASDAQ", "EQUITY", "Equity"));
    assert_eq!(rows[1], ("SHOP.TO", "Toronto", "EQUITY", "Equity"));
    assert_eq!(rows[2], ("SHPU", "NASDAQ", "ETF", "ETF"));
    assert_eq!(hits[1].name, "Shopify Inc.");
    assert_eq!(hits[2].name, "Direxion Daily SHOP Bull 2X ETF");
    assert!(hits.iter().all(|h| h.currency.is_empty()));
}

#[test]
fn search_passes_currency_through_when_present() {
    let body = br#"{"quotes":[{"symbol":"BTC-USD","quoteType":"CRYPTOCURRENCY","currency":"USD"},{"symbol":"X","quoteType":null,"currency":5}]}"#;
    let hits = parse_search(body).unwrap();
    assert_eq!((hits[0].quote_type.as_str(), hits[0].currency.as_str()), ("CRYPTOCURRENCY", "USD"));
    assert_eq!((hits[1].quote_type.as_str(), hits[1].currency.as_str()), ("", ""));
}
