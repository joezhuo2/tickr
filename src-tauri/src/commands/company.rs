use std::sync::Arc;

use tauri::State;

use crate::company::analyst::Consensus;
use crate::company::earnings::Earnings;
use crate::company::financials::Financials;
use crate::company::grades::RatingChange;
use crate::company::options::Options;
use crate::company::stats::Section;
use crate::state::{lock, now_secs, Shared};

/// Analyst consensus and 12-month price target, or None without coverage.
#[tauri::command]
pub async fn get_analyst(shared: State<'_, Arc<Shared>>, symbol: String, force: Option<bool>) -> Result<Option<Consensus>, String> {
    shared.analysts.get(&symbol, now_secs(), force.unwrap_or(false)).await.inspect_err(|e| log::warn!("analyst {symbol}: {e}"))
}

#[tauri::command]
pub async fn get_earnings(shared: State<'_, Arc<Shared>>, symbol: String) -> Result<Option<Earnings>, String> {
    let mut earnings = crate::company::earnings::fetch(&shared.analysts, &shared.calendar, &symbol).await.inspect_err(|e| log::warn!("earnings {symbol}: {e}"))?;
    if let Some(e) = earnings.as_mut() {
        if let Ok(Some(f)) = crate::company::financials::get(&shared.analysts, &shared.financials, &symbol, now_secs(), false).await {
            e.add_older(&f.quarterly);
        }
    }
    Ok(earnings)
}

#[tauri::command]
pub async fn get_rating_changes(shared: State<'_, Arc<Shared>>, symbol: String) -> Result<Vec<RatingChange>, String> {
    crate::company::grades::fetch(&shared.analysts, &symbol).await.inspect_err(|e| log::warn!("rating changes {symbol}: {e}"))
}

#[tauri::command]
pub async fn get_stats(shared: State<'_, Arc<Shared>>, symbol: String) -> Result<Vec<Section>, String> {
    crate::company::stats::fetch(&shared.analysts, &symbol).await.inspect_err(|e| log::warn!("stats {symbol}: {e}"))
}

#[tauri::command]
pub async fn get_financials(shared: State<'_, Arc<Shared>>, symbol: String, force: Option<bool>) -> Result<Option<Financials>, String> {
    crate::company::financials::get(&shared.analysts, &shared.financials, &symbol, now_secs(), force.unwrap_or(false))
        .await
        .inspect_err(|e| log::warn!("financials {symbol}: {e}"))
}

#[tauri::command]
pub async fn get_options(shared: State<'_, Arc<Shared>>, symbol: String, date: Option<i64>) -> Result<Options, String> {
    crate::company::options::fetch(&shared.analysts, &symbol, date).await.inspect_err(|e| log::warn!("options {symbol}: {e}"))
}

#[tauri::command]
pub async fn get_ownership(shared: State<'_, Arc<Shared>>, symbol: String) -> Result<Option<crate::company::ownership::Ownership>, String> {
    crate::company::ownership::fetch(&shared.analysts, &symbol).await.inspect_err(|e| log::warn!("ownership {symbol}: {e}"))
}

#[tauri::command]
pub async fn get_filings(shared: State<'_, Arc<Shared>>, symbol: String, force: Option<bool>) -> Result<Option<Vec<crate::company::sec::Filing>>, String> {
    let email = lock(&shared.settings).sec_email.clone();
    shared.sec.get(&shared.http, &email, &symbol, now_secs(), force.unwrap_or(false)).await.inspect_err(|e| log::warn!("filings {symbol}: {e}"))
}

#[tauri::command]
pub fn get_sec_email(shared: State<'_, Arc<Shared>>) -> String {
    lock(&shared.settings).sec_email.clone()
}

#[tauri::command]
pub fn set_sec_email(shared: State<'_, Arc<Shared>>, email: String) -> Result<String, String> {
    let email = email.trim().to_string();
    if !email.is_empty() && !crate::company::sec::valid_email(&email) {
        return Err("Enter a valid email address".into());
    }
    shared.update_settings(|s| s.sec_email = email.clone());
    Ok(email)
}
