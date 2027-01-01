use std::sync::Arc;

use tauri::State;

use crate::analysis::Analysis;
use crate::bars::{barcache, barimport};
use crate::feeds::quote::{self, Candle, Chart};
use crate::state::{lock, now_secs, Shared};

#[tauri::command]
pub async fn get_chart(shared: State<'_, Arc<Shared>>, symbol: String, range: String, interval: String, extended: bool, overnight: Option<bool>, secondary: Option<bool>) -> Result<Chart, String> {
    if let Some(name) = barimport::csv_name(&symbol) { return crate::bars::csvchart::chart(shared.inner(), &symbol, name, &range, &interval, extended).await; }
    let revision = shared.revision();
    let mut chart = match crate::feeds::provider::Provider::current(&shared).fetch_chart(&shared.http, &symbol, &range, &interval, extended).await {
        Ok(chart) => chart,
        Err(e) => return imported_chart(shared.inner(), &symbol, &range, &interval, extended).await.ok_or(e),
    };
    if secondary != Some(true) && barcache::cacheable(&chart.interval) {
        let _bars = lock(&shared.bar_cache);
        barcache::record(&barcache::dir(&shared.settings_path), &barcache::key(&chart.source, &chart.meta.symbol, &chart.interval, chart.extended), &chart.interval, &chart.candles, now_secs());
    }
    if overnight == Some(true) { crate::feeds::provider::add_overnight(&shared.http, &mut chart).await; }
    let _settings = lock(&shared.settings);
    if shared.revision() != revision { return Err("Market data settings changed; try again".into()); }
    if secondary != Some(true) { *lock(&shared.last_chart) = Some(chart.clone()); }
    Ok(chart)
}

#[tauri::command]
pub async fn get_history(shared: State<'_, Arc<Shared>>, symbol: String, interval: String, start: i64, end: i64, pick: Option<f64>) -> Result<Chart, String> {
    let revision = shared.revision();
    let chart = if barimport::secs(&interval).is_some() {
        intraday_history(shared.inner(), &symbol, &interval, start, end, pick.unwrap_or(0.5)).await?
    } else {
        crate::feeds::provider::Provider::current(&shared).fetch_period(&shared.http, &symbol, &interval, start, end).await?
    };
    let _settings = lock(&shared.settings);
    if shared.revision() != revision { return Err("Market data settings changed; try again".into()); }
    *lock(&shared.history) = Some(chart.clone());
    Ok(chart)
}

#[tauri::command]
pub async fn get_older(shared: State<'_, Arc<Shared>>, symbol: String, interval: String, start: i64, end: i64, extended: bool) -> Result<Vec<Candle>, String> {
    let symbol = symbol.trim().to_uppercase();
    if let Some(name) = barimport::csv_name(&symbol) { return crate::bars::csvchart::older(shared.inner(), name, &interval, start, end, extended).await; }
    let provider = crate::feeds::provider::Provider::current(&shared);
    let result = provider.fetch_older(&shared.http, &symbol, &interval, start, end, extended).await;
    if !barcache::cacheable(&interval) { return result.map(|(_, candles)| candles); }
    let prepost = extended && interval.ends_with('m');
    let dir = barcache::dir(&shared.settings_path);
    let result = {
        let _bars = lock(&shared.bar_cache);
        match result {
            Ok((source, candles)) if !candles.is_empty() => {
                barcache::record(&dir, &barcache::key(source, &symbol, &interval, prepost), &interval, &candles, now_secs());
                return Ok(candles);
            }
            other => {
                let cached = barcache::older_slice(&barcache::load(&dir, &barcache::key(provider.bar_source(&symbol), &symbol, &interval, prepost)), start, end);
                if !cached.is_empty() { return Ok(cached); }
                other
            }
        }
    };
    let imported = with_imports(shared.inner(), &symbol, &interval, prepost, move |bars| barcache::older_slice(&bars, start, end)).await?;
    if imported.is_empty() { result.map(|(_, candles)| candles) } else { Ok(imported) }
}

