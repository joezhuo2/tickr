use super::*;
use crate::feeds::quote::{parse_chart, Meta};

const DAY: &[u8] = include_bytes!("../../../fixtures/chart-1d-post.json");
const MONTH: &[u8] = include_bytes!("../../../fixtures/chart-1mo.json");

#[test]
fn session_levels_follow_clock_changes_and_early_closes() {
    let at = |s: &str| crate::bars::barimport::parse_time(s).unwrap();
    let bar = |s: &str, h: f64| Candle { t: at(s), o: 10.0, h, l: 9.0, c: 10.0, v: 1.0 };
    let mut ch = chart([].into_iter());
    ch.interval = "60m".into();
    (ch.meta.gmtoffset, ch.meta.timezone) = (-18_000, "America/New_York".into());
    let period = |a: &str, b: &str| crate::feeds::quote::Period { start: at(a), end: at(b) };
    ch.meta.periods = Some(crate::feeds::quote::Periods {
        pre: period("2026-12-24 04:00:00-05:00", "2026-12-24 09:30:00-05:00"),
        regular: period("2026-12-24 09:30:00-05:00", "2026-12-24 13:00:00-05:00"),
        post: period("2026-12-24 13:00:00-05:00", "2026-12-24 20:00:00-05:00"),
    });
    ch.candles = vec![
        bar("2026-10-30 09:30:00-04:00", 11.0), bar("2026-10-30 10:30:00-04:00", 12.0),
        bar("2026-12-23 09:30:00-05:00", 13.0), bar("2026-12-23 15:30:00-05:00", 20.0),
        bar("2026-12-24 09:30:00-05:00", 14.0), bar("2026-12-24 14:00:00-05:00", 30.0),
        bar("2026-12-28 09:30:00-05:00", 15.0),
    ];
    let a = analyze(&ch).unwrap();
    assert_eq!(a.series.opening_range[0].values[1], Some(11.0));
    assert_eq!(a.series.levels[0].values[4], Some(20.0));
    assert_eq!(a.series.levels[0].values[6], Some(14.0));
}

#[test]
fn futures_vwap_resets_at_the_new_york_evening_open() {
    let bar = |s: &str, p: f64| Candle { t: crate::bars::barimport::parse_time(s).unwrap(), o: p, h: p, l: p, c: p, v: 1.0 };
    let mut ch = chart([].into_iter());
    ch.interval = "60m".into();
    (ch.meta.gmtoffset, ch.meta.timezone) = (-18_000, "America/New_York".into());
    ch.candles = vec![
        bar("2026-03-06 16:00:00-05:00", 10.0), bar("2026-03-08 18:00:00-04:00", 20.0),
        bar("2026-03-09 01:00:00-04:00", 30.0), bar("2026-03-09 18:00:00-04:00", 40.0),
        bar("2026-10-30 16:00:00-04:00", 50.0), bar("2026-11-01 18:00:00-05:00", 60.0),
        bar("2026-11-02 00:00:00-05:00", 70.0),
    ];
    let vwap = |ch: &Chart| analyze(ch).unwrap().series.vwap.values.into_iter().map(Option::unwrap).collect::<Vec<_>>();
    assert_eq!(vwap(&ch), [10.0, 20.0, 30.0, 35.0, 50.0, 60.0, 70.0]);
    ch.meta.symbol = "ES=F".into();
    assert_eq!(vwap(&ch), [10.0, 20.0, 25.0, 40.0, 50.0, 60.0, 65.0]);
}

fn chart(closes: impl Iterator<Item = f64>) -> Chart {
    let mut prev: Option<f64> = None;
    let candles = closes
        .enumerate()
        .map(|(i, c)| {
            let o = prev.unwrap_or(c);
            prev = Some(c);
            Candle { t: i as i64 * 86_400, o, h: o.max(c) + 0.5, l: o.min(c) - 0.5, c, v: 1000.0 }
        })
        .collect();
    Chart {
        source: "yahoo".into(),
        meta: Meta {
            symbol: "TEST".into(),
            name: String::new(),
            exchange: String::new(),
            currency: "USD".into(),
            price: 0.0,
            prev_close: None,
            day_high: None,
            day_low: None,
            high_52w: None,
            low_52w: None,
            volume: None,
            market_time: 0,
            gmtoffset: 0,
            timezone: String::new(),
            periods: None,
        },
        range: "1y".into(),
        interval: "1d".into(),
        extended: false,
        candles,
        dividends: Vec::new(),
        splits: Vec::new(),
        last_bar_time: None,
        delay_secs: None,
        overnight: false,
        overnight_note: None,
    }
}

