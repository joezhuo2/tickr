//! Quick quote popup behind its own global hotkey. It never loads the main window.

use std::sync::Arc;

use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder, Window, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

use crate::state::{lock, Shared};

pub const LABEL: &str = "quote";

pub fn matches(app: &AppHandle, shortcut: &Shortcut) -> bool {
    let accel = lock(&app.state::<Arc<Shared>>().settings).quote_hotkey.clone();
    !accel.is_empty() && crate::hotkey::parse(&accel).is_ok_and(|sc| sc == *shortcut)
}

/// Rejects the same keys for the show/hide and quick quote hotkeys.
pub fn check(main: &str, quote: &str) -> Result<(), String> {
    if quote.is_empty() {
        return Ok(());
    }
    let sc = crate::hotkey::parse(quote)?;
    if crate::hotkey::parse(main).is_ok_and(|m| m == sc) {
        return Err(format!("{quote} is already used; the show/hide and quick quote hotkeys must differ"));
    }
    Ok(())
}

/// Like `hotkey::swap`, where an empty accelerator means no hotkey.
pub fn swap(app: &AppHandle, old: &str, new: &str) -> Result<(), String> {
    if new.is_empty() {
        if let Ok(sc) = crate::hotkey::parse(old) {
            let _ = app.global_shortcut().unregister(sc);
        }
        return Ok(());
    }
    if old.is_empty() {
        return crate::hotkey::register(app, new);
    }
    crate::hotkey::swap(app, old, new)
}

pub fn register_saved(app: &AppHandle, shared: &Shared) {
    let accel = lock(&shared.settings).quote_hotkey.clone();
    if accel.is_empty() {
        return;
    }
    if let Err(e) = crate::hotkey::register(app, &accel) {
        log::warn!("quick quote hotkey: {e}");
    }
}

pub fn toggle(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.destroy();
        return;
    }
    if let Err(e) = create(app) {
        log::error!("quick quote: {e}");
    }
}

fn create(app: &AppHandle) -> tauri::Result<()> {
    let s = lock(&app.state::<Arc<Shared>>().settings).clone();
    let init = serde_json::json!({ "theme": s.theme, "palette": s.palette, "symbol": s.symbol }).to_string();
    let builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("quote.html".into()));
    #[cfg(windows)]
    let builder = builder.additional_browser_args(crate::window::BROWSER_ARGS);
    let win = builder
        .title("tickr quick quote")
        .inner_size(340.0, 230.0)
        .resizable(false)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .maximizable(false)
        .minimizable(false)
        .background_color(crate::window::background(s.theme))
        .initialization_script(format!("window.__TICKR_QUOTE__ = {init};"))
        .visible(false)
        .build()?;
    win.center()?;
    win.show()?;
    win.set_focus()?;
    Ok(())
}

pub fn on_event(win: &Window, ev: &WindowEvent) {
    if matches!(ev, WindowEvent::Focused(false)) {
        let w = win.clone();
        tauri::async_runtime::spawn(async move {
            let _ = w.destroy();
        });
    }
}

#[tauri::command]
pub fn get_quote_hotkey(shared: State<'_, Arc<Shared>>) -> String {
    lock(&shared.settings).quote_hotkey.clone()
}

#[tauri::command]
pub fn set_quote_hotkey(app: AppHandle, shared: State<'_, Arc<Shared>>, hotkey: String) -> Result<String, String> {
    let hotkey = hotkey.trim().to_string();
    let (main, old) = {
        let s = lock(&shared.settings);
        (s.hotkey.clone(), s.quote_hotkey.clone())
    };
    check(&main, &hotkey)?;
    swap(&app, &old, &hotkey)?;
    shared.update_settings(|s| s.quote_hotkey = hotkey.clone());
    Ok(hotkey)
}

#[tauri::command]
pub fn close_quick_quote(app: AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.destroy();
    }
}

#[tauri::command]
pub async fn quick_quote_open(app: AppHandle, shared: State<'_, Arc<Shared>>, symbol: String) -> Result<(), String> {
    crate::commands::switch_symbol(&app, &shared, symbol).await?;
    close_quick_quote(app.clone());
    crate::window::open(&app);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_the_show_hide_keys() {
        assert!(check("Ctrl+Alt+K", "").is_ok());
        assert!(check("Ctrl+Alt+K", "Ctrl+Alt+Q").is_ok());
        assert!(check("Ctrl+Alt+K", "Ctrl+Alt+K").is_err());
        assert!(check("Ctrl+Alt+K", "Alt+Ctrl+K").is_err());
        assert!(check("Ctrl+Alt+K", "Nope+").is_err());
    }
}
