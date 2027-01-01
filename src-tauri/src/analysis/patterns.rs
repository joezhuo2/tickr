//! Candlestick pattern recognition (Nison's definitions, sized against ATR).
//!
//! Every pattern is reported, but a reversal only counts toward the score
//! (`context_ok`) when the trend before it agrees: bullish reversals need a
//! prior downtrend, bearish ones a prior uptrend; continuation patterns need
//! the trend they continue. Hammer, hanging man,
//! inverted hammer, shooting star and doji are named by that trend, so they
//! are skipped when there is none.

use serde::{Deserialize, Serialize};

use super::Direction;
use crate::feeds::quote::Candle;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PatternKind {
    Doji,
    Hammer,
    InvertedHammer,
    HangingMan,
    ShootingStar,
    BullishEngulfing,
    BearishEngulfing,
    BullishHarami,
    BearishHarami,
    PiercingLine,
    DarkCloudCover,
    MorningStar,
    EveningStar,
    ThreeWhiteSoldiers,
    ThreeBlackCrows,
    BullishMarubozu,
    BearishMarubozu,
    TweezerTop,
    TweezerBottom,
    SpinningTop,
    ThreeInsideUp,
    ThreeInsideDown,
    BullishKicker,
    BearishKicker,
    BullishAbandonedBaby,
    BearishAbandonedBaby,
    InsideBar,
    BullishOutsideBar,
    BearishOutsideBar,
    DragonflyDoji,
    GravestoneDoji,
    ThreeOutsideUp,
    ThreeOutsideDown,
    RisingThreeMethods,
    FallingThreeMethods,
    BullishThreeLineStrike,
    BearishThreeLineStrike,
    BullishBeltHold,
    BearishBeltHold,
    UpsideTasukiGap,
    DownsideTasukiGap,
    MatHold,
    BullishTriStar,
    BearishTriStar,
    LongLeggedDoji,
    StickSandwich,
}

