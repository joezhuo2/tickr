pub const RANGES: [&str; 8] = ["1d", "5d", "1mo", "6mo", "ytd", "1y", "5y", "max"];

/// Candle interval for a range, and whether pre/post candles are included.
pub fn interval_for(range: &str) -> Option<(&'static str, bool)> {
    Some(match range {
        "1d" => ("5m", true),
        "5d" => ("15m", false),
        "1mo" => ("60m", false),
        "6mo" | "ytd" | "1y" => ("1d", false),
        "5y" => ("1wk", false),
        "max" => ("1mo", false),
        _ => return None,
    })
}

pub fn intervals_for(range: &str) -> &'static [&'static str] {
    match range {
        "1d" | "5d" => &["1m", "5m", "15m", "30m", "60m"],
        "1mo" => &["5m", "15m", "30m", "60m", "1d"],
        "6mo" | "ytd" | "1y" => &["60m", "1d", "1wk"],
        "5y" | "max" => &["1d", "1wk", "1mo"],
        _ => &[],
    }
}

pub fn resolve_interval(range: &str, interval: &str, extended: bool) -> Option<(&'static str, bool)> {
    let (default, default_prepost) = interval_for(range)?;
    Some(match intervals_for(range).iter().find(|&&i| i == interval) {
        Some(&i) => (i, extended && range == "1d" && i.ends_with('m')),
        None => (default, extended && default_prepost),
    })
}

pub fn base_interval<'a>(range: &str, interval: &'a str) -> &'a str {
    let natives = intervals_for(range);
    if natives.contains(&interval) || !interval_supported(range, interval) {
        return interval;
    }
    custom_bases(interval).iter().find(|b| natives.contains(b)).copied().unwrap_or(interval)
}

pub(super) fn custom_bases(interval: &str) -> &'static [&'static str] {
    let (digits, unit) = interval.split_at(interval.find(|c: char| !c.is_ascii_digit()).unwrap_or(interval.len()));
    let n: u32 = match digits.parse() {
        Ok(n) if !digits.starts_with('0') => n,
        _ => return &[],
    };
    match unit {
        "m" if n <= 1440 && n.is_multiple_of(60) => &["30m", "60m"],
        "m" if n <= 1440 && n.is_multiple_of(30) => &["30m", "15m", "5m", "1m"],
        "m" if n <= 1440 && n.is_multiple_of(15) => &["15m", "5m", "1m"],
        "m" if n <= 1440 && n.is_multiple_of(5) => &["5m", "1m"],
        "m" if n <= 1440 => &["1m"],
        "h" if n <= 24 => &["30m", "60m"],
        "d" if n <= 30 => &["1d"],
        "wk" if n <= 8 => &["1wk"],
        "mo" if n <= 12 => &["1mo"],
        _ => &[],
    }
}

const TICK_INTERVALS: [&str; 4] = ["10t", "100t", "500t", "1000t"];

fn trade_interval(interval: &str) -> bool {
    let seconds = interval.strip_suffix('s').filter(|n| !n.starts_with('0') && n.bytes().all(|b| b.is_ascii_digit())).and_then(|n| n.parse::<u32>().ok());
    TICK_INTERVALS.contains(&interval) || seconds.is_some_and(|n| (1..60).contains(&n))
}

pub fn interval_supported(range: &str, interval: &str) -> bool {
    if trade_interval(interval) {
        return matches!(range, "1d" | "5d");
    }
    let natives = intervals_for(range);
    if natives.contains(&interval) {
        return true;
    }
    let year_counted = interval.ends_with('d') && !matches!(range, "ytd" | "1y" | "5y" | "max");
    !year_counted && custom_bases(interval).iter().any(|b| natives.contains(b))
}
