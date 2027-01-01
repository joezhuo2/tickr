use super::*;

#[test]
fn display_settings() {
    let defaults = Settings::default();
    let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA","chart_mode":"candles"}"#).unwrap();
    for s in [&defaults, &old] {
        assert_eq!(s.theme, Theme::System);
        assert_eq!(s.text_size, 100);
        assert_eq!(s.palette, Palette::Standard);
    }
    for percent in [100, 110, 125, 150] {
        assert!(validate_text_size(percent).is_ok());
        let s = Settings { theme: Theme::Dark, text_size: percent, palette: Palette::Accessible, ..defaults.clone() };
        assert_eq!(serde_json::from_str::<Settings>(&serde_json::to_string(&s).unwrap()).unwrap(), s);
    }
    for percent in [0, 99, 101, 111, 126, 151, u16::MAX] {
        assert!(validate_text_size(percent).is_err());
        assert!(serde_json::from_str::<Settings>(&format!(r#"{{"text_size":{percent}}}"#)).is_err());
    }
}

#[test]
fn indicator_validation() {
    let defaults = IndicatorConfig::default();
    assert!(validate_indicators(&defaults, &[]).is_ok());
    let invalid: Vec<fn(&mut IndicatorConfig)> = vec![
        |c| c.sma[0].length = 0, |c| c.sma[0].length = 501,
        |c| c.ema[0].length = 0, |c| c.ema[0].length = 501,
        |c| c.rsi.length = 0, |c| c.rsi.length = 501,
        |c| c.bollinger.length = 0, |c| c.bollinger.length = 501,
        |c| c.macd.fast = 0, |c| c.macd.fast = 501,
        |c| c.macd.slow = 0, |c| c.macd.slow = 501,
        |c| c.macd.signal = 0, |c| c.macd.signal = 501,
        |c| c.macd.fast = c.macd.slow, |c| c.macd.fast = c.macd.slow + 1,
        |c| c.bollinger.k = 0.49, |c| c.bollinger.k = 5.01,
        |c| c.bollinger.k = f64::NAN, |c| c.bollinger.k = f64::INFINITY,
        |c| c.sma = vec![c.sma[0].clone(); 9], |c| c.ema = vec![c.ema[0].clone(); 9],
        |c| c.vwap_bands = -1.0, |c| c.vwap_bands = 5.5,
        |c| c.opening_range.minutes = 0, |c| c.opening_range.minutes = 241,
        |c| c.opening_range.extension = -0.1, |c| c.opening_range.extension = f64::NAN,
        |c| c.chart_patterns_off = vec!["pentagon_top".into()],
        |c| c.patterns_on = vec!["pentagon_top".into()],
        |c| c.patterns_on = vec!["nr7".into(); 65],
        |c| c.chart_patterns_off = vec!["double_top".into(); CHART_PATTERN_KINDS.len() + 1],
        |c| c.patterns_off = vec!["bull_flag".into()],
        |c| c.patterns_off = vec!["doji".into(); 65],
    ];
    for edit in invalid {
        let mut c = defaults.clone(); edit(&mut c);
        assert!(validate_indicators(&c, &[]).is_err(), "{c:?}");
    }
    for color in ["red", "ffffff", "#fff", "#1234567", "#gg1234", "#???"] {
        for field in 0..8 {
            let mut c = defaults.clone();
            let dest = match field { 0 => &mut c.sma[0].color, 1 => &mut c.ema[0].color,
                2 => &mut c.bollinger.color, 3 => &mut c.vwap.color, 4 => &mut c.rsi.color,
                5 => &mut c.macd.color, 6 => &mut c.opening_range.color, _ => &mut c.macd.signal_color };
            *dest = color.into();
            assert!(validate_indicators(&c, &[]).is_err());
        }
    }
    let mut c = defaults.clone();
    c.sma = vec![LengthIndicator { length: 500, color: "#aB09fF".into(), visible: false }; 8];
    c.ema.clear(); c.rsi.length = 1; c.bollinger.k = 0.5;
    assert!(validate_indicators(&c, &[]).is_ok());
    c.bollinger.k = 5.0;
    assert!(validate_indicators(&c, &[]).is_ok());
    c.chart_patterns_off = CHART_PATTERN_KINDS.iter().map(|k| k.to_string()).collect();
    c.patterns_off = vec!["doji".into(), "three_white_soldiers".into()];
    c.patterns_on = vec!["mat_hold".into(), "bullish_gartley".into()];
    assert!(validate_indicators(&c, &[]).is_ok());
}

#[test]
fn indicator_templates_keep_studies_rename_and_load_old_presets() {
    let old: Settings = serde_json::from_str(r#"{"indicator_presets":[{"name":"Old","config":{}}]}"#).unwrap();
    assert_eq!(old.indicator_presets[0].extra, None);
    assert!(!serde_json::to_string(&old).unwrap().contains("extra"));
    let mut s = Settings::default();
    let extra = serde_json::json!({ "studies": { "kama": true }, "settings": {}, "pine": { "1": false } });
    s.save_indicator_template("Swing", Some(extra.clone())).unwrap();
    assert_eq!(s.indicator_presets[0].extra, Some(extra));
    assert!(s.save_indicator_template("Bad", Some(serde_json::json!([1]))).is_err());
    assert!(s.save_indicator_template("Big", Some(serde_json::json!({ "x": "y".repeat(MAX_TEMPLATE_EXTRA) }))).is_err());
    s.save_indicator_preset("Daily").unwrap();
    assert!(s.rename_indicator_preset("Swing", "Daily").is_err());
    assert!(s.rename_indicator_preset("Missing", "New").is_err());
    s.rename_indicator_preset(" Swing ", "Weekly").unwrap();
    assert_eq!(s.indicator_presets.iter().map(|p| p.name.as_str()).collect::<Vec<_>>(), ["Weekly", "Daily"]);
    assert!(s.indicator_presets[0].extra.is_some());
}

#[test]
fn indicator_presets_overwrite_delete_and_limits() {
    let mut s = Settings::default();
    s.save_indicator_preset("  Daily  ").unwrap();
    s.indicators.rsi.length = 7;
    s.save_indicator_preset("Daily").unwrap();
    assert_eq!(s.indicator_presets.len(), 1);
    assert_eq!(s.indicator_presets[0].config.rsi.length, 7);
    assert_eq!(s.indicator_presets[0].name, "Daily");
    s.delete_indicator_preset(" Daily ").unwrap();
    assert!(s.drawings.is_empty());
    assert!(s.indicator_presets.is_empty());
    for name in [" ".to_string(), "x".repeat(41)] { assert!(s.save_indicator_preset(&name).is_err()); }
    s.save_indicator_preset(&"?".repeat(40)).unwrap();
    for n in 1..50 { s.save_indicator_preset(&n.to_string()).unwrap(); }
    assert!(s.save_indicator_preset("overflow").is_err());
    assert_eq!(s.indicator_presets.len(), 50);
    s.save_indicator_preset("1").unwrap();
    let mut too_many = s.indicator_presets.clone();
    too_many.push(too_many[0].clone());
    assert!(validate_indicators(&s.indicators, &too_many).is_err());
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    s.save(&p).unwrap();
    assert_eq!(Settings::load(&p), s);
}

#[test]
fn defaults_and_roundtrip() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("sub/settings.json");
    let s = Settings::load(&p);
    assert_eq!(s.symbol, "AAPL");
    assert_eq!(s.hotkey, DEFAULT_HOTKEY);
    let s2 = Settings { symbol: "MSFT".into(), chart_mode: ChartMode::Candles, refresh_mode: RefreshMode::LowPower, chart_scale: ChartScale::Log, ..s };
    s2.save(&p).unwrap();
    assert_eq!(Settings::load(&p), s2);
}

#[test]
fn chart_scale_reads_indexed() {
    let s: Settings = serde_json::from_str(r#"{"chart_scale":"indexed"}"#).unwrap();
    assert_eq!(s.chart_scale, ChartScale::Indexed);
    assert_eq!(serde_json::to_value(ChartScale::Indexed).unwrap(), serde_json::json!("indexed"));
}

#[test]
fn partial_file_fills_defaults() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    std::fs::write(&p, r#"{"symbol": "NVDA", "chart_mode": "candles"}"#).unwrap();
    let s = Settings::load(&p);
    assert_eq!(s.symbol, "NVDA");
    assert_eq!(s.chart_mode, ChartMode::Candles);
    assert_eq!(s.refresh_mode, RefreshMode::Balanced);
    assert_eq!(s.chart_scale, ChartScale::Linear);
    assert_eq!(s.interval, "auto");
    assert_eq!(s.indicators, IndicatorConfig::default());
    assert!(s.drawings.is_empty());
    assert!(s.indicator_presets.is_empty());
    assert!(s.unload_on_minimize);
    assert!(!s.background_chart_alerts);
    assert!(!s.paper_alpaca);
    assert!(s.groups.is_empty());
    assert!(s.screens.is_empty());
    assert!(s.auto_update);
    assert!(s.alerts.is_empty());
    assert!(s.ai_news);
    assert!(s.recent_symbols.is_empty());
    assert!(s.recent_intervals.is_empty());
    assert!(!s.save_crash_reports);
    assert!(s.tour_seen);
    assert!(!Settings::load(&dir.path().join("missing.json")).tour_seen);
}

#[test]
fn one_bad_value_keeps_the_rest_and_a_copy() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    let text = r#"{"symbol":"NVDA","watchlist":["AAPL","MSFT"],"chart_mode":"hologram","tour_seen":true,
        "keybinds":{"refresh":"F5","search":7},
        "alerts":[{"id":1,"symbol":"AAPL","direction":"above","level":10.0,"enabled":true,"triggered_at":null},
            {"id":2,"symbol":"AAPL","direction":"above","level":10.0,"enabled":true,"triggered_at":null,"kind":"from_the_future"}],
        "drawings":{"AAPL":[{"id":1,"kind":"hline","points":[{"t":1,"price":2.0}],"text":""},{"id":2}]}}"#;
    std::fs::write(&p, text).unwrap();
    let s = Settings::load(&p);
    assert_eq!((s.symbol.as_str(), s.chart_mode, s.tour_seen), ("NVDA", ChartMode::Line, true));
    assert_eq!(s.watchlist, ["AAPL", "MSFT"]);
    assert_eq!(s.keybinds.refresh, "F5");
    assert_eq!(s.alerts[0].id, 1);
    assert_eq!(s.drawings["AAPL"].len(), 1);
    assert_eq!(std::fs::read_to_string(p.with_extension("invalid.json")).unwrap(), text);
    assert!(broken_notice().unwrap().contains("settings.json"));
}

#[test]
fn a_file_that_cannot_be_opened_is_never_overwritten() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    std::fs::create_dir(&p).unwrap();
    assert_eq!(Settings::load(&p), Settings::default());
    std::fs::remove_dir(&p).unwrap();
    std::fs::write(&p, "real").unwrap();
    assert!(Settings::default().save(&p).is_err());
    assert_eq!(std::fs::read_to_string(&p).unwrap(), "real");
}

#[test]
fn a_broken_file_without_a_copy_is_never_overwritten() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    std::fs::write(&p, "{\"symbol\":\"NV").unwrap();
    std::fs::create_dir(p.with_extension("invalid.json")).unwrap();
    assert_eq!(Settings::load(&p), Settings::default());
    assert!(Settings::default().save(&p).is_err());
    assert_eq!(std::fs::read_to_string(&p).unwrap(), "{\"symbol\":\"NV");
}