#[tauri::command]
pub async fn get_dividends(shared: State<'_, Arc<Shared>>, symbol: String) -> Result<Vec<quote::Dividend>, String> {
    quote::fetch_chart(&shared.http, &symbol, "max", "1mo", false).await.map(|c| c.dividends)
}

#[derive(serde::Serialize)]
pub struct Bars {
    bars: Vec<Candle>,
    failed: Option<String>,
}

impl From<Vec<Candle>> for Bars {
    fn from(bars: Vec<Candle>) -> Self { Self { bars, failed: None } }
}

#[tauri::command]
pub async fn get_bars(shared: State<'_, Arc<Shared>>, symbol: String, interval: String, start: i64, end: i64, extended: bool) -> Result<Bars, String> {
    let symbol = symbol.trim().to_uppercase();
    if end <= start { return Err("bad date range".into()); }
    if let Some(name) = barimport::csv_name(&symbol) { return crate::bars::csvchart::range(shared.inner(), name, &interval, start, end, extended).await.map(Bars::from); }
    let provider = crate::feeds::provider::Provider::current(&shared);
    let empty = format!("No {interval} bars for {symbol} in that range");
    let Some(secs) = barimport::chart_secs(&interval) else {
        let mut candles = provider.fetch_period(&shared.http, &symbol, &interval, start, end).await?.candles;
        if candles.len() > barimport::RANGE_CAP { candles.drain(..candles.len() - barimport::RANGE_CAP); }
        return if candles.is_empty() { Err(empty) } else { Ok(candles.into()) };
    };
    let cache = barcache::dir(&shared.settings_path);
    let (sh, dir, key) = (shared.inner().clone(), cache.clone(), barcache::key(provider.bar_source(&symbol), &symbol, &interval, extended));
    let iv = interval.clone();
    let (imported, cached, from) = with_imports(shared.inner(), &symbol, &interval, extended, move |imported| {
        let cached = { let _bars = lock(&sh.bar_cache); barcache::load(&dir, &key) };
        let from = barimport::fetch_from(&imported, &iv, secs, start, end);
        (barimport::merge_range(&imported, &[], start, end), cached, from)
    }).await?;
    let (mut source, mut fresh, mut failed) = ("", Vec::new(), None);
    if from < end {
        match provider.fetch_older(&shared.http, &symbol, &interval, from, end, extended).await {
            Ok((s, f)) => (source, fresh) = (s, f),
            Err(e) => failed = Some(e),
        }
    }
    let (sh, iv, sym) = (shared.inner().clone(), interval.clone(), symbol.clone());
    let bars = tauri::async_runtime::spawn_blocking(move || {
        if !fresh.is_empty() {
            let _bars = lock(&sh.bar_cache);
            barcache::record(&cache, &barcache::key(source, &sym, &iv, extended), &iv, &fresh, now_secs());
        }
        let cached = if barcache::split_changed(&cached, &fresh) { Vec::new() } else { cached };
        barimport::merge_range(&barimport::merge_range(&imported, &cached, start, end), &fresh, start, end)
    }).await.map_err(|e| e.to_string())?;
    match (bars.is_empty(), failed) {
        (false, failed) => Ok(Bars { bars, failed }),
        (true, Some(e)) => Err(format!("{empty}: {e}")),
        (true, None) => Err(empty),
    }
}

async fn with_imports<T: Send + 'static>(shared: &Arc<Shared>, symbol: &str, interval: &str, extended: bool, f: impl FnOnce(Vec<Candle>) -> T + Send + 'static) -> Result<T, String> {
    let source = crate::feeds::provider::Provider::current(shared).bar_source(symbol);
    let (shared, symbol, interval) = (shared.clone(), symbol.to_string(), interval.to_string());
    tauri::async_runtime::spawn_blocking(move || f(barimport::series(&barimport::dir(&shared.settings_path), &symbol, &interval, source, extended, &shared.imports)))
        .await
        .map_err(|e| e.to_string())
}

pub(crate) fn is_formula(symbol: &str) -> bool {
    symbol.contains(['/', '*', '+', ':']) && barimport::csv_name(symbol).is_none()
}

