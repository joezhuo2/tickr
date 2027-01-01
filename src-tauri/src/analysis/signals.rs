use crate::feeds::quote::Candle;
use super::fib::{self, Swing};
use super::{indicators, Direction, Target, EMA_LENS, SMA_LENS};

/// Bars over which moving-average slopes are measured.
pub(super) const SLOPE_BARS: usize = 5;

/// RSI divergence: pivots within this many bars, the newest this recent.
const DIV_LOOKBACK: usize = 60;
const DIV_RECENT: usize = 15;

/// Targets move to a Fibonacci level this close, in ATRs.
const SNAP_ATR: f64 = 0.5;

pub(super) struct Ma {
    pub(super) key: &'static str,
    pub(super) label: String,
    pub(super) period: usize,
    pub(super) values: Vec<f64>,
}

pub(super) fn mas(closes: &[f64]) -> Vec<Ma> {
    let sma = SMA_LENS.iter().zip(["sma20", "sma50", "sma200"]).map(|(&p, key)| Ma {
        key,
        label: format!("SMA {p}"),
        period: p,
        values: indicators::sma(closes, p),
    });
    let ema = EMA_LENS.iter().zip(["ema9", "ema21"]).map(|(&p, key)| Ma {
        key,
        label: format!("EMA {p}"),
        period: p,
        values: indicators::ema(closes, p),
    });
    sma.chain(ema).collect()
}

pub(super) fn sign(v: f64) -> i8 {
    if v > 0.0 {
        1
    } else if v < 0.0 {
        -1
    } else {
        0
    }
}

/// Current side of `fast` against `slow`, and the index of the last cross.
/// Stretches where they are equal (identical warm-up) are not crosses.
pub(super) fn cross(fast: &[f64], slow: &[f64]) -> (i8, Option<usize>) {
    let mut prev = 0;
    let mut at = None;
    for (i, (f, s)) in fast.iter().zip(slow).enumerate() {
        let now = sign(f - s);
        if now != 0 {
            if prev != 0 && now != prev {
                at = Some(i);
            }
            prev = now;
        }
    }
    let last = fast.len().checked_sub(1).map(|i| sign(fast[i] - slow[i])).unwrap_or(0);
    (last, at)
}

/// The most recent RSI divergence between the last two pivots, if it is fresh.
pub(super) fn divergence(c: &[Candle], rsi: &[Option<f64>]) -> Option<(Direction, usize)> {
    let n = c.len();
    let from = n.saturating_sub(DIV_LOOKBACK);
    let recent = n.saturating_sub(DIV_RECENT + 1);
    let check = |piv: Vec<usize>, bearish: bool| -> Option<usize> {
        let p: Vec<usize> = piv.into_iter().filter(|&i| i >= from && rsi[i].is_some()).collect();
        let (&b, rest) = p.split_last()?;
        let &a = rest.last()?;
        if b < recent {
            return None;
        }
        let (ra, rb) = (rsi[a]?, rsi[b]?);
        let hit = if bearish { c[b].h > c[a].h && rb < ra } else { c[b].l < c[a].l && rb > ra };
        hit.then_some(b)
    };
    let bear = check(indicators::pivot_highs(c, fib::PIVOT_BARS), true);
    let bull = check(indicators::pivot_lows(c, fib::PIVOT_BARS), false);
    match (bear, bull) {
        (Some(a), Some(b)) if b > a => Some((Direction::Bullish, b)),
        (Some(a), _) => Some((Direction::Bearish, a)),
        (None, Some(b)) => Some((Direction::Bullish, b)),
        (None, None) => None,
    }
}

pub(super) fn ago(bars: usize) -> String {
    match bars {
        0 => "last bar".into(),
        1 => "1 bar ago".into(),
        n => format!("{n} bars ago"),
    }
}

/// `raw` moved to the nearest Fibonacci level within SNAP_ATR, on the given
/// side of the close.
pub(super) fn snap(raw: f64, above: bool, close: f64, atr: f64, swing: Option<&Swing>) -> Target {
    let best = swing.and_then(|s| {
        s.levels
            .iter()
            .filter(|l| if above { l.price > close } else { l.price < close })
            .filter(|l| (l.price - raw).abs() <= SNAP_ATR * atr)
            .min_by(|a, b| (a.price - raw).abs().total_cmp(&(b.price - raw).abs()))
    });
    match best {
        Some(l) => {
            let kind = match l.kind {
                fib::LevelKind::Retracement => "retracement",
                fib::LevelKind::Extension => "extension",
            };
            Target { price: l.price, raw, fib: Some(format!("{} {kind}", l.label)) }
        }
        None => Target { price: raw, raw, fib: None },
    }
}
