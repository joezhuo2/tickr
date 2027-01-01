use std::borrow::Cow;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;
use serde::{Deserialize, Serialize};
use crate::feeds::alpaca::{new_york_offset, regular_bar, regular_hour};
use crate::bars::barcache;
use crate::feeds::quote::{Candle, Meta, SearchHit};
use crate::state::lock;

pub const INTERVALS: [(&str, i64); 3] = [("1m", 60), ("5m", 300), ("15m", 900)];
pub const CHART_INTERVALS: [(&str, i64); 5] = [("1m", 60), ("5m", 300), ("15m", 900), ("30m", 1800), ("60m", 3600)];
pub const MAX_ROWS: usize = 3_000_000;
pub const WINDOW: usize = 2_000;
pub const CHART_CAP: usize = 5_000;
pub const RANGE_CAP: usize = 1_000_000;
pub const CSV_PREFIX: &str = "CSV:";
const PREFIX: &str = "import";
const INDEX: &str = "index.json";
const DAY: i64 = 86_400;
static INDEX_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Stats {
    pub bars: usize,
    pub first: i64,
    pub last: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Series {
    pub symbol: String,
    pub interval: String,
    #[serde(flatten)]
    pub stats: Option<Stats>,
}

type Held = (String, SystemTime, Arc<Vec<Candle>>);

#[derive(Default)]
pub struct Memo(Mutex<Option<Held>>);

impl Memo {
    pub fn get(&self, dir: &Path, key: &str) -> Arc<Vec<Candle>> {
        let Ok(modified) = std::fs::metadata(barcache::path(dir, key)).and_then(|m| m.modified()) else { return Arc::default() };
        let mut memo = lock(&self.0);
        if let Some((k, t, bars)) = memo.as_ref() {
            if k == key && *t == modified { return bars.clone(); }
        }
        let bars = Arc::new(barcache::load(dir, key));
        *memo = Some((key.into(), modified, bars.clone()));
        bars
    }
    pub fn clear(&self) {
        *lock(&self.0) = None;
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Imported {
    pub symbol: String,
    pub interval: String,
    pub bars: usize,
    pub first: i64,
    pub last: i64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Parsed {
    pub symbol: Option<String>,
    pub interval: &'static str,
    pub candles: Vec<Candle>,
}

pub fn dir(settings_path: &Path) -> PathBuf {
    settings_path.with_file_name("imports")
}

pub fn secs(interval: &str) -> Option<i64> {
    INTERVALS.iter().find(|(i, _)| *i == interval).map(|(_, s)| *s)
}

pub fn chart_secs(interval: &str) -> Option<i64> {
    CHART_INTERVALS.iter().find(|(i, _)| *i == interval).map(|(_, s)| *s)
}

pub fn fetch_span(interval: &str) -> i64 {
    if interval == "1m" { 7 * DAY } else { 59 * DAY }
}

pub fn fetch_from(imported: &[Candle], interval: &str, secs: i64, start: i64, end: i64) -> i64 {
    let from = start.max(end - fetch_span(interval));
    match (imported.first(), imported.last()) {
        (Some(first), Some(last)) if first.t <= from + 4 * DAY => from.max(last.t + secs),
        _ => from,
    }
}

fn key(symbol: &str, interval: &str) -> String {
    barcache::key(PREFIX, symbol, interval, false)
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

// shortcut: a timestamp without an offset is read as UTC (Alpaca's export default); add a time zone option if local-time CSVs show up.
pub fn parse_time(s: &str) -> Option<i64> {
    if let Ok(n) = s.parse::<i64>() {
        return Some(if n > 100_000_000_000 { n / 1000 } else { n });
    }
    let b = s.as_bytes();
    if b.len() < 19 || b[4] != b'-' || b[7] != b'-' || !matches!(b[10], b' ' | b'T') || b[13] != b':' || b[16] != b':' {
        return None;
    }
    let num = |r: std::ops::Range<usize>| s.get(r).filter(|x| x.bytes().all(|c| c.is_ascii_digit()))?.parse::<i64>().ok();
    let (y, mo, d, h, mi, se) = (num(0..4)?, num(5..7)?, num(8..10)?, num(11..13)?, num(14..16)?, num(17..19)?);
    if !(1..=12).contains(&mo) || !(1..=31).contains(&d) || h > 23 || mi > 59 || se > 60 {
        return None;
    }
    let mut rest = &s[19..];
    if let Some(r) = rest.strip_prefix('.') {
        rest = r.trim_start_matches(|c: char| c.is_ascii_digit());
    }
    let offset = match rest {
        "" | "Z" | "z" => 0,
        _ => {
            let sign = match rest.as_bytes()[0] { b'+' => 1, b'-' => -1, _ => return None };
            let digits: String = rest[1..].chars().filter(|c| *c != ':').collect();
            if digits.len() != 4 || !digits.bytes().all(|c| c.is_ascii_digit()) {
                return None;
            }
            sign * (digits[..2].parse::<i64>().ok()? * 3600 + digits[2..].parse::<i64>().ok()? * 60)
        }
    };
    Some(days_from_civil(y, mo, d) * DAY + h * 3600 + mi * 60 + se - offset)
}

pub fn detect(candles: &[Candle]) -> Option<&'static str> {
    let mut counts = [0usize; INTERVALS.len()];
    for w in candles.windows(2) {
        if let Some(k) = INTERVALS.iter().position(|(_, s)| w[1].t - w[0].t == *s) {
            counts[k] += 1;
        }
    }
    let (k, n) = counts.iter().enumerate().max_by_key(|(_, n)| **n)?;
    (*n > 0).then_some(INTERVALS[k].0)
}

fn fields(line: &str, sep: char) -> Vec<Cow<'_, str>> {
    if !line.contains('"') {
        return line.split(sep).map(|x| x.trim().into()).collect();
    }
    let (mut out, mut field, mut quoted) = (Vec::new(), String::new(), false);
    for c in line.chars() {
        if c == '"' {
            quoted = !quoted;
        } else if c == sep && !quoted {
            out.push(field.trim().to_string().into());
            field.clear();
        } else {
            field.push(c);
        }
    }
    out.push(field.trim().to_string().into());
    out
}

pub fn parse_csv(text: &str) -> Result<Parsed, String> {
    let mut lines = text.lines().enumerate().filter(|(_, l)| !l.trim().is_empty());
    let head = lines.next().ok_or("The CSV is empty")?.1.trim_start_matches('\u{feff}');
    let sep = [',', ';', '\t'].into_iter().find(|s| head.contains(*s)).unwrap_or(',');
    let header: Vec<String> = fields(head, sep).iter().map(|h| h.to_ascii_lowercase()).collect();
    let col = |names: &[&str]| header.iter().position(|h| names.contains(&h.as_str()));
    let tc = col(&["timestamp", "time", "datetime", "date", "t"]).ok_or("The CSV needs a timestamp column")?;
    let (Some(oc), Some(hc), Some(lc), Some(cc)) = (col(&["open", "o"]), col(&["high", "h"]), col(&["low", "l"]), col(&["close", "c"])) else {
        return Err("The CSV needs open, high, low and close columns".into());
    };
    let (vc, sc) = (col(&["volume", "v"]), col(&["symbol"]));
    let mut symbol = None;
    let mut candles = Vec::new();
    for (n, line) in lines {
        if candles.len() >= MAX_ROWS {
            return Err(format!("The CSV has more than {MAX_ROWS} rows"));
        }
        let f = fields(line, sep);
        let num = |i: usize| f.get(i).and_then(|x| if x.contains(',') { x.replace(',', if sep == ',' { "" } else { "." }).parse::<f64>() } else { x.parse::<f64>() }.ok()).filter(|x| x.is_finite());
        let bad = || format!("Line {} is not a valid bar", n + 1);
        let t = f.get(tc).and_then(|x| parse_time(x)).ok_or_else(bad)?;
        let (Some(o), Some(h), Some(l), Some(c)) = (num(oc), num(hc), num(lc), num(cc)) else { return Err(bad()) };
        let v = match vc { Some(i) => num(i).ok_or_else(bad)?, None => 0.0 };
        if !(o > 0.0 && c > 0.0 && l > 0.0 && h >= l && v >= 0.0) {
            return Err(bad());
        }
        if let Some(s) = sc.and_then(|i| f.get(i)).filter(|s| !s.is_empty()) {
            let first = symbol.get_or_insert_with(|| s.to_string());
            if !first.eq_ignore_ascii_case(s) {
                return Err(format!("This file has bars for more than one symbol ({first} and {s}). Import one symbol per file."));
            }
        }
        candles.push(Candle { t, o, h, l, c, v });
    }
    candles.sort_by_key(|c| c.t);
    candles.dedup_by_key(|c| c.t);
    let interval = detect(&candles).ok_or("Only 1-minute, 5-minute or 15-minute bars can be imported")?;
    Ok(Parsed { symbol, interval, candles })
}

pub fn clean_symbol(raw: &str) -> Result<String, String> {
    let s = raw.trim().to_uppercase();
    if (1..=16).contains(&s.len()) && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-')) {
        Ok(s)
    } else {
        Err(format!("Could not tell the symbol from \"{raw}\"; name the file like QQQ_5m.csv"))
    }
}

fn file_symbol(name: &str) -> &str {
    let stem = Path::new(name).file_stem().and_then(|s| s.to_str()).unwrap_or(name);
    stem.split(['_', ' ']).next().unwrap_or(stem)
}

pub fn merge(cached: &[Candle], fresh: &[Candle]) -> Vec<Candle> {
    let mut out = [fresh, cached].concat();
    out.sort_by_key(|c| c.t);
    out.dedup_by_key(|c| c.t);
    out
}

pub fn import(dir: &Path, name: &str, text: &str) -> Result<Imported, String> {
    let parsed = parse_csv(text)?;
    let symbol = clean_symbol(parsed.symbol.as_deref().unwrap_or_else(|| file_symbol(name)))?;
    let key = key(&symbol, parsed.interval);
    let bars = merge(&barcache::load(dir, &key), &parsed.candles);
    barcache::write(dir, &key, &bars).map_err(|e| format!("Could not save the imported bars: {e}"))?;
    let stats = stats(&bars).ok_or("No bars to import")?;
    update_index(dir, |index| { index.insert(key, stats); });
    Ok(Imported { symbol, interval: parsed.interval.into(), bars: stats.bars, first: stats.first, last: stats.last })
}

fn stats(bars: &[Candle]) -> Option<Stats> {
    Some(Stats { bars: bars.len(), first: bars.first()?.t, last: bars.last()?.t })
}

fn update_index(dir: &Path, f: impl FnOnce(&mut HashMap<String, Stats>)) -> HashMap<String, Stats> {
    let _guard = lock(&INDEX_LOCK);
    let path = dir.join(INDEX);
    let mut index: HashMap<String, Stats> = std::fs::read(&path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    let before = index.clone();
    f(&mut index);
    if index != before {
        let tmp = path.with_extension("json.tmp");
        let saved = serde_json::to_vec(&index).map_err(std::io::Error::other).and_then(|b| std::fs::write(&tmp, b)).and_then(|_| std::fs::rename(&tmp, &path));
        if let Err(e) = saved { log::warn!("import index: {e}"); }
    }
    index
}

pub fn list(dir: &Path) -> Vec<Series> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    let found: Vec<(String, String)> = entries
        .filter_map(|e| e.ok()?.file_name().into_string().ok())
        .filter_map(|n| {
            let (symbol, interval) = n.strip_suffix(".json")?.strip_prefix(PREFIX)?.strip_prefix('_')?.rsplit_once('_')?;
            secs(interval)?;
            Some((symbol.into(), interval.into()))
        })
        .collect();
    let index = update_index(dir, |index| {
        index.retain(|k, _| found.iter().any(|(s, i)| key(s, i) == *k));
        for (s, i) in &found {
            if let std::collections::hash_map::Entry::Vacant(slot) = index.entry(key(s, i)) {
                if let Some(st) = stats(&barcache::load(dir, slot.key())) { slot.insert(st); }
            }
        }
    });
    let mut out: Vec<Series> = found.into_iter().map(|(symbol, interval)| Series { stats: index.get(&key(&symbol, &interval)).copied(), symbol, interval }).collect();
    out.sort_by(|a, b| (&a.symbol, secs(&a.interval)).cmp(&(&b.symbol, secs(&b.interval))));
    out
}

pub fn delete(dir: &Path, symbol: &str, interval: &str) -> Result<(), String> {
    let symbol = clean_symbol(symbol)?;
    secs(interval).ok_or_else(|| format!("{interval} is not an imported interval"))?;
    let key = key(&symbol, interval);
    std::fs::remove_file(barcache::path(dir, &key)).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => format!("No {interval} import for {symbol}"),
        _ => format!("Could not delete the {symbol} {interval} import: {e}"),
    })?;
    update_index(dir, |index| { index.remove(&key); });
    Ok(())
}

