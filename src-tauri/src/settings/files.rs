use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use serde::{de::DeserializeOwned, Serialize};
use serde_json::{json, Value};

pub fn config_dir() -> PathBuf {
    dirs::config_dir().unwrap_or_else(std::env::temp_dir).join("tickr")
}

pub fn cache_dir() -> PathBuf {
    dirs::cache_dir().unwrap_or_else(std::env::temp_dir).join("tickr")
}

pub fn settings_path() -> PathBuf {
    config_dir().join("settings.json")
}

static BROKEN: Mutex<Vec<String>> = Mutex::new(Vec::new());

pub(crate) fn retry_locked<T>(mut f: impl FnMut() -> std::io::Result<T>) -> std::io::Result<T> {
    for _ in 0..5 {
        match f() {
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied || matches!(e.raw_os_error(), Some(32 | 33)) => std::thread::sleep(Duration::from_millis(30)),
            done => return done,
        }
    }
    f()
}

pub fn write_file(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    let write = || {
        let mut file = std::fs::File::create(&tmp)?;
        file.write_all(bytes)?;
        if let Err(e) = file.sync_all() {
            log::warn!("flush {}: {e}", tmp.display());
        }
        drop(file);
        retry_locked(|| std::fs::rename(&tmp, path))
    };
    write().inspect_err(|_| {
        let _ = std::fs::remove_file(&tmp);
    })
}

pub fn write_cache<T: Serialize>(path: &Path, value: &T) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec(value)?)?;
    std::fs::rename(tmp, path)
}

pub fn parse_checked<T: DeserializeOwned>(bytes: &[u8], check: impl FnOnce(&T) -> Result<(), String>) -> Result<T, String> {
    serde_json::from_slice::<T>(bytes).map_err(|e| e.to_string()).and_then(|v| check(&v).map(|_| v))
}

pub fn keep_broken(path: &Path, why: &str) {
    log::warn!("{}: {why}", path.display());
    if let Err(e) = std::fs::copy(path, path.with_extension("invalid.json")) {
        log::warn!("keep a copy of {}: {e}", path.display());
    }
    crate::state::lock(&BROKEN).extend(path.file_name().map(|n| n.to_string_lossy().into_owned()));
}

pub fn broken_notice() -> Option<String> {
    let names = std::mem::take(&mut *crate::state::lock(&BROKEN));
    (!names.is_empty()).then(|| format!("Could not read all of {}. The rest was reset, and the original is kept beside it as .invalid.json in {}.", names.join(", "), config_dir().display()))
}

pub fn read_or_keep<T: Default>(path: &Path, parse: impl FnOnce(&[u8]) -> Result<T, String>) -> std::io::Result<T> {
    let bytes = match retry_locked(|| std::fs::read(path)) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(T::default()),
        Err(e) => return Err(e),
    };
    Ok(parse(&bytes).unwrap_or_else(|e| {
        keep_broken(path, &e);
        T::default()
    }))
}

pub fn load_or_keep<T: Default>(path: &Path, parse: impl FnOnce(&[u8]) -> Result<T, String>) -> T {
    read_or_keep(path, parse).unwrap_or_else(|e| {
        keep_broken(path, &e.to_string());
        T::default()
    })
}

pub(crate) fn salvage(v: &Value, ok: &dyn Fn(&Value) -> bool) -> Option<Value> {
    if ok(v) {
        return Some(v.clone());
    }
    let kept = match v {
        Value::Array(items) => Value::Array(items.iter().filter_map(|x| salvage(x, &|y| ok(&json!([y])))).collect()),
        Value::Object(map) => Value::Object(map.iter().filter_map(|(k, x)| Some((k.clone(), salvage(x, &|y| ok(&json!({ k.as_str(): y })))?))).collect()),
        _ => return None,
    };
    ok(&kept).then_some(kept)
}
