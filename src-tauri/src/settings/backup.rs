use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;

use crate::alerts::{self, MAX_ALERTS};
use crate::settings::{validate_drawings, validate_indicators, validate_preset_name, validate_screen_name, validate_screen_rules, validate_text_size, Settings};
use crate::state::{lock, now_secs, within, Shared};

const APP: &str = "tickr";
const AUTO_PREFIX: &str = "tickr-auto-";
const MAX_LOCAL: usize = 40_000_000;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Every {
    #[default]
    Daily,
    Weekly,
}

impl Every {
    fn secs(self) -> i64 {
        match self { Self::Daily => 86_400, Self::Weekly => 7 * 86_400 }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Schedule {
    pub enabled: bool,
    pub folder: String,
    pub every: Every,
    pub keep: u32,
}

impl Default for Schedule {
    fn default() -> Self {
        Self { enabled: false, folder: String::new(), every: Every::Daily, keep: 7 }
    }
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct ScheduleStatus {
    pub schedule: Schedule,
    pub last_run: Option<i64>,
    pub error: Option<String>,
}

static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);
static LAST_LOCAL: Mutex<String> = Mutex::new(String::new());
static LOCAL_ERROR: Mutex<Option<String>> = Mutex::new(None);

/// An hour of slack so a run that drifted a little later still counts.
pub fn due(last: Option<i64>, now: i64, every: Every) -> bool {
    last.is_none_or(|t| !within(t, now, every.secs() - 3600))
}

fn computer() -> &'static str {
    static NAME: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    NAME.get_or_init(|| {
        let name = std::env::var("COMPUTERNAME").ok().or_else(|| std::process::Command::new("hostname").output().ok().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()));
        computer_tag(&name.unwrap_or_default())
    })
}

fn computer_tag(name: &str) -> String {
    let tag: String = name.trim().chars().take(40).map(|c| if c.is_alphanumeric() { c } else { '_' }).collect();
    if tag.is_empty() { "computer".into() } else { tag }
}

pub fn file_name(computer: &str, now: i64, utc_offset_mins: i32) -> String {
    let local = now + i64::from(utc_offset_mins) * 60;
    let secs = local.rem_euclid(86_400);
    format!("{AUTO_PREFIX}{computer}-{}-{:02}{:02}{:02}.json", crate::market::events::ymd(local), secs / 3600, secs % 3600 / 60, secs % 60)
}

fn is_auto(computer: &str, name: &str) -> bool {
    let time = name.strip_prefix(AUTO_PREFIX).and_then(|n| n.strip_prefix(computer)).and_then(|n| n.strip_prefix('-'));
    time.is_some_and(|t| t.len() == "2026-01-01-090000.json".len() && t.ends_with(".json"))
}

/// Scheduled files to delete so only the newest `keep` remain; manual exports and other computers' files are never touched.
pub fn to_prune(computer: &str, names: &[String], keep: usize) -> Vec<String> {
    let mut auto: Vec<String> = names.iter().filter(|n| is_auto(computer, n)).cloned().collect();
    auto.sort();
    auto.truncate(auto.len().saturating_sub(keep.max(1)));
    auto
}

pub fn with_local(text: &str, local: Option<&str>) -> Result<String, String> {
    let Some(local) = local.and_then(|l| serde_json::from_str::<Value>(l).ok()).filter(Value::is_object) else { return Ok(text.to_string()) };
    let mut root: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
    root["local"] = local;
    serde_json::to_string_pretty(&root).map_err(|e| e.to_string())
}

pub fn with_paper(text: &str, paper: &crate::paper::PaperStore) -> Result<String, String> {
    let mut root: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
    root["paper"] = serde_json::to_value(paper).map_err(|e| e.to_string())?;
    serde_json::to_string_pretty(&root).map_err(|e| e.to_string())
}

