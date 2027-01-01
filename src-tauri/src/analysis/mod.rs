//! Local, deterministic technical analysis of the candles in a chart.
//!
//! Nothing here touches the network or a clock: the same candles always give
//! the same result. The engine computes RSI, moving averages, ATR and return
//! volatility, candlestick patterns and a Fibonacci swing, then folds them
//! into a composite score from -100 (strong bearish) to +100 (strong bullish)
//! with volatility-based targets snapped to nearby Fibonacci levels.
//!
//! Short charts are analyzed anyway (lenient warm-up, see `indicators`), but
//! anything computed from fewer bars than it needs is flagged `limited` and
//! confidence is scaled down.

pub mod fib;
pub mod indicators;
pub mod patterns;
mod report;
mod signals;

pub use report::*;
use signals::*;

use crate::feeds::quote::{Candle, Chart};

// Indicator settings (TradingView defaults).
pub const RSI_LEN: usize = 14;
pub const ATR_LEN: usize = 14;
pub const STDEV_LEN: usize = 20;
pub const BB_LEN: usize = 20;
pub const RVOL_LEN: usize = 20;
pub const ADX_LEN: usize = 14;
pub const BB_K: f64 = 2.0;
pub const SMA_LENS: [usize; 3] = [20, 50, 200];
pub const EMA_LENS: [usize; 2] = [9, 21];

/// Bars needed for every indicator to be fully warmed up (SMA 200).
pub const FULL_WARMUP: usize = 200;

/// Fewest candles worth analyzing.
pub const MIN_BARS: usize = 3;

/// Projection horizon, in bars of the chart's interval.
pub const HORIZON: usize = 10;

// Score weights; they sum to 1.
pub const W_TREND: f64 = 0.35;
pub const W_MOMENTUM: f64 = 0.25;
pub const W_CROSSES: f64 = 0.15;
pub const W_PATTERNS: f64 = 0.25;

/// A pattern's weight halves every this many bars.
const PATTERN_HALF_LIFE: f64 = 3.0;

/// Invalidation distance from the close, in ATRs.
const STOP_ATR: f64 = 1.5;

pub fn reveal_until(chart: &Chart, until: i64) -> Chart {
    Chart {
        candles: chart.candles.iter().filter(|k| k.t <= until).cloned().collect(),
        dividends: chart.dividends.iter().filter(|d| d.t <= until).cloned().collect(),
        splits: chart.splits.iter().filter(|s| s.t <= until).cloned().collect(),
        last_bar_time: chart.candles.iter().map(|k| k.t).filter(|&t| t <= until).max(),
        ..chart.clone()
    }
}

/// The chart's day number when it is intraday and covers a single day, which
/// leaves no earlier session to read the prior-day levels from.
pub fn single_day(chart: &Chart) -> Option<i64> {
    let intraday = chart.interval.ends_with('m') && !chart.interval.ends_with("mo");
    let day = |k: &crate::feeds::quote::Candle| (k.t + chart.meta.gmtoffset).div_euclid(86_400);
    let mut sessions = chart.candles.iter().filter(|k| !chart.overnight || !crate::feeds::alpaca::overnight_bar(k.t));
    let first = sessions.next()?;
    let last = sessions.next_back().unwrap_or(first);
    (intraday && day(first) == day(last)).then(|| day(first))
}

/// Sets the prior-day high and low from the last daily candle before `day`.
pub fn fill_prior_day(analysis: &mut Analysis, daily: &Chart, day: i64) {
    let Some(k) = daily.candles.iter().rev().find(|k| (k.t + daily.meta.gmtoffset).div_euclid(86_400) < day) else { return };
    for (line, level) in analysis.series.levels.iter_mut().zip([k.h, k.l]) {
        line.values.iter_mut().for_each(|v| *v = Some(level));
    }
}

#[cfg(test)]
pub fn analyze(chart: &Chart) -> Result<Analysis, String> {
    analyze_with_config(chart, &crate::settings::IndicatorConfig::default())
}

