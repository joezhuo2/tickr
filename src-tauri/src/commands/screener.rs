use std::sync::Arc;

use tauri::State;

use crate::company::fundamentals::Fundamentals;
use crate::company::ivrank::{self, IvRank};
use crate::market::screener::{self, ScreenRow};
use crate::settings::{SavedScreen, ScreenRule, Settings};
use crate::state::{lock, now_secs, Shared};
use super::watchlist::clean_symbols;

async fn screen_symbol(shared: &Shared, provider: &crate::feeds::provider::Provider, symbol: String, revision: u64, (interval, range): (&str, &str), fresh: bool) -> ScreenRow {
    let daily = interval == screener::INTERVAL;
    if let Some(row) = shared.screener.cached(&symbol, now_secs(), revision).filter(|_| daily && !fresh) {
        return row;
    }
    let Ok(_permit) = shared.screener.limit().acquire_owned().await else {
        return ScreenRow::failed(symbol, "Screener unavailable".into());
    };
    if let Some(row) = shared.screener.cached(&symbol, now_secs(), revision).filter(|_| daily && !fresh) {
        return row;
    }
    match provider.fetch_chart(&shared.http, &symbol, range, interval, false).await {
        Ok(chart) => {
            let mut row = ScreenRow::from_candles(symbol, &chart.candles);
            if let Ok(a) = crate::analysis::analyze_with_config(&chart, &Default::default()) {
                (row.score, row.bias) = (Some(a.score), Some(a.bias));
                row.patterns = screener::recent_patterns(&a.patterns, chart.candles.len());
            }
            if daily && row.error.is_none() && shared.revision() == revision {
                shared.screener.store(&row, now_secs(), revision);
            }
            row
        }
        Err(e) => ScreenRow::failed(symbol, e),
    }
}

fn screen_universe(shared: &Shared, symbols: Vec<String>, universe: Option<&str>) -> Vec<String> {
    let allowed: Vec<String> = if let Some(id) = universe.filter(|id| crate::market::universe::list(id).is_some()) {
        crate::market::universe::symbols(id)
    } else {
        lock(&shared.settings).watchlist.clone()
    };
    clean_symbols(symbols).into_iter().filter(|s| allowed.contains(s)).collect()
}

#[tauri::command]
pub fn get_sp500_symbols() -> Vec<String> {
    crate::market::sp500::symbols().into_iter().map(String::from).collect()
}

#[tauri::command]
pub async fn get_screener_data(shared: State<'_, Arc<Shared>>, symbols: Vec<String>, universe: Option<String>, interval: Option<String>, fresh: Option<bool>, bars: Option<bool>) -> Result<Vec<ScreenRow>, String> {
    let frame = screener::timeframe(interval.as_deref().unwrap_or(screener::INTERVAL)).ok_or("Unsupported timeframe")?;
    let (fresh, bars) = (fresh.unwrap_or(false), bars.unwrap_or(false));
    let symbols = screen_universe(&shared, symbols, universe.as_deref());
    let revision = shared.revision();
    let provider = crate::feeds::provider::Provider::current(&shared);
    let shared: Arc<Shared> = shared.inner().clone();
    let tasks: Vec<_> = symbols
        .into_iter()
        .map(|symbol| {
            let (shared, provider) = (shared.clone(), provider.clone());
            tauri::async_runtime::spawn(async move { screen_symbol(&shared, &provider, symbol, revision, frame, fresh).await })
        })
        .collect();
    let mut out = Vec::with_capacity(tasks.len());
    for t in tasks {
        let mut row = t.await.map_err(|e| e.to_string())?;
        if !bars {
            row.bars.clear();
        }
        out.push(row);
    }
    Ok(out)
}

async fn fundamentals_for(shared: &Shared, symbol: String) -> Fundamentals {
    if let Some(f) = shared.screener.cached_fundamentals(&symbol, now_secs()) {
        return f;
    }
    let Ok(_permit) = shared.screener.limit().acquire_owned().await else {
        return Fundamentals { symbol, error: Some("Screener unavailable".into()), ..Fundamentals::default() };
    };
    if let Some(f) = shared.screener.cached_fundamentals(&symbol, now_secs()) {
        return f;
    }
    match crate::company::fundamentals::fetch(&shared.analysts, &symbol).await {
        Ok(f) => {
            shared.screener.store_fundamentals(&f, now_secs());
            f
        }
        Err(e) => Fundamentals { symbol, error: Some(e), ..Fundamentals::default() },
    }
}

