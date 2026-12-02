use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow, Window, WindowEvent};

use crate::settings::Geometry;
use crate::state::{lock, Shared};

pub const PREFIX: &str = "chart-";
const MAX: usize = 8;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ChartWindow {
    pub symbol: String,
    pub range: String,
    pub interval: String,
    pub geometry: Option<Geometry>,
}

static OPEN: Mutex<BTreeMap<String, ChartWindow>> = Mutex::new(BTreeMap::new());

fn token(s: &str) -> bool {
    (1..=8).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric())
}

pub fn clean(w: ChartWindow) -> Option<ChartWindow> {
    let symbol = w.symbol.trim().to_uppercase();
    if symbol.is_empty() || symbol.len() > 40 || symbol.chars().any(char::is_control) {
        return None;
    }
    let (range, interval) = if token(&w.range) && token(&w.interval) { (w.range, w.interval) } else { (String::new(), String::new()) };
    Some(ChartWindow { symbol, range, interval, geometry: w.geometry.filter(|g| g.w > 0 && g.h > 0) })
}

pub fn restorable(saved: Vec<ChartWindow>) -> Vec<ChartWindow> {
    saved.into_iter().filter_map(clean).take(MAX).collect()
}

pub fn geometry_of(pos: PhysicalPosition<i32>, size: PhysicalSize<u32>, minimized: bool) -> Option<Geometry> {
    (!minimized && pos.x > -30000 && size.width > 0 && size.height > 0).then_some(Geometry { x: pos.x, y: pos.y, w: size.width, h: size.height })
}

pub fn script(view: &ChartWindow) -> String {
    let json = |v: &str| serde_json::to_string(v).unwrap_or_else(|_| "null".into());
    let start = if view.range.is_empty() { String::new() } else { format!("window.__TICKR_CHART_VIEW__ = {{ range: {}, interval: {} }};", json(&view.range), json(&view.interval)) };
    format!("window.__TICKR_CHART__ = {};{start}", json(&view.symbol))
}

pub fn open(app: &AppHandle, view: ChartWindow, focus: bool) -> tauri::Result<()> {
    let win = crate::window::open_chart(app, &view)?;
    if let Some(g) = view.geometry.filter(|g| crate::window::on_screen(&win, g)) {
        win.set_size(PhysicalSize::new(g.w, g.h))?;
        win.set_position(PhysicalPosition::new(g.x, g.y))?;
    }
    win.show()?;
    if focus {
        win.set_focus()?;
    }
    let geometry = match (win.outer_position(), win.inner_size()) {
        (Ok(p), Ok(s)) => geometry_of(p, s, false),
        _ => None,
    };
    lock(&OPEN).insert(win.label().to_string(), ChartWindow { geometry, ..view });
    persist(&app.state::<Arc<Shared>>());
    Ok(())
}

pub fn restore(app: &AppHandle, shared: &Shared) {
    let saved = lock(&shared.settings).chart_windows.clone();
    for view in restorable(saved) {
        if let Err(e) = open(app, view, false) {
            log::warn!("chart window: {e}");
        }
    }
}

pub fn persist(shared: &Shared) {
    let list: Vec<ChartWindow> = lock(&OPEN).values().cloned().collect();
    shared.update_settings(|s| s.chart_windows = list);
}

pub fn on_event(win: &Window, ev: &WindowEvent) {
    if !win.label().starts_with(PREFIX) {
        return;
    }
    match ev {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            let (Ok(p), Ok(s)) = (win.outer_position(), win.inner_size()) else { return };
            let Some(g) = geometry_of(p, s, win.is_minimized().unwrap_or(false)) else { return };
            if let Some(w) = lock(&OPEN).get_mut(win.label()) {
                w.geometry = Some(g);
            }
        }
        WindowEvent::CloseRequested { .. } => {
            if lock(&OPEN).remove(win.label()).is_some() {
                persist(&win.state::<Arc<Shared>>());
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub fn set_chart_view(window: WebviewWindow, shared: State<'_, Arc<Shared>>, symbol: String, range: String, interval: String) {
    let Some(next) = clean(ChartWindow { symbol, range, interval, geometry: None }) else { return };
    let mut open = lock(&OPEN);
    let Some(w) = open.get_mut(window.label()) else { return };
    if w.symbol == next.symbol && w.range == next.range && w.interval == next.interval {
        return;
    }
    (w.symbol, w.range, w.interval) = (next.symbol, next.range, next.interval);
    drop(open);
    persist(&shared);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn view(symbol: &str, range: &str, interval: &str) -> ChartWindow {
        ChartWindow { symbol: symbol.into(), range: range.into(), interval: interval.into(), geometry: Some(Geometry { x: 10, y: 20, w: 800, h: 420 }) }
    }

    #[test]
    fn cleans_saved_windows() {
        assert_eq!(clean(view(" csv:qqq ", "5d", "15m")), Some(view("CSV:QQQ", "5d", "15m")));
        assert_eq!(clean(view("AAPL", "1y", "</script>")).map(|w| (w.range, w.interval)), Some((String::new(), String::new())));
        assert_eq!(clean(view("  ", "1d", "5m")), None);
        assert_eq!(clean(view("A\nB", "1d", "5m")), None);
        let zero = ChartWindow { geometry: Some(Geometry { x: 0, y: 0, w: 0, h: 10 }), ..view("SPY", "1d", "5m") };
        assert_eq!(clean(zero).unwrap().geometry, None);
        let many: Vec<_> = (0..12).map(|i| view(&format!("S{i}"), "1d", "auto")).chain([view("", "", "")]).collect();
        assert_eq!(restorable(many).len(), MAX);
    }

    #[test]
    fn skips_minimized_geometry() {
        let (p, s) = (PhysicalPosition::new(5, 6), PhysicalSize::new(640, 360));
        assert_eq!(geometry_of(p, s, false), Some(Geometry { x: 5, y: 6, w: 640, h: 360 }));
        assert_eq!(geometry_of(p, s, true), None);
        assert_eq!(geometry_of(PhysicalPosition::new(-32000, -32000), s, false), None);
        assert_eq!(geometry_of(p, PhysicalSize::new(0, 0), false), None);
    }

    #[test]
    fn script_carries_the_symbol_and_view() {
        assert_eq!(script(&view("AAPL", "", "")), "window.__TICKR_CHART__ = \"AAPL\";");
        assert_eq!(script(&view("AAPL", "5d", "15m")), "window.__TICKR_CHART__ = \"AAPL\";window.__TICKR_CHART_VIEW__ = { range: \"5d\", interval: \"15m\" };");
    }
}
