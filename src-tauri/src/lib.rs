//! tickr: a tray stock ticker with a chart window behind a global hotkey.

pub mod ai;
pub mod alerts;
pub mod analysis;
pub mod bars;
pub mod commands;
pub mod company;
pub mod desktop;
pub mod feeds;
pub mod market;
pub mod paper;
pub mod settings;
pub mod state;

use std::sync::Arc;

use tauri::plugin::TauriPlugin;
use tauri::{Emitter, Manager, RunEvent, Wry};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy};

use crate::ai::assist;
use crate::alerts::{alert_center, alert_tray, notify};
use crate::desktop::{autostart, chartwin, crash, hotkey, quickquote, ticker, tray, updater, web, window};
use crate::feeds::{alpaca, connections, depth, live, poller, stream, webfetch};
use crate::market::universe;
use crate::paper::{broker, paper_journal};
use crate::settings::{backup, portfolio, watchmeta, Settings};
use crate::state::{lock, Shared};

/// Rotating file in the app log dir, so bug reports have something to attach.
/// Dev builds also log to stdout.
fn log_plugin() -> TauriPlugin<Wry> {
    let mut b = tauri_plugin_log::Builder::new()
        .clear_targets()
        .target(Target::new(TargetKind::LogDir { file_name: None }))
        .level(log::LevelFilter::Info)
        .level_for("tungstenite", log::LevelFilter::Warn)
        .level_for("tokio_tungstenite", log::LevelFilter::Warn)
        .max_file_size(1_000_000)
        .rotation_strategy(RotationStrategy::KeepSome(2))
        .timezone_strategy(TimezoneStrategy::UseLocal);
    if cfg!(debug_assertions) {
        b = b.target(Target::new(TargetKind::Stdout)).level(log::LevelFilter::Debug);
    }
    b.build()
}

/// Release builds abort on panic with no console; log the message first.
fn log_panics() {
    let prev = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        log::error!("{info}");
        crash::on_panic(info);
        prev(info);
    }));
}