#[tauri::command]
pub async fn get_screener_fundamentals(shared: State<'_, Arc<Shared>>, symbols: Vec<String>, universe: Option<String>) -> Result<Vec<Fundamentals>, String> {
    let symbols = screen_universe(&shared, symbols, universe.as_deref());
    let shared: Arc<Shared> = shared.inner().clone();
    let tasks: Vec<_> = symbols
        .into_iter()
        .map(|symbol| {
            let shared = shared.clone();
            tauri::async_runtime::spawn(async move { fundamentals_for(&shared, symbol).await })
        })
        .collect();
    let mut out = Vec::with_capacity(tasks.len());
    for t in tasks {
        out.push(t.await.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
pub fn set_screen_columns(shared: State<'_, Arc<Shared>>, columns: Vec<String>) {
    shared.update_settings(|s| s.screen_columns = columns.into_iter().filter(|c| !c.is_empty() && c.len() <= 32).take(40).collect());
}

#[tauri::command]
pub async fn get_iv_ranks(shared: State<'_, Arc<Shared>>, symbols: Vec<String>) -> Result<Vec<IvRank>, String> {
    let starred = lock(&shared.settings).watchlist.clone();
    let symbols: Vec<String> = clean_symbols(symbols).into_iter().filter(|s| starred.contains(s)).collect();
    let revision = shared.revision();
    let provider = crate::feeds::provider::Provider::current(&shared);
    let shared: Arc<Shared> = shared.inner().clone();
    let tasks: Vec<_> = symbols
        .into_iter()
        .map(|symbol| {
            let (shared, provider) = (shared.clone(), provider.clone());
            tauri::async_runtime::spawn(async move {
                let (iv, error) = match shared.ivrank.iv(&shared.analysts, &symbol, now_secs()).await {
                    Ok(iv) => (iv, None),
                    Err(e) => (None, Some(e)),
                };
                let range = match iv {
                    Some(_) => screen_symbol(&shared, &provider, symbol.clone(), revision, (screener::INTERVAL, screener::RANGE), false).await.rv_range,
                    None => None,
                };
                IvRank { rank: iv.zip(range).map(|(iv, r)| ivrank::rank(iv, r)), symbol, iv, error }
            })
        })
        .collect();
    let mut out = Vec::with_capacity(tasks.len());
    for t in tasks {
        out.push(t.await.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

fn edit_screens(shared: &Shared, edit: impl FnOnce(&mut Settings) -> Result<(), String>) -> Result<Vec<SavedScreen>, String> {
    let mut settings = lock(&shared.settings);
    let mut next = settings.clone();
    edit(&mut next)?;
    shared.save(&next).map_err(|e| format!("Could not save filters: {e}"))?;
    *settings = next.clone();
    Ok(next.screens)
}

#[tauri::command]
pub fn save_screen(shared: State<'_, Arc<Shared>>, name: String, rules: Vec<ScreenRule>) -> Result<Vec<SavedScreen>, String> {
    edit_screens(&shared, |s| s.save_screen(&name, rules))
}

#[tauri::command]
pub fn delete_screen(shared: State<'_, Arc<Shared>>, name: String) -> Result<Vec<SavedScreen>, String> {
    edit_screens(&shared, |s| {
        s.delete_screen(&name);
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::init::init_payload;

    #[test]
    fn screen_edits_persist_and_rejections_leave_settings_unchanged() {
        use crate::settings::ScreenOp;
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        let rules = vec![ScreenRule { kind: "rsi".into(), op: ScreenOp::Below, value: 30.0, value2: None, values: Vec::new() }];
        let saved = edit_screens(&shared, |s| s.save_screen("Oversold", rules.clone())).unwrap();
        assert_eq!(saved, [SavedScreen { name: "Oversold".into(), rules: rules.clone() }]);
        assert_eq!(Settings::load(&shared.settings_path).screens, saved);
        assert_eq!(init_payload(&shared).screens, saved);
        assert!(edit_screens(&shared, |s| s.save_screen("Bad", vec![])).is_err());
        assert_eq!(Settings::load(&shared.settings_path).screens, saved);
        assert_eq!(lock(&shared.settings).screens, saved);
        let left = edit_screens(&shared, |s| { s.delete_screen("oversold"); Ok(()) }).unwrap();
        assert!(left.is_empty());
        assert!(Settings::load(&shared.settings_path).screens.is_empty());
    }
}
