use std::collections::HashMap;

use futures_util::future::try_join_all;
use serde_json::Value;

use crate::analyst::Analysts;
use crate::sp500::{self, HeatQuote};

const SPARK_URL: &str = "https://query1.finance.yahoo.com/v7/finance/spark";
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

fn change_over(points: &[(i64, f64)], days: i64) -> Option<f64> {
    let &(t, last) = points.last()?;
    let &(_, base) = points.iter().rfind(|(at, _)| *at <= t - days * DAY)?;
    (base > 0.0).then(|| (last / base - 1.0) * 100.0)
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

async fn fill_perf(analysts: &Analysts, rows: &mut [HeatQuote]) -> Result<(), String> {
    let symbols: Vec<String> = rows.iter().map(|r| r.symbol.clone()).collect();
    let mut found = HashMap::new();
    for group in symbols.chunks(SPARK_CHUNK * SPARK_PARALLEL) {
        let bodies = try_join_all(group.chunks(SPARK_CHUNK).map(|chunk| {
            let joined = chunk.join(",");
            async move { analysts.request(SPARK_URL, &[("symbols", joined.as_str()), ("range", "3mo"), ("interval", "1d")]).await }
        }))
        .await?;
        for body in bodies {
            found.extend(parse_spark(&body)?);
        }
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
        fill_perf(analysts, &mut out).await?;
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
