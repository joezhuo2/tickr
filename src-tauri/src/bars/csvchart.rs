use std::sync::Arc;

use crate::bars::barimport;
use crate::feeds::quote::{self, Candle, Chart, SearchHit};
use crate::state::Shared;

async fn bars(shared: &Arc<Shared>, name: &str, interval: &str, extended: bool) -> Result<Vec<Candle>, String> {
    let name = barimport::clean_symbol(name)?;
    let source = crate::feeds::provider::Provider::current(shared).bar_source(&name);
    let (shared, interval) = (shared.clone(), interval.to_string());
    tauri::async_runtime::spawn_blocking(move || barimport::csv_series(&barimport::dir(&shared.settings_path), &name, &interval, source, extended, &shared.imports))
        .await
        .map_err(|e| e.to_string())
}

pub async fn chart(shared: &Arc<Shared>, symbol: &str, name: &str, range: &str, interval: &str, extended: bool) -> Result<Chart, String> {
    let (interval, prepost) = quote::resolve_interval(range, interval, extended).ok_or_else(|| format!("{range} is not a chart range"))?;
    let candles = barimport::chart_tail(&bars(shared, name, interval, prepost).await?, range);
    let last = *candles.last().ok_or_else(|| format!("No {interval} bars in the {name} CSV import; try 1m to 1h or 1D"))?;
    let name = name.to_uppercase();
    Ok(Chart {
        source: "import".into(),
        meta: quote::Meta { symbol: symbol.trim().to_uppercase(), name: format!("{name} (CSV import)"), price: last.c, market_time: last.t, ..barimport::fallback_meta(&name) },
        range: range.into(),
        interval: interval.into(),
        extended: prepost,
        candles,
        dividends: Vec::new(),
        splits: Vec::new(),
        last_bar_time: Some(last.t),
        delay_secs: None,
        overnight: false,
        overnight_note: None,
    })
}

pub async fn older(shared: &Arc<Shared>, name: &str, interval: &str, start: i64, end: i64, extended: bool) -> Result<Vec<Candle>, String> {
    Ok(crate::bars::barcache::older_slice(&bars(shared, name, interval, extended && interval.ends_with('m')).await?, start, end))
}

pub async fn range(shared: &Arc<Shared>, name: &str, interval: &str, start: i64, end: i64, extended: bool) -> Result<Vec<Candle>, String> {
    let bars = barimport::merge_range(&bars(shared, name, interval, extended).await?, &[], start, end);
    if bars.is_empty() { Err(format!("No {interval} bars in the {name} CSV import for that range")) } else { Ok(bars) }
}

pub async fn hits(shared: &Arc<Shared>, q: &str) -> Vec<SearchHit> {
    let dir = barimport::dir(&shared.settings_path);
    let imports = tauri::async_runtime::spawn_blocking(move || barimport::list(&dir)).await.unwrap_or_default();
    barimport::csv_hits(&imports, q)
}