fn wave(i: usize) -> f64 {
    2.0 * (i as f64 * 0.7).sin()
}

#[test]
fn display_config_does_not_change_scoring() {
    let c = chart((0..250).map(|i| 100.0 + 0.5 * i as f64 + wave(i)));
    let original = analyze(&c).unwrap();
    let mut config = crate::settings::IndicatorConfig::default();
    config.sma[0].length = 3;
    config.ema.clear();
    config.rsi.length = 2;
    config.bollinger.length = 7;
    config.bollinger.k = 4.0;
    config.macd.fast = 3;
    config.macd.visible = true;
    let changed = analyze_with_config(&c, &config).unwrap();
    assert_ne!(original.series, changed.series);
    assert_eq!(original, Analysis { series: original.series.clone(), ..changed });
}

#[test]
fn default_display_series_match_fixed_indicators() {
    let c = chart((0..250).map(|i| 100.0 + wave(i)));
    let a = analyze(&c).unwrap();
    let closes: Vec<_> = c.candles.iter().map(|c| c.c).collect();
    for (line, fixed) in a.series.mas.iter().zip(mas(&closes)) {
        assert_eq!(line.label, fixed.label);
        assert_eq!(line.values, fixed.values.into_iter().map(Some).collect::<Vec<_>>());
        assert_eq!(line.full_from, fixed.period - 1);
        assert!(line.color.is_empty() && line.visible);
    }
    assert_eq!(a.series.rsi.values, indicators::rsi(&closes, RSI_LEN));
    let (mid, up, lo) = indicators::bollinger(&closes, BB_LEN, BB_K);
    for (line, values) in a.series.bollinger.iter().zip([up, mid, lo]) {
        assert_eq!(line.values, values.into_iter().map(Some).collect::<Vec<_>>());
    }
    assert_eq!(a.series.vwap.values, indicators::vwap(&c.candles, |_| 0));
}

#[test]
fn uptrend_is_bullish_with_ordered_targets() {
    let a = analyze(&chart((0..250).map(|i| 100.0 + 0.5 * i as f64 + wave(i)))).unwrap();
    assert!(!a.limited);
    assert!(a.score >= 15, "score {}", a.score);
    assert!(matches!(a.bias, Bias::Bullish | Bias::StrongBullish));
    let t = &a.targets;
    assert!(t.upside.price > a.close && t.downside.price < a.close);
    assert!(t.invalidation.as_ref().unwrap().price < a.close);
    assert_eq!(a.series.t.len(), 250);
    assert!(a.series.mas.iter().all(|l| l.values.len() == 250));
}

#[test]
fn downtrend_is_bearish() {
    let a = analyze(&chart((0..250).map(|i| 300.0 - 0.5 * i as f64 + wave(i)))).unwrap();
    assert!(a.score <= -15, "score {}", a.score);
    assert!(a.targets.invalidation.as_ref().unwrap().price > a.close);
}

#[test]
fn is_deterministic() {
    let c = chart((0..120).map(|i| 50.0 + wave(i) + 0.1 * i as f64));
    assert_eq!(analyze(&c).unwrap(), analyze(&c).unwrap());
}

#[test]
fn reveal_until_ignores_later_bars() {
    let mut full = chart((0..250).map(|i| 100.0 + 0.3 * i as f64 + wave(i)));
    full.dividends = vec![crate::feeds::quote::Dividend { t: 10 * 86_400, amount: 0.5 }, crate::feeds::quote::Dividend { t: 200 * 86_400, amount: 0.5 }];
    full.splits = vec![crate::feeds::quote::Split { t: 220 * 86_400, ratio: "2:1".into() }];
    let until = 150 * 86_400;
    let cut = reveal_until(&full, until);
    assert_eq!(cut.candles, full.candles[..=150].to_vec());
    assert_eq!(cut.dividends.len(), 1);
    assert!(cut.splits.is_empty());
    assert_eq!(cut.last_bar_time, Some(until));

    let mut altered = full.clone();
    for k in &mut altered.candles[151..] {
        k.c *= 3.0;
        k.h *= 3.0;
        k.v *= 10.0;
    }
    let a = analyze(&cut).unwrap();
    assert_eq!(a, analyze(&reveal_until(&altered, until)).unwrap());
    assert_eq!(a.as_of, until);
    assert_eq!(a.bars, 151);
    assert!(a.series.t.iter().all(|&t| t <= until));
    assert!(a.patterns.iter().all(|p| p.t <= until));
    assert_ne!(a, analyze(&full).unwrap());
}

