//! Watchlist quotes for the tray rotation and the floating mini ticker window.

use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, Window, WindowEvent};

use crate::commands::watchlist::WatchQuote;
use crate::feeds::quote::{Quote, Session};
use crate::settings::{Geometry, Palette, Settings, Theme};
use crate::state::{lock, QuoteState, Shared};
use crate::desktop::tray::TrayMode;

pub const LABEL: &str = "ticker";
const HEIGHT: f64 = 30.0;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Row {
    symbol: String,
    price: Option<f64>,
    change: Option<f64>,
    change_pct: Option<f64>,
    currency: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Payload {
    rows: Vec<Row>,
    theme: Theme,
    palette: Palette,
    percent: bool,
}

pub fn needed(s: &Settings) -> bool {
    s.mini_ticker || s.tray_mode != TrayMode::Selected
}

/// Swaps in the selected symbol's quote, which the poller and stream keep fresher.
pub fn with_selected(mut watch: Vec<Quote>, selected: &QuoteState) -> Vec<Quote> {
    if let Some(live) = &selected.quote {
        for q in watch.iter_mut().filter(|q| q.symbol == live.symbol) {
            *q = live.clone();
        }
    }
    watch
}

pub fn quotes(shared: &Shared) -> Vec<Quote> {
    with_selected(lock(&shared.watch_quotes).clone(), &lock(&shared.quote))
}

fn or_last(list: Vec<WatchQuote>, old: &[Quote]) -> Vec<Quote> {
    list.into_iter().filter_map(|w| w.quote.or_else(|| old.iter().find(|q| q.symbol == w.symbol).cloned())).collect()
}

fn delay(watch: &[Quote]) -> Duration {
    let open = watch.iter().any(|q| matches!(q.session, Session::Regular | Session::Pre | Session::Post));
    Duration::from_secs(if open { 20 } else { 300 })
}

pub fn payload(watch: &[Quote], s: &Settings) -> Payload {
    let rows = crate::commands::watchlist::clean_symbols(s.watchlist.clone())
        .into_iter()
        .map(|symbol| match watch.iter().find(|q| q.symbol == symbol) {
            Some(q) => Row { symbol, price: Some(q.price), change: q.change, change_pct: q.change_pct, currency: q.currency.clone() },
            None => Row { symbol, price: None, change: None, change_pct: None, currency: String::new() },
        })
        .collect();
    Payload { rows, theme: s.theme, palette: s.palette, percent: s.show_percent }
}

pub fn emit(app: &AppHandle, shared: &Shared) {
    if app.get_webview_window(LABEL).is_none() {
        return;
    }
    let s = lock(&shared.settings).clone();
    let _ = app.emit_to(LABEL, "ticker", payload(&quotes(shared), &s));
}

pub fn spawn(app: AppHandle, shared: Arc<Shared>) {
    tauri::async_runtime::spawn(async move {
        loop {
            let s = lock(&shared.settings).clone();
            let mut wait = Duration::from_secs(300);
            if !needed(&s) || s.watchlist.is_empty() {
                lock(&shared.watch_quotes).clear();
            } else {
                match crate::commands::watchlist::watch_quotes(&shared, s.watchlist.clone()).await {
                    Ok(list) => {
                        let fresh = or_last(list, &lock(&shared.watch_quotes));
                        wait = delay(&fresh);
                        if lock(&shared.settings).watchlist == s.watchlist {
                            *lock(&shared.watch_quotes) = fresh;
                        }
                    }
                    Err(e) => log::warn!("watch quotes: {e}"),
                }
            }
            crate::desktop::tray::update(&app, &shared);
            emit(&app, &shared);
            tokio::select! {
                _ = shared.watch_wake.notified() => {}
                _ = tokio::time::sleep(wait) => {}
            }
        }
    });
}

/// Width for `n` symbols, so the strip fits them without scrolling at first.
pub fn width(n: usize) -> f64 {
    (n.max(1) as f64 * 150.0 + 24.0).clamp(180.0, 1400.0)
}

/// Creates or destroys the window to match the setting; it never exists while off.
pub fn sync(app: &AppHandle, shared: &Shared) {
    let on = lock(&shared.settings).mini_ticker;
    match app.get_webview_window(LABEL) {
        Some(w) if !on => {
            persist_geometry(shared);
            let _ = w.destroy();
        }
        None if on => {
            if let Err(e) = create(app, shared) {
                log::error!("mini ticker: {e}");
            }
        }
        _ => {}
    }
}

fn create(app: &AppHandle, shared: &Shared) -> tauri::Result<()> {
    let s = lock(&shared.settings).clone();
    let init = serde_json::to_string(&payload(&quotes(shared), &s)).unwrap_or_else(|_| "null".into());
    let builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("ticker.html".into()));
    #[cfg(windows)]
    let builder = builder.additional_browser_args(crate::desktop::window::BROWSER_ARGS);
    let win = builder
        .title("tickr ticker")
        .inner_size(width(s.watchlist.len()), HEIGHT)
        .min_inner_size(120.0, HEIGHT)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .maximizable(false)
        .minimizable(false)
        .shadow(false)
        .focused(false)
        .background_color(crate::desktop::window::background(s.theme))
        .initialization_script(format!("window.__TICKR_TICKER__ = {init};"))
        .visible(false)
        .build()?;
    match s.mini_ticker_geometry.filter(|g| crate::desktop::window::on_screen(&win, g)) {
        Some(g) => crate::desktop::window::place(&win, &g)?,
        None => win.center()?,
    }
    win.show()?;
    Ok(())
}