pub fn parse_paper(text: &str) -> Result<Option<crate::paper::PaperStore>, String> {
    let root: Value = serde_json::from_str(text).map_err(|e| format!("Not a valid tickr backup: {e}"))?;
    root.get("paper").cloned().map(|v| crate::paper::PaperStore::from_value(v).map_err(|e| format!("Invalid paper accounts in the backup: {e}"))).transpose()
}

fn local_path(settings_path: &Path) -> PathBuf {
    settings_path.with_file_name("backup-local.json")
}

fn auto_files(folder: &Path) -> Vec<(String, i64)> {
    let Ok(dir) = std::fs::read_dir(folder) else { return Vec::new() };
    dir.flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok().filter(|n| is_auto(computer(), n))?;
            let modified = e.metadata().ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs() as i64;
            Some((name, modified))
        })
        .collect()
}

fn last_run(folder: &str) -> Option<i64> {
    if folder.is_empty() { return None; }
    auto_files(Path::new(folder)).into_iter().map(|(_, t)| t).max()
}

fn clean_folder(folder: &str) -> String {
    folder.trim().trim_matches('"').trim().to_string()
}

fn check_folder(folder: &str) -> Result<(), String> {
    if folder.trim().is_empty() || !Path::new(folder).is_dir() {
        return Err("Choose an existing folder for scheduled backups.".into());
    }
    Ok(())
}

pub fn run(shared: &Shared) -> Result<PathBuf, String> {
    let settings = lock(&shared.settings).clone();
    let schedule = &settings.backup_schedule;
    check_folder(&schedule.folder)?;
    let local = std::fs::read_to_string(local_path(&shared.settings_path)).ok();
    let exported = with_paper(&export(&settings, env!("CARGO_PKG_VERSION"), now_secs())?, &lock(&shared.paper))?;
    let text = with_local(&exported, local.as_deref())?;
    let folder = Path::new(&schedule.folder);
    let path = folder.join(file_name(computer(), now_secs(), settings.quiet.utc_offset_mins));
    crate::settings::write_file(&path, text.as_bytes()).map_err(|e| format!("Could not write the backup: {e}"))?;
    let names: Vec<String> = auto_files(folder).into_iter().map(|(n, _)| n).collect();
    for name in to_prune(computer(), &names, schedule.keep as usize) {
        if let Err(e) = std::fs::remove_file(folder.join(&name)) {
            log::warn!("prune backup {name}: {e}");
        }
    }
    match lock(&LOCAL_ERROR).as_ref() {
        Some(e) => Err(format!("The backup was saved, but the window's own data in it (layouts, scripts, chart settings) is old: {e}")),
        None => Ok(path),
    }
}

fn record(result: &Result<PathBuf, String>) {
    match result {
        Ok(path) => log::info!("scheduled backup written to {}", path.display()),
        Err(e) => log::warn!("scheduled backup: {e}"),
    }
    *lock(&LAST_ERROR) = result.as_ref().err().cloned();
}

pub fn spawn(shared: Arc<Shared>) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(60)).await;
        loop {
            let schedule = lock(&shared.settings).backup_schedule.clone();
            if schedule.enabled && due(last_run(&schedule.folder), now_secs(), schedule.every) {
                record(&run(&shared));
            }
            tokio::time::sleep(Duration::from_secs(1800)).await;
        }
    });
}

fn status(shared: &Shared) -> ScheduleStatus {
    let schedule = lock(&shared.settings).backup_schedule.clone();
    ScheduleStatus { last_run: last_run(&schedule.folder), error: lock(&LAST_ERROR).clone(), schedule }
}

#[tauri::command(async)]
pub fn get_backup_schedule(shared: State<'_, Arc<Shared>>) -> ScheduleStatus {
    status(&shared)
}

#[tauri::command(async)]
pub fn set_backup_schedule(shared: State<'_, Arc<Shared>>, schedule: Schedule) -> Result<ScheduleStatus, String> {
    let schedule = Schedule { folder: clean_folder(&schedule.folder), keep: schedule.keep.clamp(1, 100), ..schedule };
    if schedule.enabled {
        check_folder(&schedule.folder)?;
    }
    shared.update_settings(|s| s.backup_schedule = schedule);
    Ok(status(&shared))
}

