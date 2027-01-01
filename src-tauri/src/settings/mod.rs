//! App settings, stored as JSON in the OS config dir.

pub mod backup;
pub mod portfolio;
pub mod watchmeta;
mod drawings;
mod event_filter;
mod files;
mod indicators;
mod keybinds;
mod screens;
mod view;
mod watchlist;

pub use drawings::*;
pub use event_filter::*;
pub use files::*;
pub use indicators::*;
pub use keybinds::*;
pub use screens::*;
pub use view::*;
pub use watchlist::*;

use std::collections::HashMap;
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Cmd+Shift+K on macOS ("Super" is Cmd there), Ctrl+Alt+K elsewhere.
#[cfg(target_os = "macos")]
pub const DEFAULT_HOTKEY: &str = "Super+Shift+K";

#[cfg(not(target_os = "macos"))]
pub const DEFAULT_HOTKEY: &str = "Ctrl+Alt+K";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub data_provider: String,
    pub alpaca_feed: String,
    pub indicators: IndicatorConfig,
    pub drawings: HashMap<String, Vec<Drawing>>,
    pub indicator_presets: Vec<IndicatorPreset>,
    pub symbol: String,
    pub range: String,
    pub interval: String,
    pub theme: Theme,
    #[serde(deserialize_with = "deserialize_text_size")]
    pub text_size: u16,
    pub palette: Palette,
    pub chart_mode: ChartMode,
    pub refresh_mode: RefreshMode,
    pub chart_scale: ChartScale,
    pub chart_extended_hours: bool,
    pub chart_overnight: bool,
    pub chart_shade_sessions: bool,
    pub chart_time_zone: ChartTimeZone,
    pub chart_layout: ChartLayout,
    pub hotkey: String,
    pub quote_hotkey: String,
    pub geometry: Option<Geometry>,
    // Tray menu toggles.
    pub show_extended: bool,
    pub show_percent: bool,
    pub always_on_top: bool,
    pub unload_on_minimize: bool,
    pub start_hidden: bool,
    pub background_chart_alerts: bool,
    pub stream_ms: u64,
    /// macOS: price and change next to the menu bar icon.
    pub show_tray_title: bool,
    /// Launch at login as last chosen; None until first recorded.
    pub autostart: Option<bool>,
    /// Starred symbols, in the user's order.
    pub watchlist: Vec<String>,
    /// Watchlist groups, in tab order.
    pub groups: Vec<Group>,
    pub watchlist_sort: WatchlistSort,
    pub watchlist_view: WatchlistView,
    pub watchlist_columns: WatchlistColumns,
    pub screens: Vec<SavedScreen>,
    pub screen_columns: Vec<String>,
    pub watch_meta: crate::settings::watchmeta::WatchMeta,
    pub event_filter: EventFilter,
    /// Look for new releases in the background.
    pub auto_update: bool,
    pub keybinds: Keybinds,
    pub dots: Dots,
    /// Classify headline tone with the AI endpoint from .env.local.
    pub ai_news: bool,
    /// Contact address sent in the SEC EDGAR User-Agent; empty until the user sets it.
    pub sec_email: String,
    pub alerts: Vec<crate::alerts::PriceAlert>,
    pub quiet: crate::alerts::notify::Quiet,
    pub alert_mode: crate::alerts::alert_tray::AlertMode,
    pub alert_center: crate::alerts::alert_center::AlertCenter,
    /// Most recently viewed symbols, newest first.
    pub recent_symbols: Vec<String>,
    pub recent_intervals: Vec<String>,
    pub save_crash_reports: bool,
    #[serde(default = "seen_by_default")]
    pub tour_seen: bool,
    pub tray_mode: crate::desktop::tray::TrayMode,
    pub tray_rotate_secs: u64,
    pub mini_ticker: bool,
    pub mini_ticker_geometry: Option<Geometry>,
    pub backup_schedule: crate::settings::backup::Schedule,
    pub paper_alpaca: bool,
    pub portfolio: Vec<crate::settings::portfolio::Lot>,
    pub chart_windows: Vec<crate::desktop::chartwin::ChartWindow>,
}

fn seen_by_default() -> bool { true }

pub const MAX_RECENT_SYMBOLS: usize = 10;

pub fn push_recent(recent: &mut Vec<String>, symbol: &str) {
    recent.retain(|s| s != symbol);
    recent.insert(0, symbol.to_string());
    recent.truncate(MAX_RECENT_SYMBOLS);
}

