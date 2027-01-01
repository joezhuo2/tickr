use serde::Serialize;
use serde_json::Value;

use crate::company::analyst::Analysts;

pub const QUOTE_URL: &str = "https://query1.finance.yahoo.com/v7/finance/quote";
const SCREENER_URL: &str = "https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved";
const MOVERS: &str = "100";

const INDICES: &[(&str, &str)] =
    &[("^GSPC", "S&P 500"), ("^IXIC", "Nasdaq"), ("^DJI", "Dow"), ("^RUT", "Russell 2000"), ("^VIX", "VIX")];
const MACRO: &[(&str, &str)] = &[
    ("^TNX", "10y Treasury yield"),
    ("CL=F", "Crude oil"),
    ("ES=F", "S&P 500 futures"),
    ("GC=F", "Gold"),
    ("DX-Y.NYB", "US dollar index"),
    ("EURUSD=X", "EUR/USD"),
    ("USDJPY=X", "USD/JPY"),
    ("GBPUSD=X", "GBP/USD"),
    ("BTC-USD", "Bitcoin"),
];
const SECTORS: &[(&str, &str)] = &[
    ("XLK", "Technology"),
    ("XLF", "Financials"),
    ("XLV", "Health care"),
    ("XLY", "Consumer discretionary"),
    ("XLC", "Communication"),
    ("XLI", "Industrials"),
    ("XLP", "Consumer staples"),
    ("XLE", "Energy"),
    ("XLU", "Utilities"),
    ("XLRE", "Real estate"),
    ("XLB", "Materials"),
];

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Mover {
    pub symbol: String,
    pub name: String,
    pub price: Option<f64>,
    pub change_pct: Option<f64>,
    pub volume: Option<f64>,
    pub open: Option<f64>,
    pub prev_close: Option<f64>,
    pub high_52w: Option<f64>,
    pub low_52w: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Market {
    pub indices: Vec<Mover>,
    pub macros: Vec<Mover>,
    pub sectors: Vec<Mover>,
    pub gainers: Vec<Mover>,
    pub losers: Vec<Mover>,
    pub actives: Vec<Mover>,
    pub failed: Vec<&'static str>,
}

fn num(v: &Value) -> Option<f64> {
    v.as_f64().filter(|x| x.is_finite())
}

fn mover(q: &Value, name: Option<&str>) -> Option<Mover> {
    let symbol = q["symbol"].as_str()?;
    let name = name.or(q["shortName"].as_str()).or(q["longName"].as_str()).unwrap_or(symbol);
    Some(Mover {
        symbol: symbol.to_string(),
        name: name.to_string(),
        price: num(&q["regularMarketPrice"]),
        change_pct: num(&q["regularMarketChangePercent"]),
        volume: num(&q["regularMarketVolume"]),
        open: num(&q["regularMarketOpen"]),
        prev_close: num(&q["regularMarketPreviousClose"]),
        high_52w: num(&q["fiftyTwoWeekHigh"]),
        low_52w: num(&q["fiftyTwoWeekLow"]),
    })
}

fn json(body: &[u8]) -> Result<Value, String> {
    serde_json::from_slice(body).map_err(|e| format!("bad response: {e}"))
}

pub fn parse_quotes(body: &[u8], names: &[(&str, &str)]) -> Result<Vec<Mover>, String> {
    let v = json(body)?;
    let quotes = v["quoteResponse"]["result"].as_array().ok_or("no quotes")?;
    Ok(names
        .iter()
        .filter_map(|(sym, name)| mover(quotes.iter().find(|q| q["symbol"] == *sym)?, Some(name)))
        .collect())
}

pub fn parse_screener(body: &[u8]) -> Result<Vec<Mover>, String> {
    let v = json(body)?;
    let quotes = v["finance"]["result"][0]["quotes"].as_array().ok_or("no movers")?;
    Ok(quotes.iter().filter_map(|q| mover(q, None)).collect())
}

fn keep<T: Default>(failed: &mut Vec<&'static str>, names: &[&'static str], result: Result<T, String>) -> T {
    result.unwrap_or_else(|e| {
        log::warn!("market {}: {e}", names.join(", "));
        failed.extend(names);
        T::default()
    })
}

fn quote_lists(body: &[u8]) -> Result<[Vec<Mover>; 3], String> {
    let mut sectors = parse_quotes(body, SECTORS)?;
    sectors.sort_by(|a, b| b.change_pct.unwrap_or(f64::MIN).total_cmp(&a.change_pct.unwrap_or(f64::MIN)));
    Ok([parse_quotes(body, INDICES)?, parse_quotes(body, MACRO)?, sectors])
}

