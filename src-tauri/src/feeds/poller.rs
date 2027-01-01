//! Background quote polling. Runs for the life of the app, window or not.

use std::sync::Arc;
use std::time::Duration;

use tauri::{AppHandle, Emitter};

use crate::feeds::quote::{self, Session};
use crate::settings::RefreshMode;
use crate::state::{lock, now_secs, QuoteState, Shared};

fn next_delay(mode: RefreshMode, session: Option<Session>, visible: bool, alerts: Option<bool>, failures: u32, now: i64) -> Duration {
    let low_power = mode == RefreshMode::LowPower && !visible;
    let seconds = if failures > 0 {
        (15u64 << failures.min(5)).min(300)
    } else {
        match (session, low_power) {
            (Some(Session::Regular), false) => 15,
            (Some(Session::Regular), true) => 60,
            (Some(Session::Pre | Session::Post), false) => 60,
            (Some(Session::Pre | Session::Post), true) => 300,
            (Some(Session::Closed), low) => {
                let every = if low { 1800 } else { 900 };
                every - now.rem_euclid(every as i64) as u64
            }
            (None, _) => 60,
        }
    };
    Duration::from_secs(match alerts {
        Some(true) if failures > 0 => 15u64 << (failures - 1).min(3),
        Some(false) if failures > 0 => seconds.min(120),
        Some(trading) => seconds.min(if trading { 15 } else { 60 }),
        None => seconds,
    })
}

fn woke_from_sleep(now: i64, expected: i64) -> bool {
    now.saturating_sub(expected) > 30
}

async fn wait(shared: &Shared, delay: Duration, failures: u32) -> bool {
    let deadline = tokio::time::Instant::now() + delay;
    let mut probe_at = tokio::time::Instant::now() + Duration::from_secs(15);
    // A reachable host answering with errors is not a recovery, so keep the backoff.
    let (mut unreachable, mut answered) = (false, false);
    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() { return false; }
        let slice = remaining.min(Duration::from_secs(5));
        let expected = now_secs() + slice.as_secs() as i64;
        tokio::select! {
            _ = shared.wake.notified() => return true,
            _ = tokio::time::sleep(slice) => {}
        }
        if woke_from_sleep(now_secs(), expected) { return false; }
        let now = tokio::time::Instant::now();
        if now >= deadline { return false; }
        if failures > 0 && !answered && now >= probe_at {
            probe_at = now + Duration::from_secs(15);
            let expected = now_secs() + 3;
            tokio::select! {
                _ = shared.wake.notified() => return true,
                _ = tokio::time::sleep_until(deadline) => return false,
                response = shared.http.head("https://query1.finance.yahoo.com")
                    .timeout(Duration::from_secs(3)).send() => {
                    if (response.is_ok() && unreachable) || woke_from_sleep(now_secs(), expected) { return false; }
                    answered = response.is_ok();
                    unreachable = !answered;
                }
            }
        }
    }
}

/// Sends the current quote state to every open window.
pub fn emit(app: &AppHandle, shared: &Shared) {
    let q: QuoteState = lock(&shared.quote).clone();
    let _ = app.emit("quote", q);
    crate::desktop::ticker::emit(app, shared);
}

async fn refresh_logo(shared: &Shared, symbol: &str) -> bool {
    let have = lock(&shared.logo).as_ref().is_some_and(|(s, _)| s == symbol);
    if have {
        return false;
    }
    let bytes = crate::company::logo::get(&shared.http, symbol).await;
    *lock(&shared.logo) = Some((symbol.to_string(), bytes));
    true
}

