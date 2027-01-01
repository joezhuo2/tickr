use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ScreenOp {
    Above,
    Below,
    Between,
    Is,
    Any,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ScreenRule {
    pub kind: String,
    pub op: ScreenOp,
    #[serde(default)]
    pub value: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value2: Option<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub values: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SavedScreen {
    pub name: String,
    pub rules: Vec<ScreenRule>,
}

pub(super) const MAX_SCREENS: usize = 50;
const MAX_SCREEN_RULES: usize = 10;
const MAX_SCREEN_VALUES: usize = 20;

pub fn validate_screen_rules(rules: &[ScreenRule]) -> Result<(), String> {
    if !(1..=MAX_SCREEN_RULES).contains(&rules.len()) {
        return Err(format!("A filter needs 1 to {MAX_SCREEN_RULES} rules"));
    }
    for r in rules {
        if r.kind.is_empty() || r.kind.len() > 32 || !r.kind.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_') {
            return Err("Unknown filter field".into());
        }
        if !r.value.is_finite() || r.value2.is_some_and(|v| !v.is_finite()) {
            return Err("Rule values must be numbers".into());
        }
        if r.kind == "rsi" && !(0.0..=100.0).contains(&r.value) {
            return Err("RSI must be from 0 to 100".into());
        }
        if r.values.len() > MAX_SCREEN_VALUES || r.values.iter().any(|v| v.is_empty() || v.chars().count() > 40) {
            return Err("Invalid list of values".into());
        }
        match r.op {
            ScreenOp::Between if r.value2.is_none() => return Err("Between needs two values".into()),
            ScreenOp::Is | ScreenOp::Any if r.values.is_empty() => return Err("Pick at least one value".into()),
            _ => {}
        }
    }
    Ok(())
}

pub fn validate_screen_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if !(1..=40).contains(&name.chars().count()) { return Err("Filter names must contain 1 to 40 characters".into()); }
    Ok(name.into())
}
