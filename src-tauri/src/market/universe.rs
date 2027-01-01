use std::collections::HashMap;
use std::sync::Arc;

use futures_util::future::join_all;
use serde_json::{json, Value};
use tauri::State;

use crate::company::analyst::Analysts;
use crate::market::sp500::{self, HeatQuote};
use crate::state::Shared;

const SPARK_URL: &str = "https://query1.finance.yahoo.com/v7/finance/spark";
const SCREENER_URL: &str = "https://query1.finance.yahoo.com/v1/finance/screener";
const REGION_PAGE: u32 = 250;
const REGION_MAX_OFFSET: u32 = 5000;
pub const REGIONS: [&str; 18] = ["ca", "gb", "de", "fr", "it", "es", "ch", "nl", "se", "jp", "hk", "au", "in", "br", "kr", "tw", "sg", "mx"];
const SPARK_CHUNK: usize = 20;
const SPARK_PARALLEL: usize = 5;
const DAY: i64 = 86_400;

type Perf = (Option<f64>, Option<f64>);

pub fn list(id: &str) -> Option<&'static str> {
    match id {
        "sp500" => Some(sp500::LIST),
        "ndx" => Some(include_str!("nasdaq100.txt")),
        "russell1000" => Some(include_str!("russell1000.txt")),
        "crypto" => Some(include_str!("crypto.txt")),
        "forex" => Some(include_str!("forex.txt")),
        _ => None,
    }
}

pub fn symbols(id: &str) -> Vec<String> {
    list(id).map(|l| sp500::rows(l).into_iter().map(|r| r.0.to_string()).collect()).unwrap_or_default()
}

#[tauri::command]
pub fn get_universe_symbols(universe: String) -> Result<Vec<String>, String> {
    list(&universe).ok_or_else(|| format!("Unknown universe {universe}"))?;
    Ok(symbols(&universe))
}

fn region_query(region: &str, offset: u32) -> Value {
    json!({
        "offset": offset,
        "size": REGION_PAGE,
        "sortField": "intradaymarketcap",
        "sortType": "DESC",
        "quoteType": "EQUITY",
        "query": {"operator": "AND", "operands": [{"operator": "eq", "operands": ["region", region]}]},
        "userId": "",
        "userIdType": "guid",
    })
}

fn region_page(body: &[u8]) -> Result<Value, String> {
    let mut v: Value = serde_json::from_slice(body).map_err(|e| format!("bad response: {e}"))?;
    if let Some(d) = v["finance"]["error"]["description"].as_str() {
        return Err(d.to_string());
    }
    match v.pointer_mut("/finance/result/0").map(Value::take) {
        Some(r) if r["quotes"].is_array() => Ok(r),
        _ => Err("no screener data".into()),
    }
}

#[tauri::command]
pub async fn get_region_universe(shared: State<'_, Arc<Shared>>, region: String, offset: u32) -> Result<Value, String> {
    if !REGIONS.contains(&region.as_str()) {
        return Err(format!("Unknown region {region}"));
    }
    if offset > REGION_MAX_OFFSET {
        return Err("Offset out of range".into());
    }
    let body = shared.analysts.post(SCREENER_URL, &[("lang", "en-US"), ("region", "US"), ("formatted", "false")], &region_query(&region, offset)).await?;
    region_page(&body)
}

fn change_over(points: &[(i64, f64)], days: i64) -> Option<f64> {
    let &(t, last) = points.last()?;
    let &(_, base) = points.iter().rfind(|(at, _)| *at <= t - days * DAY)?;
    (base > 0.0).then_some((last / base - 1.0) * 100.0)
}

fn parse_spark(body: &[u8]) -> Result<HashMap<String, Perf>, String> {
    let v: Value = serde_json::from_slice(body).map_err(|e| format!("bad response: {e}"))?;
    let results = v["spark"]["result"].as_array().ok_or("no spark data")?;
    Ok(results
        .iter()
        .filter_map(|r| {
            let symbol = r["symbol"].as_str()?;
            let resp = &r["response"][0];
            let times = resp["timestamp"].as_array()?;
            let closes = resp["indicators"]["quote"][0]["close"].as_array()?;
            let points: Vec<(i64, f64)> = times
                .iter()
                .zip(closes)
                .filter_map(|(t, c)| Some((t.as_i64()?, c.as_f64().filter(|x| x.is_finite())?)))
                .collect();
            Some((symbol.to_string(), (change_over(&points, 7), change_over(&points, 30))))
        })
        .collect())
}

async fn fill_perf(analysts: &Analysts, url: &str, rows: &mut [HeatQuote]) -> Result<(), String> {
    let symbols: Vec<String> = rows.iter().map(|r| r.symbol.clone()).collect();
    let mut found = HashMap::new();
    let (mut loaded, mut failed) = (false, None);
    for group in symbols.chunks(SPARK_CHUNK * SPARK_PARALLEL) {
        let answers = join_all(group.chunks(SPARK_CHUNK).map(|chunk| {
            let joined = chunk.join(",");
            async move { parse_spark(&analysts.request(url, &[("symbols", joined.as_str()), ("range", "3mo"), ("interval", "1d")]).await?) }
        }))
        .await;
        for answer in answers {
            match answer {
                Ok(perf) => {
                    loaded = true;
                    found.extend(perf);
                }
                Err(e) => {
                    log::warn!("heatmap performance: {e}");
                    failed.get_or_insert(e);
                }
            }
        }
    }
    if let Some(e) = failed.filter(|_| !loaded) {
        return Err(e);
    }
    for r in rows.iter_mut() {
        if let Some(&(w, m)) = found.get(&r.symbol) {
            (r.perf_1w, r.perf_1m) = (w, m);
        }
    }
    Ok(())
}

