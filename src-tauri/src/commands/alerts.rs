use std::sync::Arc;

use tauri::{AppHandle, State};
use tauri_plugin_notification::NotificationExt;

use crate::alerts::{self, AlertKind, Direction, PriceAlert};
use crate::state::{lock, now_secs, Shared};

#[tauri::command]
pub fn send_notification(app: AppHandle, shared: State<'_, Arc<Shared>>, title: String, body: String, symbol: Option<String>) -> Result<(), String> {
    let symbol = symbol.map(|s| s.trim().to_uppercase()).filter(|s| crate::alerts::validate(s, 1.0, crate::alerts::AlertKind::Price, crate::alerts::Direction::Above).is_ok());
    if lock(&shared.settings).alert_mode.paused {
        return Ok(());
    }
    if let Some(s) = &symbol {
        crate::alerts::alert_tray::record(&app, &shared, s);
    }
    let quiet = crate::alerts::alert_tray::quiet(&lock(&shared.settings), now_secs());
    let price = lock(&shared.quote).quote.as_ref().filter(|q| Some(&q.symbol) == symbol.as_ref()).map(|q| q.price);
    crate::alerts::alert_center::deliver(&app, &shared, vec![crate::alerts::alert_center::Fired { at: now_secs(), symbol: symbol.clone().unwrap_or_default(), text: body.clone(), price }], quiet);
    if quiet {
        return Ok(());
    }
    notification_permission(&app)?;
    let clip = |s: String, n: usize| s.chars().take(n).collect::<String>();
    app.notification()
        .builder()
        .title(clip(title, 80))
        .body(clip(body, 240))
        .extra(crate::alerts::alert_tray::SYMBOL_KEY, symbol.unwrap_or_default())
        .show()
        .map_err(|e| e.to_string())
}

fn notification_permission(app: &AppHandle) -> Result<(), String> {
    let permission = app.notification().request_permission().map_err(|e| e.to_string())?;
    if permission != tauri::plugin::PermissionState::Granted {
        return Err("Allow tickr notifications in your system settings before arming an alert.".into());
    }
    Ok(())
}