#[test]
fn reveal_until_between_bars_keeps_earlier_ones() {
    let full = chart((0..40).map(|i| 50.0 + wave(i)));
    assert_eq!(reveal_until(&full, 20 * 86_400 + 3600).candles.len(), 21);
    assert!(reveal_until(&full, -1).candles.is_empty());
}

#[test]
fn bollinger_and_vwap_series() {
    let mut c = chart((0..120).map(|i| 50.0 + wave(i)));
    let a = analyze(&c).unwrap();
    let [up, mid, lo] = [0, 1, 2].map(|k| &a.series.bollinger[k]);
    assert!(up.values.iter().zip(&lo.values).all(|(u, l)| u >= l));
    assert_eq!((mid.values.len(), mid.full_from), (120, BB_LEN - 1));
    assert_eq!(a.series.vwap.label, "VWAP (anchored)");
    assert!(a.series.vwap.values.iter().all(Option::is_some));
    let r = |k| a.readings.iter().find(|r| r.key == k).unwrap().value;
    assert_eq!(r("bb_upper"), up.values[119]);
    assert_eq!(r("vwap"), a.series.vwap.values[119]);
    assert_eq!(a.series.opening_range.len(), 5);
    assert!(a.series.opening_range.iter().all(|l| l.values.iter().all(Option::is_none)));
    c.interval = "5m".into();
    let a = analyze(&c).unwrap();
    assert_eq!(a.series.vwap.label, "VWAP");
    let [hi, lo, mid, up, down] = [0, 1, 2, 3, 4].map(|k| a.series.opening_range[k].values[119].unwrap());
    assert_eq!((hi, lo, mid), (c.candles[119].h, c.candles[119].l, (hi + lo) / 2.0));
    assert_eq!((up, down), (hi + (hi - lo), lo - (hi - lo)));
    let prior = |a: &Analysis, k: usize| a.series.levels[k].values[119];
    assert_eq!([prior(&a, 0), prior(&a, 1)], [Some(c.candles[118].h), Some(c.candles[118].l)]);
    assert_eq!((single_day(&c), a.series.levels.len()), (None, 4));
    assert!(a.series.vwap_bands.iter().all(|l| !l.visible && l.values == a.series.vwap.values));
    assert!(a.readings.iter().any(|r| r.key == "adx" && r.value.is_some()));
    assert_eq!((a.series.volume_ma.values[119], a.readings.iter().find(|r| r.key == "rvol").unwrap().value), (Some(1000.0), Some(1.0)));
    c.candles.iter_mut().enumerate().for_each(|(i, k)| k.t = 5 * 86_400 + i as i64 * 60);
    let mut a = analyze(&c).unwrap();
    assert_eq!((single_day(&c), prior(&a, 0)), (Some(5), None));
    let mut daily = c.clone();
    daily.candles.iter_mut().enumerate().for_each(|(i, k)| k.t = i as i64 * 86_400);
    fill_prior_day(&mut a, &daily, 5);
    assert_eq!([prior(&a, 0), prior(&a, 1)], [Some(daily.candles[4].h), Some(daily.candles[4].l)]);
    assert_eq!(a.series.levels[2].values[119], None);
}

#[test]
fn too_few_candles() {
    assert!(analyze(&chart([1.0, 2.0].into_iter())).is_err());
    assert!(analyze(&chart([1.0, 2.0, 3.0].into_iter())).is_ok());
}

#[test]
fn short_history_is_flagged_and_less_confident() {
    let closes = |n: usize| (0..n).map(|i| 100.0 + 0.5 * i as f64 + wave(i));
    let short = analyze(&chart(closes(40))).unwrap();
    assert!(short.limited);
    assert!(short.readings.iter().find(|r| r.key == "sma200").unwrap().limited);
    assert!(!short.readings.iter().find(|r| r.key == "rsi").unwrap().limited);
    assert!(short.signals.iter().any(|s| s.limited));
    let long = analyze(&chart(closes(250))).unwrap();
    assert!(short.confidence < long.confidence, "{} vs {}", short.confidence, long.confidence);
}

#[test]
fn flat_chart_does_not_blow_up() {
    let a = analyze(&chart(std::iter::repeat_n(10.0, 30))).unwrap();
    assert!(a.score.abs() < 15);
    assert_eq!(a.bias, Bias::Neutral);
    assert!(a.targets.invalidation.is_none());
    assert!(a.targets.upside.price.is_finite());
}

#[test]
fn crosses_skip_identical_warmup() {
    // Equal during warm-up, then apart: not a cross.
    let fast = [1.0, 1.0, 2.0, 3.0];
    let slow = [1.0, 1.0, 1.5, 2.0];
    assert_eq!(cross(&fast, &slow), (1, None));
    let fast = [3.0, 2.0, 1.0, 3.0];
    let slow = [2.0, 2.0, 2.0, 2.0];
    assert_eq!(cross(&fast, &slow), (1, Some(3)));
}

