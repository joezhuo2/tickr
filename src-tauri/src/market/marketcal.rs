use std::sync::Mutex;

use serde::Serialize;
use serde_json::Value;

use crate::market::events::parse_day;
use crate::state::{lock, now_secs};

const EARNINGS_URL: &str = "https://api.nasdaq.com/api/calendar/earnings";
const DIVIDENDS_URL: &str = "https://api.nasdaq.com/api/calendar/dividends";
const IPO_URL: &str = "https://api.nasdaq.com/api/ipo/calendar";
const TTL: i64 = 6 * 3600;
const CACHE_CAP: usize = 120;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct MarketDate {
    pub symbol: String,
    pub name: String,
    pub date: String,
    pub time: Option<String>,
    pub eps_estimate: Option<f64>,
    pub market_cap: Option<f64>,
    pub amount: Option<f64>,
    pub pay_date: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Ipo {
    pub symbol: String,
    pub name: String,
    pub exchange: Option<String>,
    pub price: Option<String>,
    pub shares: Option<f64>,
    pub value: Option<f64>,
    pub date: Option<String>,
    pub status: String,
}

type Cache<T> = Mutex<Vec<(String, i64, T)>>;

static DATES: Cache<Vec<MarketDate>> = Mutex::new(Vec::new());
static IPOS: Cache<Vec<Ipo>> = Mutex::new(Vec::new());

fn cached<T: Clone>(cache: &Cache<T>, key: &str, now: i64) -> Option<T> {
    lock(cache).iter().find(|(k, at, _)| k == key && (0..TTL).contains(&(now - at))).map(|(_, _, v)| v.clone())
}

fn store<T>(cache: &Cache<T>, key: String, now: i64, value: T) {
    let mut c = lock(cache);
    c.retain(|(k, _, _)| *k != key);
    c.push((key, now, value));
    let over = c.len().saturating_sub(CACHE_CAP);
    c.drain(..over);
}

fn text(v: &Value) -> Option<String> {
    v.as_str().map(str::trim).filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("n/a") && *s != "--").map(str::to_string)
}

fn number(v: &Value) -> Option<f64> {
    let n = match v.as_f64() {
        Some(n) => n,
        None => {
            let s = text(v)?;
            let negative = s.starts_with('-') || (s.starts_with('(') && s.ends_with(')'));
            let digits: String = s.chars().filter(|c| c.is_ascii_digit() || *c == '.').collect();
            let n: f64 = digits.parse().ok()?;
            if negative { -n } else { n }
        }
    };
    n.is_finite().then_some(n)
}

fn mdy(v: &Value) -> Option<String> {
    let s = text(v)?;
    let mut parts = s.split('/');
    let (m, d, y) = (parts.next()?, parts.next()?, parts.next()?);
    if parts.next().is_some() {
        return None;
    }
    let day = format!("{y:0>4}-{m:0>2}-{d:0>2}");
    parse_day(&day).map(|_| day)
}

fn symbol(v: &Value) -> Option<String> {
    let s = text(v)?.to_uppercase().replace(['.', '/'], "-");
    (s.len() <= 12 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')).then_some(s)
}

fn rows(v: &Value) -> &[Value] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}

fn json(body: &[u8]) -> Result<Value, String> {
    let v: Value = serde_json::from_slice(body).map_err(|e| format!("bad response: {e}"))?;
    if !v.is_object() {
        return Err("no calendar in response".into());
    }
    if v["data"].is_null() {
        if let Some(msg) = v["status"]["bCodeMessage"][0]["errorMessage"].as_str() {
            return Err(msg.to_string());
        }
    }
    Ok(v)
}

pub fn parse_earnings(body: &[u8], date: &str) -> Result<Vec<MarketDate>, String> {
    let v = json(body)?;
    Ok(rows(&v["data"]["rows"])
        .iter()
        .filter_map(|r| {
            Some(MarketDate {
                symbol: symbol(&r["symbol"])?,
                name: text(&r["name"]).unwrap_or_default(),
                date: date.to_string(),
                time: match text(&r["time"]).as_deref() {
                    Some("time-pre-market") => Some("pre".into()),
                    Some("time-after-hours") => Some("after".into()),
                    _ => None,
                },
                eps_estimate: number(&r["epsForecast"]),
                market_cap: number(&r["marketCap"]).filter(|c| *c > 0.0),
                amount: None,
                pay_date: None,
            })
        })
        .collect())
}

pub fn parse_dividends(body: &[u8], date: &str) -> Result<Vec<MarketDate>, String> {
    let v = json(body)?;
    Ok(rows(&v["data"]["calendar"]["rows"])
        .iter()
        .filter_map(|r| {
            Some(MarketDate {
                symbol: symbol(&r["symbol"])?,
                name: text(&r["companyName"]).unwrap_or_default(),
                date: mdy(&r["dividend_Ex_Date"]).unwrap_or_else(|| date.to_string()),
                time: None,
                eps_estimate: None,
                market_cap: None,
                amount: number(&r["dividend_Rate"]).filter(|a| *a > 0.0),
                pay_date: mdy(&r["payment_Date"]),
            })
        })
        .collect())
}