impl PatternKind {
    pub fn name(self) -> &'static str {
        match self {
            Self::Doji => "Doji",
            Self::Hammer => "Hammer",
            Self::InvertedHammer => "Inverted hammer",
            Self::HangingMan => "Hanging man",
            Self::ShootingStar => "Shooting star",
            Self::BullishEngulfing => "Bullish engulfing",
            Self::BearishEngulfing => "Bearish engulfing",
            Self::BullishHarami => "Bullish harami",
            Self::BearishHarami => "Bearish harami",
            Self::PiercingLine => "Piercing line",
            Self::DarkCloudCover => "Dark cloud cover",
            Self::MorningStar => "Morning star",
            Self::EveningStar => "Evening star",
            Self::ThreeWhiteSoldiers => "Three white soldiers",
            Self::ThreeBlackCrows => "Three black crows",
            Self::BullishMarubozu => "Bullish marubozu",
            Self::BearishMarubozu => "Bearish marubozu",
            Self::TweezerTop => "Tweezer top",
            Self::TweezerBottom => "Tweezer bottom",
            Self::SpinningTop => "Spinning top",
            Self::ThreeInsideUp => "Three inside up",
            Self::ThreeInsideDown => "Three inside down",
            Self::BullishKicker => "Bullish kicker",
            Self::BearishKicker => "Bearish kicker",
            Self::BullishAbandonedBaby => "Bullish abandoned baby",
            Self::BearishAbandonedBaby => "Bearish abandoned baby",
            Self::InsideBar => "Inside bar",
            Self::BullishOutsideBar => "Bullish outside bar",
            Self::BearishOutsideBar => "Bearish outside bar",
            Self::DragonflyDoji => "Dragonfly doji",
            Self::GravestoneDoji => "Gravestone doji",
            Self::ThreeOutsideUp => "Three outside up",
            Self::ThreeOutsideDown => "Three outside down",
            Self::RisingThreeMethods => "Rising three methods",
            Self::FallingThreeMethods => "Falling three methods",
            Self::BullishThreeLineStrike => "Bullish three-line strike",
            Self::BearishThreeLineStrike => "Bearish three-line strike",
            Self::BullishBeltHold => "Bullish belt hold",
            Self::BearishBeltHold => "Bearish belt hold",
            Self::UpsideTasukiGap => "Upside Tasuki gap",
            Self::DownsideTasukiGap => "Downside Tasuki gap",
            Self::MatHold => "Mat hold",
            Self::BullishTriStar => "Bullish tri-star",
            Self::BearishTriStar => "Bearish tri-star",
            Self::LongLeggedDoji => "Long-legged doji",
            Self::StickSandwich => "Stick sandwich",
        }
    }

    /// Off until picked in the Indicators overlay, and never part of the score.
    pub fn opt_in(self) -> bool {
        matches!(
            self,
            Self::BullishThreeLineStrike
                | Self::BearishThreeLineStrike
                | Self::BullishBeltHold
                | Self::BearishBeltHold
                | Self::UpsideTasukiGap
                | Self::DownsideTasukiGap
                | Self::MatHold
                | Self::BullishTriStar
                | Self::BearishTriStar
                | Self::LongLeggedDoji
                | Self::StickSandwich
        )
    }

    /// Reliability weight, 0..1, used by the pattern score.
    pub fn strength(self) -> f64 {
        match self {
            Self::Doji | Self::LongLeggedDoji => 0.3,
            Self::SpinningTop | Self::InsideBar => 0.2,
            Self::BullishBeltHold | Self::BearishBeltHold | Self::UpsideTasukiGap | Self::DownsideTasukiGap | Self::StickSandwich => 0.5,
            Self::BullishTriStar | Self::BearishTriStar => 0.6,
            Self::BullishThreeLineStrike | Self::BearishThreeLineStrike | Self::MatHold => 0.7,
            Self::BullishOutsideBar | Self::BearishOutsideBar | Self::DragonflyDoji | Self::GravestoneDoji => 0.5,
            Self::RisingThreeMethods | Self::FallingThreeMethods => 0.7,
            Self::ThreeOutsideUp | Self::ThreeOutsideDown => 0.8,
            Self::BullishMarubozu | Self::BearishMarubozu => 0.4,
            Self::TweezerTop | Self::TweezerBottom => 0.5,
            Self::ThreeInsideUp | Self::ThreeInsideDown => 0.7,
            Self::BullishKicker | Self::BearishKicker => 0.9,
            Self::BullishAbandonedBaby | Self::BearishAbandonedBaby => 1.0,
            Self::Hammer | Self::ShootingStar => 0.6,
            Self::InvertedHammer | Self::HangingMan => 0.5,
            Self::BullishHarami | Self::BearishHarami => 0.5,
            Self::PiercingLine | Self::DarkCloudCover => 0.7,
            Self::BullishEngulfing | Self::BearishEngulfing => 0.8,
            Self::MorningStar | Self::EveningStar | Self::ThreeWhiteSoldiers | Self::ThreeBlackCrows => 1.0,
        }
    }

    fn direction(self) -> Direction {
        match self {
            Self::Doji | Self::SpinningTop | Self::InsideBar | Self::LongLeggedDoji => Direction::Neutral,
            Self::Hammer
            | Self::InvertedHammer
            | Self::BullishEngulfing
            | Self::BullishHarami
            | Self::PiercingLine
            | Self::MorningStar
            | Self::ThreeWhiteSoldiers
            | Self::BullishMarubozu
            | Self::TweezerBottom
            | Self::ThreeInsideUp
            | Self::BullishKicker
            | Self::BullishAbandonedBaby
            | Self::BullishOutsideBar
            | Self::DragonflyDoji
            | Self::ThreeOutsideUp
            | Self::RisingThreeMethods
            | Self::BullishThreeLineStrike
            | Self::BullishBeltHold
            | Self::UpsideTasukiGap
            | Self::MatHold
            | Self::BullishTriStar
            | Self::StickSandwich => Direction::Bullish,
            _ => Direction::Bearish,
        }
    }

    fn continuation(self) -> bool {
        matches!(
            self,
            Self::RisingThreeMethods
                | Self::FallingThreeMethods
                | Self::BullishThreeLineStrike
                | Self::BearishThreeLineStrike
                | Self::UpsideTasukiGap
                | Self::DownsideTasukiGap
                | Self::MatHold
        )
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Trend {
    Up,
    Down,
    Flat,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Pattern {
    pub kind: PatternKind,
    pub name: &'static str,
    pub direction: Direction,
    /// Index of the first and last candle of the pattern.
    pub start: usize,
    pub end: usize,
    /// Time of the last candle.
    pub t: i64,
    /// Trend over the bars before the pattern.
    pub trend: Trend,
    /// True when the prior trend supports the reversal; only these are scored.
    pub context_ok: bool,
    pub strength: f64,
    /// Fewer than TREND_BARS bars of history before the pattern.
    pub limited: bool,
}

/// Bars of history used to judge the trend before a pattern.
pub const TREND_BARS: usize = 5;
/// The close-to-close move over TREND_BARS that counts as a trend, in ATRs.
const TREND_ATR: f64 = 0.5;
/// A "long" real body, in ATRs.
const LONG_BODY_ATR: f64 = 0.6;

struct Shape {
    o: f64,
    c: f64,
    body: f64,
    range: f64,
    upper: f64,
    lower: f64,
}

impl Shape {
    fn of(k: &Candle) -> Self {
        let top = k.o.max(k.c);
        let bottom = k.o.min(k.c);
        Self { o: k.o, c: k.c, body: top - bottom, range: k.h - k.l, upper: k.h - top, lower: bottom - k.l }
    }
    fn bull(&self) -> bool {
        self.c > self.o
    }
    fn bear(&self) -> bool {
        self.c < self.o
    }
    fn top(&self) -> f64 {
        self.o.max(self.c)
    }
    fn bottom(&self) -> f64 {
        self.o.min(self.c)
    }
    fn mid(&self) -> f64 {
        (self.o + self.c) / 2.0
    }
    /// Long lower shadow, tiny upper shadow (hammer / hanging man).
    fn hammer(&self, atr: f64) -> bool {
        self.range > 0.0
            && self.range >= 0.5 * atr
            && self.lower >= 2.0 * self.body
            && self.lower >= 0.6 * self.range
            && self.upper <= 0.15 * self.range
    }
    /// Long upper shadow, tiny lower shadow (inverted hammer / shooting star).
    fn inverted(&self, atr: f64) -> bool {
        self.range > 0.0
            && self.range >= 0.5 * atr
            && self.upper >= 2.0 * self.body
            && self.upper >= 0.6 * self.range
            && self.lower <= 0.15 * self.range
    }
    fn marubozu(&self, atr: f64) -> bool {
        self.range > 0.0 && self.body >= LONG_BODY_ATR * atr && self.body >= 0.9 * self.range
    }
    fn spinning_top(&self, atr: f64) -> bool {
        self.range >= 0.5 * atr
            && self.body > 0.1 * self.range
            && self.body <= 0.3 * self.range
            && self.upper >= self.body
            && self.lower >= self.body
    }
    fn doji(&self, atr: f64) -> bool {
        // Same minimum size as the hammer family, so quiet bars are not dojis.
        self.range > 0.0 && self.range >= 0.5 * atr && self.body <= 0.1 * self.range
    }
}

/// Trend over the TREND_BARS closes before `start`, using what is there.
fn prior_trend(c: &[Candle], atr: &[f64], start: usize) -> (Trend, bool) {
    if start < 2 {
        return (Trend::Flat, true);
    }
    let end = start - 1;
    let from = end.saturating_sub(TREND_BARS);
    let limited = end < TREND_BARS;
    let d = c[end].c - c[from].c;
    let thr = TREND_ATR * atr[end];
    let t = if d > thr {
        Trend::Up
    } else if d < -thr {
        Trend::Down
    } else {
        Trend::Flat
    };
    (t, limited)
}

/// All patterns in the chart, ordered by their last candle. `atr` must be
/// aligned with `c`.
pub fn detect(c: &[Candle], atr: &[f64]) -> Vec<Pattern> {
    let mut out = Vec::new();
    let mut push = |kind: PatternKind, start: usize, end: usize, trend: Trend, limited: bool| {
        let direction = match kind {
            // Indecision after a trend leans against it.
            PatternKind::Doji => match trend {
                Trend::Up => Direction::Bearish,
                Trend::Down => Direction::Bullish,
                Trend::Flat => Direction::Neutral,
            },
            k => k.direction(),
        };
        let context_ok = match (direction, kind.continuation()) {
            (Direction::Bullish, false) | (Direction::Bearish, true) => trend == Trend::Down,
            (Direction::Bearish, false) | (Direction::Bullish, true) => trend == Trend::Up,
            (Direction::Neutral, _) => false,
        };
        out.push(Pattern {
            kind,
            name: kind.name(),
            direction,
            start,
            end,
            t: c[end].t,
            trend,
            context_ok,
            strength: kind.strength(),
            limited,
        });
    };

    for i in 0..c.len() {
        let a = atr[i].max(f64::EPSILON);
        let cur = Shape::of(&c[i]);

        if i >= 4 {
            let first = Shape::of(&c[i - 4]);
            let (trend, limited) = prior_trend(c, atr, i - 4);
            let long = |s: &Shape, j: usize| s.body >= LONG_BODY_ATR * atr[j];
            let held = (i - 3..i).all(|j| Shape::of(&c[j]).body <= 0.5 * first.body && c[j].h <= c[i - 4].h && c[j].l >= c[i - 4].l);
            if held && long(&first, i - 4) && long(&cur, i) {
                if first.bull() && cur.bull() && cur.c > first.c && c[i - 1].c < c[i - 3].c {
                    push(PatternKind::RisingThreeMethods, i - 4, i, trend, limited);
                }
                if first.bear() && cur.bear() && cur.c < first.c && c[i - 1].c > c[i - 3].c {
                    push(PatternKind::FallingThreeMethods, i - 4, i, trend, limited);
                }
            }
            let rest = (i - 3..i).all(|j| Shape::of(&c[j]).body <= 0.5 * first.body && c[j].l > first.o);
            let peak = (i - 3..i).map(|j| c[j].h).fold(f64::NEG_INFINITY, f64::max);
            if first.bull() && long(&first, i - 4) && Shape::of(&c[i - 3]).bottom() > first.c && rest && c[i - 1].c < c[i - 3].c && cur.bull() && cur.c > peak {
                push(PatternKind::MatHold, i - 4, i, trend, limited);
            }
        }

        if i >= 3 {
            let (s1, s2, s3) = (Shape::of(&c[i - 3]), Shape::of(&c[i - 2]), Shape::of(&c[i - 1]));
            let (trend, limited) = prior_trend(c, atr, i - 3);
            if s1.bull() && s2.bull() && s3.bull() && s2.c > s1.c && s3.c > s2.c && cur.bear() && cur.o >= s3.c && cur.c < s1.o {
                push(PatternKind::BullishThreeLineStrike, i - 3, i, trend, limited);
            }
            if s1.bear() && s2.bear() && s3.bear() && s2.c < s1.c && s3.c < s2.c && cur.bull() && cur.o <= s3.c && cur.c > s1.o {
                push(PatternKind::BearishThreeLineStrike, i - 3, i, trend, limited);
            }
        }

        // Three-candle patterns.
        if i >= 2 {
            let (x, y) = (Shape::of(&c[i - 2]), Shape::of(&c[i - 1]));
            let (trend, limited) = prior_trend(c, atr, i - 2);
            let long_x = x.body >= LONG_BODY_ATR * atr[i - 2];
            if x.bear() && long_x && y.body <= 0.3 * x.body && y.mid() < x.c && cur.bull() && cur.c > x.mid() {
                push(PatternKind::MorningStar, i - 2, i, trend, limited);
            }
            if x.bull() && long_x && y.body <= 0.3 * x.body && y.mid() > x.c && cur.bear() && cur.c < x.mid() {
                push(PatternKind::EveningStar, i - 2, i, trend, limited);
            }
            let soldier = |s: &Shape, j: usize| s.bull() && s.body >= 0.5 * atr[j] && s.upper <= 0.4 * s.body;
            if soldier(&x, i - 2)
                && soldier(&y, i - 1)
                && soldier(&cur, i)
                && y.c > x.c
                && cur.c > y.c
                && (x.o..=x.c).contains(&y.o)
                && (y.o..=y.c).contains(&cur.o)
            {
                push(PatternKind::ThreeWhiteSoldiers, i - 2, i, trend, limited);
            }
            let crow = |s: &Shape, j: usize| s.bear() && s.body >= 0.5 * atr[j] && s.lower <= 0.4 * s.body;
            if crow(&x, i - 2)
                && crow(&y, i - 1)
                && crow(&cur, i)
                && y.c < x.c
                && cur.c < y.c
                && (x.c..=x.o).contains(&y.o)
                && (y.c..=y.o).contains(&cur.o)
            {
                push(PatternKind::ThreeBlackCrows, i - 2, i, trend, limited);
            }
            let inside = y.top() <= x.top() && y.bottom() >= x.bottom() && y.body <= 0.6 * x.body;
            if x.bear() && long_x && y.bull() && inside && cur.bull() && cur.c > x.o {
                push(PatternKind::ThreeInsideUp, i - 2, i, trend, limited);
            }
            if x.bull() && long_x && y.bear() && inside && cur.bear() && cur.c < x.o {
                push(PatternKind::ThreeInsideDown, i - 2, i, trend, limited);
            }
            let baby = y.range > 0.0 && y.body <= 0.1 * y.range;
            if x.bear() && long_x && baby && c[i - 1].h < c[i - 2].l && cur.bull() && c[i].l > c[i - 1].h && cur.c > x.mid() {
                push(PatternKind::BullishAbandonedBaby, i - 2, i, trend, limited);
            }
            if x.bull() && long_x && baby && c[i - 1].l > c[i - 2].h && cur.bear() && c[i].h < c[i - 1].l && cur.c < x.mid() {
                push(PatternKind::BearishAbandonedBaby, i - 2, i, trend, limited);
            }
            let engulf = y.body > x.body && y.body >= 0.3 * atr[i - 1] && y.top() >= x.top() && y.bottom() <= x.bottom();
            if x.bear() && y.bull() && engulf && cur.bull() && cur.c > y.c {
                push(PatternKind::ThreeOutsideUp, i - 2, i, trend, limited);
            }
            if x.bull() && y.bear() && engulf && cur.bear() && cur.c < y.c {
                push(PatternKind::ThreeOutsideDown, i - 2, i, trend, limited);
            }
            if x.bull() && y.bull() && y.o > x.c && cur.bear() && (y.o..=y.c).contains(&cur.o) && cur.c < y.o && cur.c > x.c {
                push(PatternKind::UpsideTasukiGap, i - 2, i, trend, limited);
            }
            if x.bear() && y.bear() && y.o < x.c && cur.bull() && (y.c..=y.o).contains(&cur.o) && cur.c > y.o && cur.c < x.c {
                push(PatternKind::DownsideTasukiGap, i - 2, i, trend, limited);
            }
            let star = |s: &Shape| s.range > 0.0 && s.body <= 0.1 * s.range;
            if star(&x) && star(&y) && star(&cur) {
                if y.top() < x.bottom().min(cur.bottom()) {
                    push(PatternKind::BullishTriStar, i - 2, i, trend, limited);
                }
                if y.bottom() > x.top().max(cur.top()) {
                    push(PatternKind::BearishTriStar, i - 2, i, trend, limited);
                }
            }
            if x.bear() && y.bull() && cur.bear() && y.bottom() >= x.c && (cur.c - x.c).abs() <= 0.1 * a && x.body >= 0.3 * a && cur.body >= 0.3 * a {
                push(PatternKind::StickSandwich, i - 2, i, trend, limited);
            }
        }

        // Two-candle patterns.
        if i >= 1 {
            let p = Shape::of(&c[i - 1]);
            let (trend, limited) = prior_trend(c, atr, i - 1);
            let long_p = p.body >= LONG_BODY_ATR * atr[i - 1];
            if p.bear() && cur.bull() && cur.o <= p.c && cur.c >= p.o && cur.body > p.body && cur.body >= 0.3 * a {
                push(PatternKind::BullishEngulfing, i - 1, i, trend, limited);
            }
            if p.bull() && cur.bear() && cur.o >= p.c && cur.c <= p.o && cur.body > p.body && cur.body >= 0.3 * a {
                push(PatternKind::BearishEngulfing, i - 1, i, trend, limited);
            }
            let inside = cur.top() <= p.top() && cur.bottom() >= p.bottom() && cur.body <= 0.6 * p.body;
            if p.bear() && long_p && inside {
                push(PatternKind::BullishHarami, i - 1, i, trend, limited);
            }
            if p.bull() && long_p && inside {
                push(PatternKind::BearishHarami, i - 1, i, trend, limited);
            }
            if p.bear() && long_p && cur.bull() && cur.o < p.c && cur.c > p.mid() && cur.c < p.o {
                push(PatternKind::PiercingLine, i - 1, i, trend, limited);
            }
            if p.bull() && long_p && cur.bear() && cur.o > p.c && cur.c < p.mid() && cur.c > p.o {
                push(PatternKind::DarkCloudCover, i - 1, i, trend, limited);
            }
            let solid = p.body >= 0.3 * a && cur.body >= 0.3 * a;
            if p.bull() && cur.bear() && solid && (c[i - 1].h - c[i].h).abs() <= 0.1 * a {
                push(PatternKind::TweezerTop, i - 1, i, trend, limited);
            }
            if p.bear() && cur.bull() && solid && (c[i - 1].l - c[i].l).abs() <= 0.1 * a {
                push(PatternKind::TweezerBottom, i - 1, i, trend, limited);
            }
            let long_cur = cur.body >= LONG_BODY_ATR * a;
            if p.bear() && long_p && cur.bull() && long_cur && cur.o > p.o {
                push(PatternKind::BullishKicker, i - 1, i, trend, limited);
            }
            if p.bull() && long_p && cur.bear() && long_cur && cur.o < p.o {
                push(PatternKind::BearishKicker, i - 1, i, trend, limited);
            }
            let (ph, pl) = (c[i - 1].h, c[i - 1].l);
            if c[i].h < ph && c[i].l > pl {
                push(PatternKind::InsideBar, i - 1, i, trend, limited);
            }
            if c[i].h > ph && c[i].l < pl && cur.body >= 0.3 * a {
                push(if cur.bull() { PatternKind::BullishOutsideBar } else { PatternKind::BearishOutsideBar }, i - 1, i, trend, limited);
            }
        }

        let (trend, limited) = prior_trend(c, atr, i);
        if cur.marubozu(a) {
            push(if cur.bull() { PatternKind::BullishMarubozu } else { PatternKind::BearishMarubozu }, i, i, trend, limited);
        }
        if cur.spinning_top(a) {
            push(PatternKind::SpinningTop, i, i, trend, limited);
        }
        if cur.doji(a) && cur.upper >= 0.3 * cur.range && cur.lower >= 0.3 * cur.range {
            push(PatternKind::LongLeggedDoji, i, i, trend, limited);
        }

        // Single-candle patterns, named by the prior trend.
        if trend == Trend::Flat {
            continue;
        }
        let up = trend == Trend::Up;
        if i >= 1 && cur.body >= LONG_BODY_ATR * a {
            if !up && cur.bull() && cur.lower <= 0.05 * cur.range && cur.o < c[i - 1].c {
                push(PatternKind::BullishBeltHold, i, i, trend, limited);
            }
            if up && cur.bear() && cur.upper <= 0.05 * cur.range && cur.o > c[i - 1].c {
                push(PatternKind::BearishBeltHold, i, i, trend, limited);
            }
        }
        if cur.doji(a) && !up && cur.upper <= 0.1 * cur.range && cur.lower >= 0.7 * cur.range {
            push(PatternKind::DragonflyDoji, i, i, trend, limited);
        } else if cur.doji(a) && up && cur.lower <= 0.1 * cur.range && cur.upper >= 0.7 * cur.range {
            push(PatternKind::GravestoneDoji, i, i, trend, limited);
        } else if cur.hammer(a) {
            push(if up { PatternKind::HangingMan } else { PatternKind::Hammer }, i, i, trend, limited);
        } else if cur.inverted(a) {
            push(if up { PatternKind::ShootingStar } else { PatternKind::InvertedHammer }, i, i, trend, limited);
        } else if cur.doji(a) {
            push(PatternKind::Doji, i, i, trend, limited);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::analysis::indicators::{atr as atr_of, tests::candle};

    /// Six falling bars (a clear downtrend) then the pattern candles.
    fn after_down(tail: &[Candle]) -> Vec<Candle> {
        let mut v: Vec<Candle> = (0..6)
            .map(|i| {
                let o = 110.0 - 2.0 * i as f64;
                candle(o, o + 0.5, o - 2.5, o - 2.0)
            })
            .collect();
        v.extend_from_slice(tail);
        v.iter_mut().enumerate().for_each(|(i, k)| k.t = i as i64);
        v
    }

    /// Six rising bars then the pattern candles.
    fn after_up(tail: &[Candle]) -> Vec<Candle> {
        let mut v: Vec<Candle> = (0..6)
            .map(|i| {
                let o = 90.0 + 2.0 * i as f64;
                candle(o, o + 2.5, o - 0.5, o + 2.0)
            })
            .collect();
        v.extend_from_slice(tail);
        v.iter_mut().enumerate().for_each(|(i, k)| k.t = i as i64);
        v
    }

    fn kinds_at_end(c: &[Candle]) -> Vec<(PatternKind, bool)> {
        let a = atr_of(c, 14);
        let last = c.len() - 1;
        detect(c, &a).into_iter().filter(|p| p.end == last).map(|p| (p.kind, p.context_ok)).collect()
    }

    fn has(c: &[Candle], k: PatternKind) -> bool {
        kinds_at_end(c).iter().any(|(x, ok)| *x == k && *ok)
    }

    #[test]
    fn hammer_and_hanging_man() {
        let shape = candle(96.5, 97.3, 92.0, 97.2);
        assert!(has(&after_down(&[shape]), PatternKind::Hammer));
        let shape = candle(102.0, 102.3, 97.0, 102.2);
        assert!(has(&after_up(&[shape]), PatternKind::HangingMan));
    }

    #[test]
    fn inverted_hammer_and_shooting_star() {
        assert!(has(&after_down(&[candle(97.0, 102.0, 96.9, 97.2)]), PatternKind::InvertedHammer));
        assert!(has(&after_up(&[candle(102.5, 107.0, 101.7, 101.8)]), PatternKind::ShootingStar));
    }

    #[test]
    fn dragonfly_and_gravestone_doji() {
        assert!(has(&after_down(&[candle(97.0, 97.05, 92.0, 97.0)]), PatternKind::DragonflyDoji));
        assert!(has(&after_up(&[candle(102.0, 107.0, 101.95, 102.0)]), PatternKind::GravestoneDoji));
    }

    #[test]
    fn inside_and_outside_bars() {
        let c = after_up(&[candle(102.0, 105.0, 101.0, 104.5), candle(104.0, 104.5, 102.0, 103.0)]);
        assert!(kinds_at_end(&c).contains(&(PatternKind::InsideBar, false)));
        let c = after_down(&[candle(97.0, 98.0, 96.0, 96.5), candle(96.0, 99.0, 95.5, 98.5)]);
        assert!(has(&c, PatternKind::BullishOutsideBar));
    }

    #[test]
    fn three_outside_up_and_down() {
        let c = after_down(&[candle(98.0, 98.5, 95.5, 96.0), candle(95.5, 99.5, 95.0, 99.0), candle(99.0, 101.5, 98.8, 101.0)]);
        assert!(has(&c, PatternKind::ThreeOutsideUp));
        let c = after_up(&[candle(102.0, 104.5, 101.5, 104.0), candle(104.5, 105.0, 100.5, 101.0), candle(101.0, 101.2, 98.5, 99.0)]);
        assert!(has(&c, PatternKind::ThreeOutsideDown));
    }

    #[test]
    fn three_methods_continue_the_trend() {
        let c = after_up(&[
            candle(102.0, 105.2, 101.8, 105.0),
            candle(104.5, 104.8, 103.5, 104.0),
            candle(104.0, 104.3, 103.0, 103.5),
            candle(103.5, 103.8, 102.5, 103.0),
            candle(103.2, 107.0, 103.0, 106.5),
        ]);
        assert!(has(&c, PatternKind::RisingThreeMethods));
        let c = after_down(&[
            candle(98.0, 98.2, 94.8, 95.0),
            candle(95.5, 96.5, 95.2, 96.0),
            candle(96.0, 97.0, 95.7, 96.5),
            candle(96.5, 97.5, 96.2, 97.0),
            candle(96.8, 97.0, 93.0, 93.5),
        ]);
        assert!(has(&c, PatternKind::FallingThreeMethods));
        let c = after_up(&[
            candle(102.0, 105.2, 101.8, 105.0),
            candle(103.0, 104.0, 102.5, 103.5),
            candle(103.5, 104.3, 103.0, 104.0),
            candle(104.0, 104.8, 103.5, 104.5),
            candle(104.5, 107.0, 104.0, 106.8),
        ]);
        assert!(!has(&c, PatternKind::RisingThreeMethods));
    }

    #[test]
    fn doji_leans_against_the_trend() {
        let c = after_up(&[candle(102.0, 103.5, 100.5, 102.05)]);
        let a = atr_of(&c, 14);
        let p = detect(&c, &a).into_iter().find(|p| p.kind == PatternKind::Doji).unwrap();
        assert_eq!(p.direction, Direction::Bearish);
        assert!(p.context_ok);
    }

    #[test]
    fn engulfing() {
        let c = after_down(&[candle(98.0, 98.5, 95.5, 96.0), candle(95.5, 99.5, 95.0, 99.0)]);
        assert!(has(&c, PatternKind::BullishEngulfing));
        let c = after_up(&[candle(102.0, 104.5, 101.5, 104.0), candle(104.5, 105.0, 100.5, 101.0)]);
        assert!(has(&c, PatternKind::BearishEngulfing));
        let c = after_down(&[candle(96.0, 98.0, 94.0, 95.99), candle(95.98, 98.0, 94.0, 96.01)]);
        assert!(!has(&c, PatternKind::BullishEngulfing));
    }

    #[test]
    fn harami() {
        let c = after_down(&[candle(99.0, 99.5, 93.5, 94.0), candle(95.0, 96.5, 94.5, 96.0)]);
        assert!(has(&c, PatternKind::BullishHarami));
        let c = after_up(&[candle(101.0, 106.5, 100.5, 106.0), candle(105.0, 105.5, 103.5, 104.0)]);
        assert!(has(&c, PatternKind::BearishHarami));
    }

    #[test]
    fn piercing_line_and_dark_cloud() {
        let c = after_down(&[candle(99.0, 99.5, 94.0, 94.5), candle(94.0, 98.0, 93.5, 97.5)]);
        assert!(has(&c, PatternKind::PiercingLine));
        let c = after_up(&[candle(101.0, 106.5, 100.5, 106.0), candle(106.5, 107.0, 102.5, 103.0)]);
        assert!(has(&c, PatternKind::DarkCloudCover));
    }

    #[test]
    fn morning_and_evening_star() {
        let c = after_down(&[
            candle(99.0, 99.5, 93.5, 94.0),
            candle(93.0, 93.8, 92.2, 93.2),
            candle(93.5, 98.5, 93.3, 98.0),
        ]);
        assert!(has(&c, PatternKind::MorningStar));
        let c = after_up(&[
            candle(101.0, 106.5, 100.5, 106.0),
            candle(107.0, 107.8, 106.2, 106.8),
            candle(106.5, 106.7, 101.5, 102.0),
        ]);
        assert!(has(&c, PatternKind::EveningStar));
    }

    #[test]
    fn three_soldiers_and_crows() {
        let c = after_down(&[
            candle(98.0, 101.2, 97.8, 101.0),
            candle(100.0, 103.2, 99.8, 103.0),
            candle(102.0, 105.2, 101.8, 105.0),
        ]);
        assert!(has(&c, PatternKind::ThreeWhiteSoldiers));
        let c = after_up(&[
            candle(102.0, 102.2, 98.8, 99.0),
            candle(100.0, 100.2, 96.8, 97.0),
            candle(98.0, 98.2, 94.8, 95.0),
        ]);
        assert!(has(&c, PatternKind::ThreeBlackCrows));
    }

    #[test]
    fn marubozu() {
        assert!(has(&after_down(&[candle(98.0, 101.0, 98.0, 101.0)]), PatternKind::BullishMarubozu));
        assert!(has(&after_up(&[candle(102.0, 102.0, 99.0, 99.0)]), PatternKind::BearishMarubozu));
    }

    #[test]
    fn spinning_top_is_neutral() {
        let c = after_up(&[candle(102.0, 104.0, 100.0, 102.5)]);
        assert!(kinds_at_end(&c).contains(&(PatternKind::SpinningTop, false)));
        let a = atr_of(&c, 14);
        let p = detect(&c, &a).into_iter().find(|p| p.kind == PatternKind::SpinningTop).unwrap();
        assert_eq!(p.direction, Direction::Neutral);
    }

    #[test]
    fn tweezers() {
        let c = after_up(&[candle(102.0, 105.0, 101.8, 104.8), candle(104.5, 105.0, 101.0, 101.5)]);
        assert!(has(&c, PatternKind::TweezerTop));
        let c = after_down(&[candle(98.0, 98.2, 95.0, 95.2), candle(95.5, 99.0, 95.0, 98.5)]);
        assert!(has(&c, PatternKind::TweezerBottom));
    }

    #[test]
    fn three_inside_up_and_down() {
        let c = after_down(&[
            candle(99.0, 99.5, 93.5, 94.0),
            candle(95.0, 96.5, 94.5, 96.0),
            candle(96.0, 99.8, 95.8, 99.5),
        ]);
        assert!(has(&c, PatternKind::ThreeInsideUp));
        let c = after_up(&[
            candle(101.0, 106.5, 100.5, 106.0),
            candle(105.0, 105.5, 103.5, 104.0),
            candle(104.0, 104.2, 100.2, 100.5),
        ]);
        assert!(has(&c, PatternKind::ThreeInsideDown));
    }

    #[test]
    fn kickers() {
        let c = after_down(&[candle(99.0, 99.5, 94.0, 94.5), candle(100.0, 105.0, 99.8, 104.5)]);
        assert!(has(&c, PatternKind::BullishKicker));
        let c = after_up(&[candle(101.0, 106.5, 100.5, 106.0), candle(100.0, 100.2, 95.0, 95.5)]);
        assert!(has(&c, PatternKind::BearishKicker));
    }

    #[test]
    fn abandoned_baby() {
        let c = after_down(&[
            candle(99.0, 99.5, 93.5, 94.0),
            candle(92.0, 93.0, 91.0, 92.1),
            candle(94.0, 98.0, 93.5, 97.5),
        ]);
        assert!(has(&c, PatternKind::BullishAbandonedBaby));
        let c = after_up(&[
            candle(101.0, 106.5, 100.5, 106.0),
            candle(108.0, 109.0, 107.0, 108.1),
            candle(106.5, 106.8, 102.0, 102.5),
        ]);
        assert!(has(&c, PatternKind::BearishAbandonedBaby));
    }

    #[test]
    fn reversal_without_matching_trend_is_not_scored() {
        // Bullish engulfing after a rally: reported, but context_ok is false.
        let c = after_up(&[candle(102.0, 102.5, 100.5, 101.0), candle(100.8, 104.5, 100.5, 104.0)]);
        let found = kinds_at_end(&c);
        assert!(found.contains(&(PatternKind::BullishEngulfing, false)), "{found:?}");
    }

    #[test]
    fn three_line_strike_and_mat_hold_continue_the_trend() {
        let c = after_up(&[
            candle(102.0, 104.2, 101.8, 104.0),
            candle(104.0, 106.2, 103.8, 106.0),
            candle(106.0, 108.2, 105.8, 108.0),
            candle(108.5, 108.7, 101.0, 101.5),
        ]);
        assert!(has(&c, PatternKind::BullishThreeLineStrike));
        let c = after_down(&[
            candle(98.0, 98.2, 95.8, 96.0),
            candle(96.0, 96.2, 93.8, 94.0),
            candle(94.0, 94.2, 91.8, 92.0),
            candle(91.5, 99.0, 91.3, 98.5),
        ]);
        assert!(has(&c, PatternKind::BearishThreeLineStrike));
        let c = after_up(&[
            candle(102.0, 105.2, 101.8, 105.0),
            candle(106.0, 106.5, 105.3, 105.6),
            candle(105.6, 105.9, 104.8, 105.2),
            candle(105.2, 105.5, 104.3, 104.8),
            candle(105.0, 107.5, 104.9, 107.2),
        ]);
        assert!(has(&c, PatternKind::MatHold));
        assert!(!has(&c, PatternKind::RisingThreeMethods));
    }

    #[test]
    fn belt_holds_open_at_the_extreme() {
        assert!(has(&after_down(&[candle(96.0, 99.2, 96.0, 99.0)]), PatternKind::BullishBeltHold));
        assert!(has(&after_up(&[candle(104.0, 104.0, 100.8, 101.0)]), PatternKind::BearishBeltHold));
        assert!(!has(&after_down(&[candle(99.0, 102.2, 99.0, 102.0)]), PatternKind::BullishBeltHold));
    }

    #[test]
    fn tasuki_gaps_stay_open() {
        let c = after_up(&[candle(102.0, 104.2, 101.8, 104.0), candle(105.0, 107.2, 104.8, 107.0), candle(106.0, 106.2, 104.3, 104.5)]);
        assert!(has(&c, PatternKind::UpsideTasukiGap));
        let c = after_down(&[candle(98.0, 98.2, 95.8, 96.0), candle(95.0, 95.2, 92.8, 93.0), candle(94.0, 95.7, 93.8, 95.5)]);
        assert!(has(&c, PatternKind::DownsideTasukiGap));
        let c = after_up(&[candle(102.0, 104.2, 101.8, 104.0), candle(105.0, 107.2, 104.8, 107.0), candle(106.0, 106.2, 103.3, 103.5)]);
        assert!(!has(&c, PatternKind::UpsideTasukiGap));
    }

    #[test]
    fn tri_star_long_legged_doji_and_stick_sandwich() {
        let c = after_down(&[candle(97.0, 97.6, 96.4, 97.05), candle(95.0, 95.5, 94.5, 95.02), candle(96.5, 97.1, 95.9, 96.55)]);
        assert!(has(&c, PatternKind::BullishTriStar));
        let c = after_up(&[candle(103.0, 103.6, 102.4, 103.05), candle(105.0, 105.5, 104.5, 105.02), candle(103.5, 104.1, 102.9, 103.55)]);
        assert!(has(&c, PatternKind::BearishTriStar));
        let c = after_up(&[candle(102.0, 103.5, 100.5, 102.05)]);
        assert!(kinds_at_end(&c).contains(&(PatternKind::LongLeggedDoji, false)));
        let c = after_down(&[candle(98.0, 98.2, 95.8, 96.0), candle(96.5, 98.7, 96.3, 98.5), candle(99.0, 99.2, 95.9, 96.05)]);
        assert!(has(&c, PatternKind::StickSandwich));
    }

    #[test]
    fn added_patterns_are_opt_in() {
        assert!(PatternKind::MatHold.opt_in() && PatternKind::LongLeggedDoji.opt_in());
        assert!(!PatternKind::Hammer.opt_in() && !PatternKind::RisingThreeMethods.opt_in());
    }

    #[test]
    fn single_candle_names_need_a_trend() {
        let flat: Vec<Candle> = (0..8).map(|i| Candle { t: i, ..candle(100.0, 100.3, 99.0, 100.2) }).collect();
        let a = atr_of(&flat, 14);
        assert!(detect(&flat, &a).iter().all(|p| p.kind != PatternKind::Hammer));
    }
}
