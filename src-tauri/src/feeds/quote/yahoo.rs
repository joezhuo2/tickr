use serde_json::Value;

use crate::feeds::reply::{self, num};
use super::{get, quote_from, resolve_interval, yahoo_delay, Candle, Chart, Dividend, Meta, Period, Periods, Quote, SearchHit, Split};

pub(super) const CHART_URL: &str = "https://query1.finance.yahoo.com/v8/finance/chart";
pub(crate) const SEARCH_URL: &str = "https://query1.finance.yahoo.com/v1/finance/search";

pub(super) fn s(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_string()
}

fn period(v: &Value) -> Option<Period> {
    Some(Period { start: v["start"].as_i64()?, end: v["end"].as_i64()? })
}

/// Parses a v8 chart response. Candles with any missing field are dropped.
pub fn parse_chart(body: &[u8], range: &str, interval: &str) -> Result<Chart, String> {
    let v = reply::parse(body)?;
    let chart = &v["chart"];
    if let Some(desc) = chart["error"]["description"].as_str() {
        return Err(desc.to_string());
    }
    let r = &chart["result"][0];
    let m = &r["meta"];
    let price = num(&m["regularMarketPrice"]).ok_or("no price in response")?;
    let tp = &m["currentTradingPeriod"];
    let periods = period(&tp["regular"]).map(|regular| Periods {
        pre: period(&tp["pre"]).unwrap_or(Period { start: regular.start, end: regular.start }),
        post: period(&tp["post"]).unwrap_or(Period { start: regular.end, end: regular.end }),
        regular,
    });
    let name = [&m["longName"], &m["shortName"]]
        .iter()
        .find_map(|x| x.as_str())
        .unwrap_or_default()
        .to_string();
    let meta = Meta {
        symbol: s(&m["symbol"]),
        name,
        exchange: [&m["fullExchangeName"], &m["exchangeName"]]
            .iter()
            .find_map(|x| x.as_str())
            .unwrap_or_default()
            .to_string(),
        currency: s(&m["currency"]),
        price,
        prev_close: num(&m["previousClose"]).or_else(|| num(&m["chartPreviousClose"])),
        day_high: num(&m["regularMarketDayHigh"]),
        day_low: num(&m["regularMarketDayLow"]),
        high_52w: num(&m["fiftyTwoWeekHigh"]),
        low_52w: num(&m["fiftyTwoWeekLow"]),
        volume: num(&m["regularMarketVolume"]),
        market_time: m["regularMarketTime"].as_i64().unwrap_or_default(),
        gmtoffset: m["gmtoffset"].as_i64().unwrap_or_default(),
        timezone: s(&m["exchangeTimezoneName"]),
        periods,
    };

    let ts = r["timestamp"].as_array().cloned().unwrap_or_default();
    let q = &r["indicators"]["quote"][0];
    let col = |k: &str, i: usize| num(&q[k][i]);
    let mut candles: Vec<Candle> = ts
        .iter()
        .enumerate()
        .filter_map(|(i, t)| {
            Some(Candle {
                t: t.as_i64()?,
                o: col("open", i)?,
                h: col("high", i)?,
                l: col("low", i)?,
                c: col("close", i)?,
                v: col("volume", i).unwrap_or(0.0),
            })
        })
        .collect();
    merge_live_bar(&mut candles, interval, meta.gmtoffset, periods.map(|p| p.regular.end));
    let events = |kind: &str| r["events"][kind].as_object().map(|o| o.values().cloned().collect::<Vec<_>>()).unwrap_or_default();
    let mut dividends: Vec<Dividend> = events("dividends")
        .iter()
        .filter_map(|d| Some(Dividend { t: d["date"].as_i64()?, amount: num(&d["amount"])? }))
        .collect();
    dividends.sort_by_key(|d| d.t);
    let mut splits: Vec<Split> = events("splits")
        .iter()
        .filter_map(|x| Some(Split { t: x["date"].as_i64()?, ratio: x["splitRatio"].as_str()?.to_string() }))
        .collect();
    splits.sort_by_key(|x| x.t);
    let last_bar_time = candles.last().map(|c| c.t);
    let delay_secs = yahoo_delay(&meta.symbol, &meta.exchange);
    Ok(Chart { source: "yahoo".into(), meta, range: range.into(), interval: interval.into(), extended: false, candles, dividends, splits, last_bar_time, delay_secs, overnight: false, overnight_note: None })
}

