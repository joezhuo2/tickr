use serde::{Deserialize, Serialize};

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
