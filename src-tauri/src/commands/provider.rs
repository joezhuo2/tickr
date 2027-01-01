use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::state::{lock, Shared};

#[derive(Clone, Serialize)]
pub struct DataProvider {
    provider: String,
    feed: String,
    has_keys: bool,
    stream: crate::feeds::stream::Status,
}

pub(super) fn provider_payload(shared: &Shared) -> DataProvider {
    let s = lock(&shared.settings);
    DataProvider {
        provider: s.data_provider.clone(), feed: s.alpaca_feed.clone(),
        has_keys: crate::feeds::alpaca::load_keys(&crate::ai::env_path()).is_some(),
        stream: lock(&shared.stream_status).clone(),
    }
}

#[tauri::command]
pub fn get_data_provider(shared: State<'_, Arc<Shared>>) -> DataProvider { provider_payload(&shared) }

fn provider_changed(app: &AppHandle, shared: &Shared) -> DataProvider {
    crate::feeds::stream::set_status(app, shared, crate::feeds::stream::Status::Off);
    shared.live.wake();
    shared.wake.notify_one();
    let payload = provider_payload(shared);
    let _ = app.emit("data-provider", &payload);
    payload
}

#[tauri::command]
pub fn set_data_provider(app: AppHandle, shared: State<'_, Arc<Shared>>, provider: String, feed: String, key_id: Option<String>, secret: Option<String>) -> Result<DataProvider, String> {
    use crate::feeds::alpaca::{load_keys, save_keys, validate_key, AlpacaCreds};
    use crate::feeds::provider::{Feed, Provider};
    if !matches!(provider.as_str(), "yahoo" | "alpaca") { return Err("Unknown data provider".into()); }
    let parsed_feed = Feed::parse(&feed)?;
    let mut settings = lock(&shared.settings);
    let path = crate::ai::env_path();
    let old = load_keys(&path);
    let keep = |value: Option<String>, stored: Option<&str>| -> Result<String, String> {
        match value {
            Some(v) if !v.is_empty() => { validate_key(&v)?; Ok(v) },
            _ => Ok(stored.unwrap_or_default().to_string()),
        }
    };
    let keys = AlpacaCreds {
        key_id: keep(key_id, old.as_ref().map(|k| k.key_id.as_str()))?,
        secret: keep(secret, old.as_ref().map(|k| k.secret.as_str()))?,
    };
    let has_keys = !keys.key_id.is_empty() && !keys.secret.is_empty();
    if (!keys.key_id.is_empty() || !keys.secret.is_empty() || provider == "alpaca") && !has_keys { return Err("Both Alpaca keys are required".into()); }
    let mut next = settings.clone();
    next.data_provider = provider.clone();
    next.alpaca_feed = feed;
    if has_keys { save_keys(&path, Some(&keys)).map_err(|_| "Could not save Alpaca keys")?; }
    if shared.save(&next).is_err() {
        if has_keys { let _ = save_keys(&path, old.as_ref()); }
        return Err("Could not save market data settings".into());
    }
    *settings = next;
    *lock(&shared.provider) = if provider == "alpaca" { Provider::Alpaca(keys, parsed_feed) } else { Provider::Yahoo };
    shared.provider_revision.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    *lock(&shared.last_chart) = None;
    drop(settings);
    Ok(provider_changed(&app, &shared))
}

#[tauri::command]
pub fn clear_alpaca_keys(app: AppHandle, shared: State<'_, Arc<Shared>>) -> Result<DataProvider, String> {
    let mut settings = lock(&shared.settings);
    let mut next = settings.clone();
    next.data_provider = "yahoo".into();
    shared.save(&next).map_err(|_| "Could not save market data settings")?;
    if crate::feeds::alpaca::save_keys(&crate::ai::env_path(), None).is_err() {
        let _ = shared.save(&settings);
        return Err("Could not clear Alpaca keys".into());
    }
    *settings = next;
    *lock(&shared.provider) = crate::feeds::provider::Provider::Yahoo;
    shared.provider_revision.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    *lock(&shared.last_chart) = None;
    drop(settings);
    Ok(provider_changed(&app, &shared))
}

#[tauri::command]
pub async fn test_alpaca(shared: State<'_, Arc<Shared>>) -> Result<(), String> {
    let keys = crate::feeds::alpaca::load_keys(&crate::ai::env_path()).ok_or("No saved Alpaca keys")?;
    let feed = crate::feeds::provider::Feed::parse(&lock(&shared.settings).alpaca_feed)?;
    crate::feeds::alpaca::snapshot(&shared.http, &keys, feed, "AAPL").await.map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_has_no_credentials() {
        let payload = DataProvider { provider: "alpaca".into(), feed: "iex".into(), has_keys: true, stream: crate::feeds::stream::Status::Error("Authentication failed (402)".into()) };
        let json = serde_json::to_string(&payload).unwrap();
        for forbidden in ["TESTONLYSECRET", "secret", "key_id", "api_key"] { assert!(!json.contains(forbidden)); }
        assert!(json.contains("has_keys"));
    }
}