pub fn spawn(app: AppHandle, shared: Arc<Shared>) {
    tauri::async_runtime::spawn(async move {
        let mut failures = 0u32;
        let mut last = String::new();
        loop {
            let symbol = shared.symbol();
            if symbol != last {
                failures = 0;
                last.clone_from(&symbol);
            }
            let revision = shared.revision();
            let provider = crate::feeds::provider::Provider::current(&shared);
            let result = provider.fetch_quote(&shared.http, &symbol, now_secs()).await;
            lock(&shared.connections).quote.record(&result, now_secs());
            let mut fresh = result.as_ref().ok().cloned();
            if fresh.as_ref().is_some_and(|q| q.source != "yahoo") && lock(&shared.settings).alerts.iter().any(|a| a.enabled && a.symbol == symbol) {
                fresh = quote::fetch_quote(&shared.http, &symbol, now_secs()).await.ok();
            }
            // The symbol may have changed while fetching; drop stale results.
            if shared.symbol() != symbol || shared.revision() != revision {
                continue;
            }
            let session = {
                let settings = lock(&shared.settings);
                if settings.symbol != symbol || shared.revision() != revision { continue; }
                let mut q = lock(&shared.quote);
                match result {
                    Ok(mut quote) => {
                        failures = 0;
                        if let Some(old) = &q.quote { crate::feeds::live::carry(&mut quote, old, now_secs()); }
                        shared.live.seed(&mut quote);
                        let session = quote.session;
                        *q = QuoteState { quote: Some(quote), error: None, updated_at: now_secs() };
                        Some(session)
                    }
                    Err(e) => {
                        failures += 1;
                        log::warn!("quote {symbol}: {e}");
                        q.error = Some(e);
                        None
                    }
                }
            };
            crate::desktop::tray::update(&app, &shared);
            emit(&app, &shared);
            let trading = crate::alerts::poll(&app, &shared, &symbol, fresh.as_ref()).await;
            crate::alerts::alert_events::poll(&app, &shared).await;
            if refresh_logo(&shared, &symbol).await { crate::desktop::tray::update(&app, &shared); }

            let visible = crate::desktop::window::get(&app).is_some_and(|w| crate::desktop::window::shown(&w));
            let delay = {
                let settings = lock(&shared.settings);
                next_delay(settings.refresh_mode, session, visible, settings.alerts.iter().any(|a| a.enabled).then_some(trading), failures, now_secs())
            };
            if wait(&shared, delay, failures).await { failures = 0; }
        }
    });
}

pub fn spawn_chart_alert_tick(app: AppHandle, shared: Arc<Shared>) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(15)).await;
            if lock(&shared.settings).background_chart_alerts {
                let _ = app.emit_to(crate::desktop::window::LABEL, "chart-alerts-tick", ());
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn delays() {
        for mode in [RefreshMode::Balanced, RefreshMode::LowPower] {
            for visible in [false, true] {
                for (session, balanced, low) in [
                    (Some(Session::Regular), 15, 60),
                    (Some(Session::Pre), 60, 300),
                    (Some(Session::Post), 60, 300),
                    (Some(Session::Closed), 900, 1800),
                    (None, 60, 60),
                ] {
                    for (failures, backoff, alerting) in [(0, 0, 15), (1, 30, 15), (2, 60, 30), (3, 120, 60), (4, 240, 120), (5, 300, 120), (10, 300, 120), (u32::MAX, 300, 120)] {
                        let expected = if failures > 0 { backoff }
                            else if mode == RefreshMode::LowPower && !visible { low } else { balanced };
                        assert_eq!(next_delay(mode, session, visible, None, failures, 0), Duration::from_secs(expected));
                        assert_eq!(next_delay(mode, session, visible, Some(true), failures, 0), Duration::from_secs(alerting));
                        assert_eq!(next_delay(mode, session, visible, Some(false), failures, 0), Duration::from_secs(expected.min(if failures > 0 { 120 } else { 60 })));
                    }
                }
            }
        }
        assert_eq!(next_delay(RefreshMode::Balanced, Some(Session::Closed), true, None, 0, 1000), Duration::from_secs(800));
        assert_eq!(next_delay(RefreshMode::LowPower, Some(Session::Closed), false, None, 0, 1000), Duration::from_secs(800));
    }

    #[test]
    fn only_a_wake_up_resets_the_backoff() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        let wait = |delay| tauri::async_runtime::block_on(wait(&shared, delay, 4));
        assert!(!wait(Duration::from_millis(20)));
        shared.wake.notify_one();
        assert!(wait(Duration::from_secs(120)));
    }

    #[test]
    fn detects_wall_clock_jump() {
        assert!(!woke_from_sleep(105, 105));
        assert!(!woke_from_sleep(135, 105));
        assert!(woke_from_sleep(136, 105));
        assert!(woke_from_sleep(3705, 105));
        assert!(!woke_from_sleep(90, 105));
    }
}
