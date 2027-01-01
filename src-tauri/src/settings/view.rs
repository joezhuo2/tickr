use serde::{Deserialize, Serialize};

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

pub(super) fn deserialize_text_size<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<u16, D::Error> {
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

/// Last window position and size, in physical pixels.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Geometry {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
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
