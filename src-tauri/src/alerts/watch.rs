use std::collections::HashSet;

use tauri::{AppHandle, Emitter};

use crate::feeds::quote::{self, Quote, Session};
use crate::state::{lock, now_secs, Shared};
use super::{describe, evaluate, Observed};

pub fn emit(app: &AppHandle, shared: &Shared) {
    let alerts = lock(&shared.settings).alerts.clone();
    let _ = app.emit("alerts", alerts);
}

/// Re-check the live configuration after network requests: deleted or paused
/// alerts must not fire from an in-flight quote.
pub fn observe(app: &AppHandle, shared: &Shared, symbol: &str, q: &Quote) {
    let changed;
    let mut fired = false;
    let mut entries = Vec::new();
    let quiet;
    {
        let mut settings = lock(&shared.settings);
        if settings.alert_mode.paused {
            return;
        }
        let mut prices = lock(&shared.alert_prices);
        quiet = crate::alerts::alert_tray::quiet(&settings, now_secs());
        changed = evaluate(
            &mut settings.alerts,
            &mut prices,
            symbol,
            &Observed::new(q),
            now_secs(),
            |alert, current| {
                let body = describe(alert, symbol, current, &q.currency);
                let shown = crate::alerts::notify::show(app, quiet, format!("tickr · {symbol} price alert"), body.clone(), symbol);
                if shown {
                    entries.push(crate::alerts::alert_center::Fired { at: now_secs(), symbol: symbol.to_string(), text: body, price: Some(current) });
                }
                fired |= shown;
                shown
            },
        );
        if fired {
            settings.alert_mode.unseen = Some(symbol.to_string());
        }
        if changed {
            let _ = shared.save(&settings);
        }
    }
    if changed {
        emit(app, shared);
    }
    if fired {
        crate::desktop::tray::update(app, shared);
    }
    crate::alerts::alert_center::deliver(app, shared, entries, quiet);
}

/// Checks the selected symbol's alerts against its streamed quote, so a
/// crossing is caught between polls.
pub fn observe_selected(app: &AppHandle, shared: &Shared, symbol: &str) {
    let quote = lock(&shared.quote).quote.clone().filter(|q| q.symbol == symbol);
    if let Some(q) = quote {
        observe(app, shared, symbol, &q);
    }
}

/// Reuse the selected symbol's fresh quote; fetch other alert symbols once each,
/// at most four at a time. Failed requests leave crossing baselines untouched.
pub async fn poll(app: &AppHandle, shared: &Shared, selected: &str, fresh: Option<&Quote>) -> bool {
    crate::alerts::alert_center::sync_settings(app, shared);
    let symbols: HashSet<_> = {
        let settings = lock(&shared.settings);
        if settings.alert_mode.paused {
            return false;
        }
        settings.alerts.iter().filter(|a| a.enabled && !a.kind.is_event()).map(|a| a.symbol.clone()).collect()
    };
    let mut trading = false;
    if symbols.contains(selected) {
        trading = fresh.is_none_or(|q| q.session != Session::Closed);
        if let Some(q) = fresh {
            observe(app, shared, selected, q);
        }
    }
    let others: Vec<_> = symbols.into_iter().filter(|s| s != selected).collect();
    let wanted = others.len();
    let mut quotes = Vec::new();
    for batch in others.chunks(4) {
        let tasks: Vec<_> = batch
            .iter()
            .map(|symbol| {
                let symbol = symbol.clone();
                let http = shared.http.clone();
                tauri::async_runtime::spawn(async move {
                    let result = quote::fetch_quote(&http, &symbol, now_secs()).await;
                    (symbol, result)
                })
            })
            .collect();
        for task in tasks {
            match task.await {
                Ok((symbol, Ok(q))) => quotes.push((symbol, q)),
                Ok((symbol, Err(e))) => log::warn!("alert quote {symbol}: {e}"),
                Err(e) => log::warn!("alert quote task: {e}"),
            }
        }
    }
    crate::feeds::provider::Provider::current(shared).overlay_quotes(&shared.http, quotes.iter_mut().map(|(_, q)| q).collect()).await;
    for (symbol, q) in &mut quotes {
        shared.live.seed(q);
        observe(app, shared, symbol, q);
    }
    trading || quotes.len() < wanted || quotes.iter().any(|(_, q)| q.session != Session::Closed)
}
