use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::state::{lock, Shared};

pub const MAX_LOTS: usize = 1000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Lot {
    pub id: u64,
    pub symbol: String,
    pub shares: f64,
    pub cost: f64,
    pub date: String,
}

fn valid_day(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let digits = |r: std::ops::Range<usize>| s.get(r).filter(|p| p.bytes().all(|c| c.is_ascii_digit())).and_then(|p| p.parse::<u32>().ok());
    let (Some(y), Some(m), Some(d)) = (digits(0..4), digits(5..7), digits(8..10)) else { return false };
    let leap = y.is_multiple_of(4) && (!y.is_multiple_of(100) || y.is_multiple_of(400));
    let days = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return false,
    };
    (1..=days).contains(&d)
}

fn valid_symbol(s: &str) -> bool {
    (1..=32).contains(&s.len()) && s.bytes().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || b".^=-".contains(&c))
}

pub fn clean(lots: Vec<Lot>) -> Result<Vec<Lot>, String> {
    if lots.len() > MAX_LOTS {
        return Err(format!("A portfolio can hold at most {MAX_LOTS} lots."));
    }
    let mut out: Vec<Lot> = Vec::with_capacity(lots.len());
    for lot in lots {
        let lot = Lot { symbol: lot.symbol.trim().to_uppercase(), date: lot.date.trim().to_string(), ..lot };
        if !valid_symbol(&lot.symbol) {
            return Err(format!("\"{}\" is not a valid symbol.", lot.symbol));
        }
        let shares_ok = lot.shares.is_finite() && lot.shares > 0.0;
        let cost_ok = lot.cost.is_finite() && lot.cost >= 0.0;
        if !shares_ok || !cost_ok {
            return Err(format!("The {} lot needs positive shares and a cost of 0 or more.", lot.symbol));
        }
        if !valid_day(&lot.date) {
            return Err(format!("The {} lot needs a purchase date like 2024-01-31.", lot.symbol));
        }
        if out.iter().any(|l| l.id == lot.id) {
            return Err("Two lots share the same id.".into());
        }
        out.push(lot);
    }
    Ok(out)
}

#[tauri::command]
pub fn get_portfolio(shared: State<'_, Arc<Shared>>) -> Vec<Lot> {
    lock(&shared.settings).portfolio.clone()
}

#[tauri::command]
pub fn set_portfolio(shared: State<'_, Arc<Shared>>, lots: Vec<Lot>) -> Result<Vec<Lot>, String> {
    let lots = clean(lots)?;
    Ok(shared.update_settings(|s| s.portfolio = lots).portfolio)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lot(id: u64, symbol: &str, date: &str) -> Lot {
        Lot { id, symbol: symbol.into(), shares: 10.0, cost: 100.0, date: date.into() }
    }

    #[test]
    fn validates_days() {
        assert!(valid_day("2024-02-29"));
        assert!(!valid_day("2023-02-29"));
        assert!(valid_day("2000-02-29"));
        assert!(!valid_day("1900-02-29"));
        assert!(!valid_day("2024-13-01"));
        assert!(!valid_day("2024-04-31"));
        assert!(!valid_day("2024-1-011"));
        assert!(!valid_day("2024-01-0a"));
        assert!(!valid_day("+024-01-01"));
    }

    #[test]
    fn cleans_and_rejects_lots() {
        let got = clean(vec![lot(1, " brk.b ", "2024-01-31"), lot(2, "^GSPC", "2020-03-01")]).unwrap();
        assert_eq!(got[0].symbol, "BRK.B");
        assert_eq!(got.len(), 2);
        assert!(clean(vec![lot(1, "", "2024-01-01")]).is_err());
        assert!(clean(vec![lot(1, "A B", "2024-01-01")]).is_err());
        assert!(clean(vec![lot(1, "AAPL", "2024-02-30")]).is_err());
        assert!(clean(vec![lot(1, "AAPL", "2024-01-01"), lot(1, "MSFT", "2024-01-01")]).is_err());
        assert!(clean(vec![Lot { shares: 0.0, ..lot(1, "AAPL", "2024-01-01") }]).is_err());
        assert!(clean(vec![Lot { shares: f64::NAN, ..lot(1, "AAPL", "2024-01-01") }]).is_err());
        assert!(clean(vec![Lot { cost: -1.0, ..lot(1, "AAPL", "2024-01-01") }]).is_err());
        assert!(clean(vec![Lot { cost: 0.0, ..lot(1, "AAPL", "2024-01-01") }]).is_ok());
        assert!(clean((0..=MAX_LOTS as u64).map(|i| lot(i, "AAPL", "2024-01-01")).collect()).is_err());
    }

    #[test]
    fn rides_along_in_backups() {
        use crate::settings::backup::{export, parse};
        use crate::settings::Settings;
        let s = Settings { portfolio: vec![lot(1, "AAPL", "2024-01-31"), lot(2, "AAPL", "2024-06-03")], ..Settings::default() };
        assert_eq!(parse(&export(&s, "1", 0).unwrap()).unwrap().0.portfolio, s.portfolio);
        let bad = Settings { portfolio: vec![lot(1, "AAPL", "2024-02-30")], ..Settings::default() };
        assert_eq!(parse(&export(&bad, "1", 0).unwrap()).unwrap().1, ["portfolio"]);
        assert!(parse(r#"{"app":"tickr","settings":{}}"#).unwrap().0.portfolio.is_empty());
    }
}
