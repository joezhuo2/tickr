use serde::{Deserialize, Serialize};

use super::fib::Swing;
use super::patterns::Pattern;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Bullish,
    Bearish,
    Neutral,
}

impl Direction {
    pub(super) fn sign(self) -> f64 {
        match self {
            Self::Bullish => 1.0,
            Self::Bearish => -1.0,
            Self::Neutral => 0.0,
        }
    }

    /// Bullish above `dead`, bearish below `-dead`.
    pub(super) fn of(v: f64, dead: f64) -> Self {
        if v > dead {
            Self::Bullish
        } else if v < -dead {
            Self::Bearish
        } else {
            Self::Neutral
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Bias {
    StrongBearish,
    Bearish,
    Neutral,
    Bullish,
    StrongBullish,
}

impl Bias {
    pub fn from_score(score: i32) -> Self {
        match score {
            s if s >= 50 => Self::StrongBullish,
            s if s >= 15 => Self::Bullish,
            s if s <= -50 => Self::StrongBearish,
            s if s <= -15 => Self::Bearish,
            _ => Self::Neutral,
        }
    }

    pub(super) fn direction(self) -> Direction {
        match self {
            Self::StrongBullish | Self::Bullish => Direction::Bullish,
            Self::StrongBearish | Self::Bearish => Direction::Bearish,
            Self::Neutral => Direction::Neutral,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Confidence {
    Low,
    Medium,
    High,
}

/// One indicator line, aligned with the chart's candles.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Line {
    pub key: &'static str,
    pub label: String,
    pub color: String,
    pub visible: bool,
    pub period: usize,
    pub values: Vec<Option<f64>>,
    /// First index with a full window; earlier values are warm-up estimates.
    pub full_from: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Series {
    /// Candle times, to line the series up with a refreshed chart.
    pub t: Vec<i64>,
    pub mas: Vec<Line>,
    pub rsi: Line,
    pub macd: Vec<Line>,
    pub bollinger: Vec<Line>,
    pub vwap: Line,
    /// Upper and lower VWAP deviation bands.
    pub vwap_bands: Vec<Line>,
    pub opening_range: Vec<Line>,
    /// Prior-day high and low, then premarket high and low.
    pub levels: Vec<Line>,
    pub volume_ma: Line,
}

/// An indicator's latest value.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Reading {
    pub key: &'static str,
    pub label: String,
    pub value: Option<f64>,
    /// Bars needed for a full warm-up.
    pub needed: usize,
    pub limited: bool,
}

/// One part of the composite score; `value` is -1..1.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Component {
    pub key: &'static str,
    pub label: &'static str,
    pub weight: f64,
    pub value: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Signal {
    pub label: String,
    pub direction: Direction,
    pub limited: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Target {
    pub price: f64,
    /// Before snapping to a Fibonacci level.
    pub raw: f64,
    /// The level it snapped to, e.g. "61.8% retracement".
    pub fib: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Targets {
    pub horizon: usize,
    /// ATR × √horizon, the move the targets are built from.
    pub atr_move: f64,
    /// One standard deviation of return over the horizon, in price.
    pub sigma_move: Option<f64>,
    pub upside: Target,
    pub downside: Target,
    /// Where the bias is wrong; None when neutral.
    pub invalidation: Option<Target>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Analysis {
    pub symbol: String,
    pub range: String,
    pub interval: String,
    pub currency: String,
    /// Time of the last candle analyzed.
    pub as_of: i64,
    pub bars: usize,
    /// Fewer bars than FULL_WARMUP: some values are estimates.
    pub limited: bool,
    pub full_warmup: usize,
    pub close: f64,
    pub score: i32,
    pub bias: Bias,
    /// 0..100.
    pub confidence: u8,
    pub confidence_label: Confidence,
    pub components: Vec<Component>,
    pub signals: Vec<Signal>,
    pub readings: Vec<Reading>,
    pub targets: Targets,
    pub fib: Option<Swing>,
    pub patterns: Vec<Pattern>,
    pub series: Series,
}
