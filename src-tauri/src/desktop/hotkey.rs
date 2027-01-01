//! Global hotkey that opens (or minimizes) the window.

use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Wry};
use tauri_plugin_global_shortcut::{Builder, GlobalShortcutExt, Shortcut, ShortcutState};

pub fn plugin() -> TauriPlugin<Wry> {
    Builder::new()
        .with_handler(|app, shortcut, event| {
            if event.state() != ShortcutState::Pressed {
                return;
            }
            if crate::desktop::quickquote::matches(app, shortcut) {
                crate::desktop::quickquote::toggle(app);
            } else {
                crate::desktop::window::toggle(app);
            }
        })
        .build()
}

pub fn parse(accel: &str) -> Result<Shortcut, String> {
    accel.parse::<Shortcut>().map_err(|e| format!("invalid hotkey \"{accel}\": {e}"))
}

pub fn register(app: &AppHandle, accel: &str) -> Result<(), String> {
    let sc = parse(accel)?;
    app.global_shortcut().register(sc).map_err(|e| format!("{accel} is in use by another app ({e})"))
}

/// Replaces `old` with `new`. On failure the old hotkey is restored.
pub fn swap(app: &AppHandle, old: &str, new: &str) -> Result<(), String> {
    let new_sc = parse(new)?;
    let gs = app.global_shortcut();
    if let Ok(old_sc) = parse(old) {
        if old_sc == new_sc && gs.is_registered(old_sc) {
            return Ok(());
        }
        let _ = gs.unregister(old_sc);
    }
    if let Err(e) = register(app, new) {
        if let Ok(old_sc) = parse(old) {
            let _ = gs.register(old_sc);
        }
        return Err(e);
    }
    Ok(())
}

pub fn swap_both(app: &AppHandle, old: [&str; 2], new: [&str; 2]) -> [String; 2] {
    for sc in old.iter().filter_map(|a| parse(a).ok()) {
        let _ = app.global_shortcut().unregister(sc);
    }
    settle(old, new, |accel| register(app, accel).is_ok())
}

fn settle(old: [&str; 2], new: [&str; 2], mut register: impl FnMut(&str) -> bool) -> [String; 2] {
    let main = if register(new[0]) {
        new[0]
    } else {
        register(old[0]);
        old[0]
    };
    let quote = [new[1], old[1]].into_iter().find(|q| q.is_empty() || (*q != main && register(q))).unwrap_or_default();
    [main.into(), quote.into()]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imported_hotkeys_can_trade_places_and_fall_back_when_taken() {
        let pick = |old, new, taken: &[&str]| {
            let mut held: Vec<String> = taken.iter().map(|t| t.to_string()).collect();
            settle(old, new, |a| {
                let free = !held.iter().any(|h| h == a);
                if free { held.push(a.into()); }
                free
            })
        };
        assert_eq!(pick(["A", "B"], ["B", "A"], &[]), ["B", "A"]);
        assert_eq!(pick(["A", "B"], ["C", "D"], &["C"]), ["A", "D"]);
        assert_eq!(pick(["A", "B"], ["C", "D"], &["D"]), ["C", "B"]);
        assert_eq!(pick(["A", "B"], ["C", "A"], &["C"]), ["A", "B"]);
        assert_eq!(pick(["A", "B"], ["B", "C"], &["C"]), ["B", ""]);
        assert_eq!(pick(["A", "B"], ["C", ""], &[]), ["C", ""]);
    }

    #[test]
    fn parses_accelerators() {
        for a in ["Ctrl+Alt+K", "Ctrl+Shift+F12", "Alt+Space", "Super+Shift+1"] {
            assert!(parse(a).is_ok(), "{a}");
        }
        assert!(parse("Ctrl+").is_err());
        assert!(parse("Nope+K").is_err());
    }
}
