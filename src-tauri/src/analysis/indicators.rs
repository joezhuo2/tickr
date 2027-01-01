//! Indicator math, matching TradingView's conventions:
//! - EMA and RMA (Wilder) are seeded with the SMA of the first `n` values.
//! - RSI is RMA-smoothed gains over losses.
//! - ATR is the RMA of true range; the first bar's true range is high - low.
//!
//! Every series is aligned with its input. Before a full window exists the
//! value comes from an expanding window over the bars so far (lenient
//! warm-up), so short charts still get a value. Callers flag those values as
//! limited using each indicator's `needed` bar count.

use crate::feeds::quote::Candle;

/// A (high, low) pair, once known.
pub type Range = Option<(f64, f64)>;

/// Simple moving average; the mean of all bars so far before `n` bars exist.
pub fn sma(src: &[f64], n: usize) -> Vec<f64> {
    let n = n.max(1);
    let mut out = Vec::with_capacity(src.len());
    let mut sum = 0.0;
    for (i, &x) in src.iter().enumerate() {
        sum += x;
        if i >= n {
            sum -= src[i - n];
        }
        out.push(sum / (i + 1).min(n) as f64);
    }
    out
}

pub fn bollinger(src: &[f64], n: usize, k: f64) -> (Vec<f64>, Vec<f64>, Vec<f64>) {
    let mid = sma(src, n);
    let (mut up, mut lo) = (Vec::with_capacity(src.len()), Vec::with_capacity(src.len()));
    for (i, &m) in mid.iter().enumerate() {
        let w = &src[(i + 1).saturating_sub(n.max(1))..=i];
        let sd = (w.iter().map(|x| (x - m).powi(2)).sum::<f64>() / w.len() as f64).sqrt();
        up.push(m + k * sd);
        lo.push(m - k * sd);
    }
    (mid, up, lo)
}

pub fn vwap(c: &[Candle], session: impl Fn(i64) -> i64) -> Vec<Option<f64>> {
    let (mut pv, mut vol, mut cur) = (0.0, 0.0, None);
    c.iter()
        .map(|k| {
            let s = session(k.t);
            if cur != Some(s) {
                cur = Some(s);
                pv = 0.0;
                vol = 0.0;
            }
            pv += (k.h + k.l + k.c) / 3.0 * k.v;
            vol += k.v;
            (vol > 0.0).then_some(pv / vol)
        })
        .collect()
}

/// Opening range per day as (high, low): it grows through the first `window`
/// seconds after `open` (seconds past local midnight), then holds until `close`.
pub fn opening_range(c: &[Candle], gmt: i64, open: i64, close: i64, window: i64) -> Vec<Option<(f64, f64)>> {
    let (mut day, mut range) = (None, None::<(f64, f64)>);
    c.iter()
        .map(|k| {
            let local = k.t + gmt;
            let (d, tod) = (local.div_euclid(86_400), local.rem_euclid(86_400));
            if day != Some(d) {
                day = Some(d);
                range = None;
            }
            if tod < open || tod >= close {
                return None;
            }
            if tod < open + window {
                range = Some(range.map_or((k.h, k.l), |(h, l)| (h.max(k.h), l.min(k.l))));
            }
            range
        })
        .collect()
}

/// Per bar: the prior day's regular-session (high, low) and today's premarket
/// (high, low) so far. `pre_open`, `open` and `close` are seconds past local midnight.
pub fn key_levels(c: &[Candle], gmt: i64, pre_open: i64, open: i64, close: i64) -> Vec<(Range, Range)> {
    let grow = |r: Range, k: &Candle| Some(r.map_or((k.h, k.l), |(h, l)| (h.max(k.h), l.min(k.l))));
    let (mut day, mut prior, mut regular, mut pre): (Option<i64>, Range, Range, Range) = (None, None, None, None);
    c.iter()
        .map(|k| {
            let local = k.t + gmt;
            let (d, tod) = (local.div_euclid(86_400), local.rem_euclid(86_400));
            if day != Some(d) {
                day = Some(d);
                if regular.is_some() {
                    prior = regular;
                }
                regular = None;
                pre = None;
            }
            if tod < open {
                if tod >= pre_open {
                    pre = grow(pre, k);
                }
            } else if tod < close {
                regular = grow(regular, k);
            }
            (prior, pre)
        })
        .collect()
}