async fn unquoted_chart(shared: &Arc<Shared>, symbol: &str, range: &str, interval: &str, extended: bool, candles: Option<&[Candle]>, meta: Option<quote::Meta>) -> Result<Chart, String> {
    if let Some(name) = barimport::csv_name(symbol) { return crate::bars::csvchart::chart(shared, symbol, name, range, interval, extended).await; }
    let (interval, prepost) = quote::resolve_interval(range, interval, extended).ok_or_else(|| format!("{range} is not a chart range"))?;
    let candles = candles.filter(|c| !c.is_empty()).ok_or_else(|| format!("No bars for {symbol} to analyze"))?;
    let mut chart = shown_chart("window", symbol, range, interval, prepost, candles.to_vec());
    if let Some(meta) = meta { chart.meta = meta; }
    Ok(chart)
}

fn shown_chart(source: &str, symbol: &str, range: &str, interval: &str, extended: bool, candles: Vec<Candle>) -> Chart {
    let last = candles[candles.len() - 1];
    Chart {
        source: source.into(),
        meta: quote::Meta { price: last.c, market_time: last.t, ..barimport::fallback_meta(symbol) },
        range: range.into(),
        interval: interval.into(),
        extended,
        candles,
        dividends: Vec::new(),
        splits: Vec::new(),
        last_bar_time: Some(last.t),
        delay_secs: None,
        overnight: false,
        overnight_note: None,
    }
}

async fn imported_chart(shared: &Arc<Shared>, symbol: &str, range: &str, interval: &str, extended: bool) -> Option<Chart> {
    let (interval, prepost) = quote::resolve_interval(range, interval, extended)?;
    barimport::chart_secs(interval)?;
    let symbol = barimport::clean_symbol(symbol).ok()?;
    let r = range.to_string();
    let candles = with_imports(shared, &symbol, interval, prepost, move |bars| barimport::chart_tail(&bars, &r)).await.ok()?;
    (!candles.is_empty()).then(|| shown_chart("import", &symbol, range, interval, prepost, candles))
}

async fn intraday_history(shared: &Arc<Shared>, symbol: &str, interval: &str, start: i64, end: i64, pick: f64) -> Result<Chart, String> {
    let symbol = symbol.trim().to_uppercase();
    let provider = crate::feeds::provider::Provider::current(shared);
    let imported = with_imports(shared, &symbol, interval, true, |bars| bars).await?;
    let (source, bars) = if imported.iter().any(|c| c.t >= start && c.t < end) {
        ("import", imported)
    } else {
        let fetched = provider.fetch_older(&shared.http, &symbol, interval, start.max(end - barimport::fetch_span(interval)), end, false).await;
        let cache = barcache::dir(&shared.settings_path);
        let saved_source = provider.bar_source(&symbol);
        let _bars = lock(&shared.bar_cache);
        let saved = barcache::load(&cache, &barcache::key(saved_source, &symbol, interval, false));
        match fetched {
            Ok((source, fresh)) if !fresh.is_empty() => {
                barcache::record(&cache, &barcache::key(source, &symbol, interval, false), interval, &fresh, now_secs());
                (source, barcache::merge(&saved, &fresh))
            }
            _ if !saved.is_empty() => (saved_source, saved),
            Ok(_) => return Err(format!("No {interval} bars for {symbol}")),
            Err(e) => return Err(e),
        }
    };
    let candles = barimport::window(&bars, start, end, pick);
    let Some(last) = candles.last().copied().filter(|_| candles.len() >= 2) else {
        return Err(format!("No {interval} bars for {symbol} in that range; import a CSV to practice further back"));
    };
    let meta = quote::fetch_chart(&shared.http, &symbol, "5d", "1d", false).await.map(|c| c.meta).unwrap_or_else(|_| barimport::fallback_meta(&symbol));
    Ok(Chart {
        source: source.into(),
        meta: quote::Meta { price: last.c, market_time: last.t, prev_close: None, ..meta },
        range: quote::PERIOD_RANGE.into(),
        interval: interval.into(),
        extended: false,
        candles,
        dividends: Vec::new(),
        splits: Vec::new(),
        last_bar_time: Some(last.t),
        delay_secs: None,
        overnight: false,
        overnight_note: None,
    })
}

