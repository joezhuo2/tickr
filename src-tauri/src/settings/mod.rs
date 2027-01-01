//! App settings, stored as JSON in the OS config dir.

pub mod backup;
pub mod portfolio;
pub mod watchmeta;

use std::collections::{HashMap, HashSet};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// Cmd+Shift+K on macOS ("Super" is Cmd there), Ctrl+Alt+K elsewhere.
#[cfg(target_os = "macos")]
pub const DEFAULT_HOTKEY: &str = "Super+Shift+K";
#[cfg(not(target_os = "macos"))]
pub const DEFAULT_HOTKEY: &str = "Ctrl+Alt+K";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ChartMode {
    #[default]
    Line,
    Area,
    Baseline,
    Candles,
    Hollow,
    Bars,
    Heikin,
    Renko,
    Range,
    Linebreak,
    Kagi,
    Pointfigure,
    Stepline,
    Markers,
    Hlcarea,
    Highlow,
    Columns,
    Volcandles,
    Tpo,
    Footprint,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Palette {
    #[default]
    Standard,
    Accessible,
}

pub fn validate_text_size(percent: u16) -> Result<(), String> {
    if ![100, 110, 125, 150].contains(&percent) {
        return Err("Text size must be 100, 110, 125 or 150 percent".into());
    }
    Ok(())
}

fn deserialize_text_size<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<u16, D::Error> {
    let percent = u16::deserialize(deserializer)?;
    validate_text_size(percent).map_err(serde::de::Error::custom)?;
    Ok(percent)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum RefreshMode {
    #[default]
    Balanced,
    LowPower,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ChartScale {
    #[default]
    Linear,
    Log,
    Percent,
    Indexed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum ChartTimeZone {
    #[default]
    Exchange,
    Local,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum SplitOrientation {
    #[default]
    Side,
    Stacked,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ChartLayout {
    pub split: bool,
    pub orientation: SplitOrientation,
    pub sync_range: bool,
    pub symbol: String,
    pub range: String,
    pub interval: String,
}

impl Default for ChartLayout {
    fn default() -> Self {
        Self { split: false, orientation: SplitOrientation::Side, sync_range: false, symbol: String::new(), range: String::new(), interval: "auto".into() }
    }
}

impl ChartLayout {
    pub fn cleaned(self) -> Result<Self, String> {
        let symbol = self.symbol.trim().to_uppercase();
        if symbol.chars().count() > 32 || !symbol.chars().all(|c| c.is_ascii_alphanumeric() || ".-^=_:".contains(c)) {
            return Err("Invalid second chart symbol".into());
        }
        if !self.range.is_empty() && crate::feeds::quote::interval_for(&self.range).is_none() {
            return Err(format!("unknown range {}", self.range));
        }
        if self.interval != "auto" && !crate::feeds::quote::interval_supported(&self.range, &self.interval) {
            return Err(format!("unknown interval {}", self.interval));
        }
        Ok(Self { symbol, ..self })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum WatchlistSortKey {
    #[default]
    Change,
    Price,
    Volume,
    Manual,
    Flag,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum WatchlistSortDir {
    #[default]
    Desc,
    Asc,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct WatchlistSort {
    pub key: WatchlistSortKey,
    pub dir: WatchlistSortDir,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum WatchlistView {
    #[default]
    Cards,
    Heatmap,
    Table,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct WatchlistColumns {
    pub score: bool,
    pub rsi: bool,
    pub earnings: bool,
    pub iv_rank: bool,
    pub range_52w: bool,
    pub extended: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ScreenOp {
    Above,
    Below,
    Between,
    Is,
    Any,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum EventImportance {
    #[default]
    All,
    Medium,
    #[serde(alias = "key")]
    High,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct EventFilter {
    pub countries: Vec<String>,
    pub importance: EventImportance,
}

impl Default for EventFilter {
    fn default() -> Self {
        Self { countries: vec!["US".into()], importance: EventImportance::All }
    }
}

const MAX_EVENT_COUNTRIES: usize = 100;

impl EventFilter {
    pub fn cleaned(self) -> Result<Self, String> {
        let mut countries: Vec<String> = Vec::with_capacity(self.countries.len());
        for c in self.countries {
            let c = c.trim().to_uppercase();
            if !(2..=3).contains(&c.len()) || !c.bytes().all(|b| b.is_ascii_uppercase()) {
                return Err(format!("Invalid country code {c:?}"));
            }
            if !countries.contains(&c) {
                countries.push(c);
            }
        }
        if countries.len() > MAX_EVENT_COUNTRIES {
            return Err(format!("At most {MAX_EVENT_COUNTRIES} countries can be selected"));
        }
        countries.sort();
        Ok(Self { countries, importance: self.importance })
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ScreenRule {
    pub kind: String,
    pub op: ScreenOp,
    #[serde(default)]
    pub value: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value2: Option<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub values: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SavedScreen {
    pub name: String,
    pub rules: Vec<ScreenRule>,
}

const MAX_SCREENS: usize = 50;
const MAX_SCREEN_RULES: usize = 10;
const MAX_SCREEN_VALUES: usize = 20;

pub fn validate_screen_rules(rules: &[ScreenRule]) -> Result<(), String> {
    if !(1..=MAX_SCREEN_RULES).contains(&rules.len()) {
        return Err(format!("A filter needs 1 to {MAX_SCREEN_RULES} rules"));
    }
    for r in rules {
        if r.kind.is_empty() || r.kind.len() > 32 || !r.kind.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_') {
            return Err("Unknown filter field".into());
        }
        if !r.value.is_finite() || r.value2.is_some_and(|v| !v.is_finite()) {
            return Err("Rule values must be numbers".into());
        }
        if r.kind == "rsi" && !(0.0..=100.0).contains(&r.value) {
            return Err("RSI must be from 0 to 100".into());
        }
        if r.values.len() > MAX_SCREEN_VALUES || r.values.iter().any(|v| v.is_empty() || v.chars().count() > 40) {
            return Err("Invalid list of values".into());
        }
        match r.op {
            ScreenOp::Between if r.value2.is_none() => return Err("Between needs two values".into()),
            ScreenOp::Is | ScreenOp::Any if r.values.is_empty() => return Err("Pick at least one value".into()),
            _ => {}
        }
    }
    Ok(())
}

pub fn validate_screen_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if !(1..=40).contains(&name.chars().count()) { return Err("Filter names must contain 1 to 40 characters".into()); }
    Ok(name.into())
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DrawingPoint {
    pub t: i64,
    pub price: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Drawing {
    pub id: u32,
    pub kind: String,
    pub points: Vec<DrawingPoint>,
    pub text: String,
    #[serde(default)]
    pub color: String,
    #[serde(default)]
    pub width: u8,
    #[serde(default)]
    pub dashed: bool,
    #[serde(default)]
    pub locked: bool,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default)]
    pub created: i64,
    #[serde(default)]
    pub edited: i64,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub icon: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub visible: Vec<String>,
}

const PEN_MAX_POINTS: usize = 500;
const BARS_PATTERN_MAX_POINTS: usize = 480;
const DRAWING_ICONS: [&str; 8] = ["check", "cross", "star", "flag", "question", "exclamation", "up", "down"];
const DRAWING_INTERVALS: [&str; 4] = ["minutes", "hours", "days", "weeks"];

pub fn validate_drawings(map: &HashMap<String, Vec<Drawing>>) -> Result<(), String> {
    if map.len() > 500 { return Err("At most 500 symbols can have drawings.".into()); }
    for (symbol, drawings) in map {
        if symbol.is_empty() || symbol != &symbol.to_uppercase() { return Err("Invalid drawing symbol.".into()); }
        validate_drawing_list(drawings)?;
    }
    Ok(())
}

pub fn validate_drawing_list(drawings: &[Drawing]) -> Result<(), String> {
    if drawings.len() > 200 { return Err("At most 200 drawings per symbol.".into()); }
    let mut ids = HashSet::new();
    for d in drawings {
        let valid = match d.kind.as_str() {
            "hline" | "text" | "avwap" | "vline" | "hray" | "note" | "arrowup" | "arrowdown" | "icon" | "pricelabel" => d.points.len() == 1,
            "trend" | "rect" | "ray" | "fib" | "arrow" | "prange" | "drange" | "vprofile" | "callout" | "gannfan" | "fibfan" | "fibtime" | "ellipse" | "fibcircle" | "fibarc" | "gannbox" | "trendangle" | "infoline" => d.points.len() == 2,
            "position" => matches!(d.points.len(), 2 | 4),
            "channel" | "fibext" | "pitchfork" | "measuredmove" | "fibchannel" | "schiff" | "modschiff" | "triangle" | "arc" | "curve" => d.points.len() == 3,
            "corrective" | "abcd" => d.points.len() == 4,
            "xabcd" | "headshoulders" => d.points.len() == 5,
            "impulse" | "threedrives" => d.points.len() == 6,
            "barspattern" => (4..=BARS_PATTERN_MAX_POINTS).contains(&d.points.len()) && d.points.len().is_multiple_of(4),
            "pen" | "polyline" | "brush" => (2..=PEN_MAX_POINTS).contains(&d.points.len()),
            _ => return Err("Unknown drawing kind.".into()),
        };
        if !valid { return Err("Invalid drawing points.".into()); }
        if d.points.iter().any(|p| !p.price.is_finite()) { return Err("Invalid drawing price.".into()); }
        let max_text = if d.kind == "note" { 2000 } else { 200 };
        if d.text.chars().count() > max_text || (if d.kind == "text" || d.kind == "note" || d.kind == "callout" { d.text.trim().is_empty() } else { !d.text.is_empty() }) { return Err("Invalid drawing text.".into()); }
        if !ids.insert(d.id) { return Err("Duplicate drawing ID.".into()); }
        let hex = d.color.len() == 7 && d.color.starts_with('#') && d.color[1..].bytes().all(|b| b.is_ascii_hexdigit());
        if !(d.color.is_empty() || hex) || d.width > 8 { return Err("Invalid drawing style.".into()); }
        if (d.kind == "icon") != DRAWING_ICONS.contains(&d.icon.as_str()) { return Err("Invalid drawing icon.".into()); }
        if d.visible.len() > DRAWING_INTERVALS.len() || d.visible.iter().enumerate().any(|(i, v)| !DRAWING_INTERVALS.contains(&v.as_str()) || d.visible[..i].contains(v)) { return Err("Invalid drawing visibility.".into()); }
    }
    Ok(())
}

/// Last window position and size, in physical pixels.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Geometry {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
}

/// In-window shortcuts: one key each, matched without modifiers. Empty is unbound.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Keybinds {
    pub chart_mode: String,
    pub chart_scale: String,
    pub chart_interval: String,
    pub draw_level: String,
    pub draw_trend: String,
    pub draw_text: String,
    pub draw_ruler: String,
    pub draw_pen: String,
    pub draw_rect: String,
    pub draw_ray: String,
    pub draw_fib: String,
    pub draw_position: String,
    pub draw_avwap: String,
    pub draw_note: String,
    pub draw_eraser: String,
    pub draw_channel: String,
    pub draw_vline: String,
    pub draw_hray: String,
    pub draw_arrow: String,
    pub draw_prange: String,
    pub draw_drange: String,
    pub draw_fibext: String,
    pub draw_pitchfork: String,
    pub draw_measuredmove: String,
    pub draw_vprofile: String,
    pub draw_arrowup: String,
    pub draw_arrowdown: String,
    pub draw_callout: String,
    pub draw_impulse: String,
    pub draw_corrective: String,
    pub draw_xabcd: String,
    pub draw_headshoulders: String,
    pub draw_gannfan: String,
    pub draw_fibfan: String,
    pub draw_fibtime: String,
    pub draw_ellipse: String,
    pub draw_polyline: String,
    pub draw_brush: String,
    pub draw_icon: String,
    pub draw_fibcircle: String,
    pub draw_fibarc: String,
    pub draw_fibchannel: String,
    pub draw_gannbox: String,
    pub draw_schiff: String,
    pub draw_modschiff: String,
    pub draw_trendangle: String,
    pub draw_infoline: String,
    pub draw_triangle: String,
    pub draw_arc: String,
    pub draw_curve: String,
    pub draw_abcd: String,
    pub draw_threedrives: String,
    pub draw_barspattern: String,
    pub draw_pricelabel: String,
    pub chart_split: String,
    pub new_window: String,
    pub chart_replay: String,
    pub practice: String,
    pub refresh: String,
    pub range: String,
    pub technicals: String,
    pub analysts: String,
    pub earnings: String,
    pub watchlist: String,
    pub search: String,
    pub settings: String,
    pub toggle_watchlist: String,
    pub side_panel: String,
    pub alerts: String,
    pub market: String,
    pub news: String,
    pub analyze: String,
    pub options: String,
    pub paper: String,
    pub backtest: String,
    pub options_side: String,
    pub options_expiry: String,
    pub add_watchlist: String,
    pub events: String,
    pub next_group: String,
    pub previous_symbol: String,
    pub toggle_opening_range: String,
    pub toggle_levels: String,
    pub toggle_volume_ma: String,
    pub toggle_volume_profile: String,
    pub zen_mode: String,
    pub indicators: String,
    pub extended_hours: String,
    pub go_to_date: String,
    pub compare: String,
    pub reset_zoom: String,
    pub auto_scale: String,
    pub left_scale: String,
    pub layouts: String,
    pub chart_sync: String,
    pub save_image: String,
    pub copy_image: String,
    pub copy_csv: String,
    pub magnet: String,
    pub stay_in_tool: String,
    pub hide_drawings: String,
    pub object_tree: String,
    pub stats: String,
    pub ownership: String,
    pub screener: String,
    pub portfolio: String,
    pub order_book: String,
    pub dashboard: String,
    pub shortcuts: String,
}

impl Default for Keybinds {
    fn default() -> Self {
        Self {
            chart_mode: "c".into(),
            chart_scale: "l".into(),
            chart_interval: "i".into(),
            draw_level: "1".into(),
            draw_trend: "2".into(),
            draw_text: "3".into(),
            draw_ruler: "4".into(),
            draw_pen: "5".into(),
            draw_rect: "[".into(),
            draw_ray: "]".into(),
            draw_fib: ";".into(),
            draw_position: "'".into(),
            draw_avwap: "/".into(),
            draw_note: "`".into(),
            draw_eraser: String::new(),
            draw_channel: String::new(),
            draw_vline: String::new(),
            draw_hray: String::new(),
            draw_arrow: String::new(),
            draw_prange: String::new(),
            draw_drange: String::new(),
            draw_fibext: String::new(),
            draw_pitchfork: String::new(),
            draw_measuredmove: String::new(),
            draw_vprofile: String::new(),
            draw_arrowup: String::new(),
            draw_arrowdown: String::new(),
            draw_callout: String::new(),
            draw_impulse: String::new(),
            draw_corrective: String::new(),
            draw_xabcd: String::new(),
            draw_headshoulders: String::new(),
            draw_gannfan: String::new(),
            draw_fibfan: String::new(),
            draw_fibtime: String::new(),
            draw_ellipse: String::new(),
            draw_polyline: String::new(),
            draw_brush: String::new(),
            draw_icon: String::new(),
            draw_fibcircle: String::new(),
            draw_fibarc: String::new(),
            draw_fibchannel: String::new(),
            draw_gannbox: String::new(),
            draw_schiff: String::new(),
            draw_modschiff: String::new(),
            draw_trendangle: String::new(),
            draw_infoline: String::new(),
            draw_triangle: String::new(),
            draw_arc: String::new(),
            draw_curve: String::new(),
            draw_abcd: String::new(),
            draw_threedrives: String::new(),
            draw_barspattern: String::new(),
            draw_pricelabel: String::new(),
            chart_split: "j".into(),
            new_window: "=".into(),
            chart_replay: "y".into(),
            practice: "q".into(),
            refresh: "r".into(),
            range: "v".into(),
            technicals: "t".into(),
            analysts: "a".into(),
            earnings: "e".into(),
            watchlist: "x".into(),
            search: "s".into(),
            settings: ",".into(),
            toggle_watchlist: "w".into(),
            side_panel: "\\".into(),
            alerts: "p".into(),
            market: "m".into(),
            news: "n".into(),
            analyze: "z".into(),
            options: "o".into(),
            paper: "h".into(),
            backtest: ".".into(),
            options_side: "u".into(),
            options_expiry: "d".into(),
            add_watchlist: "f".into(),
            events: "k".into(),
            next_group: "g".into(),
            previous_symbol: "b".into(),
            toggle_opening_range: "6".into(),
            toggle_levels: "7".into(),
            toggle_volume_ma: "8".into(),
            toggle_volume_profile: "9".into(),
            zen_mode: "F11".into(),
            indicators: String::new(),
            extended_hours: "F4".into(),
            go_to_date: String::new(),
            compare: String::new(),
            reset_zoom: String::new(),
            auto_scale: String::new(),
            left_scale: String::new(),
            layouts: String::new(),
            chart_sync: String::new(),
            save_image: String::new(),
            copy_image: String::new(),
            copy_csv: String::new(),
            magnet: String::new(),
            stay_in_tool: String::new(),
            hide_drawings: String::new(),
            object_tree: String::new(),
            stats: "F2".into(),
            ownership: String::new(),
            screener: String::new(),
            portfolio: String::new(),
            order_book: String::new(),
            dashboard: String::new(),
            shortcuts: "?".into(),
        }
    }
}

/// A named subset of the watchlist, shown as a tab.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Group {
    pub name: String,
    pub symbols: Vec<String>,
}

/// Which event dots the chart draws.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Dots {
    pub earnings: bool,
    pub news: bool,
    pub analysts: bool,
}

impl Default for Dots {
    fn default() -> Self {
        Self { earnings: true, news: true, analysts: true }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IndicatorStyle {
    pub color: String,
    pub visible: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LengthIndicator {
    pub length: usize,
    pub color: String,
    pub visible: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BollingerConfig {
    pub length: usize,
    pub k: f64,
    pub color: String,
    pub visible: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MacdConfig {
    pub fast: usize,
    pub slow: usize,
    pub signal: usize,
    pub color: String,
    pub signal_color: String,
    pub visible: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OpeningRangeConfig {
    pub minutes: usize,
    pub extension: f64,
    pub color: String,
    pub visible: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct IndicatorConfig {
    pub sma: Vec<LengthIndicator>,
    pub ema: Vec<LengthIndicator>,
    pub bollinger: BollingerConfig,
    pub vwap: IndicatorStyle,
    pub vwap_bands: f64,
    pub volume_profile: bool,
    pub opening_range: OpeningRangeConfig,
    pub levels: IndicatorStyle,
    pub volume_ma: LengthIndicator,
    pub rsi: LengthIndicator,
    pub macd: MacdConfig,
    pub fib: bool,
    pub targets: bool,
    pub patterns: bool,
    pub keep_analysis: bool,
    pub chart_patterns: bool,
    pub chart_patterns_off: Vec<String>,
    pub patterns_off: Vec<String>,
    /// Candlestick and chart patterns that are off until picked.
    pub patterns_on: Vec<String>,
}

pub const CHART_PATTERN_KINDS: [&str; 56] = [
    "head_and_shoulders", "inverse_head_and_shoulders", "double_top", "double_bottom", "triple_top", "triple_bottom",
    "ascending_triangle", "descending_triangle", "symmetrical_triangle", "bull_flag", "bear_flag", "rising_wedge", "falling_wedge",
    "bull_pennant", "bear_pennant", "rectangle", "rising_channel", "falling_channel", "cup_and_handle",
    "bullish_fvg", "bearish_fvg", "bullish_sweep", "bearish_sweep",
    "rounding_bottom", "rounding_top", "broadening", "diamond_top", "diamond_bottom", "bearish_island", "bullish_island",
    "breakaway_gap_up", "breakaway_gap_down", "runaway_gap_up", "runaway_gap_down", "exhaustion_gap_up", "exhaustion_gap_down",
    "bullish_order_block", "bearish_order_block", "bullish_bos", "bearish_bos", "bullish_choch", "bearish_choch",
    "bullish_gartley", "bearish_gartley", "bullish_bat", "bearish_bat", "bullish_butterfly", "bearish_butterfly", "bullish_crab", "bearish_crab",
    "nr7", "nr4", "bullish_ifvg", "bearish_ifvg", "swing_high", "swing_low",
];

impl Default for IndicatorConfig {
    fn default() -> Self {
        let line = |length| LengthIndicator { length, color: String::new(), visible: true };
        Self {
            sma: [20, 50, 200].into_iter().map(line).collect(),
            ema: [9, 21].into_iter().map(line).collect(),
            bollinger: BollingerConfig { length: 20, k: 2.0, color: String::new(), visible: true },
            vwap: IndicatorStyle { color: String::new(), visible: true },
            vwap_bands: 0.0,
            volume_profile: false,
            opening_range: OpeningRangeConfig { minutes: 15, extension: 1.0, color: String::new(), visible: false },
            levels: IndicatorStyle { color: String::new(), visible: false },
            volume_ma: line(20),
            rsi: line(14),
            macd: MacdConfig { fast: 12, slow: 26, signal: 9, color: String::new(), signal_color: String::new(), visible: false },
            fib: true, targets: true, patterns: true, keep_analysis: false,
            chart_patterns: true, chart_patterns_off: Vec::new(), patterns_off: Vec::new(), patterns_on: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IndicatorPreset {
    pub name: String,
    pub config: IndicatorConfig,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub extra: Option<serde_json::Value>,
}

pub const MAX_TEMPLATE_EXTRA: usize = 64 * 1024;

pub fn validate_indicators(config: &IndicatorConfig, presets: &[IndicatorPreset]) -> Result<(), String> {
    if presets.len() > 50 { return Err("At most 50 indicator presets are allowed".into()); }
    for c in std::iter::once(config).chain(presets.iter().map(|p| &p.config)) {
        if c.sma.len() > 8 || c.ema.len() > 8 { return Err("At most 8 SMA and 8 EMA lines are allowed".into()); }
        for length in c.sma.iter().chain(&c.ema).map(|l| l.length)
            .chain([c.bollinger.length, c.volume_ma.length, c.rsi.length, c.macd.fast, c.macd.slow, c.macd.signal]) {
            if !(1..=500).contains(&length) { return Err("Indicator lengths must be from 1 to 500".into()); }
        }
        if c.macd.fast >= c.macd.slow { return Err("MACD fast must be less than slow".into()); }
        if !c.bollinger.k.is_finite() || !(0.5..=5.0).contains(&c.bollinger.k) { return Err("Bollinger k must be from 0.5 to 5.0".into()); }
        if !c.vwap_bands.is_finite() || !(0.0..=5.0).contains(&c.vwap_bands) { return Err("VWAP bands must be from 0 to 5 deviations".into()); }
        if !(1..=240).contains(&c.opening_range.minutes) { return Err("Opening range must be from 1 to 240 minutes".into()); }
        if !c.opening_range.extension.is_finite() || !(0.0..=5.0).contains(&c.opening_range.extension) { return Err("Opening range extension must be from 0 to 5".into()); }
        if c.chart_patterns_off.len() > CHART_PATTERN_KINDS.len() || c.chart_patterns_off.iter().any(|k| !CHART_PATTERN_KINDS.contains(&k.as_str())) { return Err("Unknown chart pattern".into()); }
        if c.patterns_off.len() > 64 || c.patterns_off.iter().any(|k| serde_json::from_value::<crate::analysis::patterns::PatternKind>(k.as_str().into()).is_err()) { return Err("Unknown candlestick pattern".into()); }
        if c.patterns_on.len() > 64 || c.patterns_on.iter().any(|k| !CHART_PATTERN_KINDS.contains(&k.as_str()) && serde_json::from_value::<crate::analysis::patterns::PatternKind>(k.as_str().into()).is_err()) { return Err("Unknown pattern".into()); }
        for color in c.sma.iter().chain(&c.ema).map(|l| l.color.as_str())
            .chain([c.bollinger.color.as_str(), &c.vwap.color, &c.opening_range.color, &c.levels.color, &c.volume_ma.color, &c.rsi.color, &c.macd.color, &c.macd.signal_color]) {
            if !color.is_empty() && !(color.len() == 7 && color.starts_with('#') && color.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)) {
                return Err("Colors must be empty or #rrggbb".into());
            }
        }
    }
    for p in presets { validate_preset_name(&p.name)?; }
    Ok(())
}

pub fn validate_preset_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if !(1..=40).contains(&name.chars().count()) { return Err("Preset names must contain 1 to 40 characters".into()); }
    Ok(name.into())
}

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

pub fn config_dir() -> PathBuf {
    dirs::config_dir().unwrap_or_else(std::env::temp_dir).join("tickr")
}

pub fn cache_dir() -> PathBuf {
    dirs::cache_dir().unwrap_or_else(std::env::temp_dir).join("tickr")
}

pub fn settings_path() -> PathBuf {
    config_dir().join("settings.json")
}

static BROKEN: Mutex<Vec<String>> = Mutex::new(Vec::new());

pub(crate) fn retry_locked<T>(mut f: impl FnMut() -> std::io::Result<T>) -> std::io::Result<T> {
    for _ in 0..5 {
        match f() {
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied || matches!(e.raw_os_error(), Some(32 | 33)) => std::thread::sleep(Duration::from_millis(30)),
            done => return done,
        }
    }
    f()
}

pub fn write_file(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    let write = || {
        let mut file = std::fs::File::create(&tmp)?;
        file.write_all(bytes)?;
        if let Err(e) = file.sync_all() {
            log::warn!("flush {}: {e}", tmp.display());
        }
        drop(file);
        retry_locked(|| std::fs::rename(&tmp, path))
    };
    write().inspect_err(|_| {
        let _ = std::fs::remove_file(&tmp);
    })
}

pub fn keep_broken(path: &Path, why: &str) {
    log::warn!("{}: {why}", path.display());
    if let Err(e) = std::fs::copy(path, path.with_extension("invalid.json")) {
        log::warn!("keep a copy of {}: {e}", path.display());
    }
    crate::state::lock(&BROKEN).extend(path.file_name().map(|n| n.to_string_lossy().into_owned()));
}

pub fn broken_notice() -> Option<String> {
    let names = std::mem::take(&mut *crate::state::lock(&BROKEN));
    (!names.is_empty()).then(|| format!("Could not read all of {}. The rest was reset, and the original is kept beside it as .invalid.json in {}.", names.join(", "), config_dir().display()))
}

pub fn read_or_keep<T: Default>(path: &Path, parse: impl FnOnce(&[u8]) -> Result<T, String>) -> std::io::Result<T> {
    let bytes = match retry_locked(|| std::fs::read(path)) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(T::default()),
        Err(e) => return Err(e),
    };
    Ok(parse(&bytes).unwrap_or_else(|e| {
        keep_broken(path, &e);
        T::default()
    }))
}

pub fn load_or_keep<T: Default>(path: &Path, parse: impl FnOnce(&[u8]) -> Result<T, String>) -> T {
    read_or_keep(path, parse).unwrap_or_else(|e| {
        keep_broken(path, &e.to_string());
        T::default()
    })
}

pub(crate) fn salvage(v: &Value, ok: &dyn Fn(&Value) -> bool) -> Option<Value> {
    if ok(v) {
        return Some(v.clone());
    }
    let kept = match v {
        Value::Array(items) => Value::Array(items.iter().filter_map(|x| salvage(x, &|y| ok(&json!([y])))).collect()),
        Value::Object(map) => Value::Object(map.iter().filter_map(|(k, x)| Some((k.clone(), salvage(x, &|y| ok(&json!({ k.as_str(): y })))?))).collect()),
        _ => return None,
    };
    ok(&kept).then_some(kept)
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
mod tests {
    use super::*;

    #[test]
    fn display_settings() {
        let defaults = Settings::default();
        let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA","chart_mode":"candles"}"#).unwrap();
        for s in [&defaults, &old] {
            assert_eq!(s.theme, Theme::System);
            assert_eq!(s.text_size, 100);
            assert_eq!(s.palette, Palette::Standard);
        }
        for percent in [100, 110, 125, 150] {
            assert!(validate_text_size(percent).is_ok());
            let s = Settings { theme: Theme::Dark, text_size: percent, palette: Palette::Accessible, ..defaults.clone() };
            assert_eq!(serde_json::from_str::<Settings>(&serde_json::to_string(&s).unwrap()).unwrap(), s);
        }
        for percent in [0, 99, 101, 111, 126, 151, u16::MAX] {
            assert!(validate_text_size(percent).is_err());
            assert!(serde_json::from_str::<Settings>(&format!(r#"{{"text_size":{percent}}}"#)).is_err());
        }
    }

    #[test]
    fn indicator_validation() {
        let defaults = IndicatorConfig::default();
        assert!(validate_indicators(&defaults, &[]).is_ok());
        let invalid: Vec<fn(&mut IndicatorConfig)> = vec![
            |c| c.sma[0].length = 0, |c| c.sma[0].length = 501,
            |c| c.ema[0].length = 0, |c| c.ema[0].length = 501,
            |c| c.rsi.length = 0, |c| c.rsi.length = 501,
            |c| c.bollinger.length = 0, |c| c.bollinger.length = 501,
            |c| c.macd.fast = 0, |c| c.macd.fast = 501,
            |c| c.macd.slow = 0, |c| c.macd.slow = 501,
            |c| c.macd.signal = 0, |c| c.macd.signal = 501,
            |c| c.macd.fast = c.macd.slow, |c| c.macd.fast = c.macd.slow + 1,
            |c| c.bollinger.k = 0.49, |c| c.bollinger.k = 5.01,
            |c| c.bollinger.k = f64::NAN, |c| c.bollinger.k = f64::INFINITY,
            |c| c.sma = vec![c.sma[0].clone(); 9], |c| c.ema = vec![c.ema[0].clone(); 9],
            |c| c.vwap_bands = -1.0, |c| c.vwap_bands = 5.5,
            |c| c.opening_range.minutes = 0, |c| c.opening_range.minutes = 241,
            |c| c.opening_range.extension = -0.1, |c| c.opening_range.extension = f64::NAN,
            |c| c.chart_patterns_off = vec!["pentagon_top".into()],
            |c| c.patterns_on = vec!["pentagon_top".into()],
            |c| c.patterns_on = vec!["nr7".into(); 65],
            |c| c.chart_patterns_off = vec!["double_top".into(); CHART_PATTERN_KINDS.len() + 1],
            |c| c.patterns_off = vec!["bull_flag".into()],
            |c| c.patterns_off = vec!["doji".into(); 65],
        ];
        for edit in invalid {
            let mut c = defaults.clone(); edit(&mut c);
            assert!(validate_indicators(&c, &[]).is_err(), "{c:?}");
        }
        for color in ["red", "ffffff", "#fff", "#1234567", "#gg1234", "#???"] {
            for field in 0..8 {
                let mut c = defaults.clone();
                let dest = match field { 0 => &mut c.sma[0].color, 1 => &mut c.ema[0].color,
                    2 => &mut c.bollinger.color, 3 => &mut c.vwap.color, 4 => &mut c.rsi.color,
                    5 => &mut c.macd.color, 6 => &mut c.opening_range.color, _ => &mut c.macd.signal_color };
                *dest = color.into();
                assert!(validate_indicators(&c, &[]).is_err());
            }
        }
        let mut c = defaults.clone();
        c.sma = vec![LengthIndicator { length: 500, color: "#aB09fF".into(), visible: false }; 8];
        c.ema.clear(); c.rsi.length = 1; c.bollinger.k = 0.5;
        assert!(validate_indicators(&c, &[]).is_ok());
        c.bollinger.k = 5.0;
        assert!(validate_indicators(&c, &[]).is_ok());
        c.chart_patterns_off = CHART_PATTERN_KINDS.iter().map(|k| k.to_string()).collect();
        c.patterns_off = vec!["doji".into(), "three_white_soldiers".into()];
        c.patterns_on = vec!["mat_hold".into(), "bullish_gartley".into()];
        assert!(validate_indicators(&c, &[]).is_ok());
    }

    #[test]
    fn indicator_templates_keep_studies_rename_and_load_old_presets() {
        let old: Settings = serde_json::from_str(r#"{"indicator_presets":[{"name":"Old","config":{}}]}"#).unwrap();
        assert_eq!(old.indicator_presets[0].extra, None);
        assert!(!serde_json::to_string(&old).unwrap().contains("extra"));
        let mut s = Settings::default();
        let extra = serde_json::json!({ "studies": { "kama": true }, "settings": {}, "pine": { "1": false } });
        s.save_indicator_template("Swing", Some(extra.clone())).unwrap();
        assert_eq!(s.indicator_presets[0].extra, Some(extra));
        assert!(s.save_indicator_template("Bad", Some(serde_json::json!([1]))).is_err());
        assert!(s.save_indicator_template("Big", Some(serde_json::json!({ "x": "y".repeat(MAX_TEMPLATE_EXTRA) }))).is_err());
        s.save_indicator_preset("Daily").unwrap();
        assert!(s.rename_indicator_preset("Swing", "Daily").is_err());
        assert!(s.rename_indicator_preset("Missing", "New").is_err());
        s.rename_indicator_preset(" Swing ", "Weekly").unwrap();
        assert_eq!(s.indicator_presets.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["Weekly", "Daily"]);
        assert!(s.indicator_presets[0].extra.is_some());
    }

    #[test]
    fn indicator_presets_overwrite_delete_and_limits() {
        let mut s = Settings::default();
        s.save_indicator_preset("  Daily  ").unwrap();
        s.indicators.rsi.length = 7;
        s.save_indicator_preset("Daily").unwrap();
        assert_eq!(s.indicator_presets.len(), 1);
        assert_eq!(s.indicator_presets[0].config.rsi.length, 7);
        assert_eq!(s.indicator_presets[0].name, "Daily");
        s.delete_indicator_preset(" Daily ").unwrap();
        assert!(s.drawings.is_empty());
        assert!(s.indicator_presets.is_empty());
        for name in [" ".to_string(), "x".repeat(41)] { assert!(s.save_indicator_preset(&name).is_err()); }
        s.save_indicator_preset(&"?".repeat(40)).unwrap();
        for n in 1..50 { s.save_indicator_preset(&n.to_string()).unwrap(); }
        assert!(s.save_indicator_preset("overflow").is_err());
        assert_eq!(s.indicator_presets.len(), 50);
        s.save_indicator_preset("1").unwrap();
        let mut too_many = s.indicator_presets.clone();
        too_many.push(too_many[0].clone());
        assert!(validate_indicators(&s.indicators, &too_many).is_err());
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        s.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s);
    }

    #[test]
    fn defaults_and_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("sub/settings.json");
        let s = Settings::load(&p);
        assert_eq!(s.symbol, "AAPL");
        assert_eq!(s.hotkey, DEFAULT_HOTKEY);
        let s2 = Settings { symbol: "MSFT".into(), chart_mode: ChartMode::Candles, refresh_mode: RefreshMode::LowPower, chart_scale: ChartScale::Log, ..s };
        s2.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s2);
    }

    #[test]
    fn chart_scale_reads_indexed() {
        let s: Settings = serde_json::from_str(r#"{"chart_scale":"indexed"}"#).unwrap();
        assert_eq!(s.chart_scale, ChartScale::Indexed);
        assert_eq!(serde_json::to_value(ChartScale::Indexed).unwrap(), serde_json::json!("indexed"));
    }

    #[test]
    fn partial_file_fills_defaults() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        std::fs::write(&p, r#"{"symbol": "NVDA", "chart_mode": "candles"}"#).unwrap();
        let s = Settings::load(&p);
        assert_eq!(s.symbol, "NVDA");
        assert_eq!(s.chart_mode, ChartMode::Candles);
        assert_eq!(s.refresh_mode, RefreshMode::Balanced);
        assert_eq!(s.chart_scale, ChartScale::Linear);
        assert_eq!(s.interval, "auto");
        assert_eq!(s.indicators, IndicatorConfig::default());
        assert!(s.drawings.is_empty());
        assert!(s.indicator_presets.is_empty());
        assert!(s.unload_on_minimize);
        assert!(!s.background_chart_alerts);
        assert!(!s.paper_alpaca);
        assert!(s.groups.is_empty());
        assert!(s.screens.is_empty());
        assert!(s.auto_update);
        assert!(s.alerts.is_empty());
        assert!(s.ai_news);
        assert!(s.recent_symbols.is_empty());
        assert!(s.recent_intervals.is_empty());
        assert!(!s.save_crash_reports);
        assert!(s.tour_seen);
        assert!(!Settings::load(&dir.path().join("missing.json")).tour_seen);
    }

    #[test]
    fn one_bad_value_keeps_the_rest_and_a_copy() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        let text = r#"{"symbol":"NVDA","watchlist":["AAPL","MSFT"],"chart_mode":"hologram","tour_seen":true,
            "keybinds":{"refresh":"F5","search":7},
            "alerts":[{"id":1,"symbol":"AAPL","direction":"above","level":10.0,"enabled":true,"triggered_at":null},
                {"id":2,"symbol":"AAPL","direction":"above","level":10.0,"enabled":true,"triggered_at":null,"kind":"from_the_future"}],
            "drawings":{"AAPL":[{"id":1,"kind":"hline","points":[{"t":1,"price":2.0}],"text":""},{"id":2}]}}"#;
        std::fs::write(&p, text).unwrap();
        let s = Settings::load(&p);
        assert_eq!((s.symbol.as_str(), s.chart_mode, s.tour_seen), ("NVDA", ChartMode::Line, true));
        assert_eq!(s.watchlist, ["AAPL", "MSFT"]);
        assert_eq!(s.keybinds.refresh, "F5");
        assert_eq!(s.alerts[0].id, 1);
        assert_eq!(s.drawings["AAPL"].len(), 1);
        assert_eq!(std::fs::read_to_string(p.with_extension("invalid.json")).unwrap(), text);
        assert!(broken_notice().unwrap().contains("settings.json"));
    }

    #[test]
    fn unparsable_settings_are_copied_before_defaults_replace_them() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        std::fs::write(&p, "{\"symbol\":\"NV").unwrap();
        let s = Settings::load(&p);
        assert_eq!(s, Settings::default());
        s.save(&p).unwrap();
        assert_eq!(std::fs::read_to_string(p.with_extension("invalid.json")).unwrap(), "{\"symbol\":\"NV");
    }

    #[cfg(windows)]
    #[test]
    fn a_file_held_by_another_program_for_a_moment_is_still_read_and_saved() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        let s = Settings { symbol: "NVDA".into(), ..Settings::default() };
        s.save(&p).unwrap();
        let hold = || {
            let file = std::fs::OpenOptions::new().read(true).share_mode(0).open(&p).unwrap();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(60));
                drop(file);
            })
        };
        let held = hold();
        assert_eq!(Settings::load(&p), s);
        held.join().unwrap();
        let held = hold();
        Settings { symbol: "MSFT".into(), ..s }.save(&p).unwrap();
        held.join().unwrap();
        assert_eq!(Settings::load(&p).symbol, "MSFT");
    }

    #[test]
    fn remembers_custom_intervals_only() {
        let mut recent = Vec::new();
        for interval in ["auto", "5m", "60m", "1d", "1mo", "45m", "4h", "45m"] { remember_interval(&mut recent, interval); }
        assert_eq!(recent, ["45m", "4h"]);
        let old: Settings = serde_json::from_str(r#"{"interval":"15m","range":"5d"}"#).unwrap();
        assert_eq!(old.interval, "15m");
        assert!(old.recent_intervals.is_empty());
    }

    #[test]
    fn recent_symbols_move_to_front_dedupe_and_cap() {
        let mut recent = vec!["AAPL".to_string(), "MSFT".to_string(), "NVDA".to_string()];
        push_recent(&mut recent, "NVDA");
        assert_eq!(recent, ["NVDA", "AAPL", "MSFT"]);
        push_recent(&mut recent, "TSLA");
        assert_eq!(recent, ["TSLA", "NVDA", "AAPL", "MSFT"]);
        for n in 0..20 { push_recent(&mut recent, &format!("S{n}")); }
        assert_eq!(recent.len(), MAX_RECENT_SYMBOLS);
        assert_eq!(recent[0], "S19");
    }

    #[test]
    fn partial_keybinds_and_dots_fill_defaults() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        std::fs::write(&p, r#"{"keybinds": {"refresh": "F5"}, "dots": {"news": false}}"#).unwrap();
        let s = Settings::load(&p);
        assert_eq!(s.keybinds.refresh, "F5");
        assert_eq!(s.keybinds.chart_mode, "c");
        assert_eq!(s.keybinds.chart_scale, "l");
        assert_eq!(s.keybinds.chart_interval, "i");
        assert_eq!(s.keybinds.draw_level, "1");
        assert_eq!(s.keybinds.draw_trend, "2");
        assert_eq!(s.keybinds.draw_text, "3");
        assert_eq!(s.keybinds.draw_ruler, "4");
        assert_eq!(s.keybinds.draw_pen, "5");
        assert_eq!([&s.keybinds.draw_rect, &s.keybinds.draw_ray, &s.keybinds.draw_fib, &s.keybinds.draw_position, &s.keybinds.draw_avwap, &s.keybinds.draw_note], ["[", "]", ";", "'", "/", "`"]);
        assert_eq!(s.keybinds.chart_split, "j");
        assert!(s.keybinds.draw_eraser.is_empty() && s.keybinds.draw_pricelabel.is_empty());
        assert_eq!(s.keybinds.new_window, "=");
        assert_eq!(s.keybinds.chart_replay, "y");
        assert_eq!(s.keybinds.practice, "q");
        assert_eq!(s.keybinds.paper, "h");
        assert_eq!(s.keybinds.backtest, ".");
        assert_eq!(s.keybinds.settings, ",");
        assert_eq!(s.keybinds.toggle_watchlist, "w");
        assert_eq!(s.keybinds.watchlist, "x");
        assert_eq!(s.keybinds.options, "o");
        assert_eq!(s.keybinds.options_side, "u");
        assert_eq!(s.keybinds.options_expiry, "d");
        assert_eq!(s.keybinds.add_watchlist, "f");
        assert_eq!(s.keybinds.next_group, "g");
        assert_eq!(s.keybinds.previous_symbol, "b");
        assert_eq!([&s.keybinds.toggle_opening_range, &s.keybinds.toggle_levels, &s.keybinds.toggle_volume_ma, &s.keybinds.toggle_volume_profile], ["6", "7", "8", "9"]);
        assert_eq!(s.keybinds.zen_mode, "F11");
        assert_eq!(s.keybinds.indicators, "");
        assert_eq!((s.keybinds.extended_hours.as_str(), s.keybinds.stats.as_str()), ("F4", "F2"));
        assert!(s.keybinds.go_to_date.is_empty() && s.keybinds.screener.is_empty());
        assert_eq!(s.keybinds.shortcuts, "?");
        assert!(!s.dots.news);
        assert!(s.dots.earnings && s.dots.analysts);
    }

    #[test]
    fn groups_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        let s = Settings {
            watchlist: vec!["AAPL".into(), "BTC-USD".into()],
            groups: vec![Group { name: "Crypto".into(), symbols: vec!["BTC-USD".into()] }],
            ..Settings::default()
        };
        s.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s);
    }

    #[test]
    fn watchlist_sort_defaults_and_roundtrip() {
        let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
        assert_eq!(old.watchlist_sort, WatchlistSort { key: WatchlistSortKey::Change, dir: WatchlistSortDir::Desc });
        let partial: Settings = serde_json::from_str(r#"{"watchlist_sort":{"key":"volume"}}"#).unwrap();
        assert_eq!(partial.watchlist_sort, WatchlistSort { key: WatchlistSortKey::Volume, dir: WatchlistSortDir::Desc });
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        let s = Settings { watchlist_sort: WatchlistSort { key: WatchlistSortKey::Price, dir: WatchlistSortDir::Asc }, ..Settings::default() };
        s.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s);
    }

    #[test]
    fn watchlist_view_defaults_and_roundtrip() {
        let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
        assert_eq!(old.watchlist_view, WatchlistView::Cards);
        let heatmap: Settings = serde_json::from_str(r#"{"watchlist_view":"heatmap"}"#).unwrap();
        assert_eq!(heatmap.watchlist_view, WatchlistView::Heatmap);
        assert_eq!(serde_json::to_value(WatchlistView::Heatmap).unwrap(), serde_json::json!("heatmap"));
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        let s = Settings { watchlist_view: WatchlistView::Heatmap, ..Settings::default() };
        s.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s);
    }

    #[test]
    fn watchlist_columns_default_and_roundtrip() {
        let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA","watchlist_view":"heatmap"}"#).unwrap();
        assert_eq!(old.watchlist_columns, WatchlistColumns::default());
        assert!(!old.watchlist_columns.score && !old.watchlist_columns.iv_rank);
        let partial: Settings = serde_json::from_str(r#"{"watchlist_view":"table","watchlist_columns":{"rsi":true,"bogus":1}}"#).unwrap();
        assert_eq!(partial.watchlist_view, WatchlistView::Table);
        assert_eq!(partial.watchlist_columns, WatchlistColumns { rsi: true, ..WatchlistColumns::default() });
        assert_eq!(
            serde_json::to_value(WatchlistColumns { score: true, iv_rank: true, ..WatchlistColumns::default() }).unwrap(),
            serde_json::json!({"score": true, "rsi": false, "earnings": false, "iv_rank": true, "range_52w": false, "extended": false})
        );
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        let s = Settings { watchlist_view: WatchlistView::Table, watchlist_columns: WatchlistColumns { score: true, rsi: true, earnings: true, iv_rank: true, range_52w: true, extended: true }, ..Settings::default() };
        s.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s);
    }

    #[test]
    fn chart_session_settings_default_and_roundtrip() {
        let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
        assert!(old.chart_extended_hours);
        assert!(!old.chart_overnight);
        assert!(old.chart_shade_sessions);
        assert_eq!(old.chart_time_zone, ChartTimeZone::Exchange);
        let local: Settings = serde_json::from_str(r#"{"chart_extended_hours":false,"chart_shade_sessions":false,"chart_time_zone":"local"}"#).unwrap();
        assert!(!local.chart_extended_hours);
        assert!(!local.chart_shade_sessions);
        assert_eq!(local.chart_time_zone, ChartTimeZone::Local);
        assert_eq!(serde_json::to_value(ChartTimeZone::Local).unwrap(), serde_json::json!("local"));
        assert!(serde_json::from_str::<Settings>(r#"{"chart_time_zone":"utc"}"#).is_err());
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        let s = Settings { chart_extended_hours: false, chart_overnight: true, chart_shade_sessions: false, chart_time_zone: ChartTimeZone::Local, show_extended: false, ..Settings::default() };
        s.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s);
        assert!(!Settings::load(&p).show_extended);
    }

    #[test]
    fn chart_layout_defaults_for_old_settings_and_roundtrips() {
        let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
        assert_eq!(old.chart_layout, ChartLayout::default());
        assert!(!old.chart_layout.split);
        assert_eq!(old.chart_layout.orientation, SplitOrientation::Side);
        assert!(!old.chart_layout.sync_range);
        assert_eq!(old.chart_layout.interval, "auto");
        let partial: Settings = serde_json::from_str(r#"{"chart_layout":{"split":true,"orientation":"stacked"}}"#).unwrap();
        assert!(partial.chart_layout.split);
        assert_eq!(partial.chart_layout.orientation, SplitOrientation::Stacked);
        assert!(partial.chart_layout.symbol.is_empty() && partial.chart_layout.range.is_empty());
        assert!(serde_json::from_str::<Settings>(r#"{"chart_layout":{"orientation":"diagonal"}}"#).is_err());
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        let s = Settings {
            chart_layout: ChartLayout { split: true, orientation: SplitOrientation::Stacked, sync_range: true, symbol: "MSFT".into(), range: "1y".into(), interval: "1d".into() },
            ..Settings::default()
        };
        s.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s);
        assert_eq!(serde_json::to_value(&s.chart_layout).unwrap()["orientation"], serde_json::json!("stacked"));
    }

    #[test]
    fn chart_layout_cleaning_normalizes_and_rejects() {
        let layout = |symbol: &str, range: &str, interval: &str| ChartLayout { symbol: symbol.into(), range: range.into(), interval: interval.into(), ..ChartLayout::default() };
        assert_eq!(layout(" brk-b ", "1y", "1d").cleaned().unwrap().symbol, "BRK-B");
        assert_eq!(layout("", "", "auto").cleaned().unwrap(), ChartLayout::default());
        assert!(layout("^GSPC", "5d", "15m").cleaned().is_ok());
        assert_eq!(layout("fred:dgs10", "5y", "1d").cleaned().unwrap().symbol, "FRED:DGS10");
        assert!(layout("A B", "1y", "auto").cleaned().is_err());
        assert!(layout(&"A".repeat(33), "1y", "auto").cleaned().is_err());
        assert!(layout("AAPL", "2y", "auto").cleaned().is_err());
        assert!(layout("AAPL", "1y", "5m").cleaned().is_err());
        assert!(layout("AAPL", "", "1d").cleaned().is_err());
        assert!(layout("AAPL", "5d", "45m").cleaned().is_ok());
        assert!(layout("AAPL", "1y", "4h").cleaned().is_ok());
        assert!(layout("AAPL", "1y", "2d").cleaned().is_ok());
        assert!(layout("AAPL", "1mo", "2d").cleaned().is_err());
        assert!(layout("AAPL", "5d", "7x").cleaned().is_err());
    }

    #[test]
    fn event_filter_defaults_for_old_settings_and_roundtrips() {
        let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
        assert_eq!(old.event_filter, EventFilter { countries: vec!["US".into()], importance: EventImportance::All });
        let partial: Settings = serde_json::from_str(r#"{"event_filter":{"importance":"key"}}"#).unwrap();
        assert_eq!(partial.event_filter, EventFilter { countries: vec!["US".into()], importance: EventImportance::High });
        let medium: Settings = serde_json::from_str(r#"{"event_filter":{"importance":"medium"}}"#).unwrap();
        assert_eq!(medium.event_filter.importance, EventImportance::Medium);
        let all: Settings = serde_json::from_str(r#"{"event_filter":{"countries":[]}}"#).unwrap();
        assert!(all.event_filter.countries.is_empty());
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        let s = Settings { event_filter: EventFilter { countries: vec!["EU".into(), "GB".into()], importance: EventImportance::High }, ..Settings::default() };
        s.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s);
        assert_eq!(serde_json::to_value(&s.event_filter).unwrap(), serde_json::json!({"countries":["EU","GB"],"importance":"high"}));
    }

    #[test]
    fn event_filter_cleaning_normalizes_and_rejects() {
        let filter = |countries: &[&str]| EventFilter { countries: countries.iter().map(|c| c.to_string()).collect(), importance: EventImportance::High };
        let cleaned = filter(&[" gb ", "US", "us", "eu"]).cleaned().unwrap();
        assert_eq!(cleaned.countries, ["EU", "GB", "US"]);
        assert_eq!(cleaned.importance, EventImportance::High);
        assert!(filter(&[]).cleaned().unwrap().countries.is_empty());
        for bad in ["", "U", "USAA", "U1", "U S", "\u{e9}\u{e9}"] {
            assert!(filter(&[bad]).cleaned().is_err(), "{bad:?}");
        }
        let many: Vec<String> = (0..101).map(|i| format!("{}{}", (b'A' + (i / 26) as u8) as char, (b'A' + (i % 26) as u8) as char)).collect();
        assert!(EventFilter { countries: many.clone(), importance: EventImportance::All }.cleaned().is_err());
        assert_eq!(EventFilter { countries: many[..100].to_vec(), importance: EventImportance::All }.cleaned().unwrap().countries.len(), 100);
    }

    fn rule(kind: &str, op: ScreenOp, value: f64) -> ScreenRule {
        ScreenRule { kind: kind.into(), op, value, value2: None, values: Vec::new() }
    }

    #[test]
    fn screens_default_for_old_settings_and_roundtrip() {
        let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
        assert!(old.screens.is_empty());
        let saved: Settings = serde_json::from_str(
            r#"{"screens":[{"name":"Oversold","rules":[{"kind":"rsi","op":"below","value":30},{"kind":"sma","op":"above","value":200}]}]}"#,
        )
        .unwrap();
        assert_eq!(saved.screens[0].rules[1], rule("sma", ScreenOp::Above, 200.0));
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        saved.save(&p).unwrap();
        assert_eq!(Settings::load(&p), saved);
    }

    #[test]
    fn screens_save_overwrite_delete_and_limits() {
        let mut s = Settings::default();
        let oversold = vec![rule("rsi", ScreenOp::Below, 30.0)];
        s.save_screen("  Oversold  ", oversold.clone()).unwrap();
        s.save_screen("Momentum", vec![rule("change", ScreenOp::Above, -2.5)]).unwrap();
        let wider = vec![rule("rsi", ScreenOp::Below, 35.0), rule("sma", ScreenOp::Above, 50.0)];
        s.save_screen("oversold", wider.clone()).unwrap();
        assert_eq!(s.screens.len(), 2);
        assert_eq!(s.screens[0], SavedScreen { name: "oversold".into(), rules: wider });
        s.delete_screen(" OVERSOLD ");
        assert_eq!(s.screens.iter().map(|x| x.name.as_str()).collect::<Vec<_>>(), ["Momentum"]);
        s.delete_screen("missing");
        assert_eq!(s.screens.len(), 1);

        for name in [" ".to_string(), "x".repeat(41)] {
            assert!(s.save_screen(&name, oversold.clone()).is_err());
        }
        assert!(s.save_screen("Empty", vec![]).is_err());
        assert!(s.save_screen("Many", vec![oversold[0].clone(); 11]).is_err());
        for bad in [
            rule("rsi", ScreenOp::Above, 101.0),
            rule("rsi", ScreenOp::Above, -1.0),
            rule("pe", ScreenOp::Between, 1.0),
            rule("sector", ScreenOp::Is, 0.0),
            rule("Bad Field", ScreenOp::Above, 1.0),
            rule("change", ScreenOp::Below, f64::NAN),
            rule("change", ScreenOp::Below, f64::INFINITY),
        ] {
            assert!(s.save_screen("Bad", vec![bad.clone()]).is_err(), "{bad:?}");
        }
        assert_eq!(s.screens.len(), 1);
        for n in 1..MAX_SCREENS {
            s.save_screen(&n.to_string(), oversold.clone()).unwrap();
        }
        assert!(s.save_screen("overflow", oversold.clone()).is_err());
        s.save_screen("1", oversold).unwrap();
        assert_eq!(s.screens.len(), MAX_SCREENS);
    }

    #[test]
    fn between_and_sector_rules_roundtrip() {
        let mut s = Settings::default();
        let rules = vec![
            ScreenRule { value2: Some(25.0), ..rule("pe", ScreenOp::Between, 10.0) },
            ScreenRule { values: vec!["Technology".into(), "Energy".into()], ..rule("sector", ScreenOp::Any, 0.0) },
        ];
        s.save_screen("Value", rules.clone()).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        s.screen_columns = vec!["pe".into(), "sector".into()];
        s.save(&p).unwrap();
        let loaded = Settings::load(&p);
        assert_eq!(loaded.screens[0].rules, rules);
        assert_eq!(loaded.screen_columns, ["pe", "sector"]);
        let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
        assert!(old.screen_columns.is_empty());
    }

    #[test]
    fn alerts_roundtrip_preserves_armed_and_triggered_state() {
        use crate::alerts::{AlertKind, Direction, PriceAlert};
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        let mut s = Settings::default();
        s.alerts.push(PriceAlert { id: 1, symbol: "AAPL".into(), direction: Direction::Above, level: 250.0, enabled: true, triggered_at: None, kind: AlertKind::TrailPercent, reference: Some(251.5), recurring: true, cooldown_mins: 30, regular_only: true, triggered_price: None, snooze_until: Some(9), expires_at: Some(10) });
        s.alerts.push(PriceAlert { id: 2, symbol: "BTC-USD".into(), direction: Direction::Below, level: 60000.0, enabled: false, triggered_at: Some(123), kind: AlertKind::Price, reference: None, recurring: false, cooldown_mins: 15, regular_only: false, triggered_price: Some(59999.5), snooze_until: None, expires_at: None });
        s.save(&p).unwrap();
        assert_eq!(Settings::load(&p), s);
    }

    #[test]
    fn settings_file_with_old_alerts_still_loads() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("settings.json");
        std::fs::write(
            &p,
            r#"{"symbol":"NVDA","alerts":[
                {"id":1,"symbol":"AAPL","direction":"above","level":250.0,"enabled":true,"triggered_at":null},
                {"id":2,"symbol":"MSFT","direction":"below","level":300.0,"enabled":false,"triggered_at":1700000000,"kind":"price","recurring":false,"cooldown_mins":15,"regular_only":false}
            ]}"#,
        )
        .unwrap();
        let s = Settings::load(&p);
        assert_eq!(s.symbol, "NVDA");
        assert_eq!(s.alerts.len(), 2);
        assert!(s.alerts[0].enabled);
        assert_eq!(s.alerts[0].triggered_price, None);
        assert_eq!(s.alerts[1].triggered_at, Some(1_700_000_000));
        assert_eq!(s.alerts[1].triggered_price, None);
    }

    #[test]
    fn drawings_take_any_finite_price() {
        let at = |price: f64| validate_drawing_list(&[Drawing { id: 1, kind: "hline".into(), points: vec![DrawingPoint { t: 100, price }], text: String::new(), color: String::new(), width: 0, dashed: false, locked: false, hidden: false, created: 0, edited: 0, icon: String::new(), visible: Vec::new() }]);
        assert!([-37.63, 0.0, 10.0].into_iter().all(|p| at(p).is_ok()));
        assert!([f64::NAN, f64::INFINITY, f64::NEG_INFINITY].into_iter().all(|p| at(p).is_err()));
    }

    #[test]
    fn pattern_drawings_validate_points_and_text() {
        let point = DrawingPoint { t: 100, price: 10.0 };
        let make = |kind: &str, n: usize, text: &str| Drawing { id: 1, kind: kind.into(), points: vec![point.clone(); n], text: text.into(), color: String::new(), width: 0, dashed: false, locked: false, hidden: true, created: 0, edited: 0, icon: String::new(), visible: Vec::new() };
        for (kind, n) in [("arrowup", 1), ("arrowdown", 1), ("corrective", 4), ("xabcd", 5), ("headshoulders", 5), ("impulse", 6)] {
            assert!(validate_drawing_list(&[make(kind, n, "")]).is_ok());
            assert!(validate_drawing_list(&[make(kind, n + 1, "")]).is_err());
            assert!(validate_drawing_list(&[make(kind, n, "x")]).is_err());
        }
        assert!(validate_drawing_list(&[make("callout", 2, "Breakout")]).is_ok());
        let long = "x".repeat(201);
        for (n, text) in [(2, " "), (2, long.as_str()), (1, "x")] {
            assert!(validate_drawing_list(&[make("callout", n, text)]).is_err());
        }
        let old: Drawing = serde_json::from_str(r#"{"id":1,"kind":"hline","points":[{"t":1,"price":2.0}],"text":""}"#).unwrap();
        assert!(!old.hidden && !old.locked);
        assert!(old.icon.is_empty() && old.visible.is_empty());
        assert!(!serde_json::to_string(&old).unwrap().contains("icon"));
        assert!(!serde_json::to_string(&old).unwrap().contains("visible"));
    }

    #[test]
    fn new_drawing_tools_validate_points_icon_width_and_visibility() {
        let point = DrawingPoint { t: 100, price: 10.0 };
        let make = |kind: &str, n: usize| Drawing { id: 1, kind: kind.into(), points: vec![point.clone(); n], text: String::new(), color: String::new(), width: 8, dashed: false, locked: false, hidden: false, created: 0, edited: 0, icon: String::new(), visible: Vec::new() };
        for kind in ["gannfan", "fibfan", "fibtime", "ellipse"] {
            assert!(validate_drawing_list(&[make(kind, 2)]).is_ok());
            assert!(validate_drawing_list(&[make(kind, 3)]).is_err());
        }
        for kind in ["polyline", "brush"] {
            assert!(validate_drawing_list(&[make(kind, 2)]).is_ok());
            assert!(validate_drawing_list(&[make(kind, 500)]).is_ok());
            assert!(validate_drawing_list(&[make(kind, 1)]).is_err());
            assert!(validate_drawing_list(&[make(kind, 501)]).is_err());
        }
        for (kind, n) in [("pricelabel", 1), ("fibcircle", 2), ("fibarc", 2), ("gannbox", 2), ("trendangle", 2), ("infoline", 2), ("fibchannel", 3), ("schiff", 3), ("modschiff", 3), ("triangle", 3), ("arc", 3), ("curve", 3), ("abcd", 4), ("threedrives", 6)] {
            assert!(validate_drawing_list(&[make(kind, n)]).is_ok());
            assert!(validate_drawing_list(&[make(kind, n + 1)]).is_err());
        }
        for (n, ok) in [(4, true), (480, true), (0, false), (2, false), (6, false), (484, false)] {
            assert_eq!(validate_drawing_list(&[make("barspattern", n)]).is_ok(), ok);
        }
        for (n, ok) in [(2, true), (4, true), (3, false)] {
            assert_eq!(validate_drawing_list(&[make("position", n)]).is_ok(), ok);
        }
        let icon = Drawing { icon: "star".into(), ..make("icon", 1) };
        assert!(validate_drawing_list(std::slice::from_ref(&icon)).is_ok());
        assert!(validate_drawing_list(&[make("icon", 1)]).is_err());
        assert!(validate_drawing_list(&[Drawing { icon: "smile".into(), ..icon.clone() }]).is_err());
        assert!(validate_drawing_list(&[Drawing { icon: "star".into(), ..make("hline", 1) }]).is_err());
        assert!(validate_drawing_list(&[Drawing { width: 9, ..make("hline", 1) }]).is_err());
        let visible = |v: &[&str]| Drawing { visible: v.iter().map(|s| s.to_string()).collect(), ..make("hline", 1) };
        assert!(validate_drawing_list(&[visible(&["minutes", "weeks"])]).is_ok());
        assert!(validate_drawing_list(&[visible(&["days", "days"])]).is_err());
        assert!(validate_drawing_list(&[visible(&["seconds"])]).is_err());
        let saved: Drawing = serde_json::from_str(&serde_json::to_string(&icon).unwrap()).unwrap();
        assert_eq!(saved, icon);
    }
}