/// VWAP with its volume-weighted standard deviation, reset per session.
pub fn vwap_sd(c: &[Candle], session: impl Fn(i64) -> i64) -> Vec<Option<(f64, f64)>> {
    let (mut pv, mut pv2, mut vol, mut cur) = (0.0, 0.0, 0.0, None);
    c.iter()
        .map(|k| {
            let s = session(k.t);
            if cur != Some(s) {
                cur = Some(s);
                pv = 0.0;
                pv2 = 0.0;
                vol = 0.0;
            }
            let tp = (k.h + k.l + k.c) / 3.0;
            pv += tp * k.v;
            pv2 += tp * tp * k.v;
            vol += k.v;
            (vol > 0.0).then(|| {
                let mean = pv / vol;
                (mean, (pv2 / vol - mean * mean).max(0.0).sqrt())
            })
        })
        .collect()
}

/// Average directional index (Wilder), 0..100.
pub fn adx(c: &[Candle], n: usize) -> Vec<f64> {
    let (mut plus, mut minus) = (vec![0.0; c.len()], vec![0.0; c.len()]);
    for (i, w) in c.windows(2).enumerate() {
        let (up, down) = (w[1].h - w[0].h, w[0].l - w[1].l);
        if up > down && up > 0.0 {
            plus[i + 1] = up;
        }
        if down > up && down > 0.0 {
            minus[i + 1] = down;
        }
    }
    let (plus, minus) = (rma(&plus, n), rma(&minus, n));
    let dx: Vec<f64> = plus.iter().zip(&minus).map(|(&p, &m)| if p + m > 0.0 { 100.0 * (p - m).abs() / (p + m) } else { 0.0 }).collect();
    rma(&dx, n)
}

/// Relative volume: each bar's volume over the mean of the `n` bars before it.
pub fn rvol(c: &[Candle], n: usize) -> Vec<Option<f64>> {
    (0..c.len())
        .map(|i| {
            let w = &c[i.saturating_sub(n.max(1))..i];
            let mean = w.iter().map(|k| k.v).sum::<f64>() / w.len().max(1) as f64;
            (mean > 0.0).then(|| c[i].v / mean)
        })
        .collect()
}

/// Exponential smoothing with `alpha`, seeded with the SMA of the first `n`
/// values (expanding mean before that).
fn smoothed(src: &[f64], n: usize, alpha: f64) -> Vec<f64> {
    let n = n.max(1);
    let mut out = Vec::with_capacity(src.len());
    let mut sum = 0.0;
    let mut prev = 0.0;
    for (i, &x) in src.iter().enumerate() {
        if i < n {
            sum += x;
            prev = sum / (i + 1) as f64;
        } else {
            prev = alpha * x + (1.0 - alpha) * prev;
        }
        out.push(prev);
    }
    out
}

/// Exponential moving average, alpha = 2 / (n + 1).
pub fn ema(src: &[f64], n: usize) -> Vec<f64> {
    smoothed(src, n, 2.0 / (n.max(1) as f64 + 1.0))
}

pub fn macd(closes: &[f64], fast: usize, slow: usize, signal: usize) -> (Vec<f64>, Vec<f64>, Vec<f64>) {
    let line: Vec<f64> = ema(closes, fast).iter().zip(ema(closes, slow)).map(|(f, s)| f - s).collect();
    let signal = ema(&line, signal);
    let histogram = line.iter().zip(&signal).map(|(l, s)| l - s).collect();
    (line, signal, histogram)
}

/// Wilder's moving average (RMA), alpha = 1 / n.
pub fn rma(src: &[f64], n: usize) -> Vec<f64> {
    smoothed(src, n, 1.0 / n.max(1) as f64)
}

/// Relative strength index. The first bar has no change, so it is None.
/// A flat stretch (no gains and no losses) reads 50.
pub fn rsi(closes: &[f64], n: usize) -> Vec<Option<f64>> {
    if closes.is_empty() {
        return vec![];
    }
    let changes: Vec<f64> = closes.windows(2).map(|w| w[1] - w[0]).collect();
    let gains: Vec<f64> = changes.iter().map(|d| d.max(0.0)).collect();
    let losses: Vec<f64> = changes.iter().map(|d| (-d).max(0.0)).collect();
    let up = rma(&gains, n);
    let down = rma(&losses, n);
    let mut out = Vec::with_capacity(closes.len());
    out.push(None);
    for (u, d) in up.iter().zip(&down) {
        let (u, d) = (*u, *d);
        let v = if d == 0.0 {
            if u == 0.0 {
                50.0
            } else {
                100.0
            }
        } else if u == 0.0 {
            0.0
        } else {
            100.0 - 100.0 / (1.0 + u / d)
        };
        out.push(Some(v));
    }
    out
}

