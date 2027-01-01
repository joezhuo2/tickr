//! Optional AI headline tone through an OpenAI-compatible chat endpoint.

pub mod assist;
pub mod sentiment;

use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::market::news::Article;
use crate::ai::sentiment::Sentiment;
use crate::state::{lock, now_secs, Shared};

const KEY_PROVIDER: &str = "TICKR_AI_PROVIDER";
const KEY_BASE_URL: &str = "TICKR_AI_BASE_URL";
const KEY_MODEL: &str = "TICKR_AI_MODEL";
const KEY_API_KEY: &str = "TICKR_AI_API_KEY";

/// The features that call the AI endpoint, each with its own optional model.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Feature {
    News,
    Events,
    Ask,
    Why,
    Strategist,
    Optimizer,
    Audit,
}

impl Feature {
    pub const ALL: [Feature; 7] = [Feature::News, Feature::Events, Feature::Ask, Feature::Why, Feature::Strategist, Feature::Optimizer, Feature::Audit];

    pub fn id(self) -> &'static str {
        match self {
            Feature::News => "news",
            Feature::Events => "events",
            Feature::Ask => "ask",
            Feature::Why => "why",
            Feature::Strategist => "strategist",
            Feature::Optimizer => "optimizer",
            Feature::Audit => "audit",
        }
    }

    pub fn from_id(id: &str) -> Option<Feature> {
        Feature::ALL.into_iter().find(|f| f.id() == id)
    }

    fn env_key(self) -> String {
        format!("TICKR_AI_{}_MODEL", self.id().to_uppercase())
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct AiConfig {
    #[serde(default)]
    pub provider: String,
    pub base_url: String,
    /// The master model, used by every feature whose own model is blank.
    pub model: String,
    #[serde(default)]
    pub news_model: String,
    #[serde(default)]
    pub events_model: String,
    #[serde(default)]
    pub ask_model: String,
    #[serde(default)]
    pub why_model: String,
    #[serde(default)]
    pub strategist_model: String,
    #[serde(default)]
    pub optimizer_model: String,
    #[serde(default)]
    pub audit_model: String,
    pub api_key: String,
}

impl AiConfig {
    fn own_model_mut(&mut self, feature: Feature) -> &mut String {
        match feature {
            Feature::News => &mut self.news_model,
            Feature::Events => &mut self.events_model,
            Feature::Ask => &mut self.ask_model,
            Feature::Why => &mut self.why_model,
            Feature::Strategist => &mut self.strategist_model,
            Feature::Optimizer => &mut self.optimizer_model,
            Feature::Audit => &mut self.audit_model,
        }
    }

    fn own_model(&self, feature: Feature) -> &str {
        match feature {
            Feature::News => &self.news_model,
            Feature::Events => &self.events_model,
            Feature::Ask => &self.ask_model,
            Feature::Why => &self.why_model,
            Feature::Strategist => &self.strategist_model,
            Feature::Optimizer => &self.optimizer_model,
            Feature::Audit => &self.audit_model,
        }
    }

    /// The feature's own model, or the master model when that is blank.
    pub fn model_for(&self, feature: Feature) -> &str {
        match self.own_model(feature).trim() {
            "" => self.model.trim(),
            m => m,
        }
    }

    pub fn effective_base_url(&self) -> &str {
        // shortcut: Claude goes through Anthropic's OpenAI-compatible endpoint, switch to the native Messages API if a needed feature is missing there
        match provider_id(&self.provider) {
            "claude" => "https://api.anthropic.com/v1",
            "chatgpt" => "https://api.openai.com/v1",
            _ => self.base_url.trim(),
        }
    }

    /// The API key may stay empty for local endpoints.
    pub fn configured(&self, feature: Feature) -> bool {
        !self.effective_base_url().is_empty() && !self.model_for(feature).is_empty()
    }

    pub fn any_configured(&self) -> bool {
        Feature::ALL.into_iter().any(|f| self.configured(f))
    }
}

pub fn provider_id(value: &str) -> &'static str {
    match value.trim() {
        "claude" => "claude",
        "chatgpt" => "chatgpt",
        _ => "openai_compatible",
    }
}

pub fn env_path() -> PathBuf {
    crate::settings::config_dir().join(".env.local")
}

