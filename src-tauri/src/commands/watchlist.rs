use std::sync::Arc;

use serde::Serialize;
use tauri::State;

use crate::bars::barimport;
use crate::feeds::quote::{self, Quote};
use crate::settings::{Group, WatchlistColumns, WatchlistSort, WatchlistView};
use crate::state::{lock, now_secs, Shared};

#[tauri::command]
pub async fn get_watch_calendar(shared: State<'_, Arc<Shared>>, force: Option<bool>) -> Result<Vec<crate::company::calendar::Dates>, String> {
    let mut symbols = clean_symbols(lock(&shared.settings).watchlist.clone());
    symbols.truncate(crate::company::calendar::MAX_SYMBOLS);
    let (now, force) = (now_secs(), force.unwrap_or(false));
    let shared: Arc<Shared> = shared.inner().clone();
    let tasks: Vec<_> = symbols
        .into_iter()
        .map(|symbol| {
            let shared = shared.clone();
            tauri::async_runtime::spawn(async move { shared.calendar.get(&shared.analysts, &symbol, now, force).await })
        })
        .collect();
    let mut out = Vec::with_capacity(tasks.len());
    for t in tasks {
        out.push(t.await.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

/// Upper-cased, trimmed, without blanks or repeats; order kept.
pub(crate) fn clean_symbols(symbols: Vec<String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::with_capacity(symbols.len());
    for s in symbols {
        let s = s.trim().to_uppercase();
        if !s.is_empty() && !out.contains(&s) && barimport::csv_name(&s).is_none() {
            out.push(s);
        }
    }
    out
}

/// Trims and dedupes group names, and keeps only starred symbols in each.
pub(crate) fn clean_groups(groups: Vec<Group>, watchlist: &[String]) -> Vec<Group> {
    let mut out: Vec<Group> = Vec::with_capacity(groups.len());
    for g in groups {
        let name = g.name.trim().to_string();
        if name.is_empty() || out.iter().any(|o| o.name.eq_ignore_ascii_case(&name)) {
            continue;
        }
        let symbols = clean_symbols(g.symbols).into_iter().filter(|s| watchlist.contains(s)).collect();
        out.push(Group { name, symbols });
    }
    out
}

/// Replaces the watchlist (star, unstar and reorder all send the full list).
#[tauri::command]
pub fn set_watchlist(shared: State<'_, Arc<Shared>>, symbols: Vec<String>) -> Vec<String> {
    let symbols = clean_symbols(symbols);
    shared.update_settings(|s| {
        s.watchlist = symbols.clone();
        s.groups = clean_groups(std::mem::take(&mut s.groups), &s.watchlist);
    });
    shared.watch_wake.notify_one();
    symbols
}

/// Replaces the watchlist groups (add, rename, delete and edit all send the full list).
#[tauri::command]
pub fn set_groups(shared: State<'_, Arc<Shared>>, groups: Vec<Group>) -> Vec<Group> {
    shared
        .update_settings(|s| {
            let next = clean_groups(groups, &s.watchlist);
            crate::alerts::alert_center::follow_renames(&mut s.alert_center, &s.groups, &next);
            s.groups = next;
        })
        .groups
}

#[tauri::command]
pub fn set_watchlist_sort(shared: State<'_, Arc<Shared>>, sort: WatchlistSort) {
    shared.update_settings(|s| s.watchlist_sort = sort);
}

#[tauri::command]
pub fn set_watchlist_view(shared: State<'_, Arc<Shared>>, view: WatchlistView) {
    shared.update_settings(|s| s.watchlist_view = view);
}

#[tauri::command]
pub fn set_watchlist_columns(shared: State<'_, Arc<Shared>>, columns: WatchlistColumns) {
    shared.update_settings(|s| s.watchlist_columns = columns);
}

#[derive(Serialize)]
pub struct WatchQuote {
    pub symbol: String,
    pub quote: Option<Quote>,
    pub error: Option<String>,
}

/// Quotes for the watchlist, fetched in parallel; one failure does not fail the rest.
#[tauri::command]
pub async fn get_watch_quotes(shared: State<'_, Arc<Shared>>, symbols: Vec<String>) -> Result<Vec<WatchQuote>, String> {
    watch_quotes(&shared, symbols).await
}

pub async fn watch_quotes(shared: &Shared, symbols: Vec<String>) -> Result<Vec<WatchQuote>, String> {
    let now = now_secs();
    let tasks: Vec<_> = clean_symbols(symbols)
        .into_iter()
        .map(|symbol| {
            let http = shared.http.clone();
            tauri::async_runtime::spawn(async move {
                let r = quote::fetch_quote(&http, &symbol, now).await;
                WatchQuote { symbol, quote: r.as_ref().ok().cloned(), error: r.err() }
            })
        })
        .collect();
    let mut out = Vec::with_capacity(tasks.len());
    for t in tasks {
        out.push(t.await.map_err(|e| e.to_string())?);
    }
    let provider = crate::feeds::provider::Provider::current(shared);
    provider.overlay_quotes(&shared.http, out.iter_mut().filter_map(|w| w.quote.as_mut()).collect()).await;
    out.iter_mut().filter_map(|w| w.quote.as_mut()).for_each(|q| shared.live.seed(q));
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clean_symbols_dedupes_and_normalizes() {
        let got = clean_symbols(vec![" aapl ".into(), "MSFT".into(), "".into(), "AAPL".into(), "brk-b".into(), "csv:qqq".into()]);
        assert_eq!(got, ["AAPL", "MSFT", "BRK-B"]);
    }

    #[test]
    fn clean_groups_trims_dedupes_and_drops_unstarred() {
        let g = |name: &str, symbols: &[&str]| Group { name: name.into(), symbols: symbols.iter().map(|s| s.to_string()).collect() };
        let watchlist = vec!["AAPL".to_string(), "NVDA".to_string()];
        let got = clean_groups(vec![g(" Tech ", &["aapl", "TSLA", "NVDA"]), g("tech", &["AAPL"]), g("  ", &["AAPL"]), g("Empty", &[])], &watchlist);
        assert_eq!(got, [g("Tech", &["AAPL", "NVDA"]), g("Empty", &[])]);
    }
}