/// True range; the first bar has no previous close and uses high - low.
pub fn true_range(c: &[Candle]) -> Vec<f64> {
    c.iter()
        .enumerate()
        .map(|(i, k)| {
            let hl = k.h - k.l;
            match i.checked_sub(1).map(|j| c[j].c) {
                Some(pc) => hl.max((k.h - pc).abs()).max((k.l - pc).abs()),
                None => hl,
            }
        })
        .collect()
}

/// Average true range (RMA of true range).
pub fn atr(c: &[Candle], n: usize) -> Vec<f64> {
    rma(&true_range(c), n)
}

/// Sample standard deviation of the last `n` log returns (fewer if the chart
/// is shorter). None with fewer than two returns.
pub fn stdev_returns(closes: &[f64], n: usize) -> Option<f64> {
    let rets: Vec<f64> = closes
        .windows(2)
        .filter(|w| w[0] > 0.0 && w[1] > 0.0)
        .map(|w| (w[1] / w[0]).ln())
        .collect();
    let tail = &rets[rets.len().saturating_sub(n)..];
    if tail.len() < 2 {
        return None;
    }
    let mean = tail.iter().sum::<f64>() / tail.len() as f64;
    let var = tail.iter().map(|r| (r - mean).powi(2)).sum::<f64>() / (tail.len() - 1) as f64;
    Some(var.sqrt())
}

/// Indexes of pivot highs: the high is >= the `k` bars before it and > the
/// `k` bars after it (so a flat top marks its last bar).
pub fn pivot_highs(c: &[Candle], k: usize) -> Vec<usize> {
    pivots(c, k, |a, b| a >= b, |a, b| a > b, |x| x.h)
}

/// Indexes of pivot lows, the mirror of `pivot_highs`.
pub fn pivot_lows(c: &[Candle], k: usize) -> Vec<usize> {
    pivots(c, k, |a, b| a <= b, |a, b| a < b, |x| x.l)
}

