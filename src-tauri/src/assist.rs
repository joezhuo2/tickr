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
    pub thinking: String,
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

pub fn split_reply(body: &[u8]) -> Result<(String, String), String> {
    let content = ai::reply_content(body)?;
    let v: Value = serde_json::from_slice(body).unwrap_or_default();
    let msg = &v["choices"][0]["message"];
    let mut thinking: Vec<String> = ["reasoning_content", "reasoning"].iter().filter_map(|k| msg[*k].as_str()).map(str::to_string).collect();
    let mut answer = String::new();
    let mut rest = content.as_str();
    if let Some(end) = rest.find("</think>").filter(|&end| !rest[..end].contains("<think>")) {
        thinking.push(rest[..end].to_string());
        rest = &rest[end + "</think>".len()..];
    }
    while let Some(start) = rest.find("<think>") {
        answer.push_str(&rest[..start]);
        let inner = &rest[start + "<think>".len()..];
        let end = inner.find("</think>").unwrap_or(inner.len());
        thinking.push(inner[..end].to_string());
        rest = inner.get(end + "</think>".len()..).unwrap_or("");
    }
    answer.push_str(rest);
    let thinking: Vec<&str> = thinking.iter().map(|t| t.trim()).filter(|t| !t.is_empty()).collect();
    Ok((answer.trim().to_string(), thinking.join("\n\n")))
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
        .and_then(|body| split_reply(&body));
    lock(&shared.connections).ai.record(&result, now_secs());
    result.map(|(content, thinking)| AiReply { content, model, thinking })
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
    fn splits_reasoning_from_the_answer() {
        let body = |msg: Value| json!({"choices": [{"message": msg}]}).to_string().into_bytes();
        assert_eq!(split_reply(&body(json!({"content": " plain "}))), Ok(("plain".to_string(), String::new())));
        assert_eq!(split_reply(&body(json!({"content": "<think>hmm\n</think>\n{\"a\":1}"}))), Ok(("{\"a\":1}".to_string(), "hmm".to_string())));
        assert_eq!(split_reply(&body(json!({"content": "first</think>answer"}))), Ok(("answer".to_string(), "first".to_string())));
        assert_eq!(split_reply(&body(json!({"content": "a<think>x</think>b<think>y"}))), Ok(("ab".to_string(), "x\n\ny".to_string())));
        assert_eq!(split_reply(&body(json!({"content": "ok", "reasoning_content": "step 1"}))), Ok(("ok".to_string(), "step 1".to_string())));
        assert_eq!(split_reply(&body(json!({"content": "ok", "reasoning": "r", "reasoning_content": null}))), Ok(("ok".to_string(), "r".to_string())));
        assert!(split_reply(&body(json!({"refusal": "no"}))).is_err());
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
