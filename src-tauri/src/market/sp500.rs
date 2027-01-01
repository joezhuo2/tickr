
use futures_util::future::try_join_all;
use serde::Serialize;
use serde_json::Value;

use crate::company::analyst::Analysts;
use crate::market::overview::QUOTE_URL;

// shortcut: static constituent list, refresh when the index changes
pub(crate) const LIST: &str = include_str!("sp500.txt");
const CHUNK: usize = 100;

pub(crate) type Row = (&'static str, &'static str, &'static str);

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct HeatQuote {
    pub symbol: String,
    pub name: String,
    pub sector: String,
    pub price: f64,
    pub change_pct: f64,
    pub market_cap: f64,
    pub volume: Option<f64>,
    pub perf_1w: Option<f64>,
    pub perf_1m: Option<f64>,
}

fn constituents() -> Vec<Row> {
    rows(LIST)
}

pub(crate) fn rows(list: &'static str) -> Vec<Row> {
    let mut sector = "";
    list.lines()
        .filter_map(|l| {
            let l = l.trim();
            if let Some(s) = l.strip_prefix('#') {
                sector = s;
                return None;
            }
            let (symbol, name) = l.split_once('|')?;
            Some((symbol, name, sector))
        })
        .collect()
}

fn parse(body: &[u8], rows: &[Row]) -> Result<Vec<HeatQuote>, String> {
    let v: Value = serde_json::from_slice(body).map_err(|e| format!("bad response: {e}"))?;
    let quotes = v["quoteResponse"]["result"].as_array().ok_or("no quotes")?;
    let finite = |v: &Value| v.as_f64().filter(|x| x.is_finite());
    Ok(rows
        .iter()
        .filter_map(|(symbol, name, sector)| {
            let q = quotes.iter().find(|q| q["symbol"] == *symbol)?;
            Some(HeatQuote {
                symbol: symbol.to_string(),
                name: name.to_string(),
                sector: sector.to_string(),
                price: finite(&q["regularMarketPrice"])?,
                change_pct: finite(&q["regularMarketChangePercent"])?,
                market_cap: finite(&q["marketCap"]).filter(|c| *c > 0.0)?,
                volume: finite(&q["regularMarketVolume"]),
                perf_1w: None,
                perf_1m: None,
            })
        })
        .collect())
}

pub fn symbols() -> Vec<&'static str> {
    constituents().into_iter().map(|r| r.0).collect()
}

fn sector_rows(symbol: &str) -> Vec<Row> {
    let rows = constituents();
    let Some(sector) = rows.iter().find(|r| r.0.eq_ignore_ascii_case(symbol)).map(|r| r.2) else {
        return Vec::new();
    };
    rows.into_iter().filter(|r| r.2 == sector).collect()
}

pub async fn peers(analysts: &Analysts, symbol: &str) -> Result<Vec<HeatQuote>, String> {
    let rows = sector_rows(symbol.trim());
    if rows.is_empty() {
        return Ok(Vec::new());
    }
    quotes(analysts, &rows).await
}

pub(crate) async fn quotes(analysts: &Analysts, rows: &[Row]) -> Result<Vec<HeatQuote>, String> {
    let bodies = try_join_all(rows.chunks(CHUNK).map(|chunk| {
        let symbols = chunk.iter().map(|(s, _, _)| *s).collect::<Vec<_>>().join(",");
        async move { analysts.request(QUOTE_URL, &[("symbols", symbols.as_str())]).await }
    }))
    .await?;
    let mut out = Vec::with_capacity(rows.len());
    for (chunk, body) in rows.chunks(CHUNK).zip(bodies) {
        out.extend(parse(&body, chunk)?);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn list_is_unique_and_sectored() {
        let rows = constituents();
        assert!(rows.len() > 480);
        assert!(rows.iter().all(|(s, n, g)| !s.is_empty() && !n.is_empty() && !g.is_empty()));
        assert_eq!(rows.iter().map(|r| r.0).collect::<std::collections::HashSet<_>>().len(), rows.len());
    }

    #[test]
    fn symbols_match_constituents() {
        let all = symbols();
        assert_eq!(all.len(), constituents().len());
        assert!(all.contains(&"AAPL") && all.contains(&"BRK-B"));
    }

    #[test]
    fn sector_rows_share_the_symbols_sector() {
        let rows = sector_rows("aapl");
        assert!(rows.iter().any(|r| r.0 == "MSFT"));
        assert!(rows.iter().all(|r| r.2 == "Information Technology"));
        assert!(!rows.iter().any(|r| r.0 == "JPM"));
        assert!(sector_rows("NOPE").is_empty());
    }

    #[test]
    fn parse_skips_missing_quotes() {
        let rows: Vec<Row> = vec![("AAA", "Alpha", "Tech"), ("BBB", "Beta", "Tech"), ("CCC", "Gamma", "Tech")];
        let body = br#"{"quoteResponse":{"result":[
            {"symbol":"AAA","regularMarketPrice":10.5,"regularMarketChangePercent":-1.5,"marketCap":2e9},
            {"symbol":"BBB","regularMarketPrice":3.0,"regularMarketChangePercent":0.5}]}}"#;
        let got = parse(body, &rows).unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].symbol, "AAA");
        assert_eq!(got[0].market_cap, 2e9);
        assert!(parse(b"{}", &rows).is_err());
    }
}
