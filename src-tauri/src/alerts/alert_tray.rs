use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, State, Wry};
use tauri_plugin_notification::{ActionPerformed, NotificationExt};

use crate::settings::Settings;
use crate::state::{lock, now_secs, Shared};

pub const SYMBOL_KEY: &str = "symbol";
const PAUSE_ID: &str = "alerts_pause";
const DND_OFF_ID: &str = "dnd_off";
const DND_ITEMS: [(&str, &str, Option<i64>); 3] = [("dnd_1h", "For 1 hour", Some(3600)), ("dnd_4h", "For 4 hours", Some(4 * 3600)), ("dnd_on", "Until turned off", None)];

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct AlertMode {
    pub paused: bool,
    pub dnd: bool,
    pub dnd_until: Option<i64>,
    pub unseen: Option<String>,
}

impl AlertMode {
    pub fn muted(&self, now: i64) -> bool {
        self.dnd && self.dnd_until.is_none_or(|t| t > now)
    }

    fn expired(&self, now: i64) -> bool {
        self.dnd && !self.muted(now)
    }
}

pub fn quiet(s: &Settings, now: i64) -> bool {
    crate::alerts::notify::suppressed(&s.quiet, now) || s.alert_mode.muted(now)
}

fn clock(t: i64, offset_mins: i32) -> String {
    let m = (t + i64::from(offset_mins) * 60).rem_euclid(86_400) / 60;
    format!("{:02}:{:02}", m / 60, m % 60)
}

fn dnd_title(s: &Settings, now: i64) -> String {
    match s.alert_mode.dnd_until {
        _ if !s.alert_mode.muted(now) => "Do not disturb".into(),
        Some(t) => format!("Do not disturb until {}", clock(t, s.quiet.offset_at(t))),
        None => "Do not disturb: on".into(),
    }
}

pub fn append_menu(app: &AppHandle, m: &Menu<Wry>, s: &Settings) -> tauri::Result<()> {
    let now = now_secs();
    m.append(&CheckMenuItem::with_id(app, PAUSE_ID, "Pause all alerts", true, s.alert_mode.paused, None::<&str>)?)?;
    let sub = Submenu::new(app, dnd_title(s, now), true)?;
    for (id, text, _) in DND_ITEMS {
        sub.append(&MenuItem::with_id(app, id, text, true, None::<&str>)?)?;
    }
    sub.append(&MenuItem::with_id(app, DND_OFF_ID, "Turn off", s.alert_mode.muted(now), None::<&str>)?)?;
    m.append(&sub)?;
    Ok(())
}

pub fn on_menu(app: &AppHandle, shared: &Shared, id: &str) -> bool {
    let now = now_secs();
    if id == PAUSE_ID {
        apply(app, shared, |m| m.paused = !m.paused);
    } else if id == DND_OFF_ID {
        apply(app, shared, |m| {
            m.dnd = false;
            m.dnd_until = None;
        });
    } else if let Some((_, _, secs)) = DND_ITEMS.iter().find(|(i, _, _)| *i == id) {
        apply(app, shared, |m| {
            m.dnd = true;
            m.dnd_until = secs.map(|s| now + s);
        });
    } else {
        return false;
    }
    true
}

fn apply(app: &AppHandle, shared: &Shared, f: impl FnOnce(&mut AlertMode)) -> AlertMode {
    let was_paused = lock(&shared.settings).alert_mode.paused;
    let mode = shared.update_settings(|s| {
        f(&mut s.alert_mode);
        if was_paused && !s.alert_mode.paused {
            crate::alerts::forget_baselines(&mut s.alerts);
        }
    }).alert_mode;
    if was_paused && !mode.paused {
        lock(&shared.alert_prices).clear();
        shared.wake.notify_one();
    }
    let _ = app.emit("alert-mode", &mode);
    crate::desktop::tray::rebuild_menu(app, shared);
    crate::desktop::tray::update(app, shared);
    mode
}

pub fn expire_dnd(app: &AppHandle, shared: &Shared, now: i64) {
    if lock(&shared.settings).alert_mode.expired(now) {
        apply(app, shared, |m| {
            m.dnd = false;
            m.dnd_until = None;
        });
    }
}

pub fn record(app: &AppHandle, shared: &Shared, symbol: &str) {
    shared.update_settings(|s| s.alert_mode.unseen = Some(symbol.to_string()));
    crate::desktop::tray::update(app, shared);
}