pub fn bucket(t: i64, secs: i64, source: &str) -> i64 {
    if secs == 3600 && source == "yahoo" && regular_bar(t, None) {
        t - (t + new_york_offset(t) - 34_200).rem_euclid(3600)
    } else {
        t - t.rem_euclid(secs)
    }
}

pub fn resample(bars: &[Candle], secs: i64, source: &str) -> Vec<Candle> {
    fold(bars, |t| bucket(t, secs, source))
}

pub fn daily(bars: &[Candle]) -> Vec<Candle> {
    fold(bars, |t| {
        let off = new_york_offset(t);
        (t + off).div_euclid(DAY) * DAY - off + 34_200
    })
}

pub(crate) fn fold(bars: &[Candle], bucket: impl Fn(i64) -> i64) -> Vec<Candle> {
    let mut out: Vec<Candle> = Vec::new();
    for b in bars {
        let t = bucket(b.t);
        match out.last_mut() {
            Some(x) if x.t == t => {
                x.h = x.h.max(b.h);
                x.l = x.l.min(b.l);
                x.c = b.c;
                x.v += b.v;
            }
            _ => out.push(Candle { t, ..*b }),
        }
    }
    out
}

pub fn series(dir: &Path, symbol: &str, interval: &str, source: &str, extended: bool, memo: &Memo) -> Vec<Candle> {
    let Some(want) = chart_secs(interval) else { return Vec::new() };
    let keep = |c: &Candle| extended || regular_bar(c.t, None);
    for (finer, s) in INTERVALS.iter().rev().filter(|(_, s)| *s <= want && want % s == 0) {
        let bars = memo.get(dir, &key(symbol, finer));
        if !bars.is_empty() {
            let bars: Vec<Candle> = bars.iter().copied().filter(keep).collect();
            return match want {
                want if want == *s => bars,
                3600 if !extended && source != "yahoo" => fold(&bars, regular_hour),
                want => resample(&bars, want, source),
            };
        }
    }
    Vec::new()
}

