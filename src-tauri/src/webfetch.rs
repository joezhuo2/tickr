use std::sync::Arc;
use std::time::Duration;

use tauri::State;

use crate::state::Shared;

pub const HOSTS: &[&str] = &[
    "fred.stlouisfed.org",
    "api.worldbank.org",
    "home.treasury.gov",
    "www.treasurydirect.gov",
    "api.fiscaldata.treasury.gov",
    "data-api.ecb.europa.eu",
    "api.exchange.coinbase.com",
    "api.kraken.com",
    "www.okx.com",
    "api.coingecko.com",
    "api.geckoterminal.com",
    "api.dexscreener.com",
    "news.google.com",
    "feeds.content.dowjones.io",
    "feeds.a.dj.com",
    "www.nasdaqtrader.com",
    "api.nasdaq.com",
];

pub const MAX_BYTES: usize = 16 * 1024 * 1024;

const PLAIN_AGENT: &str = concat!("tickr/", env!("CARGO_PKG_VERSION"));

pub fn allowed(url: &str) -> Result<reqwest::Url, String> {
    let parsed = reqwest::Url::parse(url).map_err(|_| "not a valid URL".to_string())?;
    if parsed.scheme() != "https" {
        return Err("only https URLs are allowed".into());
    }
    if parsed.port().is_some() || !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("URLs with a port or credentials are not allowed".into());
    }
    let host = parsed.host_str().unwrap_or_default();
    if !HOSTS.contains(&host) {
        return Err(format!("{host} is not an allowed data source"));
    }
    Ok(parsed)
}

#[tauri::command]
pub async fn fetch_public(shared: State<'_, Arc<Shared>>, url: String) -> Result<String, String> {
    let target = allowed(&url)?;
    let host = target.host_str().unwrap_or_default().to_string();
    let mut req = shared.http.get(target)
        .header(reqwest::header::ACCEPT, "application/json, text/plain, */*")
        .timeout(Duration::from_secs(25));
    if host == "fred.stlouisfed.org" {
        req = req.header(reqwest::header::USER_AGENT, PLAIN_AGENT);
    }
    let res = req.send().await.map_err(|e| format!("network: {e}"))?;
    allowed(res.url().as_str())?;
    let status = res.status();
    if !status.is_success() {
        return Err(format!("{host}: HTTP {}", status.as_u16()));
    }
    let body = res.bytes().await.map_err(|e| format!("network: {e}"))?;
    if body.len() > MAX_BYTES {
        return Err(format!("{host}: response is too large"));
    }
    Ok(String::from_utf8_lossy(&body).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_listed_https_hosts_only() {
        assert!(allowed("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10").is_ok());
        assert!(allowed("http://fred.stlouisfed.org/graph/fredgraph.csv").is_err());
        assert!(allowed("https://example.com/").is_err());
        assert!(allowed("https://fred.stlouisfed.org.evil.example/").is_err());
        assert!(allowed("https://user@api.kraken.com/0/public/Ticker").is_err());
        assert!(allowed("https://api.kraken.com:8443/0/public/Ticker").is_err());
        assert!(allowed("file:///etc/passwd").is_err());
        assert!(allowed("not a url").is_err());
    }
}