#[test]
fn a_wild_cheap_stock_has_no_negative_target() {
    let mut c = chart((0..60).map(|i| if i % 2 == 0 { 1.0 } else { 2.0 }));
    for k in &mut c.candles {
        (k.h, k.l) = (3.0, 0.5);
    }
    let t = analyze(&c).unwrap().targets;
    assert!(t.downside.raw < 0.0);
    assert_eq!(t.downside.price, 0.0);
    c.candles[0].l = -0.5;
    assert!(analyze(&c).unwrap().targets.downside.price < 0.0);
}

#[test]
fn prior_day_levels_ignore_overnight_bars_of_the_day_before() {
    let mut c = chart([1.0; 30].into_iter());
    (c.interval, c.extended, c.overnight, c.meta.timezone, c.meta.gmtoffset) = ("5m".into(), true, true, "America/New_York".into(), -18_000);
    let evening = crate::feeds::alpaca::parse_time("2026-01-06T02:00:00Z").unwrap();
    for (i, k) in c.candles.iter_mut().enumerate() {
        k.t = if i < 10 { evening + i as i64 * 300 } else { evening + 13 * 3600 + i as i64 * 300 };
    }
    let day = (evening + 13 * 3600 - 18_000).div_euclid(86_400);
    assert_eq!(single_day(&c), Some(day));
    c.overnight = false;
    assert_eq!(single_day(&c), None);
}

#[test]
fn london_sessions_follow_each_days_own_clock() {
    let at = |s: &str| crate::feeds::alpaca::parse_time(s).unwrap();
    let mut c = chart([1.0; 8].into_iter());
    (c.interval, c.meta.timezone, c.meta.gmtoffset) = ("60m".into(), "Europe/London".into(), 3600);
    let (open, close) = (at("2026-03-30T07:00:00Z"), at("2026-03-30T15:30:00Z"));
    let period = |start, end| crate::feeds::quote::Period { start, end };
    c.meta.periods = Some(crate::feeds::quote::Periods { pre: period(open, open), regular: period(open, close), post: period(close, close) });
    let friday = at("2026-03-27T08:00:00Z");
    for (i, k) in c.candles.iter_mut().enumerate() {
        let high = if i == 0 { 9.0 } else { 2.0 };
        *k = crate::feeds::quote::Candle { t: friday + i as i64 * 3600, o: 1.0, h: high, l: 1.0, c: 1.5, v: 1.0 };
    }
    c.candles.extend((0..30).map(|i| crate::feeds::quote::Candle { t: open + i * 3600, o: 1.0, h: 3.0, l: 1.0, c: 1.5, v: 1.0 }));
    let a = analyze(&c).unwrap();
    let or_high = a.series.opening_range.iter().find(|l| l.key == "or_high").unwrap();
    assert_eq!(or_high.values[3], Some(9.0));
}

#[test]
fn targets_snap_to_nearby_fib_levels() {
    let s = fib::Swing {
        from: fib::Point { i: 0, t: 0, price: 100.0 },
        to: fib::Point { i: 1, t: 1, price: 200.0 },
        up: true,
        confirmed: true,
        levels: fib::levels(100.0, 200.0),
    };
    let t = snap(160.0, true, 150.0, 4.0, Some(&s));
    assert_eq!(t.fib.as_deref(), Some("38.2% retracement"));
    assert!((t.price - 161.8).abs() < 1e-9);
    // Nothing within 0.5 ATR: stays raw.
    let t = snap(170.0, true, 150.0, 4.0, Some(&s));
    assert_eq!((t.price, t.fib), (170.0, None));
    // Never snaps to the wrong side of the close.
    let t = snap(149.0, false, 150.0, 4.0, Some(&s));
    assert!(t.price < 150.0);
}

#[test]
fn analyzes_fixtures() {
    let m = analyze(&parse_chart(MONTH, "1mo", "1d").unwrap()).unwrap();
    assert!(m.limited);
    assert_eq!(m.bars, m.series.t.len());
    assert!((-100..=100).contains(&m.score));
    assert!(m.confidence <= 100);
    let d = analyze(&parse_chart(DAY, "1d", "5m").unwrap()).unwrap();
    assert_eq!(d.symbol, "AAPL");
    assert!(d.targets.upside.price > d.close);
    assert!(d.series.rsi.values[0].is_none());
    assert!(d.series.rsi.values[1..].iter().all(|v| v.is_some_and(|x| (0.0..=100.0).contains(&x))));
}