static GEOMETRY: std::sync::Mutex<Option<Geometry>> = std::sync::Mutex::new(None);

pub fn persist_geometry(shared: &Shared) {
    if let Some(g) = lock(&GEOMETRY).take() {
        shared.update_settings(|s| s.mini_ticker_geometry = Some(g));
    }
}

pub fn on_event(win: &Window, ev: &WindowEvent) {
    match ev {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            if let (Ok(p), Ok(size)) = (win.outer_position(), win.inner_size()) {
                if p.x > -30000 && size.width > 0 {
                    *lock(&GEOMETRY) = Some(Geometry { x: p.x, y: p.y, w: size.width, h: size.height });
                }
            }
        }
        WindowEvent::Destroyed => persist_geometry(&win.state::<Arc<Shared>>()),
        _ => {}
    }
}

pub fn set_enabled(app: &AppHandle, shared: &Shared, on: bool) {
    shared.update_settings(|s| s.mini_ticker = on);
    sync(app, shared);
    shared.watch_wake.notify_one();
    crate::desktop::tray::rebuild_menu(app, shared);
}

#[tauri::command]
pub fn set_mini_ticker(app: AppHandle, shared: State<'_, Arc<Shared>>, enabled: bool) {
    set_enabled(&app, &shared, enabled);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::feeds::quote::{parse_chart, quote_from};

    fn quote(symbol: &str, price: f64) -> Quote {
        let c = parse_chart(include_bytes!("../../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
        let q = quote_from(&c, c.meta.periods.unwrap().regular.start + 60);
        Quote { symbol: symbol.into(), price, ..q }
    }

    #[test]
    fn selected_quote_replaces_its_watch_entry() {
        let watch = vec![quote("AAPL", 1.0), quote("MSFT", 2.0)];
        let selected = QuoteState { quote: Some(quote("AAPL", 9.0)), error: None, updated_at: 0 };
        let merged = with_selected(watch.clone(), &selected);
        assert_eq!(merged.iter().map(|q| q.price).collect::<Vec<_>>(), [9.0, 2.0]);
        assert_eq!(with_selected(watch.clone(), &QuoteState::default()), watch);
    }

    #[test]
    fn a_failed_quote_keeps_its_last_price() {
        let failed = |symbol: &str| WatchQuote { symbol: symbol.into(), quote: None, error: Some("offline".into()) };
        let old = [quote("AAPL", 1.0), quote("MSFT", 2.0)];
        let fresh = WatchQuote { symbol: "MSFT".into(), quote: Some(quote("MSFT", 3.0)), error: None };
        assert_eq!(or_last(vec![failed("AAPL"), fresh, failed("NVDA")], &old), [quote("AAPL", 1.0), quote("MSFT", 3.0)]);
    }

    #[test]
    fn needed_only_when_a_feature_uses_it() {
        assert!(!needed(&Settings::default()));
        assert!(needed(&Settings { mini_ticker: true, ..Settings::default() }));
        assert!(needed(&Settings { tray_mode: TrayMode::TopMover, ..Settings::default() }));
    }

    #[test]
    fn payload_rows_and_sizes() {
        let p = payload(&[quote("MSFT", 2.5)], &Settings { watchlist: vec!["MSFT".into(), "AAPL".into()], ..Settings::default() });
        assert_eq!(p.rows[0].symbol, "MSFT");
        assert_eq!(p.rows[0].price, Some(2.5));
        assert_eq!((p.rows[1].symbol.as_str(), p.rows[1].price), ("AAPL", None));
        assert!(p.percent);
        assert_eq!(width(0), width(1));
        assert!(width(3) > width(1));
        assert_eq!(width(100), 1400.0);
        assert_eq!(delay(&[quote("A", 1.0)]), Duration::from_secs(20));
        assert_eq!(delay(&[]), Duration::from_secs(300));
    }
}