pub fn csv_name(symbol: &str) -> Option<&str> {
    let s = symbol.trim();
    s.get(..CSV_PREFIX.len()).filter(|p| p.eq_ignore_ascii_case(CSV_PREFIX)).map(|_| s[CSV_PREFIX.len()..].trim())
}

pub fn csv_series(dir: &Path, name: &str, interval: &str, source: &str, extended: bool, memo: &Memo) -> Vec<Candle> {
    if interval == "1d" { daily(&series(dir, name, "60m", source, false, memo)) } else { series(dir, name, interval, source, extended, memo) }
}

pub fn csv_hits(imports: &[Series], q: &str) -> Vec<SearchHit> {
    let up = q.trim().to_uppercase();
    let q = up.strip_prefix(CSV_PREFIX).unwrap_or(&up);
    let all = q.is_empty() || (up.len() >= 3 && CSV_PREFIX.starts_with(up.as_str()));
    let mut out: Vec<SearchHit> = Vec::new();
    for s in imports.iter().filter(|s| all || s.symbol.contains(q)) {
        let symbol = format!("{CSV_PREFIX}{}", s.symbol);
        match out.last_mut() {
            Some(h) if h.symbol == symbol => {
                h.name.push_str(", ");
                h.name.push_str(&s.interval);
            }
            _ => out.push(SearchHit { symbol, name: format!("{} imported candles: {}", s.symbol, s.interval), exchange: String::new(), kind: "CSV import".into(), quote_type: String::new(), currency: "USD".into() }),
        }
    }
    out
}