pub async fn heatmap(analysts: &Analysts, id: &str, perf: bool) -> Result<Vec<HeatQuote>, String> {
    let list = list(id).ok_or_else(|| format!("Unknown index {id}"))?;
    let mut out = sp500::quotes(analysts, &sp500::rows(list)).await?;
    if perf {
        fill_perf(analysts, SPARK_URL, &mut out).await?;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_universe_parses_unique_symbols() {
        for (id, min) in [("sp500", 480), ("ndx", 100), ("russell1000", 950), ("crypto", 20), ("forex", 20)] {
            let rows = sp500::rows(list(id).unwrap());
            assert!(rows.len() >= min, "{id}");
            assert!(rows.iter().all(|(s, n, g)| !s.is_empty() && !n.is_empty() && !g.is_empty()), "{id}");
            assert_eq!(rows.iter().map(|r| r.0).collect::<std::collections::HashSet<_>>().len(), rows.len(), "{id}");
        }
        assert!(list("nope").is_none());
        assert!(symbols("nope").is_empty());
        assert!(symbols("ndx").contains(&"NVDA".to_string()));
        assert!(symbols("crypto").contains(&"BTC-USD".to_string()));
        assert!(symbols("forex").contains(&"EURUSD=X".to_string()));
    }

    #[test]
    fn universe_symbols_command_rejects_unknown_ids() {
        assert!(get_universe_symbols("bogus".into()).is_err());
        assert_eq!(get_universe_symbols("forex".into()).unwrap(), symbols("forex"));
    }

    #[test]
    fn region_query_pages_largest_first() {
        let q = region_query("gb", 500);
        assert_eq!(q["offset"], 500);
        assert_eq!(q["size"], REGION_PAGE);
        assert_eq!(q["sortField"], "intradaymarketcap");
        assert_eq!(q["quoteType"], "EQUITY");
        assert_eq!(q["query"]["operands"][0]["operands"], json!(["region", "gb"]));
    }

    #[test]
    fn region_page_returns_the_first_result_or_an_error() {
        let ok = region_page(br#"{"finance":{"result":[{"total":2,"quotes":[{"symbol":"SHEL.L"}]}],"error":null}}"#).unwrap();
        assert_eq!(ok["total"], 2);
        assert_eq!(ok["quotes"][0]["symbol"], "SHEL.L");
        let bad = br#"{"finance":{"result":null,"error":{"code":"Bad Request","description":"Invalid region"}}}"#;
        assert_eq!(region_page(bad).unwrap_err(), "Invalid region");
        assert!(region_page(br#"{"finance":{"result":[]}}"#).is_err());
        assert!(region_page(br#"{"finance":{"result":[{"total":0}]}}"#).is_err());
        assert!(region_page(b"nope").is_err());
        assert!(REGIONS.iter().all(|r| r.len() == 2 && r.bytes().all(|b| b.is_ascii_lowercase())));
    }

    #[test]
    fn change_over_uses_the_last_close_on_or_before_the_window() {
        let points: Vec<(i64, f64)> = (0..40).map(|d| (d * DAY, 100.0 + d as f64)).collect();
        let w = change_over(&points, 7).unwrap();
        assert!((w - (139.0 / 132.0 - 1.0) * 100.0).abs() < 1e-9);
        let m = change_over(&points, 30).unwrap();
        assert!((m - (139.0 / 109.0 - 1.0) * 100.0).abs() < 1e-9);
        assert_eq!(change_over(&points[..5], 7), None);
        assert_eq!(change_over(&[], 7), None);
    }

    #[test]
    fn one_failed_chunk_keeps_the_performance_that_loaded() {
        const SPARK: &str = r#"{"spark":{"result":[{"symbol":"S0","response":[{"timestamp":[0,2592000],"indicators":{"quote":[{"close":[100,110]}]}}]}]}}"#;
        let quotes = || (0..40).map(|i| HeatQuote { symbol: format!("S{i}"), ..Default::default() }).collect::<Vec<_>>();
        let fill = |url: &str, rows: &mut [HeatQuote]| tauri::async_runtime::block_on(fill_perf(&Analysts::signed_in(), url, rows));
        let (url, hits) = crate::feeds::quote::tests::serve_with(|request| {
            if request.contains("S20") { ("500 Internal Server Error".into(), String::new()) } else { ("200 OK".into(), SPARK.into()) }
        });
        let mut rows = quotes();
        fill(&url, &mut rows).unwrap();
        assert_eq!(hits.load(std::sync::atomic::Ordering::SeqCst), 2);
        assert!((rows[0].perf_1m.unwrap() - 10.0).abs() < 1e-9);
        assert!(rows[20..].iter().all(|r| r.perf_1w.is_none() && r.perf_1m.is_none()));

        let (url, _) = crate::feeds::quote::tests::serve_with(|_| ("500 Internal Server Error".into(), String::new()));
        assert_eq!(fill(&url, &mut quotes()).unwrap_err(), "HTTP 500");
    }

    #[test]
    fn parse_spark_skips_nulls_and_bad_rows() {
        let body = br#"{"spark":{"result":[
            {"symbol":"AAA","response":[{"timestamp":[0,86400,604800,691200],"indicators":{"quote":[{"close":[50.0,null,100.0,110.0]}]}}]},
            {"symbol":"BBB","response":[{"meta":{}}]}]}}"#;
        let got = parse_spark(body).unwrap();
        assert_eq!(got.len(), 1);
        let (w, m) = got["AAA"];
        assert!((w.unwrap() - 120.0).abs() < 1e-9);
        assert_eq!(m, None);
        assert!(parse_spark(b"{}").is_err());
    }
}
