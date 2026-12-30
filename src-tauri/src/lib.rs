//! tickr: a tray stock ticker with a chart window behind a global hotkey.

pub mod alpaca;
pub mod provider;
pub mod stream;
pub mod ai;
pub mod analysis;
pub mod barcache;
pub mod barimport;
pub mod broker;
pub mod alerts;
pub mod alert_center;
pub mod alert_events;
pub mod alert_tray;
pub mod econ_alerts;
pub mod notify;
pub mod analyst;
pub mod autostart;
pub mod backup;
pub mod calendar;
pub mod chartwin;
pub mod commands;
pub mod connections;
pub mod crash;
pub mod csvchart;
pub mod depth;
pub mod earnings;
pub mod events;
pub mod financials;
pub mod fundamentals;
pub mod grades;
pub mod hotkey;
pub mod ivrank;
pub mod live;
pub mod logo;
pub mod market;
pub mod marketcal;
pub mod options;
pub mod ownership;
pub mod sec;
pub mod news;
pub mod paper;
pub mod paper_journal;
pub mod assist;
pub mod poller;
pub mod portfolio;
pub mod practice;
pub mod quote;
pub mod quickquote;
pub mod screener;
pub mod sentiment;
pub mod settings;
pub mod sp500;
pub mod stats;
pub mod state;
pub mod ticker;
pub mod tray;
pub mod trayicon;
pub mod universe;
pub mod updater;
pub mod watchmeta;
pub mod web;
pub mod webfetch;
pub mod window;

use std::sync::Arc;

use tauri::plugin::TauriPlugin;
use tauri::{Manager, RunEvent, Wry};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy};

use crate::settings::Settings;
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
            commands::get_init,
            connections::get_connections,
            connections::retry_connection,
            connections::get_diagnostics,
            crash::set_save_crash_reports,
            crash::report_ui_error,
            crash::clear_crash_reports,
            commands::set_tour_seen,
            commands::get_data_provider,
            commands::set_data_provider,
            commands::clear_alpaca_keys,
            commands::test_alpaca,
            commands::get_chart,
            commands::get_history,
            commands::set_chart_extended_hours,
            commands::set_chart_overnight,
            commands::set_chart_shade_sessions,
            commands::set_chart_time_zone,
            commands::set_chart_layout,
            commands::analyze,
            commands::set_indicators,
            commands::save_indicator_preset,
            commands::delete_indicator_preset,
            commands::rename_indicator_preset,
            commands::search,
            commands::set_symbol,
            commands::open_chart_window,
            commands::refresh_quote,
            commands::set_range,
            commands::set_interval,
            commands::set_drawings,
            commands::send_notification,
            alert_center::get_alert_center,
            alert_center::set_alert_sound,
            alert_center::clear_alert_history,
            alert_center::add_webhook,
            alert_center::delete_webhook,
            alert_center::test_webhook,
            alert_center::add_group_alert,
            alert_center::set_group_alert_enabled,
            alert_center::delete_group_alert,
            commands::get_older,
            commands::get_dividends,
            commands::clear_bar_cache,
            commands::import_bars,
            commands::list_bar_imports,
            commands::delete_bar_import,
            commands::get_bars,
            alpaca::get_trades,
            commands::set_theme,
            commands::set_text_size,
            commands::set_palette,
            commands::set_chart_mode,
            commands::set_refresh_mode,
            commands::set_background_chart_alerts,
            commands::set_paper_alpaca,
            broker::broker_state,
            broker::broker_place,
            broker::broker_cancel,
            commands::set_stream_ms,
            commands::set_chart_scale,
            commands::set_hotkey,
            commands::export_settings,
            commands::import_settings,
            commands::set_keybinds,
            commands::set_dots,
            commands::get_ai_config,
            commands::test_ai,
            commands::set_ai_config,
            commands::clear_ai_key,
            commands::add_alert,
            commands::snooze_alert,
            commands::get_quiet,
            commands::set_quiet,
            commands::set_utc_offset,
            commands::set_alert_enabled,
            commands::update_alert,
            commands::duplicate_alert,
            commands::delete_alert,
            commands::get_logo,
            commands::open_logo_credit,
            commands::get_analyst,
            commands::get_earnings,
            commands::get_rating_changes,
            commands::get_stats,
            commands::get_financials,
            commands::get_market,
            commands::get_heatmap,
            commands::get_peers,
            commands::get_options,
            commands::get_ownership,
            commands::get_filings,
            commands::get_sec_email,
            commands::set_sec_email,
            commands::set_watchlist,
            commands::set_groups,
            commands::set_watchlist_sort,
            commands::set_watchlist_view,
            commands::set_watchlist_columns,
            watchmeta::get_watch_meta,
            watchmeta::set_watch_meta,
            commands::get_watch_quotes,
            commands::get_screener_data,
            commands::get_sp500_symbols,
            universe::get_universe_symbols,
            universe::get_region_universe,
            commands::get_screener_fundamentals,
            commands::set_screen_columns,
            commands::get_iv_ranks,
            commands::save_screen,
            commands::delete_screen,
            commands::get_news,
            commands::get_news_feed,
            commands::open_news,
            commands::get_events,
            commands::get_watch_calendar,
            commands::get_market_calendar,
            commands::get_ipo_calendar,
            commands::set_event_filter,
            commands::analyze_event,
            commands::get_paper,
            commands::save_paper,
            commands::reset_paper,
            paper::paper_accounts,
            paper::create_paper_account,
            paper::rename_paper_account,
            paper::switch_paper_account,
            paper::delete_paper_account,
            commands::practice_runs,
            commands::save_practice_run,
            commands::delete_practice_run,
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
            if let Some(text) = settings::broken_notice() {
                notify::show(&handle, false, "tickr · saved data problem".into(), text, "");
            }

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
