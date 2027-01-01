//! Shared app state.

use std::path::PathBuf;
use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};

use serde::Serialize;
use tokio::sync::Notify;

use crate::company::analyst::Analysts;
use crate::feeds::quote::{Chart, Quote};
use crate::settings::{Geometry, Settings};

/// Locks a mutex, recovering from poisoning.
pub fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or_default()
}

pub fn within(then: i64, now: i64, secs: i64) -> bool {
    (now - then).abs() < secs
}

/// What the tray and window show: the last good quote plus the last error.
#[derive(Debug, Clone, Default, Serialize)]
pub struct QuoteState {
    pub quote: Option<Quote>,
    pub error: Option<String>,
    /// Unix seconds of the last successful fetch.
    pub updated_at: i64,
}

pub struct Shared {
    pub settings: Mutex<Settings>,
    pub settings_path: PathBuf,
    pub http: reqwest::Client,
    /// Analyst consensus, with its own Yahoo session and cache.
    pub analysts: Analysts,
    pub sec: crate::company::sec::Sec,
    pub financials: crate::company::financials::Cache,
    pub calendar: crate::company::calendar::Cache,
    pub screener: crate::market::screener::Screener,
    pub ivrank: crate::company::ivrank::Cache,
    pub quote: Mutex<QuoteState>,
    picks: std::sync::atomic::AtomicU64,
    applied_pick: std::sync::atomic::AtomicU64,
    pub connections: Mutex<crate::feeds::connections::Connections>,
    /// Wakes the poller early (symbol changed).
    pub wake: Notify,
    pub live: crate::feeds::live::Live,
    pub provider: Mutex<crate::feeds::provider::Provider>,
    pub provider_revision: std::sync::atomic::AtomicU64,
    pub stream_status: Mutex<crate::feeds::stream::Status>,
    /// Last successful price per armed alert; reset when paused or rearmed.
    pub alert_prices: Mutex<HashMap<u32, f64>>,
    /// Logo PNG for the current symbol: (symbol, bytes). None bytes = no logo.
    pub logo: Mutex<Option<(String, Option<Vec<u8>>)>>,
    pub paper: Mutex<crate::paper::PaperStore>,
    pub paper_path: PathBuf,
    pub practice: Mutex<crate::paper::practice::PracticeRuns>,
    pub practice_path: PathBuf,
    /// Last known window geometry while it was not minimized.
    pub geometry: Mutex<Option<Geometry>>,
    /// Last chart the window fetched; survives window unloads.
    /// Headline tones from the AI endpoint; loaded from disk on first use.
    pub ai_cache: Mutex<Option<crate::ai::SentimentCache>>,
    pub last_chart: Mutex<Option<Chart>>,
    pub history: Mutex<Option<Chart>>,
    pub bar_cache: Mutex<()>,
    pub imports: crate::bars::barimport::Memo,
    /// Why the saved hotkey is not registered, if it is not.
    pub hotkey_error: Mutex<Option<String>>,
    pub save_failed: std::sync::atomic::AtomicBool,
    pub on_save_failed: std::sync::OnceLock<Box<dyn Fn(String) + Send + Sync>>,
    /// Set when the last "Launch at login" toggle failed.
    pub autostart_error: Mutex<Option<String>>,
    /// Where the update check or install stands.
    pub update_status: Mutex<crate::desktop::updater::Status>,
    /// The update found by the last check, installed from the tray menu.
    pub pending_update: Mutex<Option<tauri_plugin_updater::Update>>,
    pub watch_quotes: Mutex<Vec<Quote>>,
    pub watch_wake: Notify,
}

impl Shared {
    pub fn new(settings_path: PathBuf, settings: Settings) -> Self {
        let geometry = settings.geometry;
        let paper_path = crate::paper::paper_path(&settings_path);
        let practice_path = crate::paper::practice::practice_path(&settings_path);
        Self {
            paper: Mutex::new(crate::paper::PaperStore::load(&paper_path)),
            paper_path,
            practice: Mutex::new(crate::paper::practice::PracticeRuns::load(&practice_path)),
            practice_path,
            provider: Mutex::new(crate::feeds::provider::Provider::load(&settings)),
            provider_revision: std::sync::atomic::AtomicU64::new(0),
            stream_status: Mutex::new(crate::feeds::stream::Status::Off),
            live: Default::default(),
            settings: Mutex::new(settings),
            settings_path,
            http: crate::feeds::quote::client(),
            analysts: Analysts::new(),
            sec: Default::default(),
            financials: Default::default(),
            calendar: Default::default(),
            screener: crate::market::screener::Screener::new(),
            ivrank: Default::default(),
            quote: Mutex::new(QuoteState::default()),
            picks: Default::default(),
            applied_pick: Default::default(),
            connections: Mutex::new(Default::default()),
            wake: Notify::new(),
            alert_prices: Mutex::new(HashMap::new()),
            logo: Mutex::new(None),
            geometry: Mutex::new(geometry),
            ai_cache: Mutex::new(None),
            last_chart: Mutex::new(None),
            history: Mutex::new(None),
            bar_cache: Mutex::new(()),
            imports: Default::default(),
            hotkey_error: Mutex::new(None),
            save_failed: Default::default(),
            on_save_failed: Default::default(),
            autostart_error: Mutex::new(None),
            update_status: Mutex::new(Default::default()),
            pending_update: Mutex::new(None),
            watch_quotes: Mutex::new(Vec::new()),
            watch_wake: Notify::new(),
        }
    }

    /// Applies a change to the settings and saves them.
    pub fn update_settings(&self, f: impl FnOnce(&mut Settings)) -> Settings {
        let mut s = lock(&self.settings);
        f(&mut s);
        let _ = self.save(&s);
        s.clone()
    }

    pub fn save(&self, s: &Settings) -> std::io::Result<()> {
        let result = s.save(&self.settings_path).inspect_err(|e| log::warn!("save settings: {e}"));
        self.save_failed.store(result.is_err(), std::sync::atomic::Ordering::Relaxed);
        if let (Err(e), Some(tell)) = (&result, self.on_save_failed.get()) {
            tell(e.to_string());
        }
        result
    }

    pub fn revision(&self) -> u64 { self.provider_revision.load(std::sync::atomic::Ordering::SeqCst) }

    pub fn pick(&self) -> u64 { self.picks.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1 }

    pub fn apply_pick(&self, pick: u64) -> bool { self.applied_pick.fetch_max(pick, std::sync::atomic::Ordering::SeqCst) < pick }

    pub fn symbol(&self) -> String {
        lock(&self.settings).symbol.clone()
    }
}
