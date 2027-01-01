//! Per-symbol price alerts, one-shot or recurring. The poller runs even without a window.

pub mod alert_center;
pub mod alert_events;
pub mod alert_tray;
pub mod econ_alerts;
pub mod notify;
mod evaluate;
mod watch;

pub use watch::*;
use evaluate::*;

use serde::{Deserialize, Serialize};

use crate::state::now_secs;

pub const MAX_ALERTS: usize = 50;
pub const MAX_COOLDOWN_MINS: u32 = 10080;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Above,
    Below,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AlertKind {
    #[default]
    Price,
    DayPercent,
    ArmedPercent,
    TrailPercent,
    TrailAmount,
    EarningsDays,
    DividendDays,
    MarketOpen,
    MarketClose,
    RelVolume,
    News,
    EconRelease,
}

impl AlertKind {
    pub fn is_event(self) -> bool {
        matches!(self, Self::EarningsDays | Self::DividendDays | Self::MarketOpen | Self::MarketClose | Self::RelVolume | Self::News | Self::EconRelease)
    }

    fn needs_level(self) -> bool {
        !matches!(self, Self::MarketOpen | Self::MarketClose | Self::News)
    }

    fn can_recur(self) -> bool {
        !matches!(self, Self::EarningsDays | Self::DividendDays)
    }

    fn tracks_reference(self) -> bool {
        matches!(self, Self::ArmedPercent | Self::TrailPercent | Self::TrailAmount)
    }

    fn trails(self) -> bool {
        matches!(self, Self::TrailPercent | Self::TrailAmount)
    }

    fn keeps_baseline(self) -> bool {
        matches!(self, Self::Price | Self::DayPercent | Self::RelVolume)
    }

    fn is_percent(self) -> bool {
        matches!(self, Self::DayPercent | Self::ArmedPercent | Self::TrailPercent)
    }
}

