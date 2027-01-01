use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DrawingPoint {
    pub t: i64,
    pub price: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Drawing {
    pub id: u32,
    pub kind: String,
    pub points: Vec<DrawingPoint>,
    pub text: String,
    #[serde(default)]
    pub color: String,
    #[serde(default)]
    pub width: u8,
    #[serde(default)]
    pub dashed: bool,
    #[serde(default)]
    pub locked: bool,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default)]
    pub created: i64,
    #[serde(default)]
    pub edited: i64,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub icon: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub visible: Vec<String>,
}

const PEN_MAX_POINTS: usize = 500;
const BARS_PATTERN_MAX_POINTS: usize = 480;
const DRAWING_ICONS: [&str; 8] = ["check", "cross", "star", "flag", "question", "exclamation", "up", "down"];
const DRAWING_INTERVALS: [&str; 4] = ["minutes", "hours", "days", "weeks"];

pub fn validate_drawings(map: &HashMap<String, Vec<Drawing>>) -> Result<(), String> {
    if map.len() > 500 { return Err("At most 500 symbols can have drawings.".into()); }
    for (symbol, drawings) in map {
        if symbol.is_empty() || symbol != &symbol.to_uppercase() { return Err("Invalid drawing symbol.".into()); }
        validate_drawing_list(drawings)?;
    }
    Ok(())
}

pub fn validate_drawing_list(drawings: &[Drawing]) -> Result<(), String> {
    if drawings.len() > 200 { return Err("At most 200 drawings per symbol.".into()); }
    let mut ids = HashSet::new();
    for d in drawings {
        let valid = match d.kind.as_str() {
            "hline" | "text" | "avwap" | "vline" | "hray" | "note" | "arrowup" | "arrowdown" | "icon" | "pricelabel" => d.points.len() == 1,
            "trend" | "rect" | "ray" | "fib" | "arrow" | "prange" | "drange" | "vprofile" | "callout" | "gannfan" | "fibfan" | "fibtime" | "ellipse" | "fibcircle" | "fibarc" | "gannbox" | "trendangle" | "infoline" => d.points.len() == 2,
            "position" => matches!(d.points.len(), 2 | 4),
            "channel" | "fibext" | "pitchfork" | "measuredmove" | "fibchannel" | "schiff" | "modschiff" | "triangle" | "arc" | "curve" => d.points.len() == 3,
            "corrective" | "abcd" => d.points.len() == 4,
            "xabcd" | "headshoulders" => d.points.len() == 5,
            "impulse" | "threedrives" => d.points.len() == 6,
            "barspattern" => (4..=BARS_PATTERN_MAX_POINTS).contains(&d.points.len()) && d.points.len().is_multiple_of(4),
            "pen" | "polyline" | "brush" => (2..=PEN_MAX_POINTS).contains(&d.points.len()),
            _ => return Err("Unknown drawing kind.".into()),
        };
        if !valid { return Err("Invalid drawing points.".into()); }
        if d.points.iter().any(|p| !p.price.is_finite()) { return Err("Invalid drawing price.".into()); }
        let max_text = if d.kind == "note" { 2000 } else { 200 };
        if d.text.chars().count() > max_text || (if d.kind == "text" || d.kind == "note" || d.kind == "callout" { d.text.trim().is_empty() } else { !d.text.is_empty() }) { return Err("Invalid drawing text.".into()); }
        if !ids.insert(d.id) { return Err("Duplicate drawing ID.".into()); }
        let hex = d.color.len() == 7 && d.color.starts_with('#') && d.color[1..].bytes().all(|b| b.is_ascii_hexdigit());
        if !(d.color.is_empty() || hex) || d.width > 8 { return Err("Invalid drawing style.".into()); }
        if (d.kind == "icon") != DRAWING_ICONS.contains(&d.icon.as_str()) { return Err("Invalid drawing icon.".into()); }
        if d.visible.len() > DRAWING_INTERVALS.len() || d.visible.iter().enumerate().any(|(i, v)| !DRAWING_INTERVALS.contains(&v.as_str()) || d.visible[..i].contains(v)) { return Err("Invalid drawing visibility.".into()); }
    }
    Ok(())
}
