//! Tray icon (logo + badge), hover tooltip, and the right-click menu that
//! holds every on/off setting.

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, Wry};
use tauri_plugin_autostart::ManagerExt;

use crate::feeds::quote::{Quote, Session};
use crate::settings::{Palette, Settings};
use crate::state::{lock, now_secs, QuoteState, Shared};
use crate::desktop::trayicon::{self, Badge};

const TRAY_ID: &str = "main";
/// Windows truncates tray tooltips at 127 UTF-16 units.
const TIP_MAX: usize = 127;
const SWITCH_MAX: usize = 30;
const SYMBOL_ID: &str = "symbol:";

/// What the tray icon and tooltip show.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TrayMode {
    #[default]
    Selected,
    Rotate,
    TopMover,
}

static ROTATION: AtomicUsize = AtomicUsize::new(0);
static LAST_MENU: Mutex<Option<(Vec<String>, String)>> = Mutex::new(None);

/// The watchlist quote with the largest absolute day change; the first wins a tie.
pub fn top_mover(watch: &[Quote]) -> Option<&Quote> {
    watch.iter().fold(None, |best: Option<&Quote>, q| match (q.change_pct.filter(|p| p.is_finite()), best.and_then(|b| b.change_pct)) {
        (Some(p), Some(b)) if p.abs() > b.abs() => Some(q),
        (Some(_), None) => Some(q),
        _ => best,
    })
}

/// The quote the tray shows: the selected symbol, or a watchlist pick when rotating or showing the top mover.
pub fn shown(mode: TrayMode, selected: &QuoteState, watch: &[Quote], step: usize) -> QuoteState {
    let pick = match mode {
        TrayMode::Selected => None,
        TrayMode::Rotate => watch.get(step % watch.len().max(1)),
        TrayMode::TopMover => top_mover(watch),
    };
    match pick {
        Some(q) => QuoteState { quote: Some(q.clone()), error: None, updated_at: selected.updated_at },
        None => selected.clone(),
    }
}

/// Quick-switch entries: (menu id, label, checked).
pub fn switch_items(watchlist: &[String], selected: &str) -> Vec<(String, String, bool)> {
    watchlist.iter().take(SWITCH_MAX).map(|s| (format!("{SYMBOL_ID}{s}"), s.clone(), s == selected)).collect()
}

#[derive(PartialEq)]
struct IconKey {
    symbol: String,
    badge: Badge,
    has_logo: bool,
    palette: Palette,
    dark: bool,
    alert: bool,
}

static LAST_ICON: Mutex<Option<IconKey>> = Mutex::new(None);

pub fn price_digits(v: f64) -> usize {
    match v.abs() {
        a if a >= 1.0 => 2,
        a if a > 0.0 => (3 - a.log10().floor() as i32).clamp(4, 12) as usize,
        _ => 4,
    }
}

pub fn fmt_price(v: f64, currency: &str) -> String {
    let digits = price_digits(v);
    match currency {
        "USD" | "" => format!("${v:.digits$}"),
        "EUR" => format!("€{v:.digits$}"),
        "GBP" => format!("£{v:.digits$}"),
        "JPY" => format!("¥{v:.0}"),
        c => format!("{v:.digits$} {c}"),
    }
}

fn signed(v: f64, digits: usize) -> String {
    let v = if v.abs() < 0.5 * 10f64.powi(-(digits as i32)) { 0.0 } else { v };
    format!("{}{:.*}", if v >= 0.0 { "+" } else { "−" }, digits, v.abs())
}

fn change(abs: f64, pct: f64, price: f64, show_percent: bool) -> String {
    if show_percent {
        format!("{}%", signed(pct, 2))
    } else {
        signed(abs, price_digits(price))
    }
}

/// Tooltip text shown when hovering over the tray icon.
pub fn tooltip(q: &QuoteState, s: &Settings) -> String {
    let Some(quote) = &q.quote else {
        return match &q.error {
            Some(e) => format!("tickr: {}\n{e}", s.symbol),
            None => format!("tickr: {}\nLoading…", s.symbol),
        };
    };
    let mut tip = format!("{}  {}", quote.symbol, fmt_price(quote.price, &quote.currency));
    if let (Some(a), Some(p)) = (quote.change, quote.change_pct) {
        tip += &format!("\nDay  {}", change(a, p, quote.price, s.show_percent));
        if quote.session == Session::Closed && quote.extended.is_none() {
            tip += "  (closed)";
        }
    }
    if s.show_extended {
        if let Some(e) = &quote.extended {
            tip += &format!(
                "\n{}  {}  {}",
                e.label,
                fmt_price(e.price, &quote.currency),
                change(e.change, e.change_pct, e.price, s.show_percent)
            );
        }
    }
    if q.error.is_some() {
        tip += "\n(offline, last known)";
    }
    tip.chars().take(TIP_MAX).collect()
}

