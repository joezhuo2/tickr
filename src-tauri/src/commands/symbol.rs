use std::sync::Arc;

use tauri::{AppHandle, Emitter, State};

use crate::feeds::quote::{self, SearchHit};
use crate::state::{lock, now_secs, QuoteState, Shared};
use super::init::data_uri;

#[tauri::command]
pub async fn search(shared: State<'_, Arc<Shared>>, q: String) -> Result<Vec<SearchHit>, String> {
    let q = q.trim();
    if q.is_empty() {
        return Ok(vec![]);
    }
    let csv = crate::bars::csvchart::hits(shared.inner(), q).await;
    match quote::search(&shared.http, q).await {
        Ok(hits) => Ok([csv, hits].concat()),
        Err(_) if !csv.is_empty() => Ok(csv),
        Err(e) => Err(e),
    }
}

/// Validates the symbol with a live fetch, then switches to it.
#[tauri::command]
pub async fn set_symbol(app: AppHandle, shared: State<'_, Arc<Shared>>, symbol: String) -> Result<QuoteState, String> {
    switch_symbol(&app, &shared, symbol).await
}

pub async fn switch_symbol(app: &AppHandle, shared: &Shared, symbol: String) -> Result<QuoteState, String> {
    let symbol = symbol.trim().to_uppercase();
    if symbol.is_empty() {
        return Err("empty symbol".into());
    }
    let pick = shared.pick();
    let revision = shared.revision();
    let q = crate::feeds::provider::Provider::current(shared).fetch_quote(&shared.http, &symbol, now_secs()).await?;
    let state = QuoteState { quote: Some(q), error: None, updated_at: now_secs() };
    if !store_symbol(shared, &symbol, &state, pick, revision)? { return Ok(state); }
    shared.live.wake();
    crate::desktop::tray::update(app, shared);
    shared.wake.notify_one();
    Ok(state)
}

pub async fn switch_everywhere(app: &AppHandle, shared: &Shared, symbol: String) -> Result<(), String> {
    let state = switch_symbol(app, shared, symbol).await?;
    if let Some(q) = state.quote.filter(|_| crate::desktop::window::get(app).is_some()) {
        let _ = app.emit_to(crate::desktop::window::LABEL, "tray-symbol", q.symbol);
    }
    Ok(())
}

fn store_symbol(shared: &Shared, symbol: &str, state: &QuoteState, pick: u64, revision: u64) -> Result<bool, String> {
    let mut settings = lock(&shared.settings);
    if shared.revision() != revision { return Err("Market data settings changed; try again".into()); }
    if !shared.apply_pick(pick) { return Ok(false); }
    settings.symbol = symbol.to_string();
    crate::settings::push_recent(&mut settings.recent_symbols, symbol);
    let _ = shared.save(&settings);
    *lock(&shared.quote) = state.clone();
    Ok(true)
}

#[tauri::command]
pub async fn open_chart_window(app: AppHandle, symbol: String) -> Result<(), String> {
    let symbol = symbol.trim().to_uppercase();
    if symbol.is_empty() {
        return Err("empty symbol".into());
    }
    crate::desktop::chartwin::open(&app, crate::desktop::chartwin::ChartWindow { symbol, ..Default::default() }, true).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn refresh_quote(shared: State<'_, Arc<Shared>>) {
    shared.wake.notify_one();
}

/// Opens the logo provider's page; its free tier requires the link.
#[tauri::command]
pub fn open_logo_credit() {
    crate::desktop::tray::open_url(crate::company::logo::CREDIT_URL);
}

/// Logo as a data: URI, or None when the symbol has no logo.
#[tauri::command]
pub async fn get_logo(shared: State<'_, Arc<Shared>>, symbol: String) -> Result<Option<String>, String> {
    let bytes = crate::company::logo::get(&shared.http, &symbol).await;
    Ok(bytes.map(|b| data_uri(&b)))
}

#[cfg(test)]
mod tests {
    use crate::settings::Settings;
    use super::*;

    #[test]
    fn the_last_symbol_picked_wins_whichever_answer_comes_first() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        let state = |at| QuoteState { updated_at: at, ..Default::default() };
        let (first, second, third) = (shared.pick(), shared.pick(), shared.pick());
        assert_eq!(store_symbol(&shared, "MSFT", &state(2), second, 0), Ok(true));
        assert_eq!(store_symbol(&shared, "AAPL", &state(1), first, 0), Ok(false));
        assert_eq!((shared.symbol().as_str(), lock(&shared.quote).updated_at), ("MSFT", 2));
        assert_eq!(lock(&shared.settings).recent_symbols, ["MSFT"]);
        assert_eq!(store_symbol(&shared, "NVDA", &state(3), third, 0), Ok(true));
        assert_eq!(Settings::load(&shared.settings_path).symbol, "NVDA");
    }
}