#[tauri::command(async)]
pub fn run_backup_now(shared: State<'_, Arc<Shared>>) -> Result<ScheduleStatus, String> {
    let result = run(&shared);
    record(&result);
    result.map(|_| status(&shared))
}

/// The window's localStorage, kept on disk so a scheduled backup can include it while the window is unloaded.
#[tauri::command]
pub fn set_backup_local(shared: State<'_, Arc<Shared>>, local: Value) -> Result<(), String> {
    let result = keep_local(&shared, local);
    *lock(&LOCAL_ERROR) = result.as_ref().err().cloned();
    result
}

fn keep_local(shared: &Shared, local: Value) -> Result<(), String> {
    if !local.is_object() {
        return Err("Invalid local data.".into());
    }
    let text = local.to_string();
    if text.len() > MAX_LOCAL {
        return Err("Local data is too large to back up.".into());
    }
    let mut last = lock(&LAST_LOCAL);
    if *last == text {
        return Ok(());
    }
    crate::settings::write_file(&local_path(&shared.settings_path), text.as_bytes()).map_err(|e| e.to_string())?;
    *last = text;
    Ok(())
}

pub fn export(settings: &Settings, version: &str, exported_at: i64) -> Result<String, String> {
    let settings = Settings { geometry: None, chart_windows: Vec::new(), ..settings.clone() };
    serde_json::to_string_pretty(&json!({ "app": APP, "version": version, "exported_at": exported_at, "settings": settings }))
        .map_err(|e| format!("Could not export settings: {e}"))
}

fn read(v: &Value) -> Result<Settings, String> {
    let mut s = Settings::deserialize(v).map_err(|e| format!("Not a valid tickr backup: {e}"))?;
    validate(&mut s)?;
    Ok(s)
}

pub fn parse(text: &str) -> Result<(Settings, Vec<String>), String> {
    let bad = |e: &dyn std::fmt::Display| format!("Not a valid tickr backup: {e}");
    let root: Value = serde_json::from_str(text).map_err(|e| bad(&e))?;
    if root.get("app").and_then(Value::as_str) != Some(APP) {
        return Err("Not a tickr backup file.".into());
    }
    let saved = root.get("settings").filter(|v| v.is_object()).ok_or_else(|| bad(&"no settings"))?;
    let error = match read(saved) {
        Ok(s) => return Ok((s, Vec::new())),
        Err(e) => e,
    };
    let kept = crate::settings::salvage(saved, &|v| read(v).is_ok()).filter(|v| v.as_object().is_some_and(|m| !m.is_empty())).ok_or(error)?;
    let skipped: Vec<String> = saved.as_object().into_iter().flatten().filter(|(k, v)| kept.get(k.as_str()) != Some(v)).map(|(k, _)| k.clone()).collect();
    log::warn!("backup values skipped in {}", skipped.join(", "));
    Ok((read(&kept)?, skipped))
}