/// Short text next to the macOS menu bar icon: the latest price (extended
/// when shown) and its change, e.g. "$333.02 +1.10%".
pub fn title(q: &QuoteState, s: &Settings) -> String {
    let Some(quote) = &q.quote else { return String::new() };
    let (price, abs, pct) = match quote.extended.as_ref().filter(|_| s.show_extended) {
        Some(e) => (e.price, Some(e.change), Some(e.change_pct)),
        None => (quote.price, quote.change, quote.change_pct),
    };
    let px = fmt_price(price, &quote.currency);
    match (abs, pct) {
        (Some(a), Some(p)) => format!("{px} {}", change(a, p, price, s.show_percent)),
        _ => px,
    }
}

/// Appends warning lines, cutting the quote text rather than the warnings
/// when the tooltip would exceed the length limit.
pub fn with_warnings(tip: String, warnings: &[String]) -> String {
    if warnings.is_empty() {
        return tip;
    }
    let tail: String = warnings.iter().map(|w| format!("\n⚠ {w}")).collect();
    let room = TIP_MAX.saturating_sub(tail.chars().count());
    let mut out: String = tip.chars().take(room).collect();
    out += &tail;
    out.chars().take(TIP_MAX).collect()
}

/// Problems the user should know about even with the window closed.
fn warnings(shared: &Shared, s: &Settings) -> Vec<String> {
    let mut w = Vec::new();
    if lock(&shared.hotkey_error).is_some() {
        w.push(format!("Hotkey {} unavailable", s.hotkey));
    }
    if shared.save_failed.load(Ordering::Relaxed) {
        w.push("Settings not saved, check disk space".into());
    }
    if let Some(e) = lock(&shared.autostart_error).as_ref() {
        w.push(e.clone());
    }
    if let Some(n) = crate::desktop::updater::notice(&lock(&shared.update_status)) {
        w.push(n);
    }
    w
}

fn full_tooltip(shared: &Shared, q: &QuoteState, s: &Settings) -> String {
    with_warnings(tooltip(q, s), &warnings(shared, s))
}

