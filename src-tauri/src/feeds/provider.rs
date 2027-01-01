use crate::feeds::alpaca::{self, AlpacaCreds};
use crate::feeds::quote::{self, Candle, Chart, Quote};
use crate::state::{lock, Shared};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Feed { Iex, Sip }

impl Feed {
    pub fn parse(s: &str) -> Result<Self, String> {
        match s { "iex" => Ok(Self::Iex), "sip" => Ok(Self::Sip), _ => Err("Unknown Alpaca feed".into()) }
    }
    pub fn name(self) -> &'static str { match self { Self::Iex => "iex", Self::Sip => "sip" } }
    pub fn source(self) -> &'static str { match self { Self::Iex => "alpaca-iex", Self::Sip => "alpaca-sip" } }
    pub fn stream_url(self) -> &'static str {
        match self { Self::Iex => "wss://stream.data.alpaca.markets/v2/iex", Self::Sip => "wss://stream.data.alpaca.markets/v2/sip" }
    }
}

#[derive(Clone, PartialEq, Eq)]
pub enum Provider { Yahoo, Alpaca(AlpacaCreds, Feed) }

pub fn eligible(symbol: &str) -> bool {
    (1..=5).contains(&symbol.len()) && symbol.bytes().all(|b| b.is_ascii_uppercase())
}

impl Provider {
    pub fn current(shared: &Shared) -> Self { lock(&shared.provider).clone() }
    pub fn load(settings: &crate::settings::Settings) -> Self {
        if settings.data_provider == "alpaca" {
            if let (Some(keys), Ok(feed)) = (alpaca::load_keys(&crate::ai::env_path()), Feed::parse(&settings.alpaca_feed)) {
                return Self::Alpaca(keys, feed);
            }
        }
        Self::Yahoo
    }
    pub async fn fetch_quote(&self, client: &reqwest::Client, symbol: &str, now: i64) -> Result<Quote, String> {
        let mut quote = quote::fetch_quote(client, symbol, now).await?;
        if let Self::Alpaca(keys, feed) = self {
            if eligible(symbol) {
                match alpaca::snapshot(client, keys, *feed, symbol).await.and_then(|v| alpaca::overlay(&mut quote, &v, *feed)) {
                    Ok(()) => {},
                    Err(e) => log::warn!("Alpaca quote: {e}; using Yahoo"),
                }
            }
        }
        Ok(quote)
    }
    pub async fn overlay_quotes(&self, client: &reqwest::Client, mut quotes: Vec<&mut Quote>) {
        let Self::Alpaca(keys, feed) = self else { return };
        quotes.retain(|q| eligible(&q.symbol));
        if quotes.is_empty() { return; }
        let symbols: Vec<String> = quotes.iter().map(|q| q.symbol.clone()).collect();
        match alpaca::snapshots(client, keys, *feed, &symbols).await {
            Ok(v) => {
                for q in quotes {
                    let snapshot = &v[q.symbol.as_str()];
                    if let Err(e) = alpaca::overlay(q, snapshot, *feed) { log::warn!("Alpaca quote {}: {e}; using Yahoo", q.symbol); }
                }
            },
            Err(e) => log::warn!("Alpaca quotes: {e}; using Yahoo"),
        }
    }
    pub fn bar_source(&self, symbol: &str) -> &'static str {
        match self { Self::Alpaca(_, feed) if eligible(symbol) => feed.source(), _ => "yahoo" }
    }
    pub async fn fetch_older(&self, client: &reqwest::Client, symbol: &str, interval: &str, start: i64, end: i64, extended: bool) -> Result<(&'static str, Vec<Candle>), String> {
        if let Self::Alpaca(keys, feed) = self {
            if eligible(symbol) {
                match alpaca::older_bars(client, keys, *feed, symbol, interval, extended && interval.ends_with('m'), (start, end)).await {
                    Ok(candles) if !candles.is_empty() => return Ok((feed.source(), candles)),
                    Ok(_) => log::warn!("Alpaca returned no older bars; using Yahoo"),
                    Err(e) => log::warn!("Alpaca older bars: {e}; using Yahoo"),
                }
            }
        }
        Ok(("yahoo", quote::fetch_older(client, symbol, interval, start, end, extended).await?.candles))
    }
    pub async fn fetch_chart(&self, client: &reqwest::Client, symbol: &str, range: &str, interval: &str, extended: bool) -> Result<Chart, String> {
        let mut chart = quote::fetch_chart(client, symbol, range, interval, extended).await?;
        self.overlay_bars(client, symbol, &mut chart).await;
        if quote::needs_last_session(&chart) {
            match quote::fetch_chart(client, symbol, "5d", &chart.interval, extended).await {
                Ok(week) => quote::fill_last_session(&mut chart, week.candles),
                Err(e) => log::warn!("last session of {symbol}: {e}"),
            }
        }
        Ok(chart)
    }
    pub async fn fetch_period(&self, client: &reqwest::Client, symbol: &str, interval: &str, start: i64, end: i64) -> Result<Chart, String> {
        let mut chart = quote::fetch_period(client, symbol, interval, start, end).await?;
        self.overlay_bars(client, symbol, &mut chart).await;
        quote::trim_period(&mut chart, start, end);
        Ok(chart)
    }
    async fn overlay_bars(&self, client: &reqwest::Client, symbol: &str, chart: &mut Chart) {
        if let Self::Alpaca(keys, feed) = self {
            if eligible(symbol) {
                let result = alpaca::bars(client, keys, *feed, chart).await;
                apply_bars(chart, result, *feed);
            }
        }
    }
}

