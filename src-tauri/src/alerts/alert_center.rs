use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_notification::NotificationExt;

use crate::alerts::{self, AlertKind, Direction, PriceAlert};
use crate::settings::Group;
use crate::state::{lock, Shared};

pub const MAX_HISTORY: usize = 200;
pub const MAX_WEBHOOKS: usize = 10;
pub const MAX_GROUP_ALERTS: usize = 20;
pub const SOUNDS: [&str; 5] = ["none", "chime", "bell", "beep", "alarm"];
const MAX_NAME: usize = 40;
const MAX_URL: usize = 400;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WebhookKind {
    Discord,
    Telegram,
    Ntfy,
}

impl WebhookKind {
    fn label(self) -> &'static str {
        match self {
            Self::Discord => "Discord",
            Self::Telegram => "Telegram",
            Self::Ntfy => "ntfy",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Webhook {
    pub id: u32,
    pub kind: WebhookKind,
    pub name: String,
    #[serde(default)]
    pub chat_id: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Fired {
    pub at: i64,
    pub symbol: String,
    pub text: String,
    pub price: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GroupAlert {
    pub id: u32,
    pub group: String,
    pub kind: AlertKind,
    pub direction: Direction,
    pub level: f64,
    pub recurring: bool,
    pub cooldown_mins: u32,
    pub regular_only: bool,
    pub enabled: bool,
    #[serde(default)]
    pub children: BTreeMap<String, u32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct AlertCenter {
    pub sound: String,
    pub webhooks: Vec<Webhook>,
    pub history: Vec<Fired>,
    pub groups: Vec<GroupAlert>,
}

impl Default for AlertCenter {
    fn default() -> Self {
        Self { sound: "none".into(), webhooks: Vec::new(), history: Vec::new(), groups: Vec::new() }
    }
}

impl AlertCenter {
    pub fn check(&mut self) -> Result<(), String> {
        if !SOUNDS.contains(&self.sound.as_str()) {
            self.sound = "none".into();
        }
        if self.webhooks.len() > MAX_WEBHOOKS || self.groups.len() > MAX_GROUP_ALERTS {
            return Err("The backup has too many webhooks or group alerts.".into());
        }
        for g in &self.groups {
            alerts::validate("GROUP", g.level, g.kind, g.direction)?;
        }
        self.history.truncate(MAX_HISTORY);
        Ok(())
    }
}

#[derive(Clone, Serialize)]
struct FiredEvent {
    sound: String,
    history: Vec<Fired>,
}

pub fn record(center: &mut AlertCenter, fired: &[Fired]) {
    for f in fired {
        center.history.insert(0, f.clone());
    }
    center.history.truncate(MAX_HISTORY);
}

fn secret_key(id: u32) -> String {
    format!("TICKR_WEBHOOK_{id}")
}

fn load_secret(id: u32) -> Option<String> {
    let text = std::fs::read_to_string(crate::ai::env_path()).ok()?;
    crate::ai::env_get(&text, &secret_key(id)).filter(|s| !s.is_empty())
}

fn save_secret(id: u32, value: &str) -> Result<(), String> {
    crate::ai::save_env(&crate::ai::env_path(), &[(&secret_key(id), value)]).map_err(|_| "Could not save the webhook.".to_string())
}

fn clean_url(url: &str, prefixes: &[&str]) -> bool {
    url.len() <= MAX_URL
        && !url.chars().any(|c| c.is_whitespace() || c.is_control())
        && prefixes.iter().any(|p| url.strip_prefix(p).is_some_and(|rest| rest.len() > 1))
}

pub fn check_target(kind: WebhookKind, target: &str, chat_id: &str) -> Result<(), String> {
    match kind {
        WebhookKind::Discord => {
            let hosts = ["https://discord.com/api/webhooks/", "https://discordapp.com/api/webhooks/", "https://ptb.discord.com/api/webhooks/", "https://canary.discord.com/api/webhooks/"];
            if !clean_url(target, &hosts) {
                return Err("Paste a Discord webhook URL (https://discord.com/api/webhooks/...).".into());
            }
        }
        WebhookKind::Ntfy => {
            let ok = clean_url(target, &["https://", "http://"]) && target.split_once("://").is_some_and(|(_, rest)| rest.split_once('/').is_some_and(|(host, topic)| !host.is_empty() && !topic.is_empty()));
            if !ok {
                return Err("Enter an ntfy topic URL such as https://ntfy.sh/your-topic.".into());
            }
        }
        WebhookKind::Telegram => {
            let token_ok = target.split_once(':').is_some_and(|(bot, key)| {
                (1..=20).contains(&bot.len()) && bot.bytes().all(|b| b.is_ascii_digit()) && (20..=100).contains(&key.len()) && key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
            });
            if !token_ok {
                return Err("Enter the bot token from @BotFather (digits, a colon, then the key).".into());
            }
            let numeric = chat_id.strip_prefix('-').unwrap_or(chat_id);
            let chat_ok = ((1..=20).contains(&numeric.len()) && numeric.bytes().all(|b| b.is_ascii_digit()))
                || chat_id.strip_prefix('@').is_some_and(|c| (5..=32).contains(&c.len()) && c.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_'));
            if !chat_ok {
                return Err("Enter a numeric chat id or an @channel name.".into());
            }
        }
    }
    Ok(())
}

pub fn request(kind: WebhookKind, secret: &str, chat_id: &str, text: &str) -> (String, String, bool) {
    match kind {
        WebhookKind::Discord => (secret.to_string(), json!({ "content": text }).to_string(), true),
        WebhookKind::Telegram => (format!("https://api.telegram.org/bot{secret}/sendMessage"), json!({ "chat_id": chat_id, "text": text }).to_string(), true),
        WebhookKind::Ntfy => (secret.to_string(), text.to_string(), false),
    }
}

pub fn message(f: &Fired) -> String {
    format!("tickr alert: {}", f.text)
}

async fn send(http: &reqwest::Client, hook: &Webhook, secret: &str, text: &str) -> Result<(), String> {
    let (url, body, is_json) = request(hook.kind, secret, &hook.chat_id, text);
    let req = http.post(url).timeout(Duration::from_secs(10)).body(body);
    let req = if is_json { req.header("Content-Type", "application/json") } else { req.header("Title", "tickr alert") };
    let response = req.send().await.map_err(|_| "request failed".to_string())?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("HTTP {}", status.as_u16()));
    }
    Ok(())
}

pub fn deliver(app: &AppHandle, shared: &Shared, fired: Vec<Fired>, quiet: bool) {
    if fired.is_empty() {
        return;
    }
    let (sound, hooks, history) = {
        let mut settings = lock(&shared.settings);
        record(&mut settings.alert_center, &fired);
        let _ = shared.save(&settings);
        let center = &settings.alert_center;
        (if quiet { "none".to_string() } else { center.sound.clone() }, center.webhooks.clone(), center.history.clone())
    };
    let _ = app.emit_to(crate::desktop::window::LABEL, "alert-fired", FiredEvent { sound, history });
    if quiet || hooks.is_empty() {
        return;
    }
    let targets: Vec<(Webhook, String)> = hooks.into_iter().filter_map(|h| load_secret(h.id).map(|s| (h, s))).collect();
    let http = shared.http.clone();
    tauri::async_runtime::spawn(async move {
        for f in &fired {
            let text = message(f);
            for (hook, secret) in &targets {
                if let Err(e) = send(&http, hook, secret, &text).await {
                    log::warn!("webhook {} ({}): {e}", hook.name, hook.kind.label());
                }
            }
        }
    });
}

pub fn sync(center: &mut AlertCenter, list: &mut Vec<PriceAlert>, groups: &[Group]) -> bool {
    let mut changed = false;
    for g in center.groups.iter_mut() {
        let members: Vec<String> = groups.iter().find(|x| x.name == g.group).map(|x| x.symbols.clone()).unwrap_or_default();
        let before = g.children.len();
        g.children.retain(|symbol, id| {
            let keep = members.contains(symbol) && list.iter().any(|a| a.id == *id);
            if !keep {
                list.retain(|a| a.id != *id);
            }
            keep
        });
        changed |= g.children.len() != before;
        for symbol in members {
            if g.children.contains_key(&symbol) || alerts::validate(&symbol, g.level, g.kind, g.direction).is_err() {
                continue;
            }
            if alerts::add(list, symbol.clone(), g.kind, g.direction, g.level, g.recurring, g.cooldown_mins, g.regular_only, None).is_err() {
                continue;
            }
            if let Some(child) = list.last_mut() {
                child.enabled = g.enabled;
                g.children.insert(symbol, child.id);
                changed = true;
            }
        }
    }
    changed
}

pub fn follow_renames(center: &mut AlertCenter, old: &[Group], new: &[Group]) {
    if old.len() != new.len() {
        return;
    }
    for (was, now) in old.iter().zip(new) {
        let renamed = was.symbols == now.symbols && !new.iter().any(|g| g.name == was.name) && !old.iter().any(|g| g.name == now.name);
        for g in center.groups.iter_mut().filter(|g| renamed && g.group == was.name) {
            g.group.clone_from(&now.name);
        }
    }
}

fn finish(app: &AppHandle, shared: &Shared, changed: bool) {
    if !changed {
        return;
    }
    {
        let settings = lock(&shared.settings);
        let _ = shared.save(&settings);
        lock(&shared.alert_prices).retain(|id, _| settings.alerts.iter().any(|a| a.id == *id && a.enabled));
    }
    alerts::emit(app, shared);
    shared.wake.notify_one();
}

pub fn sync_settings(app: &AppHandle, shared: &Shared) {
    let changed = {
        let mut settings = lock(&shared.settings);
        let s = &mut *settings;
        sync(&mut s.alert_center, &mut s.alerts, &s.groups)
    };
    finish(app, shared, changed);
}

fn next_id<T>(items: &[T], id: impl Fn(&T) -> u32) -> u32 {
    items.iter().map(id).max().unwrap_or(0).saturating_add(1)
}

#[tauri::command]
pub fn get_alert_center(shared: State<'_, Arc<Shared>>) -> AlertCenter {
    lock(&shared.settings).alert_center.clone()
}

#[tauri::command]
pub fn set_alert_sound(shared: State<'_, Arc<Shared>>, sound: String) -> Result<(), String> {
    if !SOUNDS.contains(&sound.as_str()) {
        return Err("Unknown alert sound.".into());
    }
    shared.update_settings(|s| s.alert_center.sound = sound);
    Ok(())
}

#[tauri::command]
pub fn clear_alert_history(shared: State<'_, Arc<Shared>>) {
    shared.update_settings(|s| s.alert_center.history.clear());
}

#[tauri::command]
pub fn add_webhook(shared: State<'_, Arc<Shared>>, kind: WebhookKind, name: String, target: String, chat_id: String) -> Result<Vec<Webhook>, String> {
    let (target, chat_id) = (target.trim().to_string(), chat_id.trim().to_string());
    check_target(kind, &target, &chat_id)?;
    let name = name.trim().chars().take(MAX_NAME).collect::<String>();
    let name = if name.is_empty() { kind.label().to_string() } else { name };
    let id = {
        let settings = lock(&shared.settings);
        if settings.alert_center.webhooks.len() >= MAX_WEBHOOKS {
            return Err(format!("You can add up to {MAX_WEBHOOKS} webhooks."));
        }
        next_id(&settings.alert_center.webhooks, |w| w.id)
    };
    save_secret(id, &target)?;
    let chat_id = if kind == WebhookKind::Telegram { chat_id } else { String::new() };
    Ok(shared.update_settings(|s| s.alert_center.webhooks.push(Webhook { id, kind, name, chat_id })).alert_center.webhooks)
}

#[tauri::command]
pub fn delete_webhook(shared: State<'_, Arc<Shared>>, id: u32) -> Result<Vec<Webhook>, String> {
    save_secret(id, "")?;
    Ok(shared.update_settings(|s| s.alert_center.webhooks.retain(|w| w.id != id)).alert_center.webhooks)
}

#[tauri::command]
pub async fn test_webhook(shared: State<'_, Arc<Shared>>, id: u32) -> Result<(), String> {
    let hook = lock(&shared.settings).alert_center.webhooks.iter().find(|w| w.id == id).cloned().ok_or("Webhook no longer exists.")?;
    let secret = load_secret(id).ok_or("This webhook's URL or token is missing. Remove it and add it again.")?;
    send(&shared.http, &hook, &secret, "tickr test: alerts will be posted here.").await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn add_group_alert(app: AppHandle, shared: State<'_, Arc<Shared>>, group: String, kind: AlertKind, direction: Direction, level: f64, recurring: bool, cooldown_mins: u32, regular_only: bool) -> Result<Vec<GroupAlert>, String> {
    if kind == AlertKind::EconRelease {
        return Err("Economic release alerts cannot follow a group.".into());
    }
    alerts::validate("GROUP", level, kind, direction)?;
    if cooldown_mins > alerts::MAX_COOLDOWN_MINS {
        return Err(format!("Cooldown can be at most {} minutes.", alerts::MAX_COOLDOWN_MINS));
    }
    let permission = app.notification().request_permission().map_err(|e| e.to_string())?;
    if permission != tauri::plugin::PermissionState::Granted {
        return Err("Allow tickr notifications in your system settings before arming an alert.".into());
    }
    {
        let mut settings = lock(&shared.settings);
        let size = settings.groups.iter().find(|g| g.name == group).map(|g| g.symbols.len()).ok_or("That watchlist group no longer exists.")?;
        if settings.alert_center.groups.len() >= MAX_GROUP_ALERTS {
            return Err(format!("You can save up to {MAX_GROUP_ALERTS} group alerts."));
        }
        if settings.alerts.len() + size > alerts::MAX_ALERTS {
            return Err(format!("This group has {size} symbols and each needs one of the {} alert slots. Delete some alerts first.", alerts::MAX_ALERTS));
        }
        let id = next_id(&settings.alert_center.groups, |g| g.id);
        settings.alert_center.groups.push(GroupAlert { id, group, kind, direction, level, recurring: recurring && kind.can_recur(), cooldown_mins, regular_only, enabled: true, children: BTreeMap::new() });
    }
    sync_settings(&app, &shared);
    Ok(lock(&shared.settings).alert_center.groups.clone())
}

#[tauri::command]
pub fn set_group_alert_enabled(app: AppHandle, shared: State<'_, Arc<Shared>>, id: u32, enabled: bool) -> Result<Vec<GroupAlert>, String> {
    let groups = {
        let mut settings = lock(&shared.settings);
        let s = &mut *settings;
        let g = s.alert_center.groups.iter_mut().find(|g| g.id == id).ok_or("Group alert no longer exists.")?;
        g.enabled = enabled;
        for child in g.children.values() {
            let _ = alerts::set_enabled(&mut s.alerts, *child, enabled);
        }
        s.alert_center.groups.clone()
    };
    finish(&app, &shared, true);
    Ok(groups)
}

#[tauri::command]
pub fn delete_group_alert(app: AppHandle, shared: State<'_, Arc<Shared>>, id: u32) -> Result<Vec<GroupAlert>, String> {
    let groups = {
        let mut settings = lock(&shared.settings);
        let s = &mut *settings;
        if let Some(g) = s.alert_center.groups.iter().find(|g| g.id == id) {
            let ids: Vec<u32> = g.children.values().copied().collect();
            s.alerts.retain(|a| !ids.contains(&a.id));
        }
        s.alert_center.groups.retain(|g| g.id != id);
        s.alert_center.groups.clone()
    };
    finish(&app, &shared, true);
    Ok(groups)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn template(group: &str) -> GroupAlert {
        GroupAlert { id: 1, group: group.into(), kind: AlertKind::DayPercent, direction: Direction::Below, level: 5.0, recurring: false, cooldown_mins: 15, regular_only: false, enabled: true, children: BTreeMap::new() }
    }

    fn group(name: &str, symbols: &[&str]) -> Group {
        Group { name: name.into(), symbols: symbols.iter().map(|s| s.to_string()).collect() }
    }

    #[test]
    fn group_alert_follows_membership() {
        let mut center = AlertCenter { groups: vec![template("Tech")], ..AlertCenter::default() };
        let mut list = Vec::new();
        assert!(sync(&mut center, &mut list, &[group("Tech", &["AAPL", "MSFT"])]));
        assert_eq!(list.len(), 2);
        assert_eq!(center.groups[0].children.len(), 2);
        assert!(list.iter().all(|a| a.kind == AlertKind::DayPercent && a.level == 5.0 && a.enabled));
        assert!(!sync(&mut center, &mut list, &[group("Tech", &["AAPL", "MSFT"])]));
        assert!(sync(&mut center, &mut list, &[group("Tech", &["MSFT", "NVDA"])]));
        let symbols: Vec<&str> = list.iter().map(|a| a.symbol.as_str()).collect();
        assert_eq!(symbols, ["MSFT", "NVDA"]);
        assert!(sync(&mut center, &mut list, &[]));
        assert!(list.is_empty());
        assert!(center.groups[0].children.is_empty());
    }

    #[test]
    fn fired_one_shot_children_are_not_recreated_and_paused_templates_add_paused_children() {
        let mut center = AlertCenter { groups: vec![template("Tech")], ..AlertCenter::default() };
        let mut list = Vec::new();
        sync(&mut center, &mut list, &[group("Tech", &["AAPL"])]);
        list[0].enabled = false;
        assert!(!sync(&mut center, &mut list, &[group("Tech", &["AAPL"])]));
        assert_eq!(list.len(), 1);
        center.groups[0].enabled = false;
        sync(&mut center, &mut list, &[group("Tech", &["AAPL", "TSLA"])]);
        assert!(!list[1].enabled);
    }

    #[test]
    fn group_children_respect_the_alert_limit() {
        let mut center = AlertCenter { groups: vec![template("Big")], ..AlertCenter::default() };
        let symbols: Vec<String> = (0..alerts::MAX_ALERTS + 5).map(|i| format!("S{i}")).collect();
        let refs: Vec<&str> = symbols.iter().map(String::as_str).collect();
        let mut list = Vec::new();
        sync(&mut center, &mut list, &[group("Big", &refs)]);
        assert_eq!(list.len(), alerts::MAX_ALERTS);
    }

    #[test]
    fn a_renamed_group_keeps_its_alerts() {
        let old = [group("Tech", &["AAPL"]), group("Banks", &["JPM"])];
        let new = [group("Big tech", &["AAPL"]), group("Banks", &["JPM"])];
        let mut center = AlertCenter { groups: vec![template("Tech")], ..AlertCenter::default() };
        let mut list = Vec::new();
        sync(&mut center, &mut list, &old);
        follow_renames(&mut center, &old, &new);
        assert!(!sync(&mut center, &mut list, &new));
        assert_eq!((center.groups[0].group.as_str(), list.len()), ("Big tech", 1));
        follow_renames(&mut center, &new, &[group("Banks", &["JPM"]), group("Other", &["KO"])]);
        assert_eq!(center.groups[0].group, "Big tech");
    }

    #[test]
    fn history_is_newest_first_and_capped() {
        let mut center = AlertCenter::default();
        let fired = |i: i64| Fired { at: i, symbol: "AAPL".into(), text: format!("hit {i}"), price: Some(1.0) };
        record(&mut center, &[fired(1), fired(2)]);
        assert_eq!(center.history[0].at, 2);
        let many: Vec<Fired> = (0..MAX_HISTORY as i64 + 10).map(fired).collect();
        record(&mut center, &many);
        assert_eq!(center.history.len(), MAX_HISTORY);
        assert_eq!(center.history[0].at, MAX_HISTORY as i64 + 9);
    }

    #[test]
    fn validates_webhook_targets() {
        assert!(check_target(WebhookKind::Discord, "https://discord.com/api/webhooks/1/abc", "").is_ok());
        assert!(check_target(WebhookKind::Discord, "https://evil.example/api/webhooks/1", "").is_err());
        assert!(check_target(WebhookKind::Discord, "https://discord.com/api/webhooks/1/a b", "").is_err());
        assert!(check_target(WebhookKind::Ntfy, "https://ntfy.sh/my-topic", "").is_ok());
        assert!(check_target(WebhookKind::Ntfy, "https://ntfy.sh/", "").is_err());
        assert!(check_target(WebhookKind::Ntfy, "ftp://ntfy.sh/topic", "").is_err());
        let token = "123456:ABCdefGHIjklMNOpqrSTUvwxYZ_-12";
        assert!(check_target(WebhookKind::Telegram, token, "-100123").is_ok());
        assert!(check_target(WebhookKind::Telegram, token, "@mychannel").is_ok());
        assert!(check_target(WebhookKind::Telegram, token, "abc").is_err());
        assert!(check_target(WebhookKind::Telegram, "nope", "123").is_err());
    }

    #[test]
    fn builds_each_service_request() {
        let (url, body, json) = request(WebhookKind::Discord, "https://discord.com/api/webhooks/1/x", "", "hi \"there\"");
        assert_eq!(url, "https://discord.com/api/webhooks/1/x");
        assert_eq!(serde_json::from_str::<serde_json::Value>(&body).unwrap()["content"], "hi \"there\"");
        assert!(json);
        let (url, body, _) = request(WebhookKind::Telegram, "1:KEY", "42", "hi");
        assert_eq!(url, "https://api.telegram.org/bot1:KEY/sendMessage");
        let v: serde_json::Value = serde_json::from_str(&body).unwrap();
        assert_eq!((v["chat_id"].as_str(), v["text"].as_str()), (Some("42"), Some("hi")));
        assert_eq!(request(WebhookKind::Ntfy, "https://ntfy.sh/t", "", "hi"), ("https://ntfy.sh/t".to_string(), "hi".to_string(), false));
    }

    #[test]
    fn older_settings_and_backups_get_defaults() {
        let mut c: AlertCenter = serde_json::from_str("{}").unwrap();
        assert_eq!(c, AlertCenter::default());
        c.sound = "kazoo".into();
        c.check().unwrap();
        assert_eq!(c.sound, "none");
        let bad = GroupAlert { level: -1.0, ..template("Tech") };
        assert!(AlertCenter { groups: vec![bad], ..AlertCenter::default() }.check().is_err());
    }
}