pub fn ack(app: &AppHandle, shared: &Shared) {
    if lock(&shared.settings).alert_mode.unseen.is_none() {
        return;
    }
    shared.update_settings(|s| s.alert_mode.unseen = None);
    crate::desktop::tray::update(app, shared);
}

pub fn tray_click(app: &AppHandle) {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let unseen = lock(&shared.settings).alert_mode.unseen.clone();
    match unseen {
        Some(symbol) => open_alert(app, &shared, symbol),
        None => crate::desktop::window::tray_toggle(app),
    }
}

fn open_alert(app: &AppHandle, shared: &Arc<Shared>, symbol: String) {
    ack(app, shared);
    if symbol.is_empty() || crate::desktop::window::get(app).is_some() {
        if !symbol.is_empty() {
            let _ = app.emit_to(crate::desktop::window::LABEL, "tray-symbol", symbol);
        }
        crate::desktop::window::open(app);
        return;
    }
    let (app, shared) = (app.clone(), shared.clone());
    tauri::async_runtime::spawn(async move {
        if let Err(e) = crate::commands::symbol::switch_symbol(&app, &shared, symbol).await {
            log::warn!("alert symbol: {e}");
        }
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || crate::desktop::window::open(&handle));
    });
}

pub fn clicked_symbol(action: &ActionPerformed) -> Option<String> {
    if action.action_id() != "tap" {
        return None;
    }
    Some(action.notification().and_then(|n| n.extra().get(SYMBOL_KEY)?.as_str().map(str::to_string)).unwrap_or_default())
}

pub fn listen_clicks(app: &AppHandle) {
    let handle = app.clone();
    let registered = app.notification().on_action(move |action: &ActionPerformed| {
        let Some(symbol) = clicked_symbol(action) else { return };
        let app = handle.clone();
        let _ = handle.run_on_main_thread(move || {
            let shared = app.state::<Arc<Shared>>().inner().clone();
            open_alert(&app, &shared, symbol);
        });
    });
    if let Err(e) = registered {
        log::warn!("notification clicks: {e}");
    }
}

#[tauri::command]
pub fn get_alert_mode(shared: State<'_, Arc<Shared>>) -> AlertMode {
    lock(&shared.settings).alert_mode.clone()
}

#[tauri::command]
pub fn set_alert_mode(app: AppHandle, shared: State<'_, Arc<Shared>>, paused: bool, dnd: bool, dnd_until: Option<i64>) -> AlertMode {
    apply(&app, &shared, |m| {
        m.paused = paused;
        m.dnd = dnd;
        m.dnd_until = dnd_until.filter(|_| dnd);
    })
}

#[tauri::command]
pub fn ack_alerts(app: AppHandle, shared: State<'_, Arc<Shared>>) {
    ack(&app, &shared);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn do_not_disturb_mutes_until_its_end_or_forever() {
        let off = AlertMode::default();
        assert!(!off.muted(5));
        let timed = AlertMode { dnd: true, dnd_until: Some(100), ..AlertMode::default() };
        assert!(timed.muted(99));
        assert!(!timed.muted(100));
        assert!(timed.expired(100) && !timed.expired(99));
        let forever = AlertMode { dnd: true, ..AlertMode::default() };
        assert!(forever.muted(i64::MAX) && !forever.expired(i64::MAX));
        assert!(!AlertMode { dnd: false, dnd_until: Some(100), ..AlertMode::default() }.muted(1));
    }

    #[test]
    fn quiet_covers_quiet_hours_and_do_not_disturb() {
        let s = Settings::default();
        assert!(!quiet(&s, 1000));
        let muted = Settings { alert_mode: AlertMode { dnd: true, ..AlertMode::default() }, ..Settings::default() };
        assert!(quiet(&muted, 1000));
    }

    #[test]
    fn dnd_title_shows_the_local_end_time() {
        let mut s = Settings::default();
        assert_eq!(dnd_title(&s, 0), "Do not disturb");
        s.alert_mode = AlertMode { dnd: true, dnd_until: Some(15 * 3600 + 40 * 60), ..AlertMode::default() };
        s.quiet.utc_offset_mins = -300;
        assert_eq!(dnd_title(&s, 0), "Do not disturb until 10:40");
        s.alert_mode.dnd_until = None;
        assert_eq!(dnd_title(&s, 0), "Do not disturb: on");
        assert_eq!(clock(-60, 0), "23:59");
    }

    #[test]
    fn older_settings_load_with_alerts_running() {
        let m: AlertMode = serde_json::from_str("{}").unwrap();
        assert_eq!(m, AlertMode::default());
        assert!(!m.paused && m.unseen.is_none());
    }
}
