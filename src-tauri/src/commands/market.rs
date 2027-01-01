use std::sync::Arc;

use tauri::State;

use crate::market::news::Article;
use crate::market::overview::Market;
use crate::market::sp500::HeatQuote;
use crate::settings::EventFilter;
use crate::state::{lock, now_secs, Shared};
use super::watchlist::clean_symbols;

#[tauri::command]
pub async fn get_market(shared: State<'_, Arc<Shared>>) -> Result<Market, String> {
    crate::market::overview::fetch(&shared.analysts).await.inspect_err(|e| log::warn!("market: {e}"))
}

#[tauri::command]
pub async fn get_heatmap(shared: State<'_, Arc<Shared>>, index: Option<String>, perf: Option<bool>) -> Result<Vec<HeatQuote>, String> {
    crate::market::universe::heatmap(&shared.analysts, index.as_deref().unwrap_or("sp500"), perf.unwrap_or(false)).await.inspect_err(|e| log::warn!("heatmap: {e}"))
}

#[tauri::command]
pub async fn get_peers(shared: State<'_, Arc<Shared>>, symbol: String) -> Result<Vec<HeatQuote>, String> {
    crate::market::sp500::peers(&shared.analysts, &symbol).await.inspect_err(|e| log::warn!("peers: {e}"))
}

#[tauri::command]
pub async fn get_market_calendar(shared: State<'_, Arc<Shared>>, kind: String, date: String, force: Option<bool>) -> Result<Vec<crate::market::marketcal::MarketDate>, String> {
    crate::market::marketcal::dates(&shared.http, &kind, &date, force.unwrap_or(false)).await
}

#[tauri::command]
pub async fn get_ipo_calendar(shared: State<'_, Arc<Shared>>, month: String, force: Option<bool>) -> Result<Vec<crate::market::marketcal::Ipo>, String> {
    crate::market::marketcal::ipos(&shared.http, &month, force.unwrap_or(false)).await
}

/// Recent headlines for the symbol, newest first.
#[tauri::command]
pub async fn get_news(shared: State<'_, Arc<Shared>>, symbol: String) -> Result<Vec<Article>, String> {
    let result = crate::market::news::fetch(&shared.http, &symbol).await;
    lock(&shared.connections).news.record(&result, now_secs());
    let mut list = result.inspect_err(|e| log::warn!("news {symbol}: {e}"))?;
    crate::ai::apply(&shared, symbol.trim(), &mut list).await;
    Ok(list)
}

#[tauri::command]
pub async fn get_news_feed(shared: State<'_, Arc<Shared>>, symbols: Vec<String>) -> Result<Vec<crate::market::news::FeedArticle>, String> {
    let cleaned = clean_symbols(symbols);
    if cleaned.len() > 50 {
        return Err("News feed supports at most 50 symbols".into());
    }
    let tasks: Vec<_> = cleaned.into_iter().map(|symbol| {
        let shared = Arc::clone(shared.inner());
        tauri::async_runtime::spawn(async move {
            let result = crate::market::news::fetch(&shared.http, &symbol).await;
            lock(&shared.connections).news.record(&result, now_secs());
            let mut list = result.inspect_err(|e| log::warn!("news {symbol}: {e}"))?;
            crate::ai::apply(&shared, &symbol, &mut list).await;
            Ok::<_, String>((symbol, list))
        })
    }).collect();
    let count = tasks.len();
    let mut lists = Vec::new();
    for task in tasks {
        match task.await {
            Ok(Ok(list)) => lists.push(list),
            Ok(Err(_)) => {},
            Err(e) => log::warn!("news feed: {e}"),
        }
    }
    if count > 0 && lists.is_empty() {
        return Err("Could not load news for any symbol".into());
    }
    Ok(crate::market::news::merge(lists))
}

#[tauri::command]
pub async fn get_events(shared: State<'_, Arc<Shared>>, force: bool, start: Option<String>) -> Result<crate::market::events::EventsReport, String> {
    let offset = i64::from(lock(&shared.settings).quiet.offset_at(now_secs())) * 60;
    crate::market::events::fetch(&shared.analysts, start.as_deref(), offset, force).await.inspect_err(|e| log::warn!("events: {e}"))
}

#[tauri::command]
pub fn set_event_filter(shared: State<'_, Arc<Shared>>, filter: EventFilter) -> Result<EventFilter, String> {
    let filter = filter.cleaned()?;
    shared.update_settings(|s| s.event_filter = filter.clone());
    Ok(filter)
}

/// AI analysis of one event, run when the user opens it.
#[tauri::command]
pub async fn analyze_event(shared: State<'_, Arc<Shared>>, event: crate::market::events::MarketEvent, force: Option<bool>) -> Result<crate::market::events::EventAnalysis, String> {
    let start = now_secs();
    let result = crate::market::events::analyze(&shared.http, &event, force.unwrap_or(false)).await;
    let asked = crate::ai::load_config(&crate::ai::env_path()).configured(crate::ai::Feature::Events);
    if asked && result.as_ref().map_or(true, |a| a.generated >= start) {
        lock(&shared.connections).ai.record(&result, now_secs());
    }
    result.inspect_err(|e| log::warn!("event analysis {}: {e}", event.name))
}

/// Opens a headline in the default browser.
#[tauri::command]
pub fn open_news(url: String) -> Result<(), String> {
    if !crate::market::news::is_web_url(&url) {
        return Err("not a web link".into());
    }
    crate::desktop::tray::open_url(&url);
    Ok(())
}