fn parse_line(line: &str) -> Option<(&str, String)> {
    let line = line.trim();
    if line.starts_with('#') {
        return None;
    }
    let line = line.strip_prefix("export ").unwrap_or(line);
    let (key, value) = line.split_once('=')?;
    let value = value.trim();
    let parsed = match value.chars().next() {
        Some(q @ ('"' | '\'')) => {
            let inner = &value[1..];
            let mut out = String::new();
            let mut chars = inner.chars();
            while let Some(c) = chars.next() {
                if c == q {
                    break;
                }
                if c == '\u{5c}' && q == '"' {
                    match chars.next() {
                        Some(n @ ('"' | '\u{5c}')) => out.push(n),
                        Some(n) => {
                            out.push('\u{5c}');
                            out.push(n);
                        }
                        None => out.push('\u{5c}'),
                    }
                } else {
                    out.push(c);
                }
            }
            out
        }
        _ => value.split(" #").next().unwrap_or_default().trim_end().to_string(),
    };
    Some((key.trim(), parsed))
}

pub fn env_get(text: &str, key: &str) -> Option<String> {
    text.lines().filter_map(parse_line).find(|(k, _)| *k == key).map(|(_, v)| v)
}

fn format_value(value: &str) -> String {
    let plain = value.chars().all(|c| !c.is_whitespace() && !matches!(c, '"' | '\'' | '#' | '\u{5c}'));
    if plain {
        value.to_string()
    } else {
        format!("\"{}\"", value.replace('\u{5c}', "\\\\").replace('"', "\\\""))
    }
}

/// Replaces the first line for `key` in place, or appends one; other lines are kept.
pub fn env_set(text: &str, key: &str, value: &str) -> String {
    let nl = if text.contains("\r\n") { "\r\n" } else { "\n" };
    let new_line = format!("{key}={}", format_value(value));
    let mut out = String::with_capacity(text.len() + new_line.len() + 2);
    let mut found = false;
    for raw in text.split_inclusive('\n') {
        let body = raw.trim_end_matches(['\r', '\n']);
        if !found && parse_line(body).is_some_and(|(k, _)| k == key) {
            found = true;
            out.push_str(&new_line);
            out.push_str(&raw[body.len()..]);
        } else {
            out.push_str(raw);
        }
    }
    if !found {
        if !out.is_empty() && !out.ends_with('\n') {
            out.push_str(nl);
        }
        out.push_str(&new_line);
        out.push_str(nl);
    }
    out
}

pub fn load_config(path: &Path) -> AiConfig {
    let text = std::fs::read_to_string(path).unwrap_or_default();
    let get = |k: &str| env_get(&text, k).unwrap_or_default();
    let mut cfg = AiConfig { provider: provider_id(&get(KEY_PROVIDER)).into(), base_url: get(KEY_BASE_URL), model: get(KEY_MODEL), api_key: get(KEY_API_KEY), ..Default::default() };
    for f in Feature::ALL {
        *cfg.own_model_mut(f) = get(&f.env_key());
    }
    cfg
}

pub fn save_config(path: &Path, cfg: &AiConfig) -> std::io::Result<()> {
    let keys: Vec<(String, &str)> = Feature::ALL.into_iter().map(|f| (f.env_key(), cfg.own_model(f).trim())).collect();
    let mut values = vec![(KEY_PROVIDER, provider_id(&cfg.provider)), (KEY_BASE_URL, cfg.base_url.trim()), (KEY_MODEL, cfg.model.trim())];
    values.extend(keys.iter().map(|(k, v)| (k.as_str(), *v)));
    values.push((KEY_API_KEY, cfg.api_key.trim()));
    save_env(path, &values)
}

static ENV_WRITE: std::sync::Mutex<()> = std::sync::Mutex::new(());

pub fn save_env(path: &Path, values: &[(&str, &str)]) -> std::io::Result<()> {
    let _guard = lock(&ENV_WRITE);
    let mut text = match crate::settings::retry_locked(|| std::fs::read_to_string(path)) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(e) => return Err(e),
    };
    for (key, value) in values { text = env_set(&text, key, value); }
    crate::settings::write_file(path, text.as_bytes())
}

const SYSTEM_PROMPT: &str = "You classify stock news headlines. For each numbered headline, judge its likely effect on the named stock's price or tone: \"positive\", \"neutral\" or \"negative\". Reply with only a JSON array of those strings, one per headline, in order. No prose, no code fences.";

