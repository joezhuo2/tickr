use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tauri::State;

use crate::ai::{self, Feature};
use crate::state::{lock, now_secs, Shared};

pub const MAX_SYSTEM: usize = 12_000;
pub const MAX_USER: usize = 6_000;

#[derive(Debug, Serialize)]
pub struct AiReply {
    pub content: String,
    pub model: String,
}

pub fn check_lengths(system: &str, user: &str) -> Result<(), String> {
    if system.trim().is_empty() || user.trim().is_empty() {
        return Err("Nothing to ask".into());
    }
    if system.chars().count() > MAX_SYSTEM || user.chars().count() > MAX_USER {
        return Err("The request is too long".into());
    }
    Ok(())
}

pub fn request_body(model: &str, system: &str, user: &str) -> Value {
    json!({
        "model": model,
        "temperature": 0,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
    })
}

pub fn ask_feature(id: &str) -> Result<Feature, String> {
    match Feature::from_id(id) {
        Some(f @ (Feature::Ask | Feature::Why | Feature::Strategist | Feature::Optimizer | Feature::Audit)) => Ok(f),
        _ => Err(format!("Unknown AI feature {id:?}")),
    }
}

#[tauri::command]
pub async fn ai_ask(shared: State<'_, Arc<Shared>>, feature: String, system: String, user: String) -> Result<AiReply, String> {
    let feature = ask_feature(&feature)?;
    check_lengths(&system, &user)?;
    let cfg = ai::load_config(&ai::env_path());
    if !cfg.configured(feature) {
        return Err("AI not configured — set it in Settings".into());
    }
    let model = cfg.model_for(feature).to_string();
    let result = ai::chat(&shared.http, &cfg, request_body(&model, &system, &user), Duration::from_secs(45))
        .await
        .and_then(|body| ai::reply_content(&body));
    lock(&shared.connections).ai.record(&result, now_secs());
    result.map(|content| AiReply { content, model })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_body_with_system_and_user() {
        let b = request_body("m", "sys", "hi");
        assert_eq!(b["model"], "m");
        assert_eq!(b["temperature"], 0);
        assert_eq!(b["messages"][0]["content"], "sys");
        assert_eq!(b["messages"][1]["role"], "user");
        assert_eq!(b["messages"][1]["content"], "hi");
    }

    #[test]
    fn rejects_empty_and_long_requests() {
        assert!(check_lengths("s", "u").is_ok());
        assert!(check_lengths(" ", "u").is_err());
        assert!(check_lengths("s", "").is_err());
        assert!(check_lengths(&"x".repeat(MAX_SYSTEM + 1), "u").is_err());
        assert!(check_lengths("s", &"x".repeat(MAX_USER + 1)).is_err());
    }

    #[test]
    fn accepts_only_ask_features() {
        assert_eq!(ask_feature("why"), Ok(Feature::Why));
        assert_eq!(ask_feature("optimizer"), Ok(Feature::Optimizer));
        assert_eq!(ask_feature("audit"), Ok(Feature::Audit));
        assert!(ask_feature("news").is_err());
        assert!(ask_feature("").is_err());
    }
}