pub fn chart_tail(bars: &[Candle], range: &str) -> Vec<Candle> {
    let Some(last) = bars.last().map(|c| c.t) else { return Vec::new() };
    let days = match range { "1d" => 1, "5d" => 7, "1mo" => 31, "6mo" => 183, "ytd" | "1y" => 366, _ => 1830 };
    let off = new_york_offset(last);
    let from = (last + off).div_euclid(DAY) * DAY - off - (days - 1) * DAY;
    let lo = bars.partition_point(|c| c.t < from).max(bars.len().saturating_sub(CHART_CAP));
    bars[lo..].to_vec()
}

pub fn merge_range(held: &[Candle], fresh: &[Candle], start: i64, end: i64) -> Vec<Candle> {
    let within = |b: &[Candle]| b[b.partition_point(|c| c.t < start)..b.partition_point(|c| c.t < end)].to_vec();
    let mut out = merge(&within(held), &within(fresh));
    if out.len() > RANGE_CAP { out.drain(..out.len() - RANGE_CAP); }
    out
}

pub fn window(bars: &[Candle], start: i64, end: i64, pick: f64) -> Vec<Candle> {
    let lo = bars.partition_point(|c| c.t < start);
    let hi = bars.partition_point(|c| c.t < end);
    let n = hi.saturating_sub(lo);
    if n <= WINDOW {
        return bars[lo..lo + n].to_vec();
    }
    let off = ((n - WINDOW) as f64 * if pick.is_finite() { pick.clamp(0.0, 1.0) } else { 0.5 }) as usize;
    bars[lo + off..lo + off + WINDOW].to_vec()
}