/// Save before returning success; a failed disk write must not look like a saved alert.
fn edit_alerts(shared: &Shared, edit: impl FnOnce(&mut Vec<PriceAlert>) -> Result<(), String>) -> Result<Vec<PriceAlert>, String> {
    let mut settings = lock(&shared.settings);
    let mut next = settings.clone();
    edit(&mut next.alerts)?;
    shared.save(&next).map_err(|e| format!("Could not save alerts: {e}"))?;
    *settings = next;
    // Each edit resets baselines only for alerts that are no longer armed.
    lock(&shared.alert_prices).retain(|id, _| settings.alerts.iter().any(|a| a.id == *id && a.enabled));
    Ok(settings.alerts.clone())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn add_alert(app: AppHandle, shared: State<'_, Arc<Shared>>, symbol: String, kind: AlertKind, direction: Direction, level: f64, recurring: bool, cooldown_mins: u32, regular_only: bool, expires_at: Option<i64>) -> Result<Vec<PriceAlert>, String> {
    let symbol = alerts::validate(&symbol, level, kind, direction)?;
    if cooldown_mins > alerts::MAX_COOLDOWN_MINS {
        return Err(format!("Cooldown can be at most {} minutes.", alerts::MAX_COOLDOWN_MINS));
    }
    notification_permission(&app)?;
    let result = edit_alerts(&shared, |alerts| alerts::add(alerts, symbol, kind, direction, level, recurring, cooldown_mins, regular_only, expires_at))?;
    shared.wake.notify_one();
    Ok(result)
}

#[tauri::command]
pub fn update_alert(shared: State<'_, Arc<Shared>>, id: u32, level: f64, direction: Direction) -> Result<Vec<PriceAlert>, String> {
    let result = edit_alerts(&shared, |alerts| alerts::update(alerts, id, level, direction))?;
    lock(&shared.alert_prices).remove(&id);
    shared.wake.notify_one();
    Ok(result)
}

#[tauri::command]
pub fn snooze_alert(shared: State<'_, Arc<Shared>>, id: u32, until: Option<i64>) -> Result<Vec<PriceAlert>, String> {
    let result = edit_alerts(&shared, |alerts| alerts::snooze(alerts, id, until))?;
    lock(&shared.alert_prices).remove(&id);
    Ok(result)
}

#[tauri::command]
pub fn get_quiet(shared: State<'_, Arc<Shared>>) -> crate::alerts::notify::Quiet {
    lock(&shared.settings).quiet.clone()
}

#[tauri::command]
pub fn set_quiet(app: AppHandle, shared: State<'_, Arc<Shared>>, quiet: crate::alerts::notify::Quiet) -> Result<(), String> {
    quiet.check()?;
    if quiet.digest {
        let _ = app.notification().request_permission();
    }
    shared.update_settings(|s| s.quiet = crate::alerts::notify::Quiet { digest_last: s.quiet.digest_last, utc_offset_mins: s.quiet.utc_offset_mins, utc_offset_next: s.quiet.utc_offset_next, ..quiet });
    Ok(())
}

#[tauri::command]
pub fn set_utc_offset(shared: State<'_, Arc<Shared>>, mins: i32, next: Option<(i64, i32)>) {
    let q = crate::alerts::notify::Quiet { utc_offset_mins: mins, utc_offset_next: next, ..Default::default() };
    let current = lock(&shared.settings).quiet.clone();
    if q.check().is_ok() && (current.utc_offset_mins, current.utc_offset_next) != (mins, next) {
        shared.update_settings(|s| {
            s.quiet.utc_offset_mins = mins;
            s.quiet.utc_offset_next = next;
        });
    }
}

#[tauri::command]
pub fn duplicate_alert(shared: State<'_, Arc<Shared>>, id: u32) -> Result<Vec<PriceAlert>, String> {
    edit_alerts(&shared, |alerts| alerts::duplicate(alerts, id))
}

#[tauri::command]
pub fn set_alert_enabled(app: AppHandle, shared: State<'_, Arc<Shared>>, id: u32, enabled: bool) -> Result<Vec<PriceAlert>, String> {
    if enabled {
        notification_permission(&app)?;
    }
    let result = edit_alerts(&shared, |alerts| alerts::set_enabled(alerts, id, enabled))?;
    shared.wake.notify_one();
    Ok(result)
}

#[tauri::command]
pub fn delete_alert(shared: State<'_, Arc<Shared>>, id: u32) -> Result<Vec<PriceAlert>, String> {
    let result = edit_alerts(&shared, |alerts| {
        alerts.retain(|a| a.id != id);
        Ok(())
    })?;
    shared.wake.notify_one();
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alert_edits_save_and_clear_paused_or_deleted_baselines() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        edit_alerts(&shared, |alerts| {
            alerts.push(PriceAlert { id: 1, symbol: "AAPL".into(), direction: Direction::Above, level: 100.0, enabled: true, triggered_at: None, kind: AlertKind::Price, reference: None, recurring: false, cooldown_mins: 15, regular_only: false, triggered_price: None, snooze_until: None, expires_at: None, day_base: None });
            Ok(())
        }).unwrap();
        lock(&shared.alert_prices).insert(1, 99.0);
        edit_alerts(&shared, |alerts| { alerts[0].enabled = false; Ok(()) }).unwrap();
        assert!(lock(&shared.alert_prices).is_empty());
        assert!(!crate::settings::Settings::load(&shared.settings_path).alerts[0].enabled);
        edit_alerts(&shared, |alerts| { alerts[0].enabled = true; Ok(()) }).unwrap();
        assert!(lock(&shared.alert_prices).is_empty());
        lock(&shared.alert_prices).insert(1, 99.0);
        edit_alerts(&shared, |alerts| { alerts.clear(); Ok(()) }).unwrap();
        assert!(lock(&shared.alert_prices).is_empty());
        assert!(crate::settings::Settings::load(&shared.settings_path).alerts.is_empty());
    }

    #[test]
    fn failed_alert_save_does_not_change_live_settings() {
        let dir = tempfile::tempdir().unwrap();
        let blocker = dir.path().join("file");
        std::fs::write(&blocker, "not a directory").unwrap();
        let shared = Shared::new(blocker.join("settings.json"), Default::default());
        assert!(edit_alerts(&shared, |alerts| {
            alerts.push(PriceAlert { id: 1, symbol: "AAPL".into(), direction: Direction::Above, level: 100.0, enabled: true, triggered_at: None, kind: AlertKind::Price, reference: None, recurring: false, cooldown_mins: 15, regular_only: false, triggered_price: None, snooze_until: None, expires_at: None, day_base: None });
            Ok(())
        }).is_err());
        assert!(lock(&shared.settings).alerts.is_empty());
    }
}