pub async fn fetch(analysts: &Analysts) -> Result<Market, String> {
    fetch_from(analysts, QUOTE_URL, SCREENER_URL).await
}

async fn fetch_from(analysts: &Analysts, quote_url: &str, screener_url: &str) -> Result<Market, String> {
    let symbols = [INDICES, MACRO, SECTORS].concat().iter().map(|(s, _)| *s).collect::<Vec<_>>().join(",");
    let q = [("symbols", symbols.as_str())];
    let up = [("scrIds", "day_gainers"), ("count", MOVERS)];
    let down = [("scrIds", "day_losers"), ("count", MOVERS)];
    let active = [("scrIds", "most_actives"), ("count", MOVERS)];
    let (quotes, gainers, losers, actives) = tokio::join!(
        analysts.request(quote_url, &q),
        analysts.request(screener_url, &up),
        analysts.request(screener_url, &down),
        analysts.request(screener_url, &active),
    );
    let quotes = quotes.and_then(|b| quote_lists(&b));
    let [gainers, losers, actives] = [gainers, losers, actives].map(|r| r.and_then(|b| parse_screener(&b)));
    if let (Err(e), Err(_), Err(_), Err(_)) = (&quotes, &gainers, &losers, &actives) {
        return Err(e.clone());
    }
    let mut failed = Vec::new();
    let [indices, macros, sectors] = keep(&mut failed, &["indices", "macros", "sectors"], quotes);
    Ok(Market {
        indices,
        macros,
        sectors,
        gainers: keep(&mut failed, &["gainers"], gainers),
        losers: keep(&mut failed, &["losers"], losers),
        actives: keep(&mut failed, &["actives"], actives),
        failed,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const QUOTES: &[u8] = include_bytes!("../../../fixtures/market-quotes.json");
    const GAINERS: &[u8] = include_bytes!("../../../fixtures/market-gainers.json");

    #[test]
    fn quotes_follow_the_list_and_skip_missing() {
        let got = parse_quotes(QUOTES, &[("^VIX", "VIX"), ("NOPE", "x"), ("^GSPC", "S&P 500")]).unwrap();
        let syms: Vec<_> = got.iter().map(|m| m.symbol.as_str()).collect();
        assert_eq!(syms, ["^VIX", "^GSPC"]);
        assert_eq!(got[1].name, "S&P 500");
        assert_eq!(got[1].price, Some(7663.43));
        assert!((got[1].change_pct.unwrap() + 1.2084272).abs() < 1e-9);
    }

    #[test]
    fn screener_movers() {
        let got = parse_screener(GAINERS).unwrap();
        assert_eq!(got.len(), 5);
        assert!(got.iter().all(|m| m.change_pct.unwrap() > 0.0 && !m.name.is_empty()));
    }

    #[test]
    fn a_failed_list_is_named_and_the_rest_is_kept() {
        let load = |bad: &'static [&'static str]| {
            let (url, _) = crate::feeds::quote::tests::serve_with(move |request| {
                let body = if request.contains("scrIds") { GAINERS } else { QUOTES };
                if bad.iter().any(|b| request.contains(b)) { ("500 Internal Server Error".into(), String::new()) } else { ("200 OK".into(), String::from_utf8_lossy(body).into_owned()) }
            });
            tauri::async_runtime::block_on(fetch_from(&Analysts::signed_in(), &url, &url))
        };
        let m = load(&["day_losers"]).unwrap();
        assert_eq!(m.failed, ["losers"]);
        assert!(m.losers.is_empty() && !m.gainers.is_empty() && !m.actives.is_empty() && !m.indices.is_empty());
        assert_eq!(serde_json::to_value(&m).unwrap()["failed"], serde_json::json!(["losers"]));
        assert_eq!(load(&["symbols="]).unwrap().failed, ["indices", "macros", "sectors"]);
        assert!(load(&[]).unwrap().failed.is_empty());
        assert_eq!(load(&["GET"]).unwrap_err(), "HTTP 500");
    }

    #[test]
    #[ignore]
    fn live_market() {
        let m = tauri::async_runtime::block_on(fetch(&Analysts::new())).unwrap();
        assert_eq!(m.indices.len(), INDICES.len(), "{m:?}");
        assert_eq!(m.sectors.len(), SECTORS.len());
        assert!(m.sectors.windows(2).all(|w| w[0].change_pct >= w[1].change_pct));
        assert!(!m.gainers.is_empty() && !m.losers.is_empty() && !m.actives.is_empty());
    }

    #[test]
    fn bad_bodies_are_errors() {
        assert!(parse_quotes(b"{}", INDICES).is_err());
        assert!(parse_screener(br#"{"finance":{"result":null}}"#).is_err());
    }
}