pub fn overnight_applies(chart: &Chart) -> bool {
    chart.extended && chart.interval.ends_with('m') && chart.meta.timezone == "America/New_York" && eligible(&chart.meta.symbol)
}

pub async fn add_overnight(client: &reqwest::Client, chart: &mut Chart) {
    if !overnight_applies(chart) { return; }
    chart.overnight = true;
    let Some(start) = chart.candles.first().map(|c| c.t - 8 * 3_600) else { return };
    let Some(keys) = alpaca::load_keys(&crate::ai::env_path()) else {
        chart.overnight_note = Some("Overnight candles need Alpaca keys (Settings)".into());
        return;
    };
    match alpaca::overnight_bars(client, &keys, &chart.meta.symbol, &chart.interval, start).await {
        Ok(bars) => {
            alpaca::merge_bars(&mut chart.candles, bars);
            chart.last_bar_time = chart.candles.last().map(|c| c.t).max(chart.last_bar_time);
        },
        Err(e) => {
            log::warn!("Alpaca overnight bars: {e}");
            chart.overnight_note = Some(format!("Overnight candles unavailable: {e}"));
        },
    }
}

fn apply_bars(chart: &mut Chart, result: Result<Vec<Candle>, String>, feed: Feed) {
    match result {
        Ok(candles) if !candles.is_empty() => {
            chart.last_bar_time = candles.last().map(|c| c.t);
            let first = candles[0].t;
            if matches!(chart.interval.as_str(), "1d" | "1wk" | "1mo") {
                chart.candles.retain(|c| c.t + 43_200 < first);
                chart.candles.extend(candles);
            } else {
                chart.candles = candles;
            }
            chart.source = feed.source().into();
            chart.delay_secs = Some(0);
        },
        Ok(_) => log::warn!("Alpaca returned no bars; using Yahoo"),
        Err(e) => log::warn!("Alpaca chart: {e}; using Yahoo"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn alpaca_keeps_the_years_it_does_not_have() {
        let bar = |t: i64, c: f64| Candle { t, o: c, h: c, l: c, c, v: 1.0 };
        let mut chart = quote::parse_chart(include_bytes!("../../../fixtures/chart-1d-post.json"), "max", "1mo").unwrap();
        chart.candles = vec![bar(0, 1.0), bar(2_592_000, 2.0), bar(5_184_000, 3.0)];
        apply_bars(&mut chart, Ok(vec![bar(5_187_600, 30.0), bar(7_776_000, 40.0)]), Feed::Sip);
        assert_eq!(chart.candles.iter().map(|c| c.c).collect::<Vec<_>>(), [1.0, 2.0, 30.0, 40.0]);
        assert_eq!(chart.last_bar_time, Some(7_776_000));
    }

    #[test]
    fn chart_fallback_source() {
        let original = quote::parse_chart(include_bytes!("../../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
        for result in [Err("Alpaca HTTP 401".into()), Ok(vec![])] {
            let mut chart = original.clone();
            apply_bars(&mut chart, result, Feed::Sip);
            assert_eq!(chart, original);
            assert_eq!(chart.source, "yahoo");
        }
        let bars = alpaca::parse_bars(&serde_json::from_str(r#"{"bars":[{"t":"2026-01-02T15:00:00Z","o":1,"h":3,"l":1,"c":2,"v":42}]}"#).unwrap()).unwrap();
        for feed in [Feed::Iex, Feed::Sip] {
            let mut chart = original.clone();
            apply_bars(&mut chart, Ok(bars.clone()), feed);
            assert_eq!(chart.source, feed.source());
            assert_eq!(chart.candles, bars);
            assert_eq!(chart.last_bar_time, bars.last().map(|c| c.t));
            assert_eq!(chart.delay_secs, Some(0));
            assert_eq!(chart.range, original.range);
            assert_eq!(chart.interval, original.interval);
            assert_eq!(chart.meta, original.meta);
            assert_eq!(chart.dividends, original.dividends);
            assert_eq!(chart.splits, original.splits);
        }
    }
    #[test]
    fn overnight_only_for_extended_us_intraday() {
        let mut chart = quote::parse_chart(include_bytes!("../../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
        chart.extended = true;
        chart.meta.timezone = "America/New_York".into();
        chart.meta.symbol = "AAPL".into();
        assert!(overnight_applies(&chart));
        let changes: [fn(&mut Chart); 4] = [|c| c.extended = false, |c| c.interval = "1d".into(), |c| c.meta.symbol = "BTC-USD".into(), |c| c.meta.timezone = "America/Toronto".into()];
        for change in changes {
            let mut other = chart.clone();
            change(&mut other);
            assert!(!overnight_applies(&other));
        }
    }

    #[test]
    fn symbol_gate() {
        for s in ["A", "AAPL", "GOOGL"] { assert!(eligible(s)); }
        for s in ["", "aapl", "ABCDEF", "^GSPC", "BTC-USD", "BRK-B", "SHOP.TO", "A1", "É"] { assert!(!eligible(s)); }
    }
}