pub(super) fn merge_live_bar(candles: &mut Vec<Candle>, interval: &str, gmtoffset: i64, close: Option<i64>) {
    let period = |t: i64| {
        let day = (t + gmtoffset).div_euclid(86_400);
        match interval {
            "1wk" => Some((day + 3).div_euclid(7).to_string()),
            "1mo" => Some(crate::market::events::ymd(day * 86_400)[..7].to_string()),
            _ => None,
        }
    };
    let [.., bar, live] = candles.as_mut_slice() else { return };
    if let Some(secs) = crate::bars::barimport::chart_secs(interval).filter(|_| interval.ends_with('m')) {
        let (ahead, flat) = (live.t - bar.t, live.h == live.l && live.v == 0.0);
        let extra = ahead % secs != 0 || (ahead <= secs && close == Some(live.t));
        if !flat || !extra {
            return;
        }
        if ahead > secs {
            live.t -= ahead % secs;
            return;
        }
        (bar.h, bar.l, bar.c) = (bar.h.max(live.h), bar.l.min(live.l), live.c);
        candles.pop();
        return;
    }
    // The bar can start an hour off local midnight when the clocks changed since.
    if period(live.t).is_none() || period(bar.t + 7_200) != period(live.t) {
        return;
    }
    if bar.c != live.c || bar.h < live.h || bar.l > live.l {
        bar.v += live.v;
    }
    (bar.h, bar.l, bar.c) = (bar.h.max(live.h), bar.l.min(live.l), live.c);
    candles.pop();
}

pub fn parse_search(body: &[u8]) -> Result<Vec<SearchHit>, String> {
    let v = reply::parse(body)?;
    let hits = v["quotes"].as_array().cloned().unwrap_or_default();
    Ok(hits
        .iter()
        .filter_map(|q| {
            let symbol = q["symbol"].as_str()?.to_string();
            Some(SearchHit {
                symbol,
                name: [&q["longname"], &q["shortname"]]
                    .iter()
                    .find_map(|x| x.as_str())
                    .unwrap_or_default()
                    .to_string(),
                exchange: s(&q["exchDisp"]),
                kind: s(&q["typeDisp"]),
                quote_type: s(&q["quoteType"]),
                currency: s(&q["currency"]),
            })
        })
        .collect())
}

pub(super) fn chart_url(symbol: &str) -> String {
    let mut url = reqwest::Url::parse(CHART_URL).expect("chart URL");
    if let Ok(mut path) = url.path_segments_mut() {
        path.push(&symbol.trim().to_uppercase());
    }
    url.into()
}

pub async fn fetch_chart(client: &reqwest::Client, symbol: &str, range: &str, interval: &str, extended: bool) -> Result<Chart, String> {
    let (interval, prepost) = resolve_interval(range, interval, extended).ok_or("unknown range")?;
    let url = chart_url(symbol);
    let flag = if prepost { "true" } else { "false" };
    let query = [("range", range), ("interval", interval), ("includePrePost", flag), ("events", "div,split")];
    let body = get(client, &url, &query).await?;
    let mut chart = parse_chart(&body, range, interval)?;
    chart.extended = prepost;
    Ok(chart)
}

pub fn needs_last_session(chart: &Chart) -> bool {
    chart.range == "1d" && chart.candles.is_empty() && chart.interval.ends_with('m')
}

pub fn fill_last_session(chart: &mut Chart, mut candles: Vec<Candle>) {
    let Some(last) = candles.last().map(|c| c.t) else { return };
    if let Some(p) = chart.meta.periods {
        let back = ((p.pre.start - last).max(0) + 86_399) / 86_400 * 86_400;
        let offset = |t: i64| crate::feeds::alpaca::zone_offset(&chart.meta.timezone, t).unwrap_or_default();
        let back = back - offset(p.regular.start) + offset(p.regular.start - back);
        let earlier = |p: Period| Period { start: p.start - back, end: p.end - back };
        let day = Periods { pre: earlier(p.pre), regular: earlier(p.regular), post: earlier(p.post) };
        candles.retain(|c| c.t >= day.pre.start);
        chart.meta.periods = Some(day);
    }
    chart.last_bar_time = Some(last);
    chart.candles = candles;
}