fn pivots(
    c: &[Candle],
    k: usize,
    left_ok: impl Fn(f64, f64) -> bool,
    right_ok: impl Fn(f64, f64) -> bool,
    val: impl Fn(&Candle) -> f64,
) -> Vec<usize> {
    if c.len() < 2 * k + 1 {
        return vec![];
    }
    (k..c.len() - k)
        .filter(|&i| {
            let v = val(&c[i]);
            (i - k..i).all(|j| left_ok(v, val(&c[j]))) && (i + 1..=i + k).all(|j| right_ok(v, val(&c[j])))
        })
        .collect()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub fn candle(o: f64, h: f64, l: f64, c: f64) -> Candle {
        Candle { t: 0, o, h, l, c, v: 0.0 }
    }

    fn close_enough(a: f64, b: f64, tol: f64) -> bool {
        (a - b).abs() <= tol
    }

    #[test]
    fn macd_matches_hand_computed_values() {
        let (line, signal, histogram) = macd(&[1.0, 2.0, 3.0, 4.0, 2.0], 2, 3, 2);
        for (got, want) in [(&line, [0.0, 0.0, 0.5, 0.5, 0.0]),
            (&signal, [0.0, 0.0, 1.0 / 3.0, 4.0 / 9.0, 4.0 / 27.0]),
            (&histogram, [0.0, 0.0, 1.0 / 6.0, 1.0 / 18.0, -4.0 / 27.0])] {
            for (a, b) in got.iter().zip(want) { assert!(close_enough(*a, b, 1e-12), "{a} != {b}"); }
        }
        assert_eq!(macd(&[], 12, 26, 9), (vec![], vec![], vec![]));
        assert_eq!(macd(&[5.0; 30], 12, 26, 9), (vec![0.0; 30], vec![0.0; 30], vec![0.0; 30]));
    }

    #[test]
    fn sma_rolls_and_expands_during_warmup() {
        let s = sma(&[1.0, 2.0, 3.0, 4.0, 5.0], 3);
        assert_eq!(s, vec![1.0, 1.5, 2.0, 3.0, 4.0]);
    }

    #[test]
    fn bollinger_bands_use_population_stdev() {
        let (mid, up, lo) = bollinger(&[1.0, 2.0, 3.0, 5.0, 5.0, 5.0], 3, 2.0);
        assert_eq!(mid[2], 2.0);
        assert!(close_enough(up[2], 2.0 + 2.0 * (2.0f64 / 3.0).sqrt(), 1e-12));
        assert!(close_enough(lo[2], 2.0 - 2.0 * (2.0f64 / 3.0).sqrt(), 1e-12));
        assert_eq!((up[0], lo[0]), (1.0, 1.0));
        assert_eq!((mid[5], up[5], lo[5]), (5.0, 5.0, 5.0));
    }

    #[test]
    fn opening_range_grows_then_holds_and_resets_each_day() {
        let bar = |t: i64, h: f64, l: f64| Candle { t, o: l, h, l, c: h, v: 1.0 };
        let open = 34_200;
        let bars = [
            bar(open - 300, 99.0, 1.0),
            bar(open, 10.0, 8.0),
            bar(open + 300, 12.0, 9.0),
            bar(open + 600, 11.0, 7.0),
            bar(open + 900, 20.0, 2.0),
            bar(86_400 + open - 300, 50.0, 40.0),
            bar(86_400 + open + 900, 30.0, 25.0),
            bar(86_400 + open, 5.0, 4.0),
        ];
        let got = opening_range(&bars, 0, open, 57_600, 900);
        assert_eq!(got[..5], [None, Some((10.0, 8.0)), Some((12.0, 8.0)), Some((12.0, 7.0)), Some((12.0, 7.0))]);
        assert_eq!(got[5..7], [None, None]);
        assert_eq!(got[7], Some((5.0, 4.0)));
        assert_eq!(opening_range(&bars[1..2], -3_600, open - 3_600, 57_600 - 3_600, 900), [Some((10.0, 8.0))]);
    }

    #[test]
    fn opening_range_skips_premarket_and_after_hours() {
        let bar = |t: i64, h: f64, l: f64| Candle { t, o: l, h, l, c: h, v: 1.0 };
        let (open, close) = (34_200, 57_600);
        let bars = [
            bar(14_400, 99.0, 1.0),
            bar(open - 300, 98.0, 2.0),
            bar(open, 10.0, 8.0),
            bar(open + 900, 11.0, 9.0),
            bar(close - 300, 12.0, 9.5),
            bar(close, 50.0, 40.0),
            bar(72_000, 60.0, 55.0),
            bar(86_400 + 3_600, 70.0, 65.0),
        ];
        assert_eq!(opening_range(&bars, 0, open, close, 900), [None, None, Some((10.0, 8.0)), Some((10.0, 8.0)), Some((10.0, 8.0)), None, None, None]);
    }

    #[test]
    fn key_levels_track_prior_day_and_premarket() {
        let bar = |t: i64, h: f64, l: f64| Candle { t, o: l, h, l, c: h, v: 1.0 };
        let (open, close, day) = (34_200, 57_600, 86_400);
        let bars = [
            bar(open - 600, 9.0, 8.0),
            bar(open, 12.0, 10.0),
            bar(close - 300, 15.0, 11.0),
            bar(close, 99.0, 1.0),
            bar(day + open - 600, 14.0, 13.0),
            bar(day + open - 300, 16.0, 12.5),
            bar(day + open, 20.0, 5.0),
            bar(3 * day + open, 7.0, 6.0),
        ];
        let got = key_levels(&bars, 0, 0, open, close);
        assert_eq!(got[0], (None, Some((9.0, 8.0))));
        assert_eq!(got[3], (None, Some((9.0, 8.0))));
        assert_eq!(got[4], (Some((15.0, 10.0)), Some((14.0, 13.0))));
        assert_eq!(got[6], (Some((15.0, 10.0)), Some((16.0, 12.5))));
        assert_eq!(got[7], (Some((20.0, 5.0)), None));
        let overnight = [bar(day + 3_600, 50.0, 0.5), bar(day + open - 600, 14.0, 13.0), bar(day + 72_000, 60.0, 0.1)];
        assert_eq!(key_levels(&overnight, 0, 14_400, open, close), [(None, None), (None, Some((14.0, 13.0))), (None, Some((14.0, 13.0)))]);
    }

    #[test]
    fn rvol_compares_with_the_bars_before() {
        let bars: Vec<Candle> = [10.0, 30.0, 40.0, 0.0, 0.0, 5.0].iter().map(|&v| Candle { t: 0, o: 1.0, h: 1.0, l: 1.0, c: 1.0, v }).collect();
        assert_eq!(rvol(&bars, 2), [None, Some(3.0), Some(2.0), Some(0.0), Some(0.0), None]);
    }

    #[test]
    fn adx_is_high_in_a_trend_and_zero_when_flat() {
        let bar = |p: f64| Candle { t: 0, o: p, h: p + 1.0, l: p - 1.0, c: p, v: 1.0 };
        let up: Vec<Candle> = (0..60).map(|i| bar(100.0 + i as f64)).collect();
        let flat: Vec<Candle> = (0..60).map(|_| bar(100.0)).collect();
        assert!(adx(&up, 14)[59] > 90.0);
        assert_eq!(adx(&flat, 14)[59], 0.0);
        assert!(adx(&[], 14).is_empty());
    }

    #[test]
    fn vwap_sd_measures_spread_around_vwap() {
        let bar = |t: i64, p: f64, v: f64| Candle { t, o: p, h: p, l: p, c: p, v };
        let got = vwap_sd(&[bar(0, 10.0, 1.0), bar(1, 20.0, 1.0), bar(100, 7.0, 0.0), bar(101, 7.0, 2.0)], |t| t / 100);
        assert_eq!(got, [Some((10.0, 0.0)), Some((15.0, 5.0)), None, Some((7.0, 0.0))]);
    }

    #[test]
    fn vwap_resets_each_session() {
        let k = |t, c, v| Candle { t, o: c, h: c, l: c, c, v };
        let bars = [k(1, 10.0, 1.0), k(2, 20.0, 3.0), k(100, 30.0, 0.0), k(101, 40.0, 2.0)];
        let got = vwap(&bars, |t| t / 100);
        assert_eq!(got, vec![Some(10.0), Some(17.5), None, Some(40.0)]);
        assert_eq!(vwap(&bars, |_| 0)[3], Some((10.0 + 60.0 + 80.0) / 6.0));
    }

    #[test]
    fn ema_is_seeded_with_sma() {
        let src = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0];
        let e = ema(&src, 3);
        assert_eq!(e[2], 2.0);
        // alpha = 0.5
        assert_eq!(e[3], 0.5 * 4.0 + 0.5 * 2.0);
        assert_eq!(e[4], 0.5 * 5.0 + 0.5 * e[3]);
    }

    #[test]
    fn rma_is_wilder_smoothing() {
        let src = [2.0, 4.0, 6.0, 8.0];
        let r = rma(&src, 2);
        assert_eq!(r[1], 3.0);
        assert_eq!(r[2], 0.5 * 6.0 + 0.5 * 3.0);
    }

    /// Wilder RSI-14 reference data (the widely published StockCharts example).
    #[test]
    fn rsi_matches_reference() {
        let closes = [
            44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931,
            46.0328, 45.6140, 46.2820, 46.2820, 46.0028, 46.0328, 46.4116, 46.2222, 45.6439, 46.2122,
        ];
        let r = rsi(&closes, 14);
        assert_eq!(r[0], None);
        let expect = [70.53, 66.32, 66.55, 69.41, 66.36, 57.97, 62.93];
        for (k, want) in expect.iter().enumerate() {
            let got = r[14 + k].unwrap();
            assert!(close_enough(got, *want, 0.01), "rsi[{}] = {got}, want {want}", 14 + k);
        }
    }

    #[test]
    fn rsi_extremes() {
        let up: Vec<f64> = (0..20).map(|i| i as f64).collect();
        assert_eq!(rsi(&up, 14).last().unwrap().unwrap(), 100.0);
        let down: Vec<f64> = (0..20).rev().map(|i| i as f64).collect();
        assert_eq!(rsi(&down, 14).last().unwrap().unwrap(), 0.0);
        assert_eq!(rsi(&[5.0; 5], 14).last().unwrap().unwrap(), 50.0);
    }

    #[test]
    fn true_range_uses_previous_close() {
        let c = [candle(10.0, 11.0, 9.0, 10.0), candle(13.0, 14.0, 12.5, 13.0)];
        assert_eq!(true_range(&c), vec![2.0, 4.0]);
        let a = atr(&c, 14);
        assert_eq!(a[1], 3.0);
    }

    #[test]
    fn stdev_of_returns() {
        assert_eq!(stdev_returns(&[1.0, 2.0], 20), None);
        let s = stdev_returns(&[100.0, 101.0, 100.0, 101.0, 100.0], 20).unwrap();
        assert!(s > 0.009 && s < 0.012, "{s}");
        assert!(stdev_returns(&[5.0; 10], 20).unwrap().abs() < 1e-12);
    }

    #[test]
    fn pivots_need_k_bars_each_side() {
        let highs = [1.0, 2.0, 5.0, 2.0, 1.0, 3.0, 1.0];
        let c: Vec<Candle> = highs.iter().map(|&h| candle(h - 0.5, h, h - 1.0, h - 0.5)).collect();
        assert_eq!(pivot_highs(&c, 2), vec![2]);
        assert_eq!(pivot_highs(&c, 1), vec![2, 5]);
        assert!(pivot_highs(&c[..4], 2).is_empty());
        assert_eq!(pivot_lows(&c, 1), vec![4]);
    }
}