pub fn badge(q: &QuoteState) -> Badge {
    let Some(quote) = &q.quote else { return Badge::None };
    if quote.session == Session::Closed {
        return Badge::Closed;
    }
    match quote.change {
        Some(c) if c > 0.0 => Badge::Up,
        Some(c) if c < 0.0 => Badge::Down,
        _ => Badge::Closed,
    }
}

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let settings = lock(&shared.settings).clone();
    let icon = trayicon::compose(None, Badge::None, settings.palette, crate::desktop::window::is_dark(settings.theme));
    let tip = full_tooltip(&shared, &QuoteState::default(), &settings);
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(Image::new_owned(icon, trayicon::SIZE, trayicon::SIZE))
        .tooltip(tip)
        .menu(&menu(app, &shared)?)
        .show_menu_on_left_click(false)
        .on_menu_event(on_menu)
        .on_tray_icon_event(|tray, ev| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                crate::alerts::alert_tray::tray_click(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn menu(app: &AppHandle, shared: &Shared) -> tauri::Result<Menu<Wry>> {
    let s = lock(&shared.settings).clone();
    let autostart = app.autolaunch().is_enabled().unwrap_or(false);
    let check = |id: &str, text: &str, on: bool| CheckMenuItem::with_id(app, id, text, true, on, None::<&str>);
    let sep = || PredefinedMenuItem::separator(app);

    let m = Menu::new(app)?;
    m.append(&MenuItem::with_id(app, "open", "Open tickr", true, None::<&str>)?)?;
    let items = switch_items(&s.watchlist, &s.symbol);
    if !items.is_empty() {
        let sub = Submenu::new(app, "Switch symbol", true)?;
        for (id, label, on) in &items {
            sub.append(&check(id.as_str(), label.as_str(), *on)?)?;
        }
        m.append(&sub)?;
    }
    *lock(&LAST_MENU) = Some((s.watchlist.clone(), s.symbol.clone()));
    m.append(&sep()?)?;
    m.append(&check("tray_rotate", "Rotate watchlist in tray", s.tray_mode == TrayMode::Rotate)?)?;
    m.append(&check("tray_top_mover", "Show top mover in tray", s.tray_mode == TrayMode::TopMover)?)?;
    m.append(&check("mini_ticker", "Floating ticker", s.mini_ticker)?)?;
    m.append(&sep()?)?;
    crate::alerts::alert_tray::append_menu(app, &m, &s)?;
    m.append(&sep()?)?;
    m.append(&check("show_extended", "Show pre-market / after-hours", s.show_extended)?)?;
    m.append(&check("show_percent", "Show change as %", s.show_percent)?)?;
    m.append(&check("always_on_top", "Always on top", s.always_on_top)?)?;
    m.append(&check("unload_on_minimize", "Unload window when minimized", s.unload_on_minimize)?)?;
    m.append(&check("start_hidden", "Start hidden", s.start_hidden)?)?;
    #[cfg(target_os = "macos")]
    m.append(&check("show_tray_title", "Show price in menu bar", s.show_tray_title)?)?;
    m.append(&check("autostart", "Launch at login", autostart)?)?;
    m.append(&sep()?)?;
    let status = lock(&shared.update_status).clone();
    let (label, enabled) = crate::desktop::updater::menu_label(&status, &app.package_info().version.to_string());
    m.append(&MenuItem::with_id(app, "updates", label, enabled, None::<&str>)?)?;
    m.append(&check("auto_update", "Check for updates automatically", s.auto_update)?)?;
    m.append(&MenuItem::with_id(app, "quit", "Quit tickr", true, None::<&str>)?)?;
    Ok(m)
}

pub fn rebuild_menu(app: &AppHandle, shared: &Shared) {
    if let (Some(tray), Ok(m)) = (app.tray_by_id(TRAY_ID), menu(app, shared)) {
        let _ = tray.set_menu(Some(m));
    }
}

fn on_menu(app: &AppHandle, ev: MenuEvent) {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let id: &str = ev.id().as_ref();
    if let Some(symbol) = id.strip_prefix(SYMBOL_ID) {
        pick_symbol(app, symbol.to_string());
        rebuild_menu(app, &shared);
        return;
    }
    if crate::alerts::alert_tray::on_menu(app, &shared, id) {
        return;
    }
    match id {
        "open" => crate::desktop::window::open(app),
        "quit" => {
            app.exit(0);
            return;
        }
        "tray_rotate" | "tray_top_mover" => {
            let picked = if id == "tray_rotate" { TrayMode::Rotate } else { TrayMode::TopMover };
            shared.update_settings(|s| s.tray_mode = if s.tray_mode == picked { TrayMode::Selected } else { picked });
            shared.watch_wake.notify_one();
        }
        "mini_ticker" => {
            let on = !lock(&shared.settings).mini_ticker;
            crate::desktop::ticker::set_enabled(app, &shared, on);
        }
        "updates" => {
            crate::desktop::updater::on_menu(app);
            return;
        }
        "autostart" => {
            let al = app.autolaunch();
            let enable = !al.is_enabled().unwrap_or(false);
            let verb = if enable { "enable" } else { "disable" };
            let res = if enable { al.enable() } else { al.disable() };
            // The rebuilt menu reads the real state, so a failure leaves the
            // check mark unchanged; the tooltip says why.
            *lock(&shared.autostart_error) = match res {
                Ok(()) => {
                    shared.update_settings(|s| s.autostart = Some(enable));
                    None
                }
                Err(e) => {
                    log::error!("{verb} autostart: {e}");
                    Some(format!("Could not {verb} launch at login"))
                }
            };
        }
        "show_extended" => {
            shared.update_settings(|s| s.show_extended = !s.show_extended);
        }
        "show_percent" => {
            shared.update_settings(|s| s.show_percent = !s.show_percent);
        }
        "always_on_top" => {
            let s = shared.update_settings(|s| s.always_on_top = !s.always_on_top);
            for w in app.webview_windows().into_values().filter(|w| w.label() != crate::desktop::ticker::LABEL) {
                let _ = w.set_always_on_top(s.always_on_top);
            }
        }
        "unload_on_minimize" => {
            shared.update_settings(|s| s.unload_on_minimize = !s.unload_on_minimize);
        }
        "start_hidden" => {
            shared.update_settings(|s| s.start_hidden = !s.start_hidden);
        }
        "auto_update" => {
            shared.update_settings(|s| s.auto_update = !s.auto_update);
        }
        "show_tray_title" => {
            shared.update_settings(|s| s.show_tray_title = !s.show_tray_title);
        }
        _ => return,
    }
    // Keeps check marks in sync with the saved settings.
    rebuild_menu(app, &shared);
    update(app, &shared);
    crate::feeds::poller::emit(app, &shared);
}

/// A loaded main window switches itself so the chart follows; otherwise the backend switches.
fn pick_symbol(app: &AppHandle, symbol: String) {
    if crate::desktop::window::get(app).is_some_and(|w| crate::desktop::window::shown(&w) || crate::commands::chart_data::is_formula(&symbol) || crate::bars::barimport::csv_name(&symbol).is_some()) {
        let _ = app.emit_to(crate::desktop::window::LABEL, "tray-symbol", symbol);
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let shared = app.state::<Arc<Shared>>().inner().clone();
        if let Err(e) = crate::commands::symbol::switch_everywhere(&app, &shared, symbol.clone()).await {
            log::warn!("tray symbol: {e}");
            crate::alerts::notify::show(&app, false, format!("tickr · could not switch to {symbol}"), e, "");
        }
    });
}

pub fn spawn_rotation(app: AppHandle, shared: Arc<Shared>) {
    tauri::async_runtime::spawn(async move {
        loop {
            let (mode, secs) = {
                let s = lock(&shared.settings);
                (s.tray_mode, s.tray_rotate_secs.clamp(3, 600))
            };
            tokio::time::sleep(Duration::from_secs(secs)).await;
            if mode == TrayMode::Rotate && lock(&shared.settings).tray_mode == TrayMode::Rotate {
                ROTATION.fetch_add(1, Ordering::Relaxed);
                update(&app, &shared);
            }
        }
    });
}

#[derive(Serialize)]
pub struct TrayOptions {
    tray_mode: TrayMode,
    tray_rotate_secs: u64,
    mini_ticker: bool,
}

#[tauri::command]
pub fn get_tray_options(shared: State<'_, Arc<Shared>>) -> TrayOptions {
    let s = lock(&shared.settings);
    TrayOptions { tray_mode: s.tray_mode, tray_rotate_secs: s.tray_rotate_secs, mini_ticker: s.mini_ticker }
}

#[tauri::command]
pub fn set_tray_mode(app: AppHandle, shared: State<'_, Arc<Shared>>, mode: TrayMode, rotate_secs: u64) {
    shared.update_settings(|s| {
        s.tray_mode = mode;
        s.tray_rotate_secs = rotate_secs.clamp(3, 600);
    });
    rebuild_menu(&app, &shared);
    update(&app, &shared);
    shared.watch_wake.notify_one();
}

/// Opens a URL in the default browser without pulling in an opener plugin.
pub fn open_url(url: &str) {
    #[cfg(target_os = "windows")]
    let res = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", url]).spawn();
    #[cfg(target_os = "macos")]
    let res = std::process::Command::new("open").arg(url).spawn();
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let res = std::process::Command::new("xdg-open").arg(url).spawn();
    if let Err(e) = res {
        log::error!("open {url}: {e}");
    }
}

fn closed_on_break(mut q: QuoteState, now: i64) -> QuoteState {
    if let Some(quote) = q.quote.as_mut().filter(|q| q.session == Session::Regular && crate::feeds::quote::on_break(&q.symbol, now)) {
        quote.session = Session::Closed;
    }
    q
}

/// Refreshes the tooltip, and the icon when symbol, badge or logo changed.
pub fn update(app: &AppHandle, shared: &Shared) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else { return };
    let settings = lock(&shared.settings).clone();
    let menu_stale = lock(&LAST_MENU).as_ref().is_none_or(|(w, s)| *w != settings.watchlist || *s != settings.symbol);
    if menu_stale {
        rebuild_menu(app, shared);
    }
    let selected = lock(&shared.quote).clone();
    let q = match settings.tray_mode {
        TrayMode::Selected => selected,
        mode => shown(mode, &selected, &crate::desktop::ticker::quotes(shared), ROTATION.load(Ordering::Relaxed)),
    };
    let q = closed_on_break(q, now_secs());
    let shown_symbol = q.quote.as_ref().map_or_else(|| settings.symbol.clone(), |q| q.symbol.clone());
    let _ = tray.set_tooltip(Some(full_tooltip(shared, &q, &settings)));
    // Hover tooltips are easy to miss in the menu bar.
    #[cfg(target_os = "macos")]
    let _ = tray.set_title(Some(if settings.show_tray_title { title(&q, &settings) } else { String::new() }));

    let b = badge(&q);
    let logo = lock(&shared.logo)
        .as_ref()
        .filter(|(sym, _)| *sym == shown_symbol)
        .and_then(|(_, bytes)| bytes.clone());
    let key = IconKey {
        symbol: shown_symbol, badge: b, has_logo: logo.is_some(),
        palette: settings.palette, dark: crate::desktop::window::is_dark(settings.theme), alert: settings.alert_mode.unseen.is_some(),
    };
    if lock(&LAST_ICON).as_ref() == Some(&key) {
        return;
    }
    let mut rgba = trayicon::compose(logo.as_deref(), b, key.palette, key.dark);
    if key.alert {
        trayicon::alert_dot(&mut rgba);
    }
    *lock(&LAST_ICON) = Some(key);
    let _ = tray.set_icon(Some(Image::new_owned(rgba, trayicon::SIZE, trayicon::SIZE)));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::feeds::quote::{parse_chart, quote_from};

    fn state(now_offset: impl Fn(&crate::feeds::quote::Periods) -> i64) -> QuoteState {
        let c = parse_chart(include_bytes!("../../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
        let now = now_offset(&c.meta.periods.unwrap());
        QuoteState { quote: Some(quote_from(&c, now)), error: None, updated_at: now }
    }

    #[test]
    fn tooltip_after_hours() {
        let q = state(|p| p.post.start + 60);
        let s = Settings::default();
        let tip = tooltip(&q, &s);
        let lines: Vec<&str> = tip.lines().collect();
        assert_eq!(lines[0], "AAPL  $333.02");
        assert_eq!(lines[1], "Day  +1.10%");
        assert!(lines[2].starts_with("After hours  $"), "{tip}");
        assert!(tip.len() <= TIP_MAX);
    }

    #[test]
    fn tooltip_toggles() {
        let q = state(|p| p.post.start + 60);
        let s = Settings { show_extended: false, show_percent: false, ..Settings::default() };
        let tip = tooltip(&q, &s);
        assert_eq!(tip, "AAPL  $333.02\nDay  +3.62");
    }

    #[test]
    fn tooltip_regular_and_errors() {
        let q = state(|p| p.regular.start + 60);
        let tip = tooltip(&q, &Settings::default());
        assert_eq!(tip.lines().count(), 2);
        assert_eq!(badge(&q), Badge::Up);

        let offline = QuoteState { error: Some("network".into()), ..q };
        assert!(tooltip(&offline, &Settings::default()).ends_with("(offline, last known)"));

        let empty = QuoteState { error: Some("No data found".into()), ..QuoteState::default() };
        assert_eq!(tooltip(&empty, &Settings::default()), "tickr: AAPL\nNo data found");
        assert_eq!(badge(&empty), Badge::None);
    }

    #[test]
    fn a_futures_break_shows_as_closed() {
        let mut q = state(|p| p.regular.start + 60);
        let (open, paused) = (1_781_535_600, 1_781_559_000);
        q.quote.as_mut().unwrap().symbol = "ES=F".into();
        assert_eq!(badge(&closed_on_break(q.clone(), open)), Badge::Up);
        let shut = closed_on_break(q.clone(), paused);
        assert_eq!(badge(&shut), Badge::Closed);
        assert!(tooltip(&shut, &Settings::default()).ends_with("(closed)"));
        q.quote.as_mut().unwrap().symbol = "AAPL".into();
        assert_eq!(badge(&closed_on_break(q, paused)), Badge::Up);
    }

    #[test]
    fn titles() {
        let q = state(|p| p.post.start + 60);
        let t = title(&q, &Settings::default());
        assert!(t.starts_with('$') && t.ends_with('%') && !t.starts_with("$333.02"), "{t}");
        let regular = Settings { show_extended: false, ..Settings::default() };
        assert_eq!(title(&q, &regular), "$333.02 +1.10%");
        assert_eq!(title(&QuoteState::default(), &regular), "");
    }

    #[test]
    fn warnings_survive_truncation() {
        let w = vec!["Hotkey Ctrl+Alt+K unavailable".to_string()];
        assert_eq!(with_warnings("AAPL  $1.00".into(), &w), "AAPL  $1.00\n⚠ Hotkey Ctrl+Alt+K unavailable");
        assert_eq!(with_warnings("AAPL".into(), &[]), "AAPL");
        let long = with_warnings("x".repeat(200), &w);
        assert_eq!(long.chars().count(), TIP_MAX);
        assert!(long.ends_with("⚠ Hotkey Ctrl+Alt+K unavailable"));
    }

    #[test]
    fn a_failed_save_is_shown_until_one_works() {
        let dir = tempfile::tempdir().unwrap();
        let blocker = dir.path().join("file");
        std::fs::write(&blocker, "x").unwrap();
        let mut shared = Shared::new(blocker.join("settings.json"), Settings::default());
        let s = shared.update_settings(|s| s.symbol = "MSFT".into());
        assert_eq!(warnings(&shared, &s), ["Settings not saved, check disk space"]);
        shared.settings_path = dir.path().join("settings.json");
        let s = shared.update_settings(|_| {});
        assert!(warnings(&shared, &s).is_empty());
        assert_eq!(Settings::load(&shared.settings_path).symbol, "MSFT");
    }

    fn watch(moves: &[(&str, Option<f64>)]) -> Vec<Quote> {
        let base = state(|p| p.regular.start + 60).quote.unwrap();
        moves.iter().map(|(s, p)| Quote { symbol: s.to_string(), change_pct: *p, ..base.clone() }).collect()
    }

    #[test]
    fn rotation_cycles_in_watchlist_order() {
        let selected = state(|p| p.regular.start + 60);
        let w = watch(&[("MSFT", Some(1.0)), ("NVDA", Some(-2.0)), ("TSLA", None)]);
        let picks: Vec<String> = (0..5).map(|step| shown(TrayMode::Rotate, &selected, &w, step).quote.unwrap().symbol).collect();
        assert_eq!(picks, ["MSFT", "NVDA", "TSLA", "MSFT", "NVDA"]);
        assert_eq!(shown(TrayMode::Rotate, &selected, &[], 3).quote.unwrap().symbol, "AAPL");
        assert_eq!(shown(TrayMode::Selected, &selected, &w, 1).quote.unwrap().symbol, "AAPL");
    }

    #[test]
    fn top_mover_is_largest_absolute_change() {
        let w = watch(&[("MSFT", Some(1.0)), ("NVDA", Some(-2.5)), ("TSLA", None), ("AMD", Some(2.5)), ("BAD", Some(f64::NAN))]);
        assert_eq!(top_mover(&w).unwrap().symbol, "NVDA");
        assert!(top_mover(&watch(&[("TSLA", None)])).is_none());
        let selected = state(|p| p.regular.start + 60);
        assert_eq!(shown(TrayMode::TopMover, &selected, &w, 0).quote.unwrap().symbol, "NVDA");
        assert_eq!(shown(TrayMode::TopMover, &selected, &watch(&[("TSLA", None)]), 0).quote.unwrap().symbol, "AAPL");
    }

    #[test]
    fn switch_menu_lists_watchlist() {
        let items = switch_items(&["AAPL".into(), "MSFT".into()], "MSFT");
        assert_eq!(items, [("symbol:AAPL".to_string(), "AAPL".to_string(), false), ("symbol:MSFT".to_string(), "MSFT".to_string(), true)]);
        let many: Vec<String> = (0..40).map(|i| format!("S{i}")).collect();
        assert_eq!(switch_items(&many, "S0").len(), SWITCH_MAX);
        assert!(switch_items(&[], "AAPL").is_empty());
        assert_eq!(serde_json::to_string(&TrayMode::TopMover).unwrap(), "\"top_mover\"");
    }

    #[test]
    fn prices() {
        assert_eq!(fmt_price(333.024, "USD"), "$333.02");
        assert_eq!(fmt_price(0.12345, "USD"), "$0.1235");
        assert_eq!(fmt_price(0.0000123, "USD"), "$0.00001230");
        assert_eq!(fmt_price(0.0, "USD"), "$0.0000");
        assert_eq!(change(0.0000004, 3.2, 0.0000123, false), "+0.00000040");
        assert_eq!(fmt_price(12.5, "CAD"), "12.50 CAD");
        assert_eq!(signed(-0.001, 2), "+0.00");
        assert_eq!(signed(-1.5, 2), "−1.50");
    }
}