pub const PERIOD_RANGE: &str = "period";
pub const PERIOD_INTERVALS: [&str; 4] = ["60m", "1d", "1wk", "1mo"];

pub fn period_query(interval: &str, start: i64, end: i64) -> Result<[(&'static str, String); 5], String> {
    let interval = PERIOD_INTERVALS.iter().find(|&&i| i == interval).ok_or("unsupported interval for a date range")?;
    if end <= start {
        return Err("bad date range".into());
    }
    Ok([
        ("period1", start.to_string()),
        ("period2", end.to_string()),
        ("interval", (*interval).to_string()),
        ("includePrePost", "false".into()),
        ("events", "div,split".into()),
    ])
}

pub fn parse_period(body: &[u8], interval: &str, start: i64, end: i64) -> Result<Chart, String> {
    let mut chart = parse_chart(body, PERIOD_RANGE, interval)?;
    trim_period(&mut chart, start, end);
    Ok(chart)
}

pub fn trim_period(chart: &mut Chart, start: i64, end: i64) {
    chart.candles.retain(|c| c.t >= start && c.t < end);
    chart.dividends.retain(|d| d.t >= start && d.t < end);
    chart.splits.retain(|s| s.t >= start && s.t < end);
    chart.last_bar_time = chart.candles.last().map(|c| c.t);
}

pub async fn fetch_period(client: &reqwest::Client, symbol: &str, interval: &str, start: i64, end: i64) -> Result<Chart, String> {
    let query = period_query(interval, start, end)?;
    let url = chart_url(symbol);
    let pairs: Vec<(&str, &str)> = query.iter().map(|(k, v)| (*k, v.as_str())).collect();
    let body = get(client, &url, &pairs).await?;
    parse_period(&body, interval, start, end)
}

pub const OLDER_INTERVALS: [&str; 8] = ["1m", "5m", "15m", "30m", "60m", "1d", "1wk", "1mo"];

pub async fn fetch_older(client: &reqwest::Client, symbol: &str, interval: &str, start: i64, end: i64, extended: bool) -> Result<Chart, String> {
    let interval = *OLDER_INTERVALS.iter().find(|&&i| i == interval).ok_or("unsupported interval")?;
    if end <= start {
        return Err("bad date range".into());
    }
    let url = chart_url(symbol);
    let (from, to) = (start.to_string(), end.to_string());
    let prepost = extended && interval.ends_with('m');
    let query = [
        ("period1", from.as_str()),
        ("period2", to.as_str()),
        ("interval", interval),
        ("includePrePost", if prepost { "true" } else { "false" }),
        ("events", "div,split"),
    ];
    let body = get(client, &url, &query).await?;
    let mut chart = parse_chart(&body, PERIOD_RANGE, interval)?;
    trim_period(&mut chart, start, end);
    chart.extended = prepost;
    Ok(chart)
}

/// 1-minute 1d chart, for the freshest price and extended-hours value.
pub async fn fetch_quote(client: &reqwest::Client, symbol: &str, now: i64) -> Result<Quote, String> {
    let url = chart_url(symbol);
    let body = get(client, &url, &[("range", "1d"), ("interval", "1m"), ("includePrePost", "true")]).await?;
    Ok(quote_from(&parse_chart(&body, "1d", "1m")?, now))
}

pub async fn fetch_recent(client: &reqwest::Client, symbol: &str, now: i64) -> Result<Quote, String> {
    let (from, to) = ((now - 300).to_string(), (now + 60).to_string());
    let body = get(client, &chart_url(symbol), &[("period1", &from), ("period2", &to), ("interval", "1m"), ("includePrePost", "true")]).await?;
    Ok(quote_from(&parse_chart(&body, "1d", "1m")?, now))
}

const SEARCH_COUNT: &str = "20";

pub async fn search(client: &reqwest::Client, q: &str) -> Result<Vec<SearchHit>, String> {
    let body = get(client, SEARCH_URL, &[("q", q), ("quotesCount", SEARCH_COUNT), ("newsCount", "0")]).await?;
    parse_search(&body)
}
