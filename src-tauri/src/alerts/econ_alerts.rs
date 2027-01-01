use crate::market::events::{days_from_civil, MarketEvent};

const DAY: i64 = 86_400;
const OPEN_ET: i64 = 9 * 3600 + 30 * 60;
pub const MAX_LEAD_MINS: f64 = 1440.0;

pub const RELEASES: [(&str, &str); 8] = [
    ("CPI", "CPI"),
    ("PPI", "PPI"),
    ("NFP", "Nonfarm payrolls"),
    ("FOMC", "FOMC rate decision"),
    ("GDP", "GDP"),
    ("PCE", "PCE prices"),
    ("RETAIL", "Retail sales"),
    ("JOBLESS", "Jobless claims"),
];

pub fn known(key: &str) -> bool {
    RELEASES.iter().any(|(k, _)| *k == key)
}

pub fn name(key: &str) -> &str {
    RELEASES.iter().find(|(k, _)| *k == key).map_or(key, |(_, n)| n)
}

pub fn matches(key: &str, release: &str) -> bool {
    let lower = release.to_lowercase();
    let words: Vec<&str> = lower.split(|c: char| !c.is_ascii_alphanumeric()).filter(|w| !w.is_empty()).collect();
    let compact = words.concat();
    let word = |w: &str| words.contains(&w);
    let regional = ["fed", "cleveland", "dallas", "atlanta"].iter().any(|w| word(w));
    match key {
        "CPI" => word("cpi") && !regional,
        "PPI" => word("ppi") && !regional,
        "NFP" => compact.contains("nonfarmpayrolls"),
        "FOMC" => (word("fomc") && !["minutes", "press", "conference", "member", "speaks", "speech"].iter().any(|w| word(w))) || compact.contains("fedfunds") || compact.contains("fedinterestratedecision"),
        "GDP" => word("gdp") && !regional,
        "PCE" => word("pce") && !regional,
        "RETAIL" => compact.contains("retailsales"),
        "JOBLESS" => compact.contains("jobless"),
        _ => false,
    }
}

fn weekday(day: i64) -> i64 {
    (day + 4).rem_euclid(7)
}

fn sunday_on_or_after(day: i64) -> i64 {
    day + (7 - weekday(day)) % 7
}

fn eastern_dst(day: i64) -> bool {
    let year = crate::market::events::ymd(day * DAY)[..4].parse::<i64>().unwrap_or(1970);
    let start = sunday_on_or_after(days_from_civil(year, 3, 1)) + 7;
    let end = sunday_on_or_after(days_from_civil(year, 11, 1));
    (start..end).contains(&day)
}

pub fn market_open(day: i64) -> i64 {
    day * DAY + OPEN_ET + if eastern_dst(day) { 4 * 3600 } else { 5 * 3600 }
}

pub fn alert_time(at: i64) -> (i64, bool) {
    if at.rem_euclid(DAY) != 0 {
        return (at, true);
    }
    (market_open(at.div_euclid(DAY)), false)
}

pub fn next_release(events: &[MarketEvent], key: &str, now: i64) -> Option<(i64, bool)> {
    events
        .iter()
        .filter(|e| e.country == "US" && matches(key, &e.name))
        .map(|e| alert_time(e.at))
        .filter(|(t, _)| *t > now)
        .min_by_key(|(t, _)| *t)
}

pub fn text(key: &str, at: i64, timed: bool, now: i64) -> String {
    let mins = (at - now + 59) / 60;
    if timed {
        format!("{} is released in {mins} min.", name(key))
    } else {
        format!("{} is out today; no release time is listed, so this alert uses the 9:30 ET market open ({mins} min).", name(key))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn event(name: &str, country: &str, at: i64) -> MarketEvent {
        MarketEvent { id: String::new(), name: name.into(), country: country.into(), at, period: None, actual: None, expected: None, prior: None, revised: None }
    }

    #[test]
    fn matches_releases_by_key_not_display_name() {
        assert!(matches("CPI", "CPI MM, SA"));
        assert!(matches("CPI", "Core CPI YY, NSA"));
        assert!(!matches("CPI", "PPI Final Demand MM"));
        assert!(matches("PPI", "PPI Final Demand MM"));
        assert!(matches("NFP", "Non-Farm Payrolls"));
        assert!(matches("NFP", "Private Nonfarm Payrolls"));
        assert!(!matches("NFP", "ADP National Employment"));
        assert!(matches("FOMC", "Fed Funds Tgt Rate"));
        assert!(matches("FOMC", "FOMC Rate Decision"));
        assert!(!matches("FOMC", "FOMC Minutes"));
        assert!(!matches("FOMC", "FOMC Press Conference"));
        assert!(!matches("CPI", "Cleveland Fed CPI"));
        assert!(!matches("PCE", "Dallas Fed PCE"));
        assert!(matches("GDP", "GDP Advance"));
        assert!(matches("PCE", "Core PCE Price Index MM"));
        assert!(!matches("PCE", "Import Prices MM"));
        assert!(matches("RETAIL", "Retail Sales Ex-Autos MM"));
        assert!(matches("JOBLESS", "Initial Jobless Clm"));
        assert!(!matches("UNKNOWN", "CPI MM, SA"));
        assert!(RELEASES.iter().all(|(k, _)| known(k)));
        assert!(!known("cpi"));
        assert_eq!(name("NFP"), "Nonfarm payrolls");
    }

    #[test]
    fn date_only_releases_fall_back_to_the_market_open() {
        let winter = days_from_civil(2026, 12, 10);
        assert_eq!(alert_time(winter * DAY), (winter * DAY + 14 * 3600 + 1800, false));
        let summer = days_from_civil(2026, 7, 15);
        assert_eq!(alert_time(summer * DAY), (summer * DAY + 13 * 3600 + 1800, false));
        assert_eq!(alert_time(summer * DAY + 12 * 3600 + 1800), (summer * DAY + 12 * 3600 + 1800, true));
        let spring = days_from_civil(2026, 3, 8);
        assert!(!eastern_dst(spring - 1) && eastern_dst(spring));
        let fall = days_from_civil(2026, 11, 1);
        assert!(eastern_dst(fall - 1) && !eastern_dst(fall));
    }

    #[test]
    fn next_release_picks_the_earliest_future_us_occurrence() {
        let t = 1_800_000_000;
        let events = vec![
            event("CPI MM, SA", "US", t - 60),
            event("CPI YY", "EU", t + 100),
            event("Core CPI MM, SA", "US", t + 3600),
            event("CPI MM, SA", "US", t + 3600),
            event("CPI MM, SA", "US", t + 86_400 * 30),
            event("GDP Advance", "US", t + 200),
        ];
        assert_eq!(next_release(&events, "CPI", t), Some((t + 3600, true)));
        assert_eq!(next_release(&events, "GDP", t + 200), None);
        assert_eq!(next_release(&events, "NFP", t), None);
    }

    #[test]
    fn notification_text_names_the_release_and_the_default_time() {
        assert_eq!(text("CPI", 1000, true, 400), "CPI is released in 10 min.");
        assert!(text("GDP", 1000, false, 400).contains("9:30 ET market open"));
    }
}