fn default_cooldown() -> u32 {
    15
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PriceAlert {
    pub id: u32,
    pub symbol: String,
    pub direction: Direction,
    pub level: f64,
    pub enabled: bool,
    pub triggered_at: Option<i64>,
    #[serde(default)]
    pub kind: AlertKind,
    #[serde(default)]
    pub reference: Option<f64>,
    #[serde(default)]
    pub recurring: bool,
    #[serde(default = "default_cooldown")]
    pub cooldown_mins: u32,
    #[serde(default)]
    pub regular_only: bool,
    #[serde(default)]
    pub triggered_price: Option<f64>,
    #[serde(default)]
    pub snooze_until: Option<i64>,
    #[serde(default)]
    pub expires_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub day_base: Option<f64>,
}

impl PriceAlert {
    fn keeps_state(&self) -> bool {
        self.kind == AlertKind::RelVolume && self.recurring
    }
}

pub fn dormant(alert: &PriceAlert, now: i64) -> bool {
    alert.expires_at.is_some_and(|t| t <= now) || alert.snooze_until.is_some_and(|t| t > now)
}

pub fn expire(alerts: &mut [PriceAlert], now: i64) -> bool {
    let mut changed = false;
    for alert in alerts.iter_mut().filter(|a| a.enabled && a.expires_at.is_some_and(|t| t <= now)) {
        alert.enabled = false;
        changed = true;
    }
    changed
}

pub fn forget_baselines(alerts: &mut [PriceAlert]) {
    for alert in alerts.iter_mut().filter(|a| a.kind.keeps_baseline() && !a.keeps_state()) {
        alert.reference = None;
    }
}

pub fn snooze(alerts: &mut [PriceAlert], id: u32, until: Option<i64>) -> Result<(), String> {
    let index = position(alerts, id)?;
    alerts[index].snooze_until = until;
    forget_baselines(&mut alerts[index..=index]);
    Ok(())
}

fn has_twin(alerts: &[PriceAlert], symbol: &str, kind: AlertKind, direction: Direction, level: f64, ignoring: Option<u32>) -> bool {
    alerts.iter().any(|a| {
        Some(a.id) != ignoring && a.symbol == symbol && a.kind == kind && a.direction == direction && a.level == level
    })
}

pub fn ensure_room(alerts: &[PriceAlert]) -> Result<(), String> {
    if alerts.len() >= MAX_ALERTS {
        return Err(format!("You can save up to {MAX_ALERTS} alerts. Delete one first."));
    }
    Ok(())
}

fn next_id(alerts: &[PriceAlert]) -> Result<u32, String> {
    alerts.iter().map(|a| a.id).max().unwrap_or(0).checked_add(1).ok_or_else(|| "Alert IDs exhausted.".to_string())
}

fn position(alerts: &[PriceAlert], id: u32) -> Result<usize, String> {
    alerts.iter().position(|a| a.id == id).ok_or_else(|| "Alert no longer exists.".to_string())
}

#[allow(clippy::too_many_arguments)]
pub fn add(
    alerts: &mut Vec<PriceAlert>,
    symbol: String,
    kind: AlertKind,
    direction: Direction,
    level: f64,
    recurring: bool,
    cooldown_mins: u32,
    regular_only: bool,
    expires_at: Option<i64>,
) -> Result<(), String> {
    ensure_room(alerts)?;
    if has_twin(alerts, &symbol, kind, direction, level, None) {
        return Err("An alert for this symbol, kind, direction and level already exists.".into());
    }
    let id = next_id(alerts)?;
    alerts.push(PriceAlert {
        id,
        symbol,
        direction,
        level,
        enabled: true,
        triggered_at: None,
        kind,
        reference: None,
        recurring: recurring && kind.can_recur(),
        cooldown_mins,
        regular_only: regular_only && !kind.is_event(),
        triggered_price: None,
        snooze_until: None,
        expires_at,
        day_base: None,
    });
    Ok(())
}

pub fn set_enabled(alerts: &mut [PriceAlert], id: u32, enabled: bool) -> Result<(), String> {
    let index = position(alerts, id)?;
    let alert = &mut alerts[index];
    alert.enabled = enabled;
    if enabled {
        alert.triggered_at = None;
        alert.triggered_price = None;
        if !alert.keeps_state() {
            alert.reference = None;
        }
        alert.snooze_until = None;
        if alert.expires_at.is_some_and(|t| t <= now_secs()) {
            alert.expires_at = None;
        }
    }
    Ok(())
}

pub fn update(alerts: &mut [PriceAlert], id: u32, level: f64, direction: Direction) -> Result<(), String> {
    let index = position(alerts, id)?;
    let current = &alerts[index];
    validate(&current.symbol, level, current.kind, direction)?;
    let moved = current.level != level || current.direction != direction;
    if moved && has_twin(alerts, &current.symbol, current.kind, direction, level, Some(id)) {
        return Err("An alert for this symbol, kind, direction and level already exists.".into());
    }
    let alert = &mut alerts[index];
    if alert.kind.keeps_baseline() || alert.direction != direction && alert.kind.tracks_reference() {
        alert.reference = None;
    }
    alert.level = level;
    alert.direction = direction;
    Ok(())
}

pub fn duplicate(alerts: &mut Vec<PriceAlert>, id: u32) -> Result<(), String> {
    let index = position(alerts, id)?;
    ensure_room(alerts)?;
    let copy = PriceAlert {
        id: next_id(alerts)?,
        enabled: false,
        triggered_at: None,
        triggered_price: None,
        reference: None,
        ..alerts[index].clone()
    };
    alerts.insert(index + 1, copy);
    Ok(())
}

pub fn validate(symbol: &str, level: f64, kind: AlertKind, direction: Direction) -> Result<String, String> {
    let symbol = symbol.trim().to_uppercase();
    if symbol.is_empty()
        || symbol.len() > 32
        || !symbol
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".-^=&_".contains(&b))
    {
        return Err("Enter a valid symbol.".into());
    }
    if !kind.needs_level() {
        return Ok(symbol);
    }
    if kind == AlertKind::EconRelease {
        if !crate::alerts::econ_alerts::known(&symbol) {
            return Err("Pick an economic release.".into());
        }
        if !(level.is_finite() && level.fract() == 0.0 && (1.0..=crate::alerts::econ_alerts::MAX_LEAD_MINS).contains(&level)) {
            return Err("Lead time must be a whole number of minutes from 1 to 1440.".into());
        }
        return Ok(symbol);
    }
    if matches!(kind, AlertKind::EarningsDays | AlertKind::DividendDays) {
        if !(level.is_finite() && level.fract() == 0.0 && (0.0..=365.0).contains(&level)) {
            return Err("Days must be a whole number from 0 to 365.".into());
        }
        return Ok(symbol);
    }
    let noun = match kind {
        AlertKind::Price => "Price",
        AlertKind::TrailAmount => "Amount",
        AlertKind::RelVolume => "Relative volume",
        _ => "Percent",
    };
    if !level.is_finite() || level <= 0.0 {
        return Err(format!("{noun} must be a finite number greater than zero."));
    }
    if kind.is_percent() && direction == Direction::Below && level >= 100.0 {
        return Err("Percent must be less than 100 for a drop.".into());
    }
    Ok(symbol)
}

#[cfg(test)]
mod tests;