pub fn remember_interval(recent: &mut Vec<String>, interval: &str) {
    if interval != "auto" && !crate::feeds::quote::OLDER_INTERVALS.contains(&interval) {
        push_recent(recent, interval);
    }
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            data_provider: "yahoo".into(),
            alpaca_feed: "iex".into(),
            indicators: IndicatorConfig::default(),
            drawings: HashMap::new(),
            indicator_presets: Vec::new(),
            symbol: "AAPL".into(),
            range: "1d".into(),
            interval: "auto".into(),
            theme: Theme::System,
            text_size: 100,
            palette: Palette::Standard,
            chart_mode: ChartMode::Line,
            refresh_mode: RefreshMode::Balanced,
            chart_scale: ChartScale::Linear,
            chart_extended_hours: true,
            chart_overnight: false,
            chart_shade_sessions: true,
            chart_time_zone: ChartTimeZone::Exchange,
            chart_layout: ChartLayout::default(),
            hotkey: DEFAULT_HOTKEY.into(),
            quote_hotkey: String::new(),
            geometry: None,
            show_extended: true,
            show_percent: true,
            always_on_top: false,
            unload_on_minimize: true,
            start_hidden: false,
            background_chart_alerts: false,
            stream_ms: 250,
            show_tray_title: true,
            autostart: None,
            watchlist: Vec::new(),
            groups: Vec::new(),
            watchlist_sort: WatchlistSort::default(),
            watchlist_view: WatchlistView::default(),
            watchlist_columns: WatchlistColumns::default(),
            screens: Vec::new(),
            screen_columns: Vec::new(),
            watch_meta: Default::default(),
            event_filter: EventFilter::default(),
            auto_update: true,
            keybinds: Keybinds::default(),
            dots: Dots::default(),
            ai_news: true,
            sec_email: String::new(),
            alerts: Vec::new(),
            quiet: crate::alerts::notify::Quiet::default(),
            alert_mode: crate::alerts::alert_tray::AlertMode::default(),
            alert_center: crate::alerts::alert_center::AlertCenter::default(),
            recent_symbols: Vec::new(),
            recent_intervals: Vec::new(),
            save_crash_reports: false,
            tour_seen: false,
            tray_mode: crate::desktop::tray::TrayMode::default(),
            tray_rotate_secs: 10,
            mini_ticker: false,
            mini_ticker_geometry: None,
            backup_schedule: crate::settings::backup::Schedule::default(),
            paper_alpaca: false,
            portfolio: Vec::new(),
            chart_windows: Vec::new(),
        }
    }
}

impl Settings {
    pub fn save_indicator_preset(&mut self, name: &str) -> Result<(), String> {
        self.save_indicator_template(name, None)
    }

    pub fn save_indicator_template(&mut self, name: &str, extra: Option<serde_json::Value>) -> Result<(), String> {
        let name = validate_preset_name(name)?;
        if extra.as_ref().is_some_and(|x| !x.is_object() || x.to_string().len() > MAX_TEMPLATE_EXTRA) { return Err("Template studies must be an object of at most 64 KB".into()); }
        let mut presets = self.indicator_presets.clone();
        let preset = IndicatorPreset { name: name.clone(), config: self.indicators.clone(), extra };
        if let Some(p) = presets.iter_mut().find(|p| p.name == name) { *p = preset; }
        else { presets.push(preset); }
        validate_indicators(&self.indicators, &presets)?;
        self.indicator_presets = presets;
        Ok(())
    }

    pub fn delete_indicator_preset(&mut self, name: &str) -> Result<(), String> {
        let name = validate_preset_name(name)?;
        self.indicator_presets.retain(|p| p.name != name);
        Ok(())
    }

    pub fn rename_indicator_preset(&mut self, from: &str, to: &str) -> Result<(), String> {
        let (from, to) = (validate_preset_name(from)?, validate_preset_name(to)?);
        if from != to && self.indicator_presets.iter().any(|p| p.name == to) { return Err(format!("A template named {to} already exists")); }
        let preset = self.indicator_presets.iter_mut().find(|p| p.name == from).ok_or("No such template")?;
        preset.name = to;
        Ok(())
    }

    pub fn save_screen(&mut self, name: &str, rules: Vec<ScreenRule>) -> Result<(), String> {
        let name = validate_screen_name(name)?;
        validate_screen_rules(&rules)?;
        let screen = SavedScreen { name: name.clone(), rules };
        let at = self.screens.iter().position(|s| s.name.to_lowercase() == name.to_lowercase());
        match at {
            Some(i) => self.screens[i] = screen,
            None if self.screens.len() >= MAX_SCREENS => return Err(format!("At most {MAX_SCREENS} saved filters are allowed")),
            None => self.screens.push(screen),
        }
        Ok(())
    }

    pub fn delete_screen(&mut self, name: &str) {
        let name = name.trim().to_lowercase();
        self.screens.retain(|s| s.name.to_lowercase() != name);
    }

    /// Missing or unreadable files give defaults.
    pub fn load(path: &Path) -> Self {
        load_or_keep(path, |bytes| {
            serde_json::from_slice(bytes).or_else(|e| {
                let value: Value = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
                keep_broken(path, &e.to_string());
                let kept = salvage(&value, &|v| Self::deserialize(v).is_ok());
                Ok(kept.and_then(|v| Self::deserialize(v).ok()).unwrap_or_default())
            })
        })
    }

    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        write_file(path, &serde_json::to_vec_pretty(self)?)
    }
}

#[cfg(test)]
mod tests;