pub fn fallback_meta(symbol: &str) -> Meta {
    Meta {
        symbol: symbol.into(),
        name: symbol.into(),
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
        gmtoffset: -5 * 3600,
        timezone: "America/New_York".into(),
        periods: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn k(t: i64, c: f64) -> Candle { Candle { t, o: c, h: c + 1.0, l: c - 1.0, c, v: 10.0 } }

    #[test]
    fn parses_offsets_utc_and_epochs() {
        assert_eq!(parse_time("1970-01-01 00:00:00Z"), Some(0));
        assert_eq!(parse_time("2015-12-31 19:00:00-05:00"), Some(1_451_606_400));
        assert_eq!(parse_time("2016-01-01T00:00:00+00:00"), Some(1_451_606_400));
        assert_eq!(parse_time("2016-01-01 00:00:00.123+0000"), Some(1_451_606_400));
        assert_eq!(parse_time("2024-02-29 14:30:00"), Some(1_709_217_000));
        assert_eq!(parse_time("1451606400"), Some(1_451_606_400));
        assert_eq!(parse_time("1451606400000"), Some(1_451_606_400));
        for bad in ["", "2016-13-01 00:00:00", "2016-01-01 00:00:00+5", "2016-01-01 00:00:00x", "yesterday", "2016-01-01 0é:00:00"] {
            assert_eq!(parse_time(bad), None, "{bad}");
        }
    }

    #[test]
    fn parses_an_alpaca_csv() {
        let csv = "timestamp,open,high,low,close,volume,vwap,trade_count\n\
            2016-01-04 09:35:00-05:00,2,3,1,2.5,100,2.2,4\n\
            2016-01-04 09:30:00-05:00,1,2,1,1.5,50,1.2,2\n\
            \n\
            2016-01-04 09:40:00-05:00,2.5,3,2,3,0,2.7,1\n";
        let p = parse_csv(csv).unwrap();
        assert_eq!(p.interval, "5m");
        assert_eq!(p.symbol, None);
        assert_eq!(p.candles.iter().map(|c| c.t - p.candles[0].t).collect::<Vec<_>>(), [0, 300, 600]);
        assert_eq!(p.candles[0].c, 1.5);
        assert_eq!(parse_csv("symbol,timestamp,open,high,low,close\nspy,60,1,1,1,1\nspy,120,1,1,1,1\n").unwrap().symbol.as_deref(), Some("spy"));
        let mixed = parse_csv("symbol,timestamp,open,high,low,close\nSPY,60,1,1,1,1\nQQQ,120,1,1,1,1\n").unwrap_err();
        assert!(mixed.contains("more than one symbol (SPY and QQQ)"), "{mixed}");
        assert!(parse_csv("symbol,timestamp,open,high,low,close\nSPY,60,1,1,1,1\nspy,120,1,1,1,1\n").is_ok());
        assert!(parse_csv("").is_err());
        assert!(parse_csv("timestamp,open,high,low\n").is_err());
        assert!(parse_csv("t,o,h,l,c\n60,1,2,1,NaN\n120,1,2,1,1\n").unwrap_err().contains("Line 2"));
        assert!(parse_csv("t,o,h,l,c\n60,1,0.5,1,1\n120,1,2,1,1\n").is_err());
        assert!(parse_csv("t,o,h,l,c\n0,1,1,1,1\n86400,1,1,1,1\n").is_err());
    }

    #[test]
    fn reads_quoted_thousands_and_semicolon_files() {
        let p = parse_csv("time,open,high,low,close,volume\n60,\"1,234.5\",\"1,240\",\"1,230\",\"1,235\",\"10,000\"\n120,1235,1236,1234,1235,5\n").unwrap();
        assert_eq!((p.candles[0].o, p.candles[0].h, p.candles[0].l, p.candles[0].c, p.candles[0].v), (1234.5, 1240.0, 1230.0, 1235.0, 10_000.0));
        let p = parse_csv("time;open;high;low;close\r\n60;1,5;2,5;1,25;2\r\n120;2;2;2;2\r\n").unwrap();
        assert_eq!((p.candles[0].o, p.candles[0].h, p.candles[0].l), (1.5, 2.5, 1.25));
    }

    #[test]
    fn backtest_fetch_covers_everything_an_import_does_not() {
        let end = 100 * DAY;
        let from = |imported: &[Candle], start: i64| fetch_from(imported, "5m", 300, start, end);
        assert_eq!(from(&[], 80 * DAY), 80 * DAY);
        assert_eq!(from(&[], 0), 41 * DAY);
        assert_eq!(from(&[k(99 * DAY, 1.0)], 80 * DAY), 80 * DAY);
        assert_eq!(from(&[k(10 * DAY, 1.0), k(90 * DAY, 1.0)], 80 * DAY), 90 * DAY + 300);
        assert_eq!(from(&[k(10 * DAY, 1.0), k(20 * DAY, 1.0)], 80 * DAY), 80 * DAY);
    }

    #[test]
    fn symbols_come_from_the_file_name() {
        assert_eq!(file_symbol("QQQ_5m.csv"), "QQQ");
        assert_eq!(file_symbol("brk-b 1m.csv"), "brk-b");
        assert_eq!(clean_symbol(" brk.b ").unwrap(), "BRK.B");
        assert!(clean_symbol("../x").is_err() && clean_symbol("").is_err());
    }

    #[test]
    fn resamples_on_aligned_buckets() {
        let five: Vec<_> = (0..6).map(|i| k(870 * 60 + i * 300, 10.0 + i as f64)).collect();
        let q = resample(&five, 900, "yahoo");
        assert_eq!(q.len(), 2);
        assert_eq!((q[0].t, q[0].o, q[0].h, q[0].l, q[0].c, q[0].v), (870 * 60, 10.0, 13.0, 9.0, 12.0, 30.0));
        assert_eq!(q[1].c, 15.0);
    }

    #[test]
    fn imports_merge_list_and_serve_coarser_intervals() {
        let tmp = tempfile::tempdir().unwrap();
        let d = tmp.path();
        let a = import(d, "qqq_5m.csv", "timestamp,open,high,low,close\n0,1,1,1,1\n300,1,1,1,1\n").unwrap();
        assert_eq!((a.symbol.as_str(), a.interval.as_str(), a.bars), ("QQQ", "5m", 2));
        let b = import(d, "QQQ_5m.csv", "timestamp,open,high,low,close\n300,2,2,2,2\n600,2,2,2,2\n").unwrap();
        assert_eq!((b.bars, b.first, b.last), (3, 0, 600));
        let memo = Memo::default();
        let load = |iv: &str| series(d, "QQQ", iv, "yahoo", true, &memo);
        assert_eq!(load("5m")[1].c, 2.0);
        assert_eq!(load("15m").len(), 1);
        assert_eq!(load("60m").len(), 1);
        assert!(load("1m").is_empty() && load("1d").is_empty());
        assert!(Arc::ptr_eq(&memo.get(d, "import_QQQ_5m"), &memo.get(d, "import_QQQ_5m")));
        assert!(memo.get(d, "import_QQQ_1m").is_empty());
        std::fs::write(d.join("notes.json"), b"[]").unwrap();
        let qqq = Series { symbol: "QQQ".into(), interval: "5m".into(), stats: Some(Stats { bars: 3, first: 0, last: 600 }) };
        assert_eq!(list(d), [qqq]);
        assert!(list(&d.join("missing")).is_empty());
    }

    #[test]
    fn list_index_heals_and_follows_deletes() {
        let tmp = tempfile::tempdir().unwrap();
        let d = tmp.path();
        barcache::write(d, "import_SPY_1m", &[k(60, 1.0), k(120, 1.0)]).unwrap();
        assert_eq!(list(d)[0].stats, Some(Stats { bars: 2, first: 60, last: 120 }));
        barcache::write(d, "import_SPY_1m", &[k(60, 1.0)]).unwrap();
        assert_eq!(list(d)[0].stats.unwrap().bars, 2);
        import(d, "aapl_1m.csv", "t,o,h,l,c\n60,1,1,1,1\n120,1,1,1,1\n180,1,1,1,1\n").unwrap();
        assert_eq!(list(d).iter().map(|s| (s.symbol.as_str(), s.stats.unwrap().bars)).collect::<Vec<_>>(), [("AAPL", 3), ("SPY", 2)]);
        delete(d, "aapl", "1m").unwrap();
        assert_eq!(list(d).len(), 1);
        let index: HashMap<String, Stats> = serde_json::from_slice(&std::fs::read(d.join(INDEX)).unwrap()).unwrap();
        assert_eq!(index.keys().collect::<Vec<_>>(), ["import_SPY_1m"]);
        let json = serde_json::to_value(&list(d)[0]).unwrap();
        assert_eq!((json["symbol"].as_str(), json["interval"].as_str(), json["bars"].as_u64(), json["first"].as_i64()), (Some("SPY"), Some("1m"), Some(2), Some(60)));
    }

    #[test]
    fn delete_rejects_paths_and_unknown_series() {
        let tmp = tempfile::tempdir().unwrap();
        let d = tmp.path().join("imports");
        std::fs::create_dir_all(&d).unwrap();
        std::fs::write(tmp.path().join("settings.json"), b"{}").unwrap();
        for (sym, iv) in [("../settings", "1m"), ("..", "1m"), ("A/B", "1m"), ("QQQ", "60m"), ("QQQ", "../x"), ("QQQ", "")] {
            assert!(delete(&d, sym, iv).is_err(), "{sym} {iv}");
        }
        assert!(tmp.path().join("settings.json").exists());
        assert!(delete(&d, "QQQ", "5m").unwrap_err().contains("No 5m import"));
    }

    fn ny(s: &str) -> i64 { parse_time(s).unwrap() }

    #[test]
    fn session_filter_follows_new_york_dst() {
        let tmp = tempfile::tempdir().unwrap();
        let d = tmp.path();
        let times = ["2024-03-08 09:25:00-05:00", "2024-03-08 09:30:00-05:00", "2024-03-08 15:55:00-05:00", "2024-03-08 16:00:00-05:00",
            "2024-03-11 09:25:00-04:00", "2024-03-11 09:30:00-04:00", "2024-03-11 15:55:00-04:00", "2024-03-11 16:00:00-04:00"];
        let bars: Vec<_> = times.iter().map(|s| k(ny(s), 1.0)).collect();
        barcache::write(d, "import_SPY_5m", &bars).unwrap();
        let memo = Memo::default();
        let regular = series(d, "SPY", "5m", "yahoo", false, &memo);
        assert_eq!(regular.iter().map(|c| c.t).collect::<Vec<_>>(), [times[1], times[2], times[5], times[6]].map(ny));
        assert_eq!(series(d, "SPY", "5m", "yahoo", true, &memo).len(), 8);
        assert!(!regular_bar(ny("2024-03-08 09:30:00-04:00"), None) && !regular_bar(ny("2024-03-11 15:30:00-05:00"), None));
    }

    #[test]
    fn hourly_and_half_hourly_buckets_match_the_provider() {
        let open = ny("2024-07-10 04:00:00-04:00");
        let five: Vec<_> = (0..16 * 12).map(|i| k(open + i * 300, 1.0)).collect();
        let dir = tempfile::tempdir().unwrap();
        barcache::write(dir.path(), &key("SPY", "5m"), &five).unwrap();
        let hours = |source: &str, extended: bool| -> Vec<String> {
            series(dir.path(), "SPY", "60m", source, extended, &Memo::default()).iter()
                .map(|c| { let s = (c.t - 4 * 3600).rem_euclid(DAY); format!("{:02}:{:02}", s / 3600, s % 3600 / 60) }).collect()
        };
        assert_eq!(hours("yahoo", true), ["04:00", "05:00", "06:00", "07:00", "08:00", "09:00", "09:30", "10:30", "11:30", "12:30", "13:30", "14:30", "15:30", "16:00", "17:00", "18:00", "19:00"]);
        assert_eq!(hours("yahoo", false), ["09:30", "10:30", "11:30", "12:30", "13:30", "14:30", "15:30"]);
        assert_eq!(hours("alpaca-sip", false), ["09:30", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"]);
        let yahoo = resample(&five, 3600, "yahoo");
        assert_eq!((yahoo[5].v, yahoo[6].v, yahoo[12].v), (60.0, 120.0, 60.0));
        let winter = ny("2024-01-10 09:30:00-05:00");
        assert_eq!(bucket(winter + 3599, 3600, "yahoo"), winter);
        assert_eq!(bucket(winter + 3600, 3600, "yahoo"), winter + 3600);
        let half = resample(&five, 1800, "yahoo");
        assert_eq!(half.len(), 32);
        assert!(half.iter().all(|c| c.t.rem_euclid(1800) == 0 && c.v == 60.0));
    }

    #[test]
    fn csv_symbols_name_imports_and_aggregate_days() {
        assert_eq!(csv_name("csv:qqq "), Some("qqq"));
        assert_eq!(csv_name("CSV:BRK.B"), Some("BRK.B"));
        assert_eq!(csv_name("QQQ"), None);
        assert_eq!(csv_name("é"), None);
        let s = |symbol: &str, interval: &str| Series { symbol: symbol.into(), interval: interval.into(), stats: None };
        let imports = [s("QQQ", "1m"), s("QQQ", "5m"), s("SPY", "5m")];
        let hits = csv_hits(&imports, "qq");
        assert_eq!(hits.len(), 1);
        assert_eq!((hits[0].symbol.as_str(), hits[0].name.as_str(), hits[0].kind.as_str()), ("CSV:QQQ", "QQQ imported candles: 1m, 5m", "CSV import"));
        assert_eq!(csv_hits(&imports, "csv").len(), 2);
        assert_eq!(csv_hits(&imports, "CSV:sp")[0].symbol, "CSV:SPY");
        assert!(csv_hits(&imports, "AAPL").is_empty());
        let open = ny("2024-07-10 09:30:00-04:00");
        let bars: Vec<_> = (0..2).flat_map(|d| (0..13).map(move |h| k(open + d * DAY + h * 1800, 10.0 + d as f64))).collect();
        let days = daily(&bars);
        assert_eq!(days.iter().map(|c| c.t).collect::<Vec<_>>(), [open, open + DAY]);
        assert_eq!((days[0].v, days[1].c), (130.0, 11.0));
        let tmp = tempfile::tempdir().unwrap();
        barcache::write(tmp.path(), "import_QQQ_5m", &bars).unwrap();
        assert_eq!(csv_series(tmp.path(), "QQQ", "1d", "yahoo", true, &Memo::default()).len(), 2);
    }

    #[test]
    fn chart_tail_keeps_the_newest_days_under_the_cap() {
        let day = ny("2024-07-10 09:30:00-04:00");
        let bars: Vec<_> = (0..3).flat_map(|d| (0..78).map(move |i| k(day + d * DAY + i * 300, 1.0))).collect();
        let one = chart_tail(&bars, "1d");
        assert_eq!((one.len(), one[0].t), (78, day + 2 * DAY));
        assert_eq!(chart_tail(&bars, "5d").len(), bars.len());
        let many: Vec<_> = (0..CHART_CAP as i64 + 10).map(|i| k(i * 60, 1.0)).collect();
        assert_eq!(chart_tail(&many, "max")[0].t, 600);
        assert!(chart_tail(&[], "1d").is_empty());
    }

    #[test]
    fn range_merge_prefers_provider_bars_and_caps_newest() {
        let held = [k(10, 1.0), k(20, 1.0), k(30, 1.0), k(40, 1.0)];
        let fresh = [k(30, 2.0), k(50, 2.0), k(60, 2.0)];
        let m = merge_range(&held, &fresh, 20, 60);
        assert_eq!(m.iter().map(|c| (c.t, c.c)).collect::<Vec<_>>(), [(20, 1.0), (30, 2.0), (40, 1.0), (50, 2.0)]);
        assert!(merge_range(&held, &fresh, 100, 200).is_empty());
        let big: Vec<_> = (0..RANGE_CAP as i64 + 5).map(|t| k(t, 1.0)).collect();
        let capped = merge_range(&big, &[k(RANGE_CAP as i64 + 5, 2.0)], 0, i64::MAX);
        assert_eq!((capped.len(), capped[0].t, capped.last().unwrap().c), (RANGE_CAP, 6, 2.0));
    }

    #[test]
    fn window_caps_the_bars_around_the_pick() {
        let bars: Vec<_> = (0..(WINDOW as i64 + 100)).map(|t| k(t, 1.0)).collect();
        assert_eq!(window(&bars, 10, 20, 0.5).len(), 10);
        let w = window(&bars, 0, i64::MAX, 1.0);
        assert_eq!((w.len(), w[0].t), (WINDOW, 100));
        assert_eq!(window(&bars, 0, i64::MAX, 0.0)[0].t, 0);
        assert_eq!(window(&bars, 0, i64::MAX, f64::NAN)[0].t, 50);
        assert!(window(&bars, 5000, 6000, 0.5).is_empty());
    }
}
