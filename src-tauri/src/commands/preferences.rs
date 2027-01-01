use std::sync::Arc;

use tauri::{AppHandle, Manager, State};

use crate::alerts;
use crate::settings::{validate_text_size, Dots, Keybinds, Palette, RefreshMode, Settings, Theme};
use crate::state::{lock, now_secs, Shared};

#[tauri::command]
pub fn set_theme(app: AppHandle, shared: State<'_, Arc<Shared>>, theme: Theme) -> Result<(), String> {
    for win in app.webview_windows().into_values() {
        win.set_background_color(Some(crate::desktop::window::background(theme))).map_err(|e| e.to_string())?;
    }
    shared.update_settings(|s| s.theme = theme);
    crate::desktop::tray::update(&app, &shared);
    Ok(())
}

#[tauri::command]
pub fn set_text_size(app: AppHandle, shared: State<'_, Arc<Shared>>, percent: u16) -> Result<(), String> {
    validate_text_size(percent)?;
    for win in app.webview_windows().into_values() {
        win.set_zoom(f64::from(percent) / 100.0).map_err(|e| e.to_string())?;
    }
    shared.update_settings(|s| s.text_size = percent);
    Ok(())
}

#[tauri::command]
pub fn set_palette(app: AppHandle, shared: State<'_, Arc<Shared>>, palette: Palette) {
    shared.update_settings(|s| s.palette = palette);
    crate::desktop::tray::update(&app, &shared);
}

#[tauri::command]
pub fn set_refresh_mode(shared: State<'_, Arc<Shared>>, mode: RefreshMode) {
    shared.update_settings(|s| s.refresh_mode = mode);
    shared.wake.notify_one();
}

#[tauri::command]
pub fn set_tour_seen(shared: State<'_, Arc<Shared>>) {
    shared.update_settings(|s| s.tour_seen = true);
}

#[tauri::command]
pub fn set_background_chart_alerts(shared: State<'_, Arc<Shared>>, enabled: bool) {
    shared.update_settings(|s| s.background_chart_alerts = enabled);
}

#[tauri::command]
pub fn set_paper_alpaca(shared: State<'_, Arc<Shared>>, enabled: bool) {
    shared.update_settings(|s| s.paper_alpaca = enabled);
}

#[tauri::command]
pub fn set_stream_ms(shared: State<'_, Arc<Shared>>, ms: u64) {
    shared.update_settings(|s| s.stream_ms = ms.clamp(100, 2000));
    shared.live.wake();
}

#[tauri::command]
pub fn set_hotkey(app: AppHandle, shared: State<'_, Arc<Shared>>, hotkey: String) -> Result<String, String> {
    let (old, quote) = { let s = lock(&shared.settings); (s.hotkey.clone(), s.quote_hotkey.clone()) };
    crate::desktop::quickquote::check(&hotkey, &quote)?;
    crate::desktop::hotkey::swap(&app, &old, &hotkey)?;
    shared.update_settings(|s| s.hotkey = hotkey.clone());
    *lock(&shared.hotkey_error) = None;
    crate::desktop::tray::update(&app, &shared);
    Ok(hotkey)
}

#[tauri::command]
pub fn export_settings(shared: State<'_, Arc<Shared>>) -> Result<String, String> {
    let text = crate::settings::backup::export(&lock(&shared.settings), env!("CARGO_PKG_VERSION"), now_secs())?;
    crate::settings::backup::with_paper(&text, &lock(&shared.paper))
}

fn store_import(shared: &Shared, settings: &mut Settings, next: Settings, paper: Option<crate::paper::PaperStore>) -> Result<(), String> {
    let old_paper = lock(&shared.paper).clone();
    let replaced = paper.is_some();
    if let Some(paper) = paper {
        crate::paper::replace(shared, paper)?;
    }
    if let Err(e) = shared.save(&next) {
        if replaced {
            crate::paper::replace(shared, old_paper)?;
        }
        return Err(format!("Could not save imported settings: {e}"));
    }
    *settings = next;
    Ok(())
}