#[tauri::command]
pub async fn import_bars(shared: State<'_, Arc<Shared>>, name: String, text: String) -> Result<barimport::Imported, String> {
    let dir = barimport::dir(&shared.settings_path);
    tauri::async_runtime::spawn_blocking(move || barimport::import(&dir, &name, &text)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_bar_imports(shared: State<'_, Arc<Shared>>) -> Result<Vec<barimport::Series>, String> {
    let dir = barimport::dir(&shared.settings_path);
    tauri::async_runtime::spawn_blocking(move || barimport::list(&dir)).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_bar_import(shared: State<'_, Arc<Shared>>, symbol: String, interval: String) -> Result<(), String> {
    shared.imports.clear();
    barimport::delete(&barimport::dir(&shared.settings_path), &symbol, &interval)
}

#[tauri::command]
pub fn clear_bar_cache(shared: State<'_, Arc<Shared>>) -> Result<(), String> {
    let _bars = lock(&shared.bar_cache);
    match std::fs::remove_dir_all(barcache::dir(&shared.settings_path)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("Could not clear cached history: {e}")),
        _ => Ok(()),
    }
}

fn history_for(shared: &Shared, symbol: &str, interval: &str) -> Result<Chart, String> {
    lock(&shared.history)
        .clone()
        .filter(|c| c.meta.symbol.eq_ignore_ascii_case(symbol.trim()) && c.interval == interval)
        .ok_or_else(|| "No history loaded for this symbol; start a new setup".into())
}

/// Technical analysis of the chart on screen.
/// Reuses the last fetched chart when it matches, so the analysis covers the
/// same candles the window shows; fetches otherwise.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn analyze(shared: State<'_, Arc<Shared>>, symbol: String, range: String, interval: String, extended: bool, overnight: Option<bool>, until: Option<i64>, candles: Option<Vec<Candle>>, meta: Option<serde_json::Value>, secondary: Option<bool>) -> Result<Analysis, String> {
    let revision = shared.revision();
    let meta = meta.and_then(|m| serde_json::from_value(m).ok());
    let cached = if range == quote::PERIOD_RANGE {
        Some(history_for(&shared, &symbol, &interval)?)
    } else {
        lock(&shared.last_chart)
            .clone()
            .filter(|c| c.meta.symbol.eq_ignore_ascii_case(symbol.trim()) && c.range == range
                && quote::resolve_interval(&range, &interval, extended).is_some_and(|(i, p)| c.interval == i && c.extended == p)
                && c.overnight == (overnight == Some(true) && crate::feeds::provider::overnight_applies(c)))
    };
    let chart = match cached {
        Some(c) => c,
        None if barimport::csv_name(&symbol).is_some() || is_formula(&symbol) => unquoted_chart(shared.inner(), &symbol, &range, &interval, extended, candles.as_deref(), meta).await?,
        None => match crate::feeds::provider::Provider::current(&shared).fetch_chart(&shared.http, &symbol, &range, &interval, extended).await {
            Ok(mut c) => {
                if overnight == Some(true) { crate::feeds::provider::add_overnight(&shared.http, &mut c).await; }
                let _settings = lock(&shared.settings);
                if shared.revision() != revision { return Err("Market data settings changed; try again".into()); }
                if secondary != Some(true) { *lock(&shared.last_chart) = Some(c.clone()); }
                c
            }
            Err(e) => match imported_chart(shared.inner(), &symbol, &range, &interval, extended).await {
                Some(c) => c,
                None => unquoted_chart(shared.inner(), &symbol, &range, &interval, extended, candles.as_deref(), meta).await.map_err(|_| e)?,
            },
        },
    };
    let chart = match candles {
        Some(candles) => Chart { last_bar_time: candles.last().map(|c| c.t), candles, ..chart },
        None => chart,
    };
    let chart = match until {
        Some(t) => crate::analysis::reveal_until(&chart, t),
        None => chart,
    };
    let config = lock(&shared.settings).indicators.clone();
    let mut analysis = crate::analysis::analyze_with_config(&chart, &config).inspect_err(|e| log::info!("analyze {symbol} {range}: {e}"))?;
    if let Some(day) = crate::analysis::single_day(&chart).filter(|_| config.levels.visible && !is_formula(&symbol)) {
        let daily = match barimport::csv_name(&symbol) {
            Some(name) => crate::bars::csvchart::chart(shared.inner(), &symbol, name, "1mo", "1d", false).await,
            None => crate::feeds::provider::Provider::current(&shared).fetch_chart(&shared.http, &symbol, "1mo", "1d", false).await,
        };
        if let Ok(daily) = daily {
            crate::analysis::fill_prior_day(&mut analysis, &daily, day);
        }
    }
    Ok(analysis)
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::init::init_payload;

    #[test]
    fn history_is_kept_apart_from_the_live_chart() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        assert!(history_for(&shared, "AAPL", "1d").is_err());
        let chart = quote::parse_period(include_bytes!("../../../fixtures/chart-period-1d.json"), "1d", 1735689600, 1743465600).unwrap();
        *lock(&shared.history) = Some(chart.clone());
        assert_eq!(history_for(&shared, " aapl ", "1d").unwrap(), chart);
        assert!(history_for(&shared, "AAPL", "1wk").is_err());
        assert!(history_for(&shared, "MSFT", "1d").is_err());
        assert!(lock(&shared.last_chart).is_none());
        assert!(init_payload(&shared).chart.is_none());
    }

    #[test]
    fn analyzes_ratio_spread_economic_and_imported_charts_from_what_is_shown() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Arc::new(Shared::new(dir.path().join("settings.json"), Default::default()));
        let candles: Vec<Candle> = (0..80).map(|i| Candle { t: 1_700_000_000 + i * 86_400, o: 1.0, h: 2.0, l: 0.5, c: 1.0 + i as f64 / 100.0, v: 0.0 }).collect();
        let meta = quote::Meta { gmtoffset: 3600, timezone: "Europe/Berlin".into(), ..barimport::fallback_meta("SAP.DE/SIE.DE") };
        tauri::async_runtime::block_on(async {
            for symbol in ["NVDA/SPY", "FRED:CPIAUCSL", "NVDA-SPY"] {
                let chart = unquoted_chart(&shared, symbol, "6mo", "1d", false, Some(&candles), None).await.unwrap();
                assert_eq!((chart.meta.symbol.as_str(), chart.candles.len(), chart.meta.price), (symbol, 80, candles[79].c));
                assert!(crate::analysis::analyze_with_config(&chart, &Default::default()).is_ok());
            }
            let chart = unquoted_chart(&shared, "SAP.DE/SIE.DE", "6mo", "1d", false, Some(&candles), Some(meta)).await.unwrap();
            assert_eq!(chart.meta.gmtoffset, 3600);
            assert!(unquoted_chart(&shared, "NVDA/SPY", "6mo", "1d", false, None, None).await.is_err());
            barimport::import(&barimport::dir(&shared.settings_path), "MYTEST", "time,open,high,low,close\n2025-01-06 15:00:00,1,2,0.5,1.5\n2025-01-06 15:05:00,1.5,2,1,1.8\n2025-01-06 15:10:00,1.8,2,1,1.9\n").unwrap();
            assert_eq!(unquoted_chart(&shared, "CSV:MYTEST", "5d", "5m", false, None, None).await.unwrap().candles.len(), 3);
        });
        assert!(is_formula("NVDA/SPY") && is_formula("FRED:CPIAUCSL") && !is_formula("AAPL") && !is_formula("CSV:A+B"));
    }

    #[test]
    fn tray_extended_setting_does_not_change_chart_candles() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        let mut chart = quote::parse_chart(include_bytes!("../../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
        chart.extended = true;
        *lock(&shared.last_chart) = Some(chart);
        lock(&shared.settings).show_extended = false;
        assert!(init_payload(&shared).chart.is_some());
        lock(&shared.settings).chart_extended_hours = false;
        lock(&shared.settings).show_extended = true;
        assert!(init_payload(&shared).chart.is_none());
    }
}