fn validate(s: &mut Settings) -> Result<(), String> {
    validate_text_size(s.text_size)?;
    if !s.sec_email.is_empty() && !crate::company::sec::valid_email(&s.sec_email) {
        return Err("The SEC contact email in the backup is not a valid address.".into());
    }
    crate::desktop::hotkey::parse(&s.hotkey)?;
    crate::desktop::quickquote::check(&s.hotkey, &s.quote_hotkey)?;
    validate_indicators(&s.indicators, &s.indicator_presets)?;
    validate_drawings(&s.drawings)?;
    for preset in &s.indicator_presets {
        validate_preset_name(&preset.name)?;
    }
    for screen in &s.screens {
        validate_screen_name(&screen.name)?;
        validate_screen_rules(&screen.rules)?;
    }
    if s.alerts.len() > MAX_ALERTS {
        return Err(format!("A backup can hold at most {MAX_ALERTS} alerts."));
    }
    for a in &s.alerts {
        alerts::validate(&a.symbol, a.level, a.kind, a.direction)?;
    }
    s.quiet.check()?;
    s.alert_center.check()?;
    s.chart_layout = s.chart_layout.clone().cleaned()?;
    s.event_filter = s.event_filter.clone().cleaned()?;
    s.portfolio = crate::settings::portfolio::clean(std::mem::take(&mut s.portfolio))?;
    s.watchlist = crate::commands::watchlist::clean_symbols(std::mem::take(&mut s.watchlist));
    s.groups = crate::commands::watchlist::clean_groups(std::mem::take(&mut s.groups), &s.watchlist);
    s.watch_meta = std::mem::take(&mut s.watch_meta).cleaned();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::Group;

    fn sample() -> Settings {
        Settings {
            symbol: "NVDA".into(),
            text_size: 125,
            hotkey: "Ctrl+Alt+K".into(),
            watchlist: vec!["AAPL".into(), "NVDA".into()],
            groups: vec![Group { name: "Tech".into(), symbols: vec!["NVDA".into()] }],
            recent_symbols: vec!["TSLA".into()],
            sec_email: "me@example.com".into(),
            ..Settings::default()
        }
    }

    #[test]
    fn round_trips() {
        let s = sample();
        let text = export(&s, "1.2.3", 1_700_000_000).unwrap();
        let root: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(root["app"], "tickr");
        assert_eq!(root["version"], "1.2.3");
        assert_eq!(root["exported_at"], 1_700_000_000);
        assert_eq!(parse(&text).unwrap().0, s);
    }

    #[test]
    fn round_trips_event_alerts_and_quiet_settings() {
        use crate::alerts::{AlertKind, Direction, PriceAlert};
        let alert = PriceAlert {
            id: 1,
            symbol: "AAPL".into(),
            direction: Direction::Above,
            level: 0.0,
            enabled: true,
            triggered_at: None,
            kind: AlertKind::News,
            reference: None,
            recurring: false,
            cooldown_mins: 15,
            regular_only: false,
            triggered_price: None,
            snooze_until: Some(5),
            expires_at: Some(9),
            day_base: None,
        };
        let quiet = crate::alerts::notify::Quiet { dnd: true, digest: true, digest_time: 540, ..Default::default() };
        let s = Settings { alerts: vec![alert], quiet, ..sample() };
        assert_eq!(parse(&export(&s, "1", 0).unwrap()).unwrap().0, s);
        let bad = Settings { quiet: crate::alerts::notify::Quiet { dnd_start: 2000, ..Default::default() }, ..sample() };
        let (kept, skipped) = parse(&export(&bad, "1", 0).unwrap()).unwrap();
        assert_eq!((kept, skipped), (sample(), vec!["quiet".to_string()]));
    }

    #[test]
    fn one_bad_or_newer_value_keeps_the_rest_and_is_named() {
        let mut root: Value = serde_json::from_str(&export(&sample(), "9.0.0", 0).unwrap()).unwrap();
        root["settings"]["chart_mode"] = json!("hologram");
        root["settings"]["text_size"] = json!(130);
        root["settings"]["alerts"] = json!([
            {"id":1,"symbol":"AAPL","direction":"above","level":10.0,"enabled":true,"triggered_at":null},
            {"id":2,"symbol":"AAPL","direction":"above","level":10.0,"enabled":true,"triggered_at":null,"kind":"from_the_future"},
            {"id":3,"symbol":"AAPL","direction":"above","level":-1.0,"enabled":true,"triggered_at":null}]);
        let (s, mut skipped) = parse(&root.to_string()).unwrap();
        skipped.sort();
        assert_eq!(skipped, ["alerts", "chart_mode", "text_size"]);
        assert_eq!(s.alerts.iter().map(|a| a.id).collect::<Vec<_>>(), [1]);
        assert_eq!(s.text_size, Settings::default().text_size);
        assert_eq!((s.symbol, s.hotkey, s.watchlist), (sample().symbol, sample().hotkey, sample().watchlist));
        assert!(parse(r#"{"app":"tickr","settings":[]}"#).is_err());
    }

    #[test]
    fn export_has_no_geometry() {
        let s = Settings { geometry: Some(crate::settings::Geometry { x: 1, y: 2, w: 3, h: 4 }), ..sample() };
        assert_eq!(parse(&export(&s, "1", 0).unwrap()).unwrap().0.geometry, None);
    }

    #[test]
    fn rejects_wrong_app_and_garbage() {
        assert!(parse("not json").is_err());
        assert!(parse("[]").is_err());
        assert!(parse(r#"{"app":"other","settings":{}}"#).is_err());
        assert!(parse(r#"{"settings":{}}"#).is_err());
        assert!(parse(r#"{"app":"tickr"}"#).is_err());
        assert!(parse(r#"{"app":"tickr","settings":{"text_size":130}}"#).is_err());
        assert!(parse(r#"{"app":"tickr","settings":{"hotkey":"Nope+"}}"#).is_err());
        assert!(parse(r#"{"app":"tickr","settings":{"symbol":5}}"#).is_err());
    }

    #[test]
    fn sec_email_must_be_an_address() {
        assert!(parse(r#"{"app":"tickr","settings":{"sec_email":"nope"}}"#).is_err());
        assert_eq!(parse(r#"{"app":"tickr","settings":{"sec_email":"me@example.com"}}"#).unwrap().0.sec_email, "me@example.com");
        assert_eq!(parse(r#"{"app":"tickr","settings":{}}"#).unwrap().0.sec_email, "");
    }

    #[test]
    fn schedule_is_due_after_its_period() {
        assert!(due(None, 1_000_000, Every::Daily));
        assert!(!due(Some(1_000_000), 1_000_000 + 3600, Every::Daily));
        assert!(due(Some(1_000_000), 1_000_000 + 86_400 - 3600, Every::Daily));
        assert!(due(Some(90_000_000), 1_000_000, Every::Daily));
        assert!(!due(Some(1_000_000), 1_000_000 + 86_400, Every::Weekly));
        assert!(due(Some(1_000_000), 1_000_000 + 7 * 86_400, Every::Weekly));
    }

    #[test]
    fn auto_file_names_sort_by_time() {
        assert_eq!(file_name("PC", 1_700_000_000, 0), "tickr-auto-PC-2023-11-14-221320.json");
        assert_eq!(file_name("PC", 1_700_000_000, -300), "tickr-auto-PC-2023-11-14-171320.json");
        assert!(file_name("PC", 1_700_000_000, 0) < file_name("PC", 1_700_086_400, 0));
    }

    #[test]
    fn prunes_oldest_auto_files_only() {
        let names: Vec<String> = ["tickr-auto-PC-2026-01-03-090000.json", "tickr-backup-2026-01-01.json", "tickr-auto-PC-2026-01-01-090000.json", "notes.txt", "tickr-auto-PC-2026-01-02-090000.json", "tickr-auto-PC_2-2026-01-01-080000.json", "tickr-auto-2026-01-01-070000.json"]
            .map(String::from).to_vec();
        assert_eq!(to_prune("PC", &names, 2), ["tickr-auto-PC-2026-01-01-090000.json"]);
        assert_eq!(to_prune("PC", &names, 1), ["tickr-auto-PC-2026-01-01-090000.json", "tickr-auto-PC-2026-01-02-090000.json"]);
        assert!(to_prune("PC", &names, 5).is_empty());
        assert_eq!(to_prune("PC", &names, 0).len(), 2);
        assert_eq!(to_prune("2026", &names, 0), Vec::<String>::new());
        assert_eq!(computer_tag(" joe-pc.local\n"), "joe_pc_local");
        assert_eq!(computer_tag(""), "computer");
    }

    #[test]
    fn a_pasted_folder_path_loses_its_quotes() {
        assert_eq!(clean_folder(" \"C:\\My Backups\" "), "C:\\My Backups");
        assert_eq!(clean_folder("C:\\My Backups"), "C:\\My Backups");
    }

    #[test]
    fn merges_local_storage_into_export() {
        let text = export(&sample(), "1", 0).unwrap();
        let merged: Value = serde_json::from_str(&with_local(&text, Some(r#"{"magnet":true}"#)).unwrap()).unwrap();
        assert_eq!(merged["local"]["magnet"], true);
        assert_eq!(parse(&merged.to_string()).unwrap().0, sample());
        assert_eq!(with_local(&text, None).unwrap(), text);
        assert_eq!(with_local(&text, Some("garbage")).unwrap(), text);
    }

    #[test]
    fn carries_every_paper_account_through_a_backup() {
        let mut paper = crate::paper::PaperStore::default();
        paper.create("Swing", "CAD", 50_000.0, 5.0).unwrap();
        let text = with_paper(&export(&sample(), "1", 0).unwrap(), &paper).unwrap();
        assert_eq!(parse_paper(&text).unwrap(), Some(paper));
        assert_eq!(parse(&text).unwrap().0, sample());
        assert_eq!(parse_paper(&export(&sample(), "1", 0).unwrap()).unwrap(), None);
        let mut root: Value = serde_json::from_str(&text).unwrap();
        root["paper"]["accounts"][0]["leverage"] = json!(0.0);
        assert!(parse_paper(&root.to_string()).is_err());
    }

    #[test]
    fn writes_and_prunes_in_a_folder() {
        let dir = tempfile::tempdir().unwrap();
        let settings_path = dir.path().join("settings.json");
        let folder = dir.path().join("backups");
        std::fs::create_dir(&folder).unwrap();
        for day in 1..=3 {
            std::fs::write(folder.join(format!("tickr-auto-{}-2020-01-0{day}-000000.json", computer())), "{}").unwrap();
        }
        std::fs::write(folder.join("tickr-backup-2020-01-01.json"), "{}").unwrap();
        std::fs::write(folder.join("tickr-auto-Other_PC-2020-01-01-000000.json"), "{}").unwrap();
        let schedule = Schedule { enabled: true, folder: folder.to_string_lossy().into(), every: Every::Daily, keep: 2 };
        let shared = Shared::new(settings_path.clone(), Settings { backup_schedule: schedule, ..sample() });
        std::fs::write(local_path(&settings_path), r#"{"rr":3}"#).unwrap();
        let path = run(&shared).unwrap();
        let written: Value = serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(written["local"]["rr"], 3);
        let mut left: Vec<String> = std::fs::read_dir(&folder).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect();
        left.sort();
        assert_eq!(left.len(), 4, "{left:?}");
        assert!(left.contains(&"tickr-auto-Other_PC-2020-01-01-000000.json".to_string()));
        assert!(left.contains(&"tickr-backup-2020-01-01.json".to_string()));
        assert!(left.contains(&format!("tickr-auto-{}-2020-01-03-000000.json", computer())));
        assert!(last_run(&folder.to_string_lossy()).is_some());
        assert!(keep_local(&shared, json!("text")).is_err());
        *lock(&LOCAL_ERROR) = Some("too large".into());
        assert!(run(&shared).unwrap_err().contains("too large"));
        *lock(&LOCAL_ERROR) = None;
        let missing = Shared::new(settings_path, Settings { backup_schedule: Schedule { enabled: true, folder: dir.path().join("missing").to_string_lossy().into(), ..Schedule::default() }, ..sample() });
        assert!(run(&missing).is_err());
    }

    #[test]
    fn older_export_gets_defaults() {
        let s = parse(r#"{"app":"tickr","version":"0.1.0","settings":{"symbol":"MSFT","watchlist":["msft"]}}"#).unwrap().0;
        assert_eq!(s.symbol, "MSFT");
        assert_eq!(s.watchlist, ["MSFT"]);
        assert_eq!(s.text_size, Settings::default().text_size);
        assert_eq!(s.keybinds, Settings::default().keybinds);
        assert_eq!(s.indicators, Settings::default().indicators);
    }
}