pub fn parse_ipos(body: &[u8]) -> Result<Vec<Ipo>, String> {
    let v = json(body)?;
    let d = &v["data"];
    let sections = [
        ("priced", &d["priced"]["rows"], "pricedDate"),
        ("upcoming", &d["upcoming"]["upcomingTable"]["rows"], "expectedPriceDate"),
        ("filed", &d["filed"]["rows"], "filedDate"),
    ];
    let mut out = Vec::new();
    for (status, list, date_key) in sections {
        for r in rows(list) {
            let Some(name) = text(&r["companyName"]) else { continue };
            out.push(Ipo {
                symbol: symbol(&r["proposedTickerSymbol"]).unwrap_or_default(),
                name,
                exchange: text(&r["proposedExchange"]),
                price: text(&r["proposedSharePrice"]),
                shares: number(&r["sharesOffered"]).filter(|s| *s > 0.0),
                value: number(&r["dollarValueOfSharesOffered"]).filter(|s| *s > 0.0),
                date: mdy(&r[date_key]),
                status: status.to_string(),
            });
        }
    }
    Ok(out)
}

fn valid_month(month: &str) -> bool {
    month.len() == 7 && parse_day(&format!("{month}-01")).is_some()
}

async fn get(client: &reqwest::Client, url: &str, query: &[(&str, &str)]) -> Result<Vec<u8>, String> {
    let res = client
        .get(url)
        .query(query)
        .header("accept", "application/json, text/plain, */*")
        .send()
        .await
        .map_err(crate::feeds::quote::network)?;
    let status = res.status();
    if status.as_u16() == 429 {
        return Err(crate::feeds::quote::RATE_LIMITED.into());
    }
    if !status.is_success() {
        return Err(format!("HTTP {status}"));
    }
    res.bytes().await.map(|b| b.to_vec()).map_err(crate::feeds::quote::network)
}

pub async fn dates(client: &reqwest::Client, kind: &str, date: &str, force: bool) -> Result<Vec<MarketDate>, String> {
    if parse_day(date).is_none() {
        return Err("Invalid date".into());
    }
    let url = match kind {
        "earnings" => EARNINGS_URL,
        "dividends" => DIVIDENDS_URL,
        _ => return Err("Unknown calendar".into()),
    };
    let (key, now) = (format!("{kind}:{date}"), now_secs());
    let hit = if force { None } else { cached(&DATES, &key, now) };
    if let Some(rows) = hit {
        return Ok(rows);
    }
    let body = get(client, url, &[("date", date)]).await?;
    let rows = if kind == "earnings" { parse_earnings(&body, date)? } else { parse_dividends(&body, date)? };
    store(&DATES, key, now, rows.clone());
    Ok(rows)
}