#[test]
fn unparsable_settings_are_copied_before_defaults_replace_them() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    std::fs::write(&p, "{\"symbol\":\"NV").unwrap();
    let s = Settings::load(&p);
    assert_eq!(s, Settings::default());
    s.save(&p).unwrap();
    assert_eq!(std::fs::read_to_string(p.with_extension("invalid.json")).unwrap(), "{\"symbol\":\"NV");
}

#[cfg(windows)]
#[test]
fn a_file_held_by_another_program_for_a_moment_is_still_read_and_saved() {
    use std::os::windows::fs::OpenOptionsExt;
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    let s = Settings { symbol: "NVDA".into(), ..Settings::default() };
    s.save(&p).unwrap();
    let hold = || {
        let file = std::fs::OpenOptions::new().read(true).share_mode(0).open(&p).unwrap();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(60));
            drop(file);
        })
    };
    let held = hold();
    assert_eq!(Settings::load(&p), s);
    held.join().unwrap();
    let held = hold();
    Settings { symbol: "MSFT".into(), ..s }.save(&p).unwrap();
    held.join().unwrap();
    assert_eq!(Settings::load(&p).symbol, "MSFT");
}

#[test]
fn remembers_custom_intervals_only() {
    let mut recent = Vec::new();
    for interval in ["auto", "5m", "60m", "1d", "1mo", "45m", "4h", "45m"] { remember_interval(&mut recent, interval); }
    assert_eq!(recent, ["45m", "4h"]);
    let old: Settings = serde_json::from_str(r#"{"interval":"15m","range":"5d"}"#).unwrap();
    assert_eq!(old.interval, "15m");
    assert!(old.recent_intervals.is_empty());
}

#[test]
fn recent_symbols_move_to_front_dedupe_and_cap() {
    let mut recent = vec!["AAPL".to_string(), "MSFT".to_string(), "NVDA".to_string()];
    push_recent(&mut recent, "NVDA");
    assert_eq!(recent, ["NVDA", "AAPL", "MSFT"]);
    push_recent(&mut recent, "TSLA");
    assert_eq!(recent, ["TSLA", "NVDA", "AAPL", "MSFT"]);
    for n in 0..20 { push_recent(&mut recent, &format!("S{n}")); }
    assert_eq!(recent.len(), MAX_RECENT_SYMBOLS);
    assert_eq!(recent[0], "S19");
}

#[test]
fn partial_keybinds_and_dots_fill_defaults() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    std::fs::write(&p, r#"{"keybinds": {"refresh": "F5"}, "dots": {"news": false}}"#).unwrap();
    let s = Settings::load(&p);
    assert_eq!(s.keybinds.refresh, "F5");
    assert_eq!(s.keybinds.chart_mode, "c");
    assert_eq!(s.keybinds.chart_scale, "l");
    assert_eq!(s.keybinds.chart_interval, "i");
    assert_eq!(s.keybinds.draw_level, "1");
    assert_eq!(s.keybinds.draw_trend, "2");
    assert_eq!(s.keybinds.draw_text, "3");
    assert_eq!(s.keybinds.draw_ruler, "4");
    assert_eq!(s.keybinds.draw_pen, "5");
    assert_eq!([&s.keybinds.draw_rect, &s.keybinds.draw_ray, &s.keybinds.draw_fib, &s.keybinds.draw_position, &s.keybinds.draw_avwap, &s.keybinds.draw_note], ["[", "]", ";", "'", "/", "`"]);
    assert_eq!(s.keybinds.chart_split, "j");
    assert!(s.keybinds.draw_eraser.is_empty() && s.keybinds.draw_pricelabel.is_empty());
    assert_eq!(s.keybinds.new_window, "=");
    assert_eq!(s.keybinds.chart_replay, "y");
    assert_eq!(s.keybinds.practice, "q");
    assert_eq!(s.keybinds.paper, "h");
    assert_eq!(s.keybinds.backtest, ".");
    assert_eq!(s.keybinds.settings, ",");
    assert_eq!(s.keybinds.toggle_watchlist, "w");
    assert_eq!(s.keybinds.watchlist, "x");
    assert_eq!(s.keybinds.options, "o");
    assert_eq!(s.keybinds.options_side, "u");
    assert_eq!(s.keybinds.options_expiry, "d");
    assert_eq!(s.keybinds.add_watchlist, "f");
    assert_eq!(s.keybinds.next_group, "g");
    assert_eq!(s.keybinds.previous_symbol, "b");
    assert_eq!([&s.keybinds.toggle_opening_range, &s.keybinds.toggle_levels, &s.keybinds.toggle_volume_ma, &s.keybinds.toggle_volume_profile], ["6", "7", "8", "9"]);
    assert_eq!(s.keybinds.zen_mode, "F11");
    assert_eq!(s.keybinds.indicators, "");
    assert_eq!((s.keybinds.extended_hours.as_str(), s.keybinds.stats.as_str()), ("F4", "F2"));
    assert!(s.keybinds.go_to_date.is_empty() && s.keybinds.screener.is_empty());
    assert_eq!(s.keybinds.shortcuts, "?");
    assert!(!s.dots.news);
    assert!(s.dots.earnings && s.dots.analysts);
}

#[test]
fn groups_roundtrip() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    let s = Settings {
        watchlist: vec!["AAPL".into(), "BTC-USD".into()],
        groups: vec![Group { name: "Crypto".into(), symbols: vec!["BTC-USD".into()] }],
        ..Settings::default()
    };
    s.save(&p).unwrap();
    assert_eq!(Settings::load(&p), s);
}