#[tauri::command]
pub fn import_settings(app: AppHandle, shared: State<'_, Arc<Shared>>, text: String) -> Result<Vec<String>, String> {
    let (mut next, mut skipped) = crate::settings::backup::parse(&text)?;
    let paper = crate::settings::backup::parse_paper(&text).unwrap_or_else(|e| {
        log::warn!("{e}");
        skipped.push("paper".into());
        None
    });
    alerts::forget_baselines(&mut next.alerts);
    let mut settings = lock(&shared.settings);
    next.data_provider = settings.data_provider.clone();
    next.alpaca_feed = settings.alpaca_feed.clone();
    next.geometry = settings.geometry;
    next.chart_windows = settings.chart_windows.clone();
    next.autostart = settings.autostart;
    next.mini_ticker = settings.mini_ticker;
    next.mini_ticker_geometry = settings.mini_ticker_geometry;
    next.backup_schedule = settings.backup_schedule.clone();
    next.paper_alpaca = settings.paper_alpaca;
    let old_keys = [settings.hotkey.clone(), settings.quote_hotkey.clone()];
    let wanted = [next.hotkey.clone(), next.quote_hotkey.clone()];
    let keys = crate::desktop::hotkey::swap_both(&app, old_keys.each_ref().map(String::as_str), wanted.each_ref().map(String::as_str));
    let hotkey_changed = keys[0] == wanted[0];
    [next.hotkey, next.quote_hotkey] = keys.clone();
    if let Err(e) = store_import(&shared, &mut settings, next, paper) {
        crate::desktop::hotkey::swap_both(&app, keys.each_ref().map(String::as_str), old_keys.each_ref().map(String::as_str));
        return Err(e);
    }
    let (theme, text_size) = (settings.theme, settings.text_size);
    drop(settings);
    lock(&shared.alert_prices).clear();
    if hotkey_changed {
        *lock(&shared.hotkey_error) = None;
    }
    for win in app.webview_windows().into_values() {
        let _ = win.set_background_color(Some(crate::desktop::window::background(theme)));
        let _ = win.set_zoom(f64::from(text_size) / 100.0);
    }
    for (name, taken) in [("hotkey", keys[0] != wanted[0]), ("quote_hotkey", keys[1] != wanted[1])] {
        if taken && !skipped.iter().any(|s| s == name) {
            skipped.push(name.into());
        }
    }
    crate::desktop::tray::update(&app, &shared);
    shared.wake.notify_one();
    shared.watch_wake.notify_one();
    Ok(skipped)
}

#[tauri::command]
pub fn set_keybinds(shared: State<'_, Arc<Shared>>, keybinds: Keybinds) {
    shared.update_settings(|s| s.keybinds = keybinds);
}

#[tauri::command]
pub fn set_dots(shared: State<'_, Arc<Shared>>, dots: Dots) {
    shared.update_settings(|s| s.dots = dots);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failed_import_changes_neither_settings_nor_paper() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        crate::paper::replace(&shared, Default::default()).unwrap();
        let mut paper = crate::paper::PaperStore::default();
        paper.create("Swing", "CAD", 50_000.0, 5.0).unwrap();
        let next = Settings { symbol: "NVDA".into(), ..Settings::default() };
        std::fs::create_dir(dir.path().join("paper.json.tmp")).unwrap();
        let mut settings = lock(&shared.settings);
        assert!(store_import(&shared, &mut settings, next.clone(), Some(paper.clone())).is_err());
        assert_eq!((settings.symbol.as_str(), shared.settings_path.exists()), ("AAPL", false));
        std::fs::remove_dir(dir.path().join("paper.json.tmp")).unwrap();
        std::fs::create_dir(dir.path().join("settings.json.tmp")).unwrap();
        assert!(store_import(&shared, &mut settings, next.clone(), Some(paper.clone())).is_err());
        assert_eq!(settings.symbol, "AAPL");
        assert_eq!(crate::paper::PaperStore::load(&shared.paper_path).list(), crate::paper::PaperStore::default().list());
        std::fs::remove_dir(dir.path().join("settings.json.tmp")).unwrap();
        store_import(&shared, &mut settings, next, Some(paper.clone())).unwrap();
        assert_eq!(settings.symbol, "NVDA");
        assert_eq!(lock(&shared.paper).list(), paper.list());
    }
}