pub fn run() {
    log_panics();
    let settings_path = settings::settings_path();
    let shared = Arc::new(Shared::new(settings_path.clone(), Settings::load(&settings_path)));
    let autostarted = std::env::args().any(|a| a == "--autostarted");

    let app = tauri::Builder::default()
        .plugin(log_plugin())
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| window::open(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--autostarted"])))
        .plugin(hotkey::plugin())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .manage(shared.clone())
        .manage(depth::Depth::default())
        .invoke_handler(web::guard(tauri::generate_handler![
            commands::init::get_init,
            connections::get_connections,
            connections::retry_connection,
            connections::get_diagnostics,
            crash::set_save_crash_reports,
            crash::report_ui_error,
            crash::clear_crash_reports,
            commands::preferences::set_tour_seen,
            commands::provider::get_data_provider,
            commands::provider::set_data_provider,
            commands::provider::clear_alpaca_keys,
            commands::provider::test_alpaca,
            commands::chart_data::get_chart,
            commands::chart_data::get_history,
            commands::chart_prefs::set_chart_extended_hours,
            commands::chart_prefs::set_chart_overnight,
            commands::chart_prefs::set_chart_shade_sessions,
            commands::chart_prefs::set_chart_time_zone,
            commands::chart_prefs::set_chart_layout,
            commands::chart_data::analyze,
            commands::chart_prefs::set_indicators,
            commands::chart_prefs::save_indicator_preset,
            commands::chart_prefs::delete_indicator_preset,
            commands::chart_prefs::rename_indicator_preset,
            commands::symbol::search,
            commands::symbol::set_symbol,
            commands::symbol::open_chart_window,
            commands::symbol::refresh_quote,
            commands::chart_prefs::set_range,
            commands::chart_prefs::set_interval,
            commands::chart_prefs::set_drawings,
            commands::alerts::send_notification,
            alert_center::get_alert_center,
            alert_center::set_alert_sound,
            alert_center::clear_alert_history,
            alert_center::add_webhook,
            alert_center::delete_webhook,
            alert_center::test_webhook,
            alert_center::add_group_alert,
            alert_center::set_group_alert_enabled,
            alert_center::delete_group_alert,
            commands::chart_data::get_older,
            commands::chart_data::get_dividends,
            commands::chart_data::clear_bar_cache,
            commands::chart_data::import_bars,
            commands::chart_data::list_bar_imports,
            commands::chart_data::delete_bar_import,
            commands::chart_data::get_bars,
            alpaca::get_trades,
            commands::preferences::set_theme,
            commands::preferences::set_text_size,
            commands::preferences::set_palette,
            commands::chart_prefs::set_chart_mode,
            commands::preferences::set_refresh_mode,
            commands::preferences::set_background_chart_alerts,
            commands::preferences::set_paper_alpaca,
            broker::broker_state,
            broker::broker_place,
            broker::broker_cancel,
            commands::preferences::set_stream_ms,
            commands::chart_prefs::set_chart_scale,
            commands::preferences::set_hotkey,
            commands::preferences::export_settings,
            commands::preferences::import_settings,
            commands::preferences::set_keybinds,
            commands::preferences::set_dots,
            commands::ai::get_ai_config,
            commands::ai::test_ai,
            commands::ai::set_ai_config,
            commands::ai::clear_ai_key,
            commands::alerts::add_alert,
            commands::alerts::snooze_alert,
            commands::alerts::get_quiet,
            commands::alerts::set_quiet,
            commands::alerts::set_utc_offset,
            commands::alerts::set_alert_enabled,
            commands::alerts::update_alert,
            commands::alerts::duplicate_alert,
            commands::alerts::delete_alert,
            commands::symbol::get_logo,
            commands::symbol::open_logo_credit,
            commands::company::get_analyst,
            commands::company::get_earnings,
            commands::company::get_rating_changes,
            commands::company::get_stats,
            commands::company::get_financials,
            commands::market::get_market,
            commands::market::get_heatmap,
            commands::market::get_peers,
            commands::company::get_options,
            commands::company::get_ownership,
            commands::company::get_filings,
            commands::company::get_sec_email,
            commands::company::set_sec_email,
            commands::watchlist::set_watchlist,
            commands::watchlist::set_groups,
            commands::watchlist::set_watchlist_sort,
            commands::watchlist::set_watchlist_view,
            commands::watchlist::set_watchlist_columns,
            watchmeta::get_watch_meta,
            watchmeta::set_watch_meta,
            commands::watchlist::get_watch_quotes,
            commands::screener::get_screener_data,
            commands::screener::get_sp500_symbols,
            universe::get_universe_symbols,
            universe::get_region_universe,
            commands::screener::get_screener_fundamentals,
            commands::screener::set_screen_columns,
            commands::screener::get_iv_ranks,
            commands::screener::save_screen,
            commands::screener::delete_screen,
            commands::market::get_news,
            commands::market::get_news_feed,
            commands::market::open_news,
            commands::market::get_events,
            commands::watchlist::get_watch_calendar,
            commands::market::get_market_calendar,
            commands::market::get_ipo_calendar,
            commands::market::set_event_filter,
            commands::market::analyze_event,
            commands::paper::get_paper,
            commands::paper::save_paper,
            commands::paper::reset_paper,
            paper::paper_accounts,
            paper::create_paper_account,
            paper::rename_paper_account,
            paper::switch_paper_account,
            paper::delete_paper_account,
            commands::paper::practice_runs,
            commands::paper::save_practice_run,
            commands::paper::delete_practice_run,
            paper_journal::get_paper_journal,
            paper_journal::annotate_paper_trade,
            paper_journal::add_paper_snapshot,
            paper_journal::paper_snapshot,
            paper_journal::delete_paper_snapshot,
            assist::ai_ask,
            tray::get_tray_options,
            tray::set_tray_mode,
            alert_tray::get_alert_mode,
            alert_tray::set_alert_mode,
            alert_tray::ack_alerts,
            ticker::set_mini_ticker,
            quickquote::get_quote_hotkey,
            quickquote::set_quote_hotkey,
            quickquote::close_quick_quote,
            quickquote::quick_quote_open,
            backup::get_backup_schedule,
            backup::set_backup_schedule,
            backup::run_backup_now,
            backup::set_backup_local,
            portfolio::get_portfolio,
            portfolio::set_portfolio,
            live::chart_quote,
            live::live_watch,
            chartwin::set_chart_view,
            webfetch::fetch_public,
            depth::depth_open,
            depth::depth_step,
            depth::depth_close,
            web::web_open,
            web::web_place,
            web::web_act,
            web::web_close,
        ]))
        .on_window_event(window::on_event)
        .setup(move |app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            log::info!("tickr {} starting", app.package_info().version);
            let handle = app.handle().clone();
            crash::configure(handle.path().app_log_dir().ok().map(|d| d.join("crashes")), lock(&shared.settings).save_crash_reports);

            // Before the tray, so its first tooltip can report a failure.
            let teller = handle.clone();
            let _ = shared.on_save_failed.set(Box::new(move |error| {
                let _ = teller.emit("save-failed", error);
            }));
            let hk = lock(&shared.settings).hotkey.clone();
            if let Err(e) = hotkey::register(&handle, &hk) {
                log::warn!("hotkey: {e}");
                *lock(&shared.hotkey_error) = Some(e);
            }
            quickquote::register_saved(&handle, &shared);
            autostart::sync(&handle, &shared);
            tray::build(&handle)?;
            alert_tray::listen_clicks(&handle);
            poller::spawn(handle.clone(), shared.clone());
            poller::spawn_chart_alert_tick(handle.clone(), shared.clone());
            notify::spawn_digest(handle.clone(), shared.clone());
            stream::spawn(handle.clone(), shared.clone());
            updater::spawn(handle.clone(), shared.clone());
            ticker::spawn(handle.clone(), shared.clone());
            tray::spawn_rotation(handle.clone(), shared.clone());
            backup::spawn(shared.clone());
            ticker::sync(&handle, &shared);
            notify::show_broken_files(&handle);

            if !autostarted && !lock(&shared.settings).start_hidden {
                window::open(&handle);
            } else if lock(&shared.settings).background_chart_alerts {
                window::preload(&handle);
            }
            chartwin::restore(&handle, &shared);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tickr");

    app.run(|app, event| match event {
        // Closing the window must not quit the tray app.
        RunEvent::ExitRequested { api, code: None, .. } => api.prevent_exit(),
        RunEvent::ExitRequested { .. } => window::persist_all(app.state::<Arc<Shared>>().inner()),
        _ => {}
    });
}