#[test]
fn watchlist_sort_defaults_and_roundtrip() {
    let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
    assert_eq!(old.watchlist_sort, WatchlistSort { key: WatchlistSortKey::Change, dir: WatchlistSortDir::Desc });
    let partial: Settings = serde_json::from_str(r#"{"watchlist_sort":{"key":"volume"}}"#).unwrap();
    assert_eq!(partial.watchlist_sort, WatchlistSort { key: WatchlistSortKey::Volume, dir: WatchlistSortDir::Desc });
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    let s = Settings { watchlist_sort: WatchlistSort { key: WatchlistSortKey::Price, dir: WatchlistSortDir::Asc }, ..Settings::default() };
    s.save(&p).unwrap();
    assert_eq!(Settings::load(&p), s);
}

#[test]
fn watchlist_view_defaults_and_roundtrip() {
    let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
    assert_eq!(old.watchlist_view, WatchlistView::Cards);
    let heatmap: Settings = serde_json::from_str(r#"{"watchlist_view":"heatmap"}"#).unwrap();
    assert_eq!(heatmap.watchlist_view, WatchlistView::Heatmap);
    assert_eq!(serde_json::to_value(WatchlistView::Heatmap).unwrap(), serde_json::json!("heatmap"));
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    let s = Settings { watchlist_view: WatchlistView::Heatmap, ..Settings::default() };
    s.save(&p).unwrap();
    assert_eq!(Settings::load(&p), s);
}

#[test]
fn watchlist_columns_default_and_roundtrip() {
    let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA","watchlist_view":"heatmap"}"#).unwrap();
    assert_eq!(old.watchlist_columns, WatchlistColumns::default());
    assert!(!old.watchlist_columns.score && !old.watchlist_columns.iv_rank);
    let partial: Settings = serde_json::from_str(r#"{"watchlist_view":"table","watchlist_columns":{"rsi":true,"bogus":1}}"#).unwrap();
    assert_eq!(partial.watchlist_view, WatchlistView::Table);
    assert_eq!(partial.watchlist_columns, WatchlistColumns { rsi: true, ..WatchlistColumns::default() });
    assert_eq!(
        serde_json::to_value(WatchlistColumns { score: true, iv_rank: true, ..WatchlistColumns::default() }).unwrap(),
        serde_json::json!({"score": true, "rsi": false, "earnings": false, "iv_rank": true, "range_52w": false, "extended": false})
    );
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    let s = Settings { watchlist_view: WatchlistView::Table, watchlist_columns: WatchlistColumns { score: true, rsi: true, earnings: true, iv_rank: true, range_52w: true, extended: true }, ..Settings::default() };
    s.save(&p).unwrap();
    assert_eq!(Settings::load(&p), s);
}

#[test]
fn chart_session_settings_default_and_roundtrip() {
    let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
    assert!(old.chart_extended_hours);
    assert!(!old.chart_overnight);
    assert!(old.chart_shade_sessions);
    assert_eq!(old.chart_time_zone, ChartTimeZone::Exchange);
    let local: Settings = serde_json::from_str(r#"{"chart_extended_hours":false,"chart_shade_sessions":false,"chart_time_zone":"local"}"#).unwrap();
    assert!(!local.chart_extended_hours);
    assert!(!local.chart_shade_sessions);
    assert_eq!(local.chart_time_zone, ChartTimeZone::Local);
    assert_eq!(serde_json::to_value(ChartTimeZone::Local).unwrap(), serde_json::json!("local"));
    assert!(serde_json::from_str::<Settings>(r#"{"chart_time_zone":"utc"}"#).is_err());
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    let s = Settings { chart_extended_hours: false, chart_overnight: true, chart_shade_sessions: false, chart_time_zone: ChartTimeZone::Local, show_extended: false, ..Settings::default() };
    s.save(&p).unwrap();
    assert_eq!(Settings::load(&p), s);
    assert!(!Settings::load(&p).show_extended);
}

#[test]
fn chart_layout_defaults_for_old_settings_and_roundtrips() {
    let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
    assert_eq!(old.chart_layout, ChartLayout::default());
    assert!(!old.chart_layout.split);
    assert_eq!(old.chart_layout.orientation, SplitOrientation::Side);
    assert!(!old.chart_layout.sync_range);
    assert_eq!(old.chart_layout.interval, "auto");
    let partial: Settings = serde_json::from_str(r#"{"chart_layout":{"split":true,"orientation":"stacked"}}"#).unwrap();
    assert!(partial.chart_layout.split);
    assert_eq!(partial.chart_layout.orientation, SplitOrientation::Stacked);
    assert!(partial.chart_layout.symbol.is_empty() && partial.chart_layout.range.is_empty());
    assert!(serde_json::from_str::<Settings>(r#"{"chart_layout":{"orientation":"diagonal"}}"#).is_err());
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    let s = Settings {
        chart_layout: ChartLayout { split: true, orientation: SplitOrientation::Stacked, sync_range: true, symbol: "MSFT".into(), range: "1y".into(), interval: "1d".into() },
        ..Settings::default()
    };
    s.save(&p).unwrap();
    assert_eq!(Settings::load(&p), s);
    assert_eq!(serde_json::to_value(&s.chart_layout).unwrap()["orientation"], serde_json::json!("stacked"));
}

#[test]
fn chart_layout_cleaning_normalizes_and_rejects() {
    let layout = |symbol: &str, range: &str, interval: &str| ChartLayout { symbol: symbol.into(), range: range.into(), interval: interval.into(), ..ChartLayout::default() };
    assert_eq!(layout(" brk-b ", "1y", "1d").cleaned().unwrap().symbol, "BRK-B");
    assert_eq!(layout("", "", "auto").cleaned().unwrap(), ChartLayout::default());
    assert!(layout("^GSPC", "5d", "15m").cleaned().is_ok());
    assert_eq!(layout("fred:dgs10", "5y", "1d").cleaned().unwrap().symbol, "FRED:DGS10");
    assert!(layout("A B", "1y", "auto").cleaned().is_err());
    assert!(layout(&"A".repeat(33), "1y", "auto").cleaned().is_err());
    assert!(layout("AAPL", "2y", "auto").cleaned().is_err());
    assert!(layout("AAPL", "1y", "5m").cleaned().is_err());
    assert!(layout("AAPL", "", "1d").cleaned().is_err());
    assert!(layout("AAPL", "5d", "45m").cleaned().is_ok());
    assert!(layout("AAPL", "1y", "4h").cleaned().is_ok());
    assert!(layout("AAPL", "1y", "2d").cleaned().is_ok());
    assert!(layout("AAPL", "1mo", "2d").cleaned().is_err());
    assert!(layout("AAPL", "5d", "7x").cleaned().is_err());
}

#[test]
fn event_filter_defaults_for_old_settings_and_roundtrips() {
    let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
    assert_eq!(old.event_filter, EventFilter { countries: vec!["US".into()], importance: EventImportance::All });
    let partial: Settings = serde_json::from_str(r#"{"event_filter":{"importance":"key"}}"#).unwrap();
    assert_eq!(partial.event_filter, EventFilter { countries: vec!["US".into()], importance: EventImportance::High });
    let medium: Settings = serde_json::from_str(r#"{"event_filter":{"importance":"medium"}}"#).unwrap();
    assert_eq!(medium.event_filter.importance, EventImportance::Medium);
    let all: Settings = serde_json::from_str(r#"{"event_filter":{"countries":[]}}"#).unwrap();
    assert!(all.event_filter.countries.is_empty());
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    let s = Settings { event_filter: EventFilter { countries: vec!["EU".into(), "GB".into()], importance: EventImportance::High }, ..Settings::default() };
    s.save(&p).unwrap();
    assert_eq!(Settings::load(&p), s);
    assert_eq!(serde_json::to_value(&s.event_filter).unwrap(), serde_json::json!({"countries":["EU","GB"],"importance":"high"}));
}

#[test]
fn event_filter_cleaning_normalizes_and_rejects() {
    let filter = |countries: &[&str]| EventFilter { countries: countries.iter().map(|c| c.to_string()).collect(), importance: EventImportance::High };
    let cleaned = filter(&[" gb ", "US", "us", "eu"]).cleaned().unwrap();
    assert_eq!(cleaned.countries, ["EU", "GB", "US"]);
    assert_eq!(cleaned.importance, EventImportance::High);
    assert!(filter(&[]).cleaned().unwrap().countries.is_empty());
    for bad in ["", "U", "USAA", "U1", "U S", "\u{e9}\u{e9}"] {
        assert!(filter(&[bad]).cleaned().is_err(), "{bad:?}");
    }
    let many: Vec<String> = (0..101).map(|i| format!("{}{}", (b'A' + (i / 26) as u8) as char, (b'A' + (i % 26) as u8) as char)).collect();
    assert!(EventFilter { countries: many.clone(), importance: EventImportance::All }.cleaned().is_err());
    assert_eq!(EventFilter { countries: many[..100].to_vec(), importance: EventImportance::All }.cleaned().unwrap().countries.len(), 100);
}

fn rule(kind: &str, op: ScreenOp, value: f64) -> ScreenRule {
    ScreenRule { kind: kind.into(), op, value, value2: None, values: Vec::new() }
}

#[test]
fn screens_default_for_old_settings_and_roundtrip() {
    let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
    assert!(old.screens.is_empty());
    let saved: Settings = serde_json::from_str(
        r#"{"screens":[{"name":"Oversold","rules":[{"kind":"rsi","op":"below","value":30},{"kind":"sma","op":"above","value":200}]}]}"#,
    )
    .unwrap();
    assert_eq!(saved.screens[0].rules[1], rule("sma", ScreenOp::Above, 200.0));
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    saved.save(&p).unwrap();
    assert_eq!(Settings::load(&p), saved);
}

#[test]
fn screens_save_overwrite_delete_and_limits() {
    let mut s = Settings::default();
    let oversold = vec![rule("rsi", ScreenOp::Below, 30.0)];
    s.save_screen("  Oversold  ", oversold.clone()).unwrap();
    s.save_screen("Momentum", vec![rule("change", ScreenOp::Above, -2.5)]).unwrap();
    let wider = vec![rule("rsi", ScreenOp::Below, 35.0), rule("sma", ScreenOp::Above, 50.0)];
    s.save_screen("oversold", wider.clone()).unwrap();
    assert_eq!(s.screens.len(), 2);
    assert_eq!(s.screens[0], SavedScreen { name: "oversold".into(), rules: wider });
    s.delete_screen(" OVERSOLD ");
    assert_eq!(s.screens.iter().map(|x| x.name.as_str()).collect::<Vec<_>>(), ["Momentum"]);
    s.delete_screen("missing");
    assert_eq!(s.screens.len(), 1);

    for name in [" ".to_string(), "x".repeat(41)] {
        assert!(s.save_screen(&name, oversold.clone()).is_err());
    }
    assert!(s.save_screen("Empty", vec![]).is_err());
    assert!(s.save_screen("Many", vec![oversold[0].clone(); 11]).is_err());
    for bad in [
        rule("rsi", ScreenOp::Above, 101.0),
        rule("rsi", ScreenOp::Above, -1.0),
        rule("pe", ScreenOp::Between, 1.0),
        rule("sector", ScreenOp::Is, 0.0),
        rule("Bad Field", ScreenOp::Above, 1.0),
        rule("change", ScreenOp::Below, f64::NAN),
        rule("change", ScreenOp::Below, f64::INFINITY),
    ] {
        assert!(s.save_screen("Bad", vec![bad.clone()]).is_err(), "{bad:?}");
    }
    assert_eq!(s.screens.len(), 1);
    for n in 1..MAX_SCREENS {
        s.save_screen(&n.to_string(), oversold.clone()).unwrap();
    }
    assert!(s.save_screen("overflow", oversold.clone()).is_err());
    s.save_screen("1", oversold).unwrap();
    assert_eq!(s.screens.len(), MAX_SCREENS);
}

#[test]
fn between_and_sector_rules_roundtrip() {
    let mut s = Settings::default();
    let rules = vec![
        ScreenRule { value2: Some(25.0), ..rule("pe", ScreenOp::Between, 10.0) },
        ScreenRule { values: vec!["Technology".into(), "Energy".into()], ..rule("sector", ScreenOp::Any, 0.0) },
    ];
    s.save_screen("Value", rules.clone()).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    s.screen_columns = vec!["pe".into(), "sector".into()];
    s.save(&p).unwrap();
    let loaded = Settings::load(&p);
    assert_eq!(loaded.screens[0].rules, rules);
    assert_eq!(loaded.screen_columns, ["pe", "sector"]);
    let old: Settings = serde_json::from_str(r#"{"symbol":"NVDA"}"#).unwrap();
    assert!(old.screen_columns.is_empty());
}

#[test]
fn alerts_roundtrip_preserves_armed_and_triggered_state() {
    use crate::alerts::{AlertKind, Direction, PriceAlert};
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    let mut s = Settings::default();
    s.alerts.push(PriceAlert { id: 1, symbol: "AAPL".into(), direction: Direction::Above, level: 250.0, enabled: true, triggered_at: None, kind: AlertKind::TrailPercent, reference: Some(251.5), recurring: true, cooldown_mins: 30, regular_only: true, triggered_price: None, snooze_until: Some(9), expires_at: Some(10), day_base: Some(249.0) });
    s.alerts.push(PriceAlert { id: 2, symbol: "BTC-USD".into(), direction: Direction::Below, level: 60000.0, enabled: false, triggered_at: Some(123), kind: AlertKind::Price, reference: None, recurring: false, cooldown_mins: 15, regular_only: false, triggered_price: Some(59999.5), snooze_until: None, expires_at: None, day_base: None });
    s.save(&p).unwrap();
    assert_eq!(Settings::load(&p), s);
}

#[test]
fn settings_file_with_old_alerts_still_loads() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("settings.json");
    std::fs::write(
        &p,
        r#"{"symbol":"NVDA","alerts":[
            {"id":1,"symbol":"AAPL","direction":"above","level":250.0,"enabled":true,"triggered_at":null},
            {"id":2,"symbol":"MSFT","direction":"below","level":300.0,"enabled":false,"triggered_at":1700000000,"kind":"price","recurring":false,"cooldown_mins":15,"regular_only":false}
        ]}"#,
    )
    .unwrap();
    let s = Settings::load(&p);
    assert_eq!(s.symbol, "NVDA");
    assert_eq!(s.alerts.len(), 2);
    assert!(s.alerts[0].enabled);
    assert_eq!(s.alerts[0].triggered_price, None);
    assert_eq!(s.alerts[1].triggered_at, Some(1_700_000_000));
    assert_eq!(s.alerts[1].triggered_price, None);
}

#[test]
fn drawings_take_any_finite_price() {
    let at = |price: f64| validate_drawing_list(&[Drawing { id: 1, kind: "hline".into(), points: vec![DrawingPoint { t: 100, price }], text: String::new(), color: String::new(), width: 0, dashed: false, locked: false, hidden: false, created: 0, edited: 0, icon: String::new(), visible: Vec::new() }]);
    assert!([-37.63, 0.0, 10.0].into_iter().all(|p| at(p).is_ok()));
    assert!([f64::NAN, f64::INFINITY, f64::NEG_INFINITY].into_iter().all(|p| at(p).is_err()));
}

#[test]
fn pattern_drawings_validate_points_and_text() {
    let point = DrawingPoint { t: 100, price: 10.0 };
    let make = |kind: &str, n: usize, text: &str| Drawing { id: 1, kind: kind.into(), points: vec![point.clone(); n], text: text.into(), color: String::new(), width: 0, dashed: false, locked: false, hidden: true, created: 0, edited: 0, icon: String::new(), visible: Vec::new() };
    for (kind, n) in [("arrowup", 1), ("arrowdown", 1), ("corrective", 4), ("xabcd", 5), ("headshoulders", 5), ("impulse", 6)] {
        assert!(validate_drawing_list(&[make(kind, n, "")]).is_ok());
        assert!(validate_drawing_list(&[make(kind, n + 1, "")]).is_err());
        assert!(validate_drawing_list(&[make(kind, n, "x")]).is_err());
    }
    assert!(validate_drawing_list(&[make("callout", 2, "Breakout")]).is_ok());
    let long = "x".repeat(201);
    for (n, text) in [(2, " "), (2, long.as_str()), (1, "x")] {
        assert!(validate_drawing_list(&[make("callout", n, text)]).is_err());
    }
    let old: Drawing = serde_json::from_str(r#"{"id":1,"kind":"hline","points":[{"t":1,"price":2.0}],"text":""}"#).unwrap();
    assert!(!old.hidden && !old.locked);
    assert!(old.icon.is_empty() && old.visible.is_empty());
    assert!(!serde_json::to_string(&old).unwrap().contains("icon"));
    assert!(!serde_json::to_string(&old).unwrap().contains("visible"));
}

#[test]
fn new_drawing_tools_validate_points_icon_width_and_visibility() {
    let point = DrawingPoint { t: 100, price: 10.0 };
    let make = |kind: &str, n: usize| Drawing { id: 1, kind: kind.into(), points: vec![point.clone(); n], text: String::new(), color: String::new(), width: 8, dashed: false, locked: false, hidden: false, created: 0, edited: 0, icon: String::new(), visible: Vec::new() };
    for kind in ["gannfan", "fibfan", "fibtime", "ellipse"] {
        assert!(validate_drawing_list(&[make(kind, 2)]).is_ok());
        assert!(validate_drawing_list(&[make(kind, 3)]).is_err());
    }
    for kind in ["polyline", "brush"] {
        assert!(validate_drawing_list(&[make(kind, 2)]).is_ok());
        assert!(validate_drawing_list(&[make(kind, 500)]).is_ok());
        assert!(validate_drawing_list(&[make(kind, 1)]).is_err());
        assert!(validate_drawing_list(&[make(kind, 501)]).is_err());
    }
    for (kind, n) in [("pricelabel", 1), ("fibcircle", 2), ("fibarc", 2), ("gannbox", 2), ("trendangle", 2), ("infoline", 2), ("fibchannel", 3), ("schiff", 3), ("modschiff", 3), ("triangle", 3), ("arc", 3), ("curve", 3), ("abcd", 4), ("threedrives", 6)] {
        assert!(validate_drawing_list(&[make(kind, n)]).is_ok());
        assert!(validate_drawing_list(&[make(kind, n + 1)]).is_err());
    }
    for (n, ok) in [(4, true), (480, true), (0, false), (2, false), (6, false), (484, false)] {
        assert_eq!(validate_drawing_list(&[make("barspattern", n)]).is_ok(), ok);
    }
    for (n, ok) in [(2, true), (4, true), (3, false)] {
        assert_eq!(validate_drawing_list(&[make("position", n)]).is_ok(), ok);
    }
    let icon = Drawing { icon: "star".into(), ..make("icon", 1) };
    assert!(validate_drawing_list(std::slice::from_ref(&icon)).is_ok());
    assert!(validate_drawing_list(&[make("icon", 1)]).is_err());
    assert!(validate_drawing_list(&[Drawing { icon: "smile".into(), ..icon.clone() }]).is_err());
    assert!(validate_drawing_list(&[Drawing { icon: "star".into(), ..make("hline", 1) }]).is_err());
    assert!(validate_drawing_list(&[Drawing { width: 9, ..make("hline", 1) }]).is_err());
    let visible = |v: &[&str]| Drawing { visible: v.iter().map(|s| s.to_string()).collect(), ..make("hline", 1) };
    assert!(validate_drawing_list(&[visible(&["minutes", "weeks"])]).is_ok());
    assert!(validate_drawing_list(&[visible(&["days", "days"])]).is_err());
    assert!(validate_drawing_list(&[visible(&["seconds"])]).is_err());
    let saved: Drawing = serde_json::from_str(&serde_json::to_string(&icon).unwrap()).unwrap();
    assert_eq!(saved, icon);
}
