use std::sync::Arc;

use base64::Engine;
use serde::Serialize;
use tauri::State;

use crate::alerts::PriceAlert;
use crate::company::analyst::Consensus;
use crate::feeds::quote::{self, Chart};
use crate::settings::{ChartLayout, ChartMode, ChartScale, ChartTimeZone, Dots, EventFilter, Group, IndicatorConfig, IndicatorPreset, Keybinds, Palette, RefreshMode, SavedScreen, Theme, WatchlistColumns, WatchlistSort, WatchlistView, DEFAULT_HOTKEY};
use crate::state::{lock, now_secs, QuoteState, Shared};
use super::provider::{provider_payload, DataProvider};

#[derive(Serialize)]
pub struct Init {
    data_provider: DataProvider,
    symbol: String,
    range: String,
    interval: String,
    theme: Theme,
    text_size: u16,
    palette: Palette,
    chart_mode: ChartMode,
    refresh_mode: RefreshMode,
    background_chart_alerts: bool,
    paper_alpaca: bool,
    stream_ms: u64,
    chart_scale: ChartScale,
    chart_extended_hours: bool,
    chart_overnight: bool,
    chart_shade_sessions: bool,
    chart_time_zone: ChartTimeZone,
    chart_layout: ChartLayout,
    hotkey: String,
    default_hotkey: &'static str,
    /// Why the hotkey is not registered, if it is not.
    hotkey_error: Option<String>,
    quote: QuoteState,
    /// Last chart viewed, when it matches the current symbol, range and interval.
    pub(super) chart: Option<Chart>,
    /// Logo data URI; only meaningful when `logo_known`.
    logo: Option<String>,
    logo_known: bool,
    /// Analyst consensus; only meaningful when `analyst_known`.
    analyst: Option<Consensus>,
    analyst_known: bool,
    /// Starred symbols, in order.
    watchlist: Vec<String>,
    groups: Vec<Group>,
    watchlist_sort: WatchlistSort,
    watchlist_view: WatchlistView,
    watchlist_columns: WatchlistColumns,
    pub(super) screens: Vec<SavedScreen>,
    screen_columns: Vec<String>,
    event_filter: EventFilter,
    keybinds: Keybinds,
    dots: Dots,
    pub(super) indicators: IndicatorConfig,
    pub(super) drawings: std::collections::HashMap<String, Vec<crate::settings::Drawing>>,
    pub(super) indicator_presets: Vec<IndicatorPreset>,
    alerts: Vec<PriceAlert>,
    recent_symbols: Vec<String>,
    recent_intervals: Vec<String>,
    tour_seen: bool,
}

pub(super) fn data_uri(png: &[u8]) -> String {
    format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png))
}

/// Everything the window needs for its first frame. Also injected into the
/// page before it loads, so a re-created window renders without waiting.
pub fn init_payload(shared: &Shared) -> Init {
    let s = lock(&shared.settings).clone();
    let chart = lock(&shared.last_chart)
        .clone()
        .filter(|c| c.meta.symbol.eq_ignore_ascii_case(&s.symbol) && c.range == s.range
            && quote::resolve_interval(&s.range, quote::base_interval(&s.range, &s.interval), s.chart_extended_hours).is_some_and(|(i, p)| c.interval == i && c.extended == p)
            && c.overnight == (s.chart_overnight && crate::feeds::provider::overnight_applies(c)));
    let logo = lock(&shared.logo).clone().filter(|(sym, _)| *sym == s.symbol);
    let analyst = shared.analysts.cached(&s.symbol, now_secs());
    Init {
        data_provider: provider_payload(shared),
        symbol: s.symbol,
        range: s.range,
        interval: s.interval,
        theme: s.theme,
        text_size: s.text_size,
        palette: s.palette,
        chart_mode: s.chart_mode,
        refresh_mode: s.refresh_mode,
        background_chart_alerts: s.background_chart_alerts,
        paper_alpaca: s.paper_alpaca,
        stream_ms: s.stream_ms,
        chart_scale: s.chart_scale,
        chart_extended_hours: s.chart_extended_hours,
        chart_overnight: s.chart_overnight,
        chart_shade_sessions: s.chart_shade_sessions,
        chart_time_zone: s.chart_time_zone,
        chart_layout: s.chart_layout,
        hotkey: s.hotkey,
        default_hotkey: DEFAULT_HOTKEY,
        hotkey_error: lock(&shared.hotkey_error).clone(),
        quote: lock(&shared.quote).clone(),
        chart,
        logo_known: logo.is_some(),
        logo: logo.and_then(|(_, b)| b).map(|b| data_uri(&b)),
        analyst_known: analyst.is_some(),
        analyst: analyst.flatten(),
        watchlist: s.watchlist,
        groups: s.groups,
        watchlist_sort: s.watchlist_sort,
        watchlist_view: s.watchlist_view,
        watchlist_columns: s.watchlist_columns,
        screens: s.screens,
        screen_columns: s.screen_columns,
        event_filter: s.event_filter,
        keybinds: s.keybinds,
        dots: s.dots,
        indicators: s.indicators,
        drawings: s.drawings,
        indicator_presets: s.indicator_presets,
        alerts: s.alerts,
        recent_symbols: s.recent_symbols,
        recent_intervals: s.recent_intervals,
        tour_seen: s.tour_seen,
    }
}

#[tauri::command]
pub fn get_init(shared: State<'_, Arc<Shared>>) -> Init {
    init_payload(&shared)
}

#[cfg(test)]
mod tests {
    use crate::settings::Settings;
    use super::*;

    #[test]
    fn event_filter_is_saved_cleaned_and_sent_to_the_window() {
        use crate::settings::EventImportance;
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        assert_eq!(init_payload(&shared).event_filter, EventFilter::default());
        let filter = EventFilter { countries: vec!["gb".into(), "US".into()], importance: EventImportance::High }.cleaned().unwrap();
        shared.update_settings(|s| s.event_filter = filter.clone());
        assert_eq!(init_payload(&shared).event_filter, filter);
        assert_eq!(Settings::load(&shared.settings_path).event_filter.countries, ["GB", "US"]);
    }

    #[test]
    fn init_chart_matches_resolved_interval() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        let mut chart = quote::parse_chart(include_bytes!("../../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
        chart.extended = true;
        *lock(&shared.last_chart) = Some(chart.clone());
        for interval in ["auto", "5m", "invalid"] {
            lock(&shared.settings).interval = interval.into();
            assert!(init_payload(&shared).chart.is_some());
        }
        lock(&shared.settings).interval = "10m".into();
        assert!(init_payload(&shared).chart.is_some());
        lock(&shared.settings).interval = "60m".into();
        assert!(init_payload(&shared).chart.is_none());
        lock(&shared.settings).interval = "5m".into();
        lock(&shared.settings).chart_extended_hours = false;
        assert!(init_payload(&shared).chart.is_none());
        chart.extended = false;
        *lock(&shared.last_chart) = Some(chart);
        assert!(init_payload(&shared).chart.is_some());
        lock(&shared.settings).chart_extended_hours = true;
        assert!(init_payload(&shared).chart.is_none());
    }
}
