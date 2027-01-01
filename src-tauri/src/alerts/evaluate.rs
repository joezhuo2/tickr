use std::collections::HashMap;

use crate::feeds::quote::{Quote, Session};
use crate::state::within;
use super::{dormant, AlertKind, Direction, PriceAlert};

/// The first successful observation establishes a baseline, never an alert.
pub(super) fn crossed(direction: Direction, level: f64, previous: Option<f64>, current: f64) -> bool {
    if !level.is_finite() || level <= 0.0 || !current.is_finite() || current <= 0.0 {
        return false;
    }
    previous
        .filter(|p| p.is_finite() && *p > 0.0)
        .is_some_and(|p| match direction {
            Direction::Above => p < level && current >= level,
            Direction::Below => p > level && current <= level,
        })
}

pub(super) fn price(q: &Quote) -> f64 {
    q.extended.as_ref().map_or(q.price, |e| e.price)
}

pub(super) struct Observed {
    pub(super) price: f64,
    pub(super) regular: f64,
    pub(super) prev_close: Option<f64>,
    pub(super) session: Session,
}

impl Observed {
    pub(super) fn new(q: &Quote) -> Self {
        Self { price: price(q), regular: q.price, prev_close: if q.session == Session::Pre { Some(q.price) } else { q.prev_close }, session: q.session }
    }
}

pub(super) fn valid(p: f64) -> bool {
    p.is_finite() && p > 0.0
}

fn trigger(alert: &PriceAlert, reference: f64, prev_close: Option<f64>) -> Option<f64> {
    let up = alert.direction == Direction::Above;
    let pct = |base: f64| base * if up { 1.0 + alert.level / 100.0 } else { 1.0 - alert.level / 100.0 };
    Some(match alert.kind {
        AlertKind::Price => alert.level,
        AlertKind::DayPercent => pct(prev_close.filter(|p| valid(*p))?),
        AlertKind::ArmedPercent | AlertKind::TrailPercent => pct(reference),
        AlertKind::TrailAmount if up => reference + alert.level,
        AlertKind::TrailAmount => reference - alert.level,
        _ => return None,
    })
}

/// Keep state transitions independent of the OS so one-shot and retry behavior
/// can be tested without sending real desktop notifications.
pub(super) fn evaluate(
    alerts: &mut [PriceAlert],
    prices: &mut HashMap<u32, f64>,
    symbol: &str,
    obs: &Observed,
    now: i64,
    mut notify: impl FnMut(&PriceAlert, f64) -> bool,
) -> bool {
    if !valid(obs.price) {
        return false;
    }
    let mut changed = false;
    for alert in alerts
        .iter_mut()
        .filter(|a| a.enabled && a.symbol == symbol && !a.kind.is_event())
    {
        if dormant(alert, now) {
            prices.remove(&alert.id);
            if alert.kind.keeps_baseline() && alert.reference.take().is_some() {
                changed = true;
            }
            if let (true, Some(current), Some(reference)) = (alert.kind.trails(), seen(alert, obs), alert.reference) {
                if extreme(alert.direction, current, reference) {
                    alert.reference = Some(current);
                    changed = true;
                }
            }
            continue;
        }
        let Some(current) = seen(alert, obs) else {
            continue;
        };
        let tracks = alert.kind.tracks_reference();
        if tracks && alert.reference.is_none() {
            alert.reference = Some(current);
            prices.insert(alert.id, current);
            changed = true;
            continue;
        }
        let reference = alert.reference.unwrap_or(current);
        let Some(trigger) = trigger(alert, reference, obs.prev_close) else {
            continue;
        };
        // A level crossed while the app was closed fires on the first observation after restart.
        let day = obs.prev_close.filter(|p| alert.kind == AlertKind::DayPercent && valid(*p));
        let new_day = day.is_some_and(|d| alert.day_base.is_some_and(|b| (b - d).abs() > d * 1e-4));
        let previous = prices.get(&alert.id).copied().or(alert.reference.and_then(|r| if new_day { day } else { Some(r) }));
        let cooling = alert.recurring && alert.triggered_at.is_some_and(|t| within(t, now, i64::from(alert.cooldown_mins) * 60));
        let hit = crossed(alert.direction, trigger, previous, current);
        if hit && cooling && tracks {
            continue;
        }
        if hit && !cooling {
            // Retain the old baseline when dispatch fails so a later poll can retry.
            if !notify(alert, current) {
                continue;
            }
            alert.triggered_at = Some(now);
            alert.triggered_price = Some(current);
            if alert.recurring {
                prices.insert(alert.id, current);
                alert.reference = Some(current);
            } else {
                alert.enabled = false;
                prices.remove(&alert.id);
                if !tracks {
                    alert.reference = None;
                }
            }
            changed = true;
        } else {
            prices.insert(alert.id, current);
            let waiting = |p: f64| if alert.direction == Direction::Above { p < trigger } else { p > trigger };
            let switched = !tracks && alert.reference.is_none_or(|r| waiting(r) != waiting(current));
            if switched || new_day || alert.kind.trails() && extreme(alert.direction, current, reference) {
                alert.reference = Some(current);
                changed = true;
            }
        }
        if day.is_some() && alert.reference.is_some() && (new_day || alert.day_base.is_none()) {
            alert.day_base = day;
            changed = true;
        }
    }
    changed
}

fn seen(alert: &PriceAlert, obs: &Observed) -> Option<f64> {
    if !alert.regular_only {
        return Some(obs.price);
    }
    (obs.session == Session::Regular && valid(obs.regular)).then_some(obs.regular)
}

fn extreme(direction: Direction, current: f64, reference: f64) -> bool {
    match direction {
        Direction::Below => current > reference,
        Direction::Above => current < reference,
    }
}

pub(super) fn describe(alert: &PriceAlert, symbol: &str, current: f64, currency: &str) -> String {
    let up = alert.direction == Direction::Above;
    let level = alert.level;
    let px = |v: f64| format!("{v:.*}", crate::desktop::tray::price_digits(v).max(4));
    let reference = px(alert.reference.unwrap_or(current));
    let (side, extreme) = if up { ("above", "low") } else { ("below", "high") };
    let moved = if up { "up" } else { "down" };
    let what = match alert.kind {
        AlertKind::Price => format!("{} your {} alert", if up { "at or above" } else { "at or below" }, px(level)),
        AlertKind::DayPercent => format!("{moved} {level}% from yesterday's close"),
        AlertKind::ArmedPercent => format!("{moved} {level}% since armed at {reference}"),
        AlertKind::TrailPercent => format!("{level}% {side} its {reference} {extreme}"),
        AlertKind::TrailAmount => format!("{level} {currency} {side} its {reference} {extreme}"),
        _ => String::new(),
    };
    format!("{symbol} is {} {currency}, {what}.", px(current))
}
