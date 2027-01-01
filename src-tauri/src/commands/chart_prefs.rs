use std::sync::Arc;

use tauri::State;

use crate::feeds::quote;
use crate::settings::{validate_indicators, ChartLayout, ChartMode, ChartScale, ChartTimeZone, IndicatorConfig, IndicatorPreset, Settings};
use crate::state::{lock, Shared};

#[tauri::command]
pub fn set_range(shared: State<'_, Arc<Shared>>, range: String) -> Result<(), String> {
    if quote::interval_for(&range).is_none() {
        return Err(format!("unknown range {range}"));
    }
    shared.update_settings(|s| {
        if !quote::interval_supported(&range, &s.interval) {
            s.interval = "auto".into();
        }
        s.range = range;
    });
    Ok(())
}

#[tauri::command]
pub fn set_interval(shared: State<'_, Arc<Shared>>, interval: String) -> Result<(), String> {
    if interval != "auto" && !quote::interval_supported(&lock(&shared.settings).range, &interval) {
        return Err(format!("unknown interval {interval}"));
    }
    shared.update_settings(|s| {
        crate::settings::remember_interval(&mut s.recent_intervals, &interval);
        s.interval = interval;
    });
    Ok(())
}

#[tauri::command]
pub fn set_chart_mode(shared: State<'_, Arc<Shared>>, mode: ChartMode) {
    shared.update_settings(|s| s.chart_mode = mode);
}

#[tauri::command]
pub fn set_chart_scale(shared: State<'_, Arc<Shared>>, scale: ChartScale) {
    shared.update_settings(|s| s.chart_scale = scale);
}

#[tauri::command]
pub fn set_chart_extended_hours(shared: State<'_, Arc<Shared>>, enabled: bool) {
    shared.update_settings(|s| s.chart_extended_hours = enabled);
}

#[tauri::command]
pub fn set_chart_overnight(shared: State<'_, Arc<Shared>>, enabled: bool) {
    shared.update_settings(|s| s.chart_overnight = enabled);
}

#[tauri::command]
pub fn set_chart_shade_sessions(shared: State<'_, Arc<Shared>>, enabled: bool) {
    shared.update_settings(|s| s.chart_shade_sessions = enabled);
}

#[tauri::command]
pub fn set_chart_time_zone(shared: State<'_, Arc<Shared>>, zone: ChartTimeZone) {
    shared.update_settings(|s| s.chart_time_zone = zone);
}

#[tauri::command]
pub fn set_chart_layout(shared: State<'_, Arc<Shared>>, layout: ChartLayout) -> Result<ChartLayout, String> {
    let layout = layout.cleaned()?;
    shared.update_settings(|s| {
        crate::settings::remember_interval(&mut s.recent_intervals, &layout.interval);
        s.chart_layout = layout.clone();
    });
    Ok(layout)
}

fn edit_indicators(shared: &Shared, edit: impl FnOnce(&mut Settings) -> Result<(), String>) -> Result<Settings, String> {
    let mut settings = lock(&shared.settings);
    let mut next = settings.clone();
    edit(&mut next)?;
    validate_indicators(&next.indicators, &next.indicator_presets)?;
    shared.save(&next).map_err(|e| format!("Could not save indicators: {e}"))?;
    *settings = next.clone();
    Ok(next)
}

#[tauri::command]
pub fn set_indicators(shared: State<'_, Arc<Shared>>, config: IndicatorConfig) -> Result<IndicatorConfig, String> {
    Ok(edit_indicators(&shared, |s| { s.indicators = config; Ok(()) })?.indicators)
}

#[tauri::command]
pub fn save_indicator_preset(shared: State<'_, Arc<Shared>>, name: String, extra: Option<serde_json::Value>) -> Result<Vec<IndicatorPreset>, String> {
    Ok(edit_indicators(&shared, |s| s.save_indicator_template(&name, extra))?.indicator_presets)
}

#[tauri::command]
pub fn rename_indicator_preset(shared: State<'_, Arc<Shared>>, from: String, to: String) -> Result<Vec<IndicatorPreset>, String> {
    Ok(edit_indicators(&shared, |s| s.rename_indicator_preset(&from, &to))?.indicator_presets)
}

#[tauri::command]
pub fn delete_indicator_preset(shared: State<'_, Arc<Shared>>, name: String) -> Result<Vec<IndicatorPreset>, String> {
    Ok(edit_indicators(&shared, |s| s.delete_indicator_preset(&name))?.indicator_presets)
}

fn edit_drawings(shared: &Shared, symbol: String, drawings: Vec<crate::settings::Drawing>) -> Result<(), String> {
    let mut settings = lock(&shared.settings);
    let mut next = settings.clone();
    let symbol = symbol.trim().to_uppercase();
    if symbol.is_empty() { return Err("Invalid drawing symbol.".into()); }
    if drawings.is_empty() { next.drawings.remove(&symbol); }
    else { next.drawings.insert(symbol, drawings); }
    crate::settings::validate_drawings(&next.drawings)?;
    shared.save(&next).map_err(|e| format!("Could not save drawings: {e}"))?;
    *settings = next;
    Ok(())
}

#[tauri::command]
pub fn set_drawings(shared: State<'_, Arc<Shared>>, symbol: String, drawings: Vec<crate::settings::Drawing>) -> Result<(), String> {
    edit_drawings(&shared, symbol, drawings)
}

#[cfg(test)]
mod tests {
    use super::*;
    use super::super::init::init_payload;