pub fn analyze_with_config(chart: &Chart, config: &crate::settings::IndicatorConfig) -> Result<Analysis, String> {
    crate::settings::validate_indicators(config, &[])?;
    let c = &chart.candles;
    let n = c.len();
    if n < MIN_BARS {
        return Err(format!("Need at least {MIN_BARS} candles to analyze; this chart has {n}."));
    }
    let last = n - 1;
    let closes: Vec<f64> = c.iter().map(|k| k.c).collect();
    let close = closes[last];
    let atr_s = indicators::atr(c, ATR_LEN);
    // Guard divisions on a perfectly flat chart.
    let atr = atr_s[last].max(close.abs() * 1e-9).max(f64::MIN_POSITIVE);
    let rsi_s = indicators::rsi(&closes, RSI_LEN);
    let sigma = indicators::stdev_returns(&closes, STDEV_LEN);
    let mas = mas(&closes);
    let (_, bb_up, bb_lo) = indicators::bollinger(&closes, BB_LEN, BB_K);
    let intraday = chart.interval.ends_with('m') && !chart.interval.ends_with("mo");
    let gmt = chart.meta.gmtoffset;
    let futures = chart.meta.symbol.to_ascii_uppercase().ends_with("=F");
    let vwap_session = |t: i64| match (intraday, futures) {
        (false, _) => 0,
        (true, true) => (t + crate::feeds::alpaca::new_york_offset(t) + 6 * 3600).div_euclid(86_400),
        (true, false) => (t + gmt).div_euclid(86_400),
    };
    let vwap_s = indicators::vwap(c, vwap_session);
    let vwap_label = if intraday { "VWAP" } else { "VWAP (anchored)" };
    let pats = patterns::detect(c, &atr_s);
    let swing = fib::swing(c);
    let mut signals = Vec::new();

    // Trend: where price sits against each average, and how they slope.
    let pos = mas.iter().map(|m| ((close - m.values[last]) / atr).tanh()).sum::<f64>() / mas.len() as f64;
    for m in &mas {
        let above = close > m.values[last];
        signals.push(Signal {
            label: format!("Price {} {}", if above { "above" } else { "below" }, m.label),
            direction: if above { Direction::Bullish } else { Direction::Bearish },
            limited: n < m.period,
        });
    }
    let back = last.saturating_sub(SLOPE_BARS);
    let mut slopes = 0.0;
    for key in ["sma20", "sma50"] {
        let m = mas.iter().find(|m| m.key == key).expect("known MA");
        let s = ((m.values[last] - m.values[back]) / atr).tanh();
        slopes += s / 2.0;
        let d = Direction::of(s, 0.1);
        let word = match d {
            Direction::Bullish => "rising",
            Direction::Bearish => "falling",
            Direction::Neutral => "flat",
        };
        signals.push(Signal { label: format!("{} {word}", m.label), direction: d, limited: n < m.period });
    }
    let trend = 0.6 * pos + 0.4 * slopes;

    // Momentum: RSI level (overbought/oversold fade) plus divergence.
    let rsi = rsi_s[last].unwrap_or(50.0);
    let mut level = ((rsi - 50.0) / 20.0).clamp(-1.0, 1.0);
    if rsi > 70.0 {
        level -= (rsi - 70.0) / 10.0;
    } else if rsi < 30.0 {
        level += (30.0 - rsi) / 10.0;
    }
    let level = level.clamp(-1.0, 1.0);
    let zone = match rsi {
        r if r > 70.0 => ", overbought",
        r if r < 30.0 => ", oversold",
        _ => "",
    };
    let rsi_limited = n <= RSI_LEN;
    signals.push(Signal {
        label: format!("RSI {rsi:.1}{zone}"),
        direction: Direction::of(level, 0.15),
        limited: rsi_limited,
    });
    let div = divergence(c, &rsi_s);
    if let Some((d, i)) = div {
        let kind = if d == Direction::Bullish { "Bullish" } else { "Bearish" };
        signals.push(Signal { label: format!("{kind} RSI divergence, {}", ago(last - i)), direction: d, limited: rsi_limited });
    }
    let momentum = (level + 0.5 * div.map_or(0.0, |(d, _)| d.sign())).clamp(-1.0, 1.0);

    // Crosses: SMA 50/200 (golden/death) and EMA 9/21.
    let mut crosses = 0.0;
    for (fast, slow, up_name, down_name, period) in [
        ("sma50", "sma200", "Golden cross", "Death cross", 200),
        ("ema9", "ema21", "Bullish EMA cross", "Bearish EMA cross", 21),
    ] {
        let (fm, sm) = (mas.iter().find(|m| m.key == fast).unwrap(), mas.iter().find(|m| m.key == slow).unwrap());
        let (state, at) = cross(&fm.values, &sm.values);
        let age = at.map(|i| last - i);
        let fresh = age.is_some_and(|a| a <= HORIZON);
        crosses += 0.5 * f64::from(state) * if fresh { 1.0 } else { 0.6 };
        let limited = n < period;
        let label = match (state, fresh) {
            (0, _) => format!("{} and {} not separated yet", fm.label, sm.label),
            (1, true) => format!("{up_name} ({} over {}), {}", fm.label, sm.label, ago(age.unwrap_or(0))),
            (-1, true) => format!("{down_name} ({} under {}), {}", fm.label, sm.label, ago(age.unwrap_or(0))),
            (1, false) => format!("{} above {}", fm.label, sm.label),
            _ => format!("{} below {}", fm.label, sm.label),
        };
        signals.push(Signal { label, direction: Direction::of(f64::from(state), 0.0), limited });
    }

    // Patterns: recent reversals with trend context, decaying with age.
    let mut pattern = 0.0;
    for p in pats.iter().filter(|p| p.context_ok && !p.kind.opt_in() && last - p.end <= HORIZON) {
        let age = last - p.end;
        pattern += p.direction.sign() * p.strength * 0.5f64.powf(age as f64 / PATTERN_HALF_LIFE);
        signals.push(Signal { label: format!("{}, {}", p.name, ago(age)), direction: p.direction, limited: p.limited });
    }
    let pattern = pattern.clamp(-1.0, 1.0);

    let components = vec![
        Component { key: "trend", label: "Trend", weight: W_TREND, value: trend },
        Component { key: "momentum", label: "Momentum", weight: W_MOMENTUM, value: momentum },
        Component { key: "crosses", label: "MA crosses", weight: W_CROSSES, value: crosses },
        Component { key: "patterns", label: "Patterns", weight: W_PATTERNS, value: pattern },
    ];
    let total: f64 = components.iter().map(|k| k.weight * k.value).sum();
    let score = ((total * 100.0).round() as i32).clamp(-100, 100);
    let bias = Bias::from_score(score);

    // Confidence: how much of the weight agrees with the verdict, and how
    // strong it is, scaled down when the data is short.
    let agree: f64 = match bias.direction() {
        Direction::Neutral => components.iter().filter(|k| k.value.abs() < 0.3).map(|k| k.weight).sum(),
        d => components.iter().filter(|k| Direction::of(k.value, 0.05) == d).map(|k| k.weight).sum(),
    };
    let raw = 0.5 * agree + 0.5 * f64::from(score.unsigned_abs()) / 100.0;
    let data = if n < FULL_WARMUP { 0.5 + 0.5 * n as f64 / FULL_WARMUP as f64 } else { 1.0 };
    let confidence = (raw * data * 100.0).round().clamp(0.0, 100.0) as u8;
    let confidence_label = match confidence {
        c if c >= 60 => Confidence::High,
        c if c >= 35 => Confidence::Medium,
        _ => Confidence::Low,
    };

    // Targets: ATR × √horizon either way, snapped to Fibonacci levels.
    let h = (HORIZON as f64).sqrt();
    let atr_move = atr * h;
    let floor = if c.iter().all(|k| k.l > 0.0) { 0.0 } else { f64::NEG_INFINITY };
    let below = |t: Target| if t.price < floor { Target { price: floor, raw: t.raw, fib: None } } else { t };
    let targets = Targets {
        horizon: HORIZON,
        atr_move,
        sigma_move: sigma.map(|s| close * s * h),
        upside: snap(close + atr_move, true, close, atr, swing.as_ref()),
        downside: below(snap(close - atr_move, false, close, atr, swing.as_ref())),
        invalidation: match bias.direction() {
            Direction::Bullish => Some(below(snap(close - STOP_ATR * atr, false, close, atr, swing.as_ref()))),
            Direction::Bearish => Some(snap(close + STOP_ATR * atr, true, close, atr, swing.as_ref())),
            Direction::Neutral => None,
        },
    };

    let mut readings = vec![Reading {
        key: "rsi",
        label: format!("RSI {RSI_LEN}"),
        value: rsi_s[last],
        needed: RSI_LEN + 1,
        limited: rsi_limited,
    }];
    readings.extend(mas.iter().map(|m| Reading {
        key: m.key,
        label: m.label.clone(),
        value: Some(m.values[last]),
        needed: m.period,
        limited: n < m.period,
    }));
    readings.push(Reading {
        key: "atr",
        label: format!("ATR {ATR_LEN}"),
        value: Some(atr_s[last]),
        needed: ATR_LEN,
        limited: n < ATR_LEN,
    });
    readings.push(Reading {
        key: "sigma",
        label: format!("Volatility σ {STDEV_LEN} (% per bar)"),
        value: sigma.map(|s| s * 100.0),
        needed: STDEV_LEN + 1,
        limited: n <= STDEV_LEN,
    });
    for (key, label, v) in [("bb_upper", "Bollinger upper", bb_up[last]), ("bb_lower", "Bollinger lower", bb_lo[last])] {
        readings.push(Reading {
            key,
            label: format!("{label} ({BB_LEN}, {BB_K})"),
            value: Some(v),
            needed: BB_LEN,
            limited: n < BB_LEN,
        });
    }
    readings.push(Reading { key: "adx", label: format!("ADX {ADX_LEN}"), value: indicators::adx(c, ADX_LEN).last().copied(), needed: 2 * ADX_LEN, limited: n < 2 * ADX_LEN });
    readings.push(Reading { key: "rvol", label: format!("Relative volume ({RVOL_LEN})"), value: indicators::rvol(c, RVOL_LEN)[last], needed: RVOL_LEN + 1, limited: n <= RVOL_LEN });
    readings.push(Reading { key: "vwap", label: vwap_label.into(), value: vwap_s[last], needed: 1, limited: false });

    let line = |key, label: String, period: usize, values: Vec<Option<f64>>, color: &str, visible| Line {
        key, label, period, values, color: color.into(), visible, full_from: period - 1,
    };
    let mut display_mas = Vec::new();
    for (kind, entries) in [("sma", &config.sma), ("ema", &config.ema)] {
        for entry in entries {
            let values = if kind == "sma" { indicators::sma(&closes, entry.length) } else { indicators::ema(&closes, entry.length) };
            display_mas.push(line(kind, format!("{} {}", kind.to_uppercase(), entry.length), entry.length,
                values.into_iter().map(Some).collect(), &entry.color, entry.visible));
        }
    }
    let bb = &config.bollinger;
    let (mid, up, lo) = indicators::bollinger(&closes, bb.length, bb.k);
    let mc = &config.macd;
    let (ml, ms, mh) = indicators::macd(&closes, mc.fast, mc.slow, mc.signal);
    let mut rsi = line("rsi", format!("RSI {}", config.rsi.length), config.rsi.length,
        indicators::rsi(&closes, config.rsi.length), &config.rsi.color, config.rsi.visible);
    rsi.full_from = config.rsi.length;
    let (session_pre, session_open, session_close) = chart.meta.periods.map_or((0, 0, 86_400), |p| {
        let (start, end) = ((p.regular.start + gmt).rem_euclid(86_400), (p.regular.end + gmt).rem_euclid(86_400));
        let pre = if p.pre.end > p.pre.start { (p.pre.start + gmt).rem_euclid(86_400).min(start) } else { 0 };
        (pre, start, if end > start { end } else { 86_400 })
    });
    let new_york = chart.meta.timezone == "America/New_York";
    let early = if new_york && session_open == 34_200 { (57_600 - session_close).max(0) } else { 0 };
    let session_close = session_close + early;
    let by_session: Vec<Candle> = c.iter().map(|k| {
        let clock = crate::feeds::alpaca::zone_offset(&chart.meta.timezone, k.t).map_or(0, |offset| offset - gmt);
        let closed = chart.meta.periods.is_some_and(|p| k.t >= p.regular.end && k.t < p.regular.start + 57_600);
        Candle { t: k.t + clock + if closed { early } else { 0 }, ..*k }
    }).collect();
    let key_levels = if intraday { indicators::key_levels(&by_session, gmt, session_pre, session_open, session_close) } else { vec![(None, None); n] };
    let series = Series {
        t: c.iter().map(|k| k.t).collect(),
        mas: display_mas,
        rsi,
        macd: [("macd", format!("MACD {}/{}/{}", mc.fast, mc.slow, mc.signal), ml, &mc.color, mc.slow),
            ("signal", format!("Signal {}", mc.signal), ms, &mc.signal_color, mc.slow + mc.signal - 1),
            ("histogram", "Histogram".into(), mh, &mc.color, mc.slow + mc.signal - 1)]
            .into_iter().map(|(key, label, values, color, period)| line(key, label, period, values.into_iter().map(Some).collect(), color, mc.visible)).collect(),
        bollinger: [("bb_upper", "BB upper".into(), up), ("bb_mid", format!("BB {}, {}", bb.length, bb.k), mid), ("bb_lower", "BB lower".into(), lo)]
            .into_iter().map(|(key, label, values)| line(key, label, bb.length, values.into_iter().map(Some).collect(), &bb.color, bb.visible)).collect(),
        vwap: line("vwap", vwap_label.into(), 1, vwap_s, &config.vwap.color, config.vwap.visible),
        opening_range: {
            let or = &config.opening_range;
            let ranges = if intraday { indicators::opening_range(&by_session, gmt, session_open, session_close, or.minutes as i64 * 60) } else { vec![None; n] };
            let ext = or.extension;
            let level = |f: fn(f64, f64, f64) -> f64| ranges.iter().map(|r| r.map(|(h, l)| f(h, l, ext))).collect::<Vec<_>>();
            let mut lines = vec![
                ("or_high", format!("OR {}m", or.minutes), level(|h, _, _| h)),
                ("or_low", "OR low".into(), level(|_, l, _| l)),
                ("or_mid", "OR mid".into(), level(|h, l, _| (h + l) / 2.0)),
            ];
            if ext > 0.0 {
                lines.push(("or_ext_up", format!("OR +{ext}x"), level(|h, l, e| h + (h - l) * e)));
                lines.push(("or_ext_down", format!("OR -{ext}x"), level(|h, l, e| l - (h - l) * e)));
            }
            lines.into_iter().map(|(key, label, values)| line(key, label, 1, values, &or.color, or.visible)).collect()
        },
        vwap_bands: {
            let k = config.vwap_bands;
            let sd = indicators::vwap_sd(c, vwap_session);
            [("vwap_upper", k), ("vwap_lower", -k)].into_iter()
                .map(|(key, k)| line(key, format!("VWAP {k:+}σ"), 1, sd.iter().map(|v| v.map(|(mean, sd)| mean + k * sd)).collect(), &config.vwap.color, config.vwap.visible && config.vwap_bands > 0.0))
                .collect()
        },
        volume_ma: {
            let vm = &config.volume_ma;
            let volumes: Vec<f64> = c.iter().map(|k| k.v).collect();
            line("volume_ma", format!("Vol avg {}", vm.length), vm.length, indicators::sma(&volumes, vm.length).into_iter().map(Some).collect(), &vm.color, vm.visible)
        },
        levels: [("pd_high", "PDH"), ("pd_low", "PDL"), ("pm_high", "PMH"), ("pm_low", "PML")].into_iter().enumerate()
            .map(|(i, (key, label))| {
                let values = key_levels.iter().map(|&(prior, pre)| (if i < 2 { prior } else { pre }).map(|(h, l)| if i % 2 == 0 { h } else { l })).collect();
                line(key, label.into(), 1, values, &config.levels.color, config.levels.visible)
            }).collect(),
    };

    Ok(Analysis {
        symbol: chart.meta.symbol.clone(),
        range: chart.range.clone(),
        interval: chart.interval.clone(),
        currency: chart.meta.currency.clone(),
        as_of: c[last].t,
        bars: n,
        limited: n < FULL_WARMUP,
        full_warmup: FULL_WARMUP,
        close,
        score,
        bias,
        confidence,
        confidence_label,
        components,
        signals,
        readings,
        targets,
        fib: swing,
        patterns: pats,
        series,
    })
}

#[cfg(test)]
mod tests;