pub fn request_body(model: &str, symbol: &str, titles: &[&str]) -> Value {
    let list: String = titles.iter().enumerate().map(|(i, t)| format!("{}. {t}
", i + 1)).collect();
    json!({
        "model": model,
        "temperature": 0,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": format!("Stock: {symbol}
Headlines:
{list}")},
        ],
    })
}

pub fn test_models(cfg: &AiConfig) -> Vec<String> {
    let mut models = Vec::new();
    for model in Feature::ALL.into_iter().map(|f| cfg.model_for(f)).chain([cfg.model.trim()]) {
        if !model.is_empty() && !models.iter().any(|m| m == model) {
            models.push(model.to_string());
        }
    }
    models
}

pub fn test_body(model: &str) -> Value {
    json!({"model": model, "temperature": 0, "messages": [{"role": "user", "content": "Reply OK."}]})
}

pub fn chat_url(base_url: &str) -> String {
    format!("{}/chat/completions", base_url.trim().trim_end_matches('/'))
}

pub fn parse_reply(body: &[u8], expected: usize) -> Result<Vec<Sentiment>, String> {
    let content = reply_content(body)?;
    let (start, end) = content.find('[').zip(content.rfind(']')).filter(|(s, e)| s < e).ok_or("no JSON array in reply")?;
    let labels: Vec<String> = serde_json::from_str(&content[start..=end]).map_err(|e| format!("bad array: {e}"))?;
    if labels.len() != expected {
        return Err(format!("expected {expected} labels, got {}", labels.len()));
    }
    labels
        .iter()
        .map(|l| match l.trim().to_lowercase().as_str() {
            "positive" => Ok(Sentiment::Positive),
            "negative" => Ok(Sentiment::Negative),
            "neutral" => Ok(Sentiment::Neutral),
            other => Err(format!("unknown label {other:?}")),
        })
        .collect()
}

pub fn retry_body(status: reqwest::StatusCode, body: &Value) -> Option<Value> {
    if status != reqwest::StatusCode::BAD_REQUEST || body.get("temperature").is_none() {
        return None;
    }
    let mut body = body.clone();
    body.as_object_mut()?.remove("temperature");
    Some(body)
}

pub fn error_text(status: reqwest::StatusCode, body: &[u8], api_key: &str) -> String {
    let v: Value = serde_json::from_slice(body).unwrap_or_default();
    let message = v["error"]["message"].as_str().or_else(|| v["error"].as_str()).unwrap_or_default();
    let message = crate::feeds::connections::redact(message.trim(), &[api_key], None);
    if message.is_empty() {
        return format!("HTTP {status}");
    }
    let clipped: String = message.chars().take(200).collect();
    let more = if clipped.len() < message.len() { "\u{2026}" } else { "" };
    format!("HTTP {status}: {clipped}{more}")
}

async fn post(client: &reqwest::Client, cfg: &AiConfig, body: &Value, timeout: Duration) -> Result<(reqwest::StatusCode, Vec<u8>), String> {
    let mut req = client
        .post(chat_url(cfg.effective_base_url()))
        .timeout(timeout)
        .header("content-type", "application/json")
        .body(body.to_string());
    if !cfg.api_key.trim().is_empty() {
        req = req.bearer_auth(cfg.api_key.trim());
    }
    let resp = req.send().await.map_err(|e| format!("request failed: {}", e.without_url()))?;
    let status = resp.status();
    let bytes = resp.bytes().await.map_err(|e| format!("read failed: {}", e.without_url()))?;
    Ok((status, bytes.to_vec()))
}

/// Posts a chat request and returns the raw response body.
pub async fn chat(client: &reqwest::Client, cfg: &AiConfig, body: Value, timeout: Duration) -> Result<Vec<u8>, String> {
    let (mut status, mut bytes) = post(client, cfg, &body, timeout).await?;
    if let Some(retry) = retry_body(status, &body) {
        (status, bytes) = post(client, cfg, &retry, timeout).await?;
    }
    if !status.is_success() {
        return Err(error_text(status, &bytes, &cfg.api_key));
    }
    Ok(bytes)
}

pub fn reply_content(body: &[u8]) -> Result<String, String> {
    let v: Value = serde_json::from_slice(body).map_err(|e| format!("bad response: {e}"))?;
    v["choices"][0]["message"]["content"].as_str().map(str::to_string).ok_or_else(|| "no message in response".into())
}

pub async fn classify(client: &reqwest::Client, cfg: &AiConfig, symbol: &str, titles: &[&str]) -> Result<Vec<Sentiment>, String> {
    let body = chat(client, cfg, request_body(cfg.model_for(Feature::News), symbol, titles), Duration::from_secs(20)).await?;
    parse_reply(&body, titles.len())
}

const CACHE_CAP: usize = 2000;

pub fn cache_key(model: &str, link: &str) -> String {
    format!("{model}
{link}")
}

pub fn cache_path() -> PathBuf {
    crate::settings::cache_dir().join("ai-sentiment.json")
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct CachedSentiment {
    tone: Sentiment,
    at: i64,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum StoredSentiment {
    Current(CachedSentiment),
    Legacy(Sentiment),
}

#[derive(Debug, Default)]
pub struct SentimentCache {
    map: HashMap<String, CachedSentiment>,
    order: VecDeque<String>,
}

impl SentimentCache {
    pub fn load(path: &Path) -> Self {
        let entries: Vec<(String, StoredSentiment)> =
            std::fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        let mut c = Self::default();
        c.insert_all(entries.into_iter().map(|(key, value)| (key, match value {
            StoredSentiment::Current(value) => value,
            StoredSentiment::Legacy(tone) => CachedSentiment { tone, at: 0 },
        })));
        c
    }

    pub fn get(&self, key: &str) -> Option<CachedSentiment> {
        self.map.get(key).copied()
    }

    pub fn insert_all(&mut self, items: impl IntoIterator<Item = (String, CachedSentiment)>) {
        for (k, v) in items {
            if self.map.insert(k.clone(), v).is_some() {
                self.order.retain(|o| *o != k);
            }
            self.order.push_back(k);
        }
        while self.order.len() > CACHE_CAP {
            if let Some(old) = self.order.pop_front() {
                self.map.remove(&old);
            }
        }
    }

    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let entries: Vec<(&String, CachedSentiment)> = self.order.iter().map(|k| (k, self.map[k])).collect();
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec(&entries)?)?;
        std::fs::rename(tmp, path)
    }
}

/// Replaces keyword tones with AI tones for `articles`; any failure leaves them as they are.
pub async fn apply(shared: &Shared, symbol: &str, articles: &mut [Article]) {
    if !lock(&shared.settings).ai_news {
        return;
    }
    let cfg = load_config(&env_path());
    if !cfg.configured(Feature::News) {
        return;
    }
    let model = cfg.model_for(Feature::News).to_string();
    let mut missing = Vec::new();
    {
        let mut guard = lock(&shared.ai_cache);
        let cache = guard.get_or_insert_with(|| SentimentCache::load(&cache_path()));
        for (i, a) in articles.iter_mut().enumerate() {
            match cache.get(&cache_key(&model, &a.link)) {
                Some(s) => {
                    a.sentiment = s.tone;
                    a.ai_model = Some(model.clone());
                    a.ai_at = (s.at != 0).then_some(s.at);
                },
                None => missing.push(i),
            }
        }
    }
    if missing.is_empty() {
        return;
    }
    let titles: Vec<&str> = missing.iter().map(|&i| articles[i].title.as_str()).collect();
    let result = classify(&shared.http, &cfg, symbol, &titles).await;
    lock(&shared.connections).ai.record(&result, now_secs());
    let tones = match result {
        Ok(t) => t,
        Err(e) => {
            log::warn!("ai news {symbol}: {e}");
            return;
        }
    };
    let at = now_secs();
    let mut entries = Vec::with_capacity(missing.len());
    for (&i, tone) in missing.iter().zip(tones) {
        articles[i].sentiment = tone;
        articles[i].ai_model = Some(model.clone());
        articles[i].ai_at = Some(at);
        entries.push((cache_key(&model, &articles[i].link), CachedSentiment { tone, at }));
    }
    let mut guard = lock(&shared.ai_cache);
    if let Some(cache) = guard.as_mut() {
        cache.insert_all(entries);
        if let Err(e) = cache.save(&cache_path()) {
            log::warn!("save ai cache: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn keys_are_saved_when_another_program_holds_the_file_for_a_moment() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(".env.local");
        save_env(&path, &[("A", "1"), ("B", "2")]).unwrap();
        let file = std::fs::OpenOptions::new().read(true).share_mode(0).open(&path).unwrap();
        let held = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(60));
            drop(file);
        });
        save_env(&path, &[("B", "3")]).unwrap();
        held.join().unwrap();
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "A=1\nB=3\n");
        assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn reads_plain_quoted_and_crlf_values() {
        let text = "# c\r\nA=1\r\nexport B = \"x y # z\" \r\nC='q\"r'\r\nD=v # note\r\nE=\"a\\\"b\"\r\n";
        assert_eq!(env_get(text, "A").as_deref(), Some("1"));
        assert_eq!(env_get(text, "B").as_deref(), Some("x y # z"));
        assert_eq!(env_get(text, "C").as_deref(), Some("q\"r"));
        assert_eq!(env_get(text, "D").as_deref(), Some("v"));
        assert_eq!(env_get(text, "E").as_deref(), Some("a\"b"));
        assert_eq!(env_get(text, "#"), None);
        assert_eq!(env_get(text, "Z"), None);
    }

    #[test]
    fn set_updates_in_place_and_keeps_other_lines() {
        let text = "# keep\nA=1\nB=2\n";
        assert_eq!(env_set(text, "A", "9"), "# keep\nA=9\nB=2\n");
        assert_eq!(env_set(text, "C", "3"), "# keep\nA=1\nB=2\nC=3\n");
        assert_eq!(env_set("A=1", "B", "2"), "A=1\nB=2\n");
        assert_eq!(env_set("A=1\r\nB=2\r\n", "A", "x"), "A=x\r\nB=2\r\n");
        assert_eq!(env_set("A=1\r\n", "B", "2"), "A=1\r\nB=2\r\n");
        assert_eq!(env_set("", "A", "1"), "A=1\n");
    }

    #[test]
    fn set_quotes_awkward_values_and_roundtrips() {
        for v in ["", "a b", "p#q", "say \"hi\"", "back\\slash", "it's"] {
            let text = env_set("X=1\n", "K", v);
            assert_eq!(env_get(&text, "K").as_deref(), Some(v), "{v:?}");
        }
    }

    #[test]
    fn config_roundtrip_preserves_foreign_lines() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("sub/.env.local");
        let cfg = AiConfig {
            provider: "openai_compatible".into(), base_url: "http://localhost:11434/v1".into(), model: "llama3".into(), events_model: "qwen3".into(),
            ask_model: "a".into(), why_model: "w".into(), strategist_model: "s".into(), optimizer_model: "o".into(), ..Default::default()
        };
        assert!(!load_config(&p).configured(Feature::News));
        save_config(&p, &cfg).unwrap();
        assert_eq!(load_config(&p), cfg);
        let text = std::fs::read_to_string(&p).unwrap();
        for key in ["TICKR_AI_ASK_MODEL=a", "TICKR_AI_WHY_MODEL=w", "TICKR_AI_STRATEGIST_MODEL=s", "TICKR_AI_OPTIMIZER_MODEL=o", "TICKR_AI_EVENTS_MODEL=qwen3"] {
            assert!(text.contains(key), "{key}");
        }
        std::fs::write(&p, format!("# mine\nOTHER=1\n{}", std::fs::read_to_string(&p).unwrap())).unwrap();
        let next = AiConfig { model: "gpt".into(), api_key: "sk-1".into(), ..cfg };
        save_config(&p, &next).unwrap();
        let text = std::fs::read_to_string(&p).unwrap();
        assert!(text.starts_with("# mine\nOTHER=1\n"));
        assert_eq!(load_config(&p), next);
        assert!(next.configured(Feature::News));
    }

    #[test]
    fn feature_model_falls_back_to_master() {
        let mut cfg = AiConfig { base_url: "http://h/v1".into(), model: " gpt ".into(), news_model: "  ".into(), ..Default::default() };
        assert_eq!(cfg.model_for(Feature::News), "gpt");
        assert_eq!(cfg.model_for(Feature::Events), "gpt");
        cfg.events_model = " big ".into();
        assert_eq!(cfg.model_for(Feature::Events), "big");
        cfg.model.clear();
        assert!(!cfg.configured(Feature::News));
        assert!(cfg.configured(Feature::Events));
        assert!(!cfg.configured(Feature::Strategist));
        assert!(cfg.any_configured());
        cfg.strategist_model = "s".into();
        assert_eq!(cfg.model_for(Feature::Strategist), "s");
        assert!(cfg.configured(Feature::Strategist));
        assert!(!cfg.configured(Feature::Ask));
        cfg.base_url.clear();
        assert!(!cfg.configured(Feature::Events));
        assert!(!cfg.any_configured());
    }

    #[test]
    fn feature_ids_roundtrip_and_old_json_loads() {
        for f in Feature::ALL {
            assert_eq!(Feature::from_id(f.id()), Some(f));
        }
        assert_eq!(Feature::from_id("bogus"), None);
        let old: AiConfig = serde_json::from_str(r#"{"base_url":"u","model":"m","news_model":"n","api_key":""}"#).unwrap();
        assert_eq!(old.model_for(Feature::Optimizer), "m");
        assert_eq!(old.model_for(Feature::News), "n");
    }

    fn reply(content: &str) -> Vec<u8> {
        json!({"choices": [{"message": {"content": content}}]}).to_string().into_bytes()
    }

    #[test]
    fn builds_request() {
        let b = request_body("m", "AAPL", &["Up", "Down"]);
        assert_eq!(b["model"], "m");
        assert_eq!(b["temperature"], 0);
        let user = b["messages"][1]["content"].as_str().unwrap();
        assert!(user.contains("AAPL") && user.contains("1. Up
2. Down
"));
        assert_eq!(chat_url(" http://h/v1// "), "http://h/v1/chat/completions");
    }

    #[test]
    fn parses_fenced_and_chatty_replies() {
        use Sentiment::*;
        assert_eq!(parse_reply(&reply("[\"positive\",\"Neutral\"]"), 2).unwrap(), [Positive, Neutral]);
        assert_eq!(parse_reply(&reply("```json
[\"negative\"]
```"), 1).unwrap(), [Negative]);
        assert_eq!(parse_reply(&reply("Sure: [\"neutral\"] done"), 1).unwrap(), [Neutral]);
    }

    #[test]
    fn rejects_bad_replies() {
        assert!(parse_reply(&reply("[\"positive\"]"), 2).is_err());
        assert!(parse_reply(&reply("[\"great\"]"), 1).is_err());
        assert!(parse_reply(&reply("no array"), 1).is_err());
        assert!(parse_reply(b"{}", 1).is_err());
        assert!(parse_reply(b"nope", 1).is_err());
    }

    #[test]
    fn connection_models_are_distinct_trimmed_and_ordered() {
        let mut cfg = AiConfig { model: " base ".into(), news_model: " news ".into(), events_model: " events ".into(), ..Default::default() };
        assert_eq!(test_models(&cfg), ["news", "events", "base"]);
        cfg.news_model.clear();
        cfg.events_model = " base ".into();
        assert_eq!(test_models(&cfg), ["base"]);
        cfg.model.clear();
        cfg.events_model.clear();
        assert!(test_models(&cfg).is_empty());
        cfg.events_model = "events".into();
        assert_eq!(test_models(&cfg), ["events"]);
        cfg.why_model = "why".into();
        cfg.optimizer_model = "events".into();
        assert_eq!(test_models(&cfg), ["events", "why"]);
    }

    #[test]
    fn connection_body_matches_real_calls() {
        assert_eq!(test_body("m"), json!({"model": "m", "temperature": 0, "messages": [{"role": "user", "content": "Reply OK."}]}));
    }

    #[test]
    fn provider_picks_base_url_and_keeps_typed_one() {
        let mut cfg = AiConfig { base_url: " http://h/v1 ".into(), model: "m".into(), ..Default::default() };
        assert_eq!(cfg.effective_base_url(), "http://h/v1");
        cfg.provider = "claude".into();
        assert_eq!(cfg.effective_base_url(), "https://api.anthropic.com/v1");
        cfg.provider = "chatgpt".into();
        cfg.base_url.clear();
        assert_eq!(cfg.effective_base_url(), "https://api.openai.com/v1");
        assert!(cfg.configured(Feature::News));
        cfg.provider = "bogus".into();
        assert!(!cfg.configured(Feature::News));
        assert_eq!(provider_id(" claude "), "claude");
        assert_eq!(provider_id(""), "openai_compatible");
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join(".env.local");
        save_config(&p, &AiConfig { provider: "evil\nX=1".into(), base_url: "u".into(), ..Default::default() }).unwrap();
        let loaded = load_config(&p);
        assert_eq!(loaded.provider, "openai_compatible");
        assert_eq!(loaded.base_url, "u");
        save_config(&p, &AiConfig { provider: "claude".into(), ..loaded }).unwrap();
        let loaded = load_config(&p);
        assert_eq!((loaded.provider.as_str(), loaded.base_url.as_str()), ("claude", "u"));
    }

    #[test]
    fn retries_without_temperature_only_on_400() {
        let body = request_body("m", "A", &["t"]);
        let retry = retry_body(reqwest::StatusCode::BAD_REQUEST, &body).unwrap();
        assert!(retry.get("temperature").is_none());
        assert_eq!(retry["model"], "m");
        assert_eq!(retry["messages"], body["messages"]);
        assert_eq!(retry_body(reqwest::StatusCode::UNAUTHORIZED, &body), None);
        assert_eq!(retry_body(reqwest::StatusCode::BAD_REQUEST, &retry), None);
    }

    #[test]
    fn error_text_shows_provider_message_without_key() {
        let s = reqwest::StatusCode::BAD_REQUEST;
        let openai = br#"{"error":{"message":"Unsupported value: 'temperature' does not support 0 with this model.","type":"invalid_request_error"}}"#;
        assert_eq!(error_text(s, openai, ""), "HTTP 400 Bad Request: Unsupported value: 'temperature' does not support 0 with this model.");
        assert_eq!(error_text(s, br#"{"error":"model not found"}"#, ""), "HTTP 400 Bad Request: model not found");
        assert_eq!(error_text(s, b"<html>nope</html>", ""), "HTTP 400 Bad Request");
        assert_eq!(error_text(s, br#"{"error":{"message":"  "}}"#, ""), "HTTP 400 Bad Request");
        let unauthorized = error_text(reqwest::StatusCode::UNAUTHORIZED, br#"{"error":{"message":"bad key sk-123"}}"#, "sk-123");
        assert_eq!(unauthorized, "HTTP 401 Unauthorized: bad key [redacted]");
        let long = json!({"error": {"message": "x".repeat(300)}}).to_string();
        let text = error_text(s, long.as_bytes(), "");
        assert!(text.ends_with('\u{2026}'));
        assert_eq!(text.chars().filter(|&c| c == 'x').count(), 200);
    }

    #[test]
    fn cache_loads_legacy_and_timestamped_entries() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("ai.json");
        std::fs::write(&p, r#"[["old","positive"],["new",{"tone":"negative","at":123}]]"#).unwrap();
        let c = SentimentCache::load(&p);
        assert_eq!(c.get("old"), Some(CachedSentiment { tone: Sentiment::Positive, at: 0 }));
        assert_eq!(c.get("new"), Some(CachedSentiment { tone: Sentiment::Negative, at: 123 }));
        c.save(&p).unwrap();
        let saved: Value = serde_json::from_slice(&std::fs::read(&p).unwrap()).unwrap();
        assert_eq!(saved[0][1], json!({"tone": "positive", "at": 0}));
    }

    #[test]
    fn cache_roundtrips_and_caps_oldest() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("c/ai.json");
        let mut c = SentimentCache::load(&p);
        c.insert_all((0..CACHE_CAP + 5).map(|i| (format!("k{i}"), CachedSentiment { tone: Sentiment::Positive, at: 123 })));
        c.insert_all([("k10".to_string(), CachedSentiment { tone: Sentiment::Negative, at: 456 })]);
        assert_eq!(c.get("k0"), None);
        assert_eq!(c.get("k10"), Some(CachedSentiment { tone: Sentiment::Negative, at: 456 }));
        c.save(&p).unwrap();
        let back = SentimentCache::load(&p);
        assert_eq!(back.get("k10"), Some(CachedSentiment { tone: Sentiment::Negative, at: 456 }));
        assert_eq!(back.get(&format!("k{}", CACHE_CAP + 4)), Some(CachedSentiment { tone: Sentiment::Positive, at: 123 }));
        assert_eq!(back.map.len(), CACHE_CAP);
        assert_ne!(cache_key("a", "l"), cache_key("b", "l"));
    }
}