    #[test]
    fn drawing_edits_validate_and_persist_atomically() {
        use crate::settings::{Drawing, DrawingPoint};
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        let d = Drawing { id: 1, kind: "hline".into(), points: vec![DrawingPoint { t: 100, price: 10.0 }], text: String::new(), color: "#ef4444".into(), width: 2, dashed: true, locked: true, hidden: true, created: 0, edited: 0, icon: String::new(), visible: Vec::new() };
        edit_drawings(&shared, "aapl".into(), vec![d.clone()]).unwrap();
        let saved = Settings::load(&shared.settings_path);
        assert_eq!(saved.drawings["AAPL"], vec![d.clone()]);
        assert_eq!(init_payload(&shared).drawings, saved.drawings);
        let mut invalid = Vec::new();
        let mut bad = d.clone(); bad.kind = "fib".into(); invalid.push(vec![bad]);
        for kind in ["hline", "text", "trend"] {
            let mut bad = d.clone(); bad.kind = kind.into(); bad.points.clear(); invalid.push(vec![bad]);
        }
        for price in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            let mut bad = d.clone(); bad.points[0].price = price; invalid.push(vec![bad]);
        }
        for text in ["".to_string(), " ".into(), "x".repeat(201)] {
            let mut bad = d.clone(); bad.kind = "text".into(); bad.text = text; invalid.push(vec![bad]);
        }
        for kind in ["hline", "trend"] {
            let mut bad = d.clone(); bad.kind = kind.into(); bad.text = "no".into();
            if kind == "trend" { bad.points.push(bad.points[0].clone()); }
            invalid.push(vec![bad]);
        }
        for count in [0, 1, 501] {
            let mut bad = d.clone(); bad.kind = "pen".into(); bad.points = vec![d.points[0].clone(); count]; invalid.push(vec![bad]);
        }
        let mut bad = d.clone(); bad.kind = "pen".into(); bad.points.push(bad.points[0].clone()); bad.text = "no".into(); invalid.push(vec![bad]);
        for color in ["red", "#12345", "#12345g"] {
            let mut bad = d.clone(); bad.color = color.into(); invalid.push(vec![bad]);
        }
        let mut bad = d.clone(); bad.width = 9; invalid.push(vec![bad]);
        invalid.push(vec![d.clone(), d.clone()]);
        invalid.push((0..201).map(|id| Drawing { id, ..d.clone() }).collect());
        for drawings in invalid {
            assert!(edit_drawings(&shared, "AAPL".into(), drawings).is_err());
            assert_eq!(*lock(&shared.settings), saved);
            assert_eq!(Settings::load(&shared.settings_path), saved);
        }
        assert!(edit_drawings(&shared, " ".into(), vec![]).is_err());
        let mut text = d.clone(); text.kind = "text".into(); text.text = "?".repeat(200);
        let mut trend = d.clone(); trend.id = 2; trend.kind = "trend".into(); trend.points.push(trend.points[0].clone());
        let mut pen = d.clone(); pen.id = 3; pen.kind = "pen".into(); pen.points = vec![d.points[0].clone(); 500];
        edit_drawings(&shared, "AAPL".into(), vec![text, trend, pen]).unwrap();
        edit_drawings(&shared, "AAPL".into(), vec![]).unwrap();
        assert!(Settings::load(&shared.settings_path).drawings.is_empty());
        {
            let mut settings = lock(&shared.settings);
            settings.drawings = (0..500).map(|i| (format!("S{i}"), vec![d.clone()])).collect();
            settings.save(&shared.settings_path).unwrap();
        }
        let saved = Settings::load(&shared.settings_path);
        assert!(edit_drawings(&shared, "NEW".into(), vec![d.clone()]).is_err());
        assert_eq!(*lock(&shared.settings), saved);
        assert_eq!(Settings::load(&shared.settings_path), saved);
        edit_drawings(&shared, "S0".into(), vec![d.clone()]).unwrap();
        let blocker = dir.path().join("file");
        std::fs::write(&blocker, "not a directory").unwrap();
        let shared = Shared::new(blocker.join("settings.json"), Default::default());
        assert!(edit_drawings(&shared, "AAPL".into(), vec![d]).is_err());
        assert!(lock(&shared.settings).drawings.is_empty());
    }

    #[test]
    fn indicator_edits_persist_and_rejections_leave_settings_unchanged() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        edit_indicators(&shared, |s| { s.indicators.rsi.length = 7; s.save_indicator_preset("Custom") }).unwrap();
        let saved = Settings::load(&shared.settings_path);
        assert_eq!(saved.indicators.rsi.length, 7);
        assert_eq!(init_payload(&shared).indicators, saved.indicators);
        assert_eq!(init_payload(&shared).indicator_presets, saved.indicator_presets);
        assert!(edit_indicators(&shared, |s| { s.indicators.rsi.length = 0; Ok(()) }).is_err());
        assert_eq!(*lock(&shared.settings), saved);
        assert_eq!(Settings::load(&shared.settings_path), saved);
        edit_indicators(&shared, |s| s.delete_indicator_preset("Custom")).unwrap();
        assert!(Settings::load(&shared.settings_path).indicator_presets.is_empty());
        let blocker = dir.path().join("file");
        std::fs::write(&blocker, "not a directory").unwrap();
        let shared = Shared::new(blocker.join("settings.json"), Default::default());
        assert!(edit_indicators(&shared, |s| { s.indicators.rsi.length = 7; Ok(()) }).is_err());
        assert_eq!(lock(&shared.settings).indicators, IndicatorConfig::default());
    }
}
