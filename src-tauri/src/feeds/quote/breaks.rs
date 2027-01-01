use crate::feeds::alpaca::zone_offset;
use crate::market::events::{days_from_civil, ymd};

const DAY: i64 = 86_400;

fn weekday(day: i64) -> i64 {
    (day + 4).rem_euclid(7)
}

fn date(day: i64) -> (i64, i64, i64) {
    let text = ymd(day * DAY);
    let mut parts = text.split('-').map(|p| p.parse().unwrap_or(0));
    (parts.next().unwrap_or(0), parts.next().unwrap_or(0), parts.next().unwrap_or(0))
}

fn easter(y: i64) -> i64 {
    let (a, b, c) = (y % 19, y / 100, y % 100);
    let h = (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
    let l = (32 + 2 * (b % 4) + 2 * (c / 4) - h - (c % 4)) % 7;
    let m = (a + 11 * h + 22 * l) / 451;
    let n = h + l - 7 * m + 114;
    days_from_civil(y, n / 31, n % 31 + 1)
}

fn holiday(day: i64) -> bool {
    let ((y, m, d), w) = (date(day), weekday(day));
    let observed = |m, d| {
        let at = days_from_civil(y, m, d);
        day == at + match weekday(at) { 6 => -1, 0 => 1, _ => 0 }
    };
    match m {
        1 => observed(1, 1) || (w == 1 && (15..=21).contains(&d)),
        2 => w == 1 && (15..=21).contains(&d),
        3 | 4 => day == easter(y) - 2,
        5 => w == 1 && d >= 25,
        6 => y >= 2022 && observed(6, 19),
        7 => observed(7, 4),
        9 => w == 1 && d <= 7,
        11 => w == 4 && (22..=28).contains(&d),
        12 => observed(12, 25),
        _ => false,
    }
}

fn early_close(day: i64) -> bool {
    let ((_, m, d), w) = (date(day), weekday(day));
    (m == 11 && w == 5 && (23..=29).contains(&d)) || (matches!((m, d), (7, 3) | (12, 24)) && (1..=4).contains(&w))
}

pub fn on_break(symbol: &str, t: i64) -> bool {
    let symbol = symbol.to_ascii_uppercase();
    let reopen = if symbol.ends_with("=F") { 18 } else if symbol.ends_with("=X") { 17 } else { return false };
    let local = t + zone_offset("America/New_York", t).unwrap_or(-18_000);
    let (day, hour) = (local.div_euclid(DAY), local.rem_euclid(DAY) / 3600);
    let trade_day = if hour >= reopen { day + 1 } else { day };
    let (_, m, d) = date(trade_day);
    matches!(weekday(trade_day), 0 | 6)
        || (17..reopen).contains(&hour)
        || (holiday(trade_day) && (matches!(m, 3 | 4 | 12) || (m == 1 && d < 4)))
        || ((13..reopen).contains(&hour) && (holiday(day) || early_close(day)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn utc(y: i64, m: i64, d: i64, hour: i64) -> i64 {
        days_from_civil(y, m, d) * DAY + hour * 3600
    }

    #[test]
    fn futures_and_forex_breaks_match_the_window() {
        assert!(!on_break("ES=F", utc(2026, 12, 14, 15)));
        assert!(on_break("ES=F", utc(2026, 12, 14, 22)));
        assert!(!on_break("ES=F", utc(2026, 12, 14, 23)));
        assert!(!on_break("EURUSD=X", utc(2026, 12, 14, 22)));
        assert!(on_break("eurusd=x", utc(2026, 12, 12, 15)));
        assert!(on_break("ES=F", utc(2026, 12, 11, 23)) && !on_break("ES=F", utc(2026, 12, 13, 23)));
        assert!(on_break("ES=F", utc(2026, 12, 25, 15)));
        assert!(!on_break("ES=F", utc(2026, 11, 26, 15)) && on_break("ES=F", utc(2026, 11, 26, 19)));
        assert!(!on_break("AAPL", utc(2026, 12, 12, 15)));
    }

    #[test]
    fn market_holidays() {
        for (y, m, d) in [(2026, 1, 1), (2026, 1, 19), (2026, 2, 16), (2026, 4, 3), (2026, 5, 25), (2026, 6, 19), (2026, 7, 3), (2026, 9, 7), (2026, 11, 26), (2026, 12, 25), (2025, 4, 18), (2023, 1, 2)] {
            assert!(holiday(days_from_civil(y, m, d)), "{y}-{m}-{d}");
        }
        for (y, m, d) in [(2026, 1, 2), (2021, 12, 31), (2026, 4, 6), (2026, 10, 12), (2021, 6, 18)] {
            assert!(!holiday(days_from_civil(y, m, d)), "{y}-{m}-{d}");
        }
        assert!(early_close(days_from_civil(2026, 12, 24)) && early_close(days_from_civil(2026, 11, 27)) && !early_close(days_from_civil(2026, 7, 3)));
    }
}
