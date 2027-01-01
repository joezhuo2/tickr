//! Yahoo Finance chart and search endpoints: fetch, parse, session detection.
//!
//! These endpoints are unofficial and need a browser-like User-Agent.

mod breaks;
mod http;
mod intervals;
mod yahoo;

pub use breaks::on_break;
pub use http::*;
pub use intervals::*;
pub use yahoo::*;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Candle {
    pub t: i64,
    pub o: f64,
    pub h: f64,
    pub l: f64,
    pub c: f64,
    pub v: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Period {
    pub start: i64,
    pub end: i64,
}

impl Period {
    fn contains(&self, t: i64) -> bool {
        t >= self.start && t < self.end
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Periods {
    pub pre: Period,
    pub regular: Period,
    pub post: Period,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Meta {
    pub symbol: String,
    pub name: String,
    pub exchange: String,
    pub currency: String,
    pub price: f64,
    pub prev_close: Option<f64>,
    pub day_high: Option<f64>,
    pub day_low: Option<f64>,
    pub high_52w: Option<f64>,
    pub low_52w: Option<f64>,
    pub volume: Option<f64>,
    pub market_time: i64,
    pub gmtoffset: i64,
    pub timezone: String,
    pub periods: Option<Periods>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Chart {
    pub source: String,
    pub meta: Meta,
    pub range: String,
    pub interval: String,
    pub extended: bool,
    pub candles: Vec<Candle>,
    pub dividends: Vec<Dividend>,
    pub splits: Vec<Split>,
    pub last_bar_time: Option<i64>,
    pub delay_secs: Option<i64>,
    pub overnight: bool,
    pub overnight_note: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Dividend {
    pub t: i64,
    pub amount: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Split {
    pub t: i64,
    pub ratio: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Session {
    Pre,
    Regular,
    Post,
    Closed,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Extended {
    /// "Pre-market" or "After hours".
    pub label: &'static str,
    pub price: f64,
    pub change: f64,
    pub change_pct: f64,
    pub t: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Quote {
    #[serde(skip)]
    pub periods: Option<Periods>,
    pub source: String,
    pub symbol: String,
    pub name: String,
    pub exchange: String,
    pub currency: String,
    pub price: f64,
    pub prev_close: Option<f64>,
    pub change: Option<f64>,
    pub change_pct: Option<f64>,
    pub open: Option<f64>,
    pub day_high: Option<f64>,
    pub day_low: Option<f64>,
    pub high_52w: Option<f64>,
    pub low_52w: Option<f64>,
    pub volume: Option<f64>,
    pub session: Session,
    pub extended: Option<Extended>,
    pub market_time: i64,
    pub delay_secs: Option<i64>,
    pub bid: Option<f64>,
    pub ask: Option<f64>,
    pub bid_size: Option<f64>,
    pub ask_size: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SearchHit {
    pub symbol: String,
    pub name: String,
    pub exchange: String,
    pub kind: String,
    pub quote_type: String,
    pub currency: String,
}

const YAHOO_DELAY_MINUTES: &[(&str, i64)] = &[
    ("CBT", 10), ("CME", 10), ("NYB", 30), ("CMX", 30), ("NYM", 30), ("BA", 30), ("VI", 15), ("AX", 20), ("XA", 0),
    ("BR", 15), ("SA", 15), ("CN", 0), ("NE", 0), ("TO", 0), ("V", 0), ("SN", 15), ("SS", 30), ("SZ", 30), ("CL", 20),
    ("PR", 20), ("CO", 0), ("CA", 20), ("TL", 0), ("XD", 0), ("NX", 15), ("HE", 0), ("PA", 15), ("BE", 15), ("BM", 15),
    ("DU", 15), ("F", 15), ("HM", 15), ("HA", 15), ("MU", 15), ("SG", 15), ("DE", 15), ("AT", 15), ("HK", 15), ("BD", 15),
    ("IC", 0), ("BO", 15), ("NS", 0), ("JK", 10), ("IR", 15), ("TA", 20), ("TI", 20), ("MI", 20), ("T", 20), ("KW", 15),
    ("RG", 0), ("VS", 0), ("KL", 15), ("MX", 20), ("AS", 15), ("NZ", 20), ("OL", 15), ("WA", 15), ("LS", 15), ("QA", 15),
    ("RO", 15), ("SI", 20), ("JO", 15), ("KS", 20), ("KQ", 20), ("MC", 15), ("SAU", 15), ("ST", 0), ("SW", 30), ("TWO", 20),
    ("TW", 20), ("BK", 15), ("IS", 15), ("AE", 15), ("AQ", 15), ("XC", 0), ("L", 20), ("IL", 20), ("CR", 15), ("VN", 15),
];

pub fn yahoo_delay(symbol: &str, exchange: &str) -> Option<i64> {
    let symbol = symbol.trim().to_ascii_uppercase();
    if let Some((_, suffix)) = symbol.rsplit_once('.') {
        return YAHOO_DELAY_MINUTES.iter().find(|(s, _)| *s == suffix).map(|(_, m)| m * 60);
    }
    if symbol.ends_with("=F") {
        return match exchange {
            "CME" | "CBOT" | "CBT" => Some(600),
            "NY Mercantile" | "NYM" | "COMEX" | "CMX" | "ICE Futures" | "NYBOT" | "NYB" => Some(1800),
            _ => None,
        };
    }
    if symbol.ends_with("=X") || (exchange.starts_with("Nasdaq") && !symbol.starts_with('^')) {
        return Some(0);
    }
    None
}

pub fn session_at(periods: Option<&Periods>, now: i64) -> Session {
    match periods {
        Some(p) if p.regular.contains(now) => Session::Regular,
        Some(p) if p.pre.contains(now) => Session::Pre,
        Some(p) if p.post.contains(now) => Session::Post,
        _ => Session::Closed,
    }
}

/// Builds the tray/header quote from a 1d chart with pre/post candles.
pub fn quote_from(chart: &Chart, now: i64) -> Quote {
    let m = &chart.meta;
    let session = session_at(m.periods.as_ref(), now);
    let change = m.prev_close.map(|p| m.price - p);
    let change_pct = m.prev_close.filter(|p| *p != 0.0).map(|p| (m.price - p) / p * 100.0);

    let open = m
        .periods
        .and_then(|p| chart.candles.iter().find(|c| p.regular.contains(c.t)))
        .map(|c| c.o);

    // Extended price: the latest candle outside regular hours, when the
    // current session is pre-market, after hours, or closed after the close.
    let extended = m.periods.and_then(|p| {
        let (label, range) = match session {
            Session::Regular => return None,
            Session::Pre => ("Pre-market", p.pre),
            Session::Post => ("After hours", p.post),
            Session::Closed if now >= p.post.start => ("After hours", p.post),
            Session::Closed => return None,
        };
        let last = chart.candles.iter().rev().find(|c| range.contains(c.t))?;
        let change = last.c - m.price;
        Some(Extended {
            label,
            price: last.c,
            change,
            change_pct: if m.price != 0.0 { change / m.price * 100.0 } else { 0.0 },
            t: last.t,
        })
    });

    Quote {
        periods: m.periods,
        source: chart.source.clone(),
        symbol: m.symbol.clone(),
        name: m.name.clone(),
        exchange: m.exchange.clone(),
        currency: m.currency.clone(),
        price: m.price,
        prev_close: m.prev_close,
        change,
        change_pct,
        open,
        day_high: m.day_high,
        day_low: m.day_low,
        high_52w: m.high_52w,
        low_52w: m.low_52w,
        volume: m.volume,
        session,
        extended,
        market_time: m.market_time,
        delay_secs: chart.delay_secs,
        bid: None,
        ask: None,
        bid_size: None,
        ask_size: None,
    }
}

#[cfg(test)]
pub(crate) mod tests;