pub async fn ipos(client: &reqwest::Client, month: &str, force: bool) -> Result<Vec<Ipo>, String> {
    if !valid_month(month) {
        return Err("Invalid month".into());
    }
    let now = now_secs();
    let hit = if force { None } else { cached(&IPOS, month, now) };
    if let Some(rows) = hit {
        return Ok(rows);
    }
    let rows = parse_ipos(&get(client, IPO_URL, &[("date", month)]).await?)?;
    store(&IPOS, month.to_string(), now, rows.clone());
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    const EARNINGS: &[u8] = br#"{"data":{"asOf":"Tue, Dec 1, 2026","headers":{"symbol":"Symbol"},"rows":[
        {"lastYearRptDt":"12/03/2025","lastYearEPS":"$2.41","time":"time-after-hours","symbol":"CRM","name":"Salesforce, Inc.","marketCap":"$250,123,456,789","fiscalQuarterEnding":"Oct/2026","epsForecast":"$2.44","noOfEsts":"12"},
        {"time":"time-pre-market","symbol":"BF.B","name":"Brown-Forman","marketCap":"N/A","epsForecast":"($0.12)"},
        {"time":"time-not-supplied","symbol":"","name":"Nameless"},
        {"time":"time-not-supplied","symbol":"BAD SYMBOL","name":"Bad"}]},
        "message":null,"status":{"rCode":200,"bCodeMessage":null,"developerMessage":null}}"#;

    #[test]
    fn earnings_rows_parse_defensively() {
        let got = parse_earnings(EARNINGS, "2026-12-01").unwrap();
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].symbol, "CRM");
        assert_eq!(got[0].time.as_deref(), Some("after"));
        assert_eq!(got[0].eps_estimate, Some(2.44));
        assert_eq!(got[0].market_cap, Some(250_123_456_789.0));
        assert_eq!(got[0].date, "2026-12-01");
        assert_eq!(got[1].symbol, "BF-B");
        assert_eq!(got[1].time.as_deref(), Some("pre"));
        assert_eq!(got[1].eps_estimate, Some(-0.12));
        assert_eq!(got[1].market_cap, None);
    }

    #[test]
    fn empty_and_error_bodies() {
        assert_eq!(parse_earnings(br#"{"data":{"rows":null},"status":{"rCode":200}}"#, "2026-12-05").unwrap(), vec![]);
        assert_eq!(parse_earnings(br#"{"data":null,"status":{"rCode":200}}"#, "2026-12-05").unwrap(), vec![]);
        let err = br#"{"data":null,"status":{"rCode":400,"bCodeMessage":[{"code":1001,"errorMessage":"Invalid date"}]}}"#;
        assert_eq!(parse_earnings(err, "x").unwrap_err(), "Invalid date");
        assert!(parse_dividends(b"<html>", "2026-12-01").is_err());
        assert!(parse_ipos(b"[]").is_err());
    }

    #[test]
    fn dividends_use_the_ex_date_and_payment_date() {
        let body = br#"{"data":{"calendar":{"asOf":"12/01/2026","rows":[
            {"companyName":"Coca-Cola Company (The)","symbol":"KO","dividend_Ex_Date":"12/1/2026","payment_Date":"12/15/2026","record_Date":"12/01/2026","dividend_Rate":0.51,"indicated_Annual_Dividend":2.04},
            {"companyName":"Odd","symbol":"ODD","dividend_Ex_Date":"13/45/2026","payment_Date":"N/A","dividend_Rate":"0.1"},
            {"companyName":"Zero","symbol":"ZRO","dividend_Ex_Date":"12/01/2026","dividend_Rate":0}]}},"status":{"rCode":200}}"#;
        let got = parse_dividends(body, "2026-12-01").unwrap();
        assert_eq!(got.len(), 3);
        assert_eq!((got[0].date.as_str(), got[0].pay_date.as_deref(), got[0].amount), ("2026-12-01", Some("2026-12-15"), Some(0.51)));
        assert_eq!((got[1].date.as_str(), got[1].pay_date.as_deref(), got[1].amount), ("2026-12-01", None, Some(0.1)));
        assert_eq!(got[2].amount, None);
    }

    #[test]
    fn ipos_from_every_section() {
        let body = br#"{"data":{
            "priced":{"rows":[{"dealID":"1","proposedTickerSymbol":"ABCD","companyName":"Abcd Corp","proposedExchange":"NASDAQ Global","proposedSharePrice":"10.00","sharesOffered":"5,000,000","pricedDate":"12/03/2026","dollarValueOfSharesOffered":"$50,000,000","dealStatus":"Priced"}]},
            "upcoming":{"upcomingTable":{"rows":[{"dealID":"2","proposedTickerSymbol":"NEXT","companyName":"Next Inc.","proposedExchange":"NYSE","proposedSharePrice":"9.00-11.00","sharesOffered":"2,000,000","expectedPriceDate":"12/10/2026","dollarValueOfSharesOffered":"$22,000,000"}]},"lastUpdatedTime":"x"},
            "filed":{"rows":[{"dealID":"3","proposedTickerSymbol":null,"companyName":"Quiet Filing LLC","filedDate":"11/20/2026","dollarValueOfSharesOffered":"$100,000,000"},{"dealID":"4","companyName":""}]},
            "withdrawn":{"rows":[{"companyName":"Gone"}]}},"status":{"rCode":200}}"#;
        let got = parse_ipos(body).unwrap();
        assert_eq!(got.len(), 3);
        assert_eq!((got[0].status.as_str(), got[0].symbol.as_str(), got[0].shares, got[0].value), ("priced", "ABCD", Some(5e6), Some(5e7)));
        assert_eq!(got[0].date.as_deref(), Some("2026-12-03"));
        assert_eq!((got[1].status.as_str(), got[1].price.as_deref(), got[1].date.as_deref()), ("upcoming", Some("9.00-11.00"), Some("2026-12-10")));
        assert_eq!((got[2].status.as_str(), got[2].symbol.as_str(), got[2].shares), ("filed", "", None));
        assert_eq!(parse_ipos(br#"{"data":{},"status":{}}"#).unwrap(), vec![]);
    }

    #[test]
    fn months_and_cache() {
        assert!(valid_month("2026-12") && !valid_month("2026-13") && !valid_month("2026-1") && !valid_month("x"));
        let cache: Cache<Vec<u8>> = Mutex::new(Vec::new());
        store(&cache, "a".into(), 100, vec![1]);
        assert_eq!(cached(&cache, "a", 100 + TTL - 1), Some(vec![1]));
        assert_eq!(cached(&cache, "a", 100 + TTL), None);
        assert_eq!(cached(&cache, "b", 100), None);
        for i in 0..CACHE_CAP + 5 {
            store(&cache, i.to_string(), 100, vec![]);
        }
        assert_eq!(lock(&cache).len(), CACHE_CAP);
    }
}
