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

struct Trouble {
    reset: Vec<PathBuf>,
    unread: Vec<PathBuf>,
    told: Vec<PathBuf>,
}

static TROUBLE: Mutex<Trouble> = Mutex::new(Trouble { reset: Vec::new(), unread: Vec::new(), told: Vec::new() });

pub(crate) fn retry_locked<T>(mut f: impl FnMut() -> std::io::Result<T>) -> std::io::Result<T> {
    for _ in 0..5 {
        match f() {
            Err(e) if is_locked(&e) => std::thread::sleep(Duration::from_millis(30)),
            done => return done,
        }
    }
    f()
}

fn is_locked(e: &std::io::Error) -> bool {
    e.kind() == std::io::ErrorKind::PermissionDenied || matches!(e.raw_os_error(), Some(32 | 33))
}

pub fn write_file(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if crate::state::lock(&TROUBLE).unread.iter().any(|p| p == path) {
        return Err(std::io::Error::other("the saved file could not be read earlier, so it is left as it was. Restart tickr to try again"));
    }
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
    let copied = retry_locked(|| std::fs::copy(path, path.with_extension("invalid.json"))).inspect_err(|e| log::warn!("keep a copy of {}: {e}", path.display()));
    let mut trouble = crate::state::lock(&TROUBLE);
    let list = if copied.is_ok() { &mut trouble.reset } else { &mut trouble.unread };
    if !list.iter().any(|p| p == path) {
        list.push(path.to_path_buf());
    }
}

fn names(paths: &[PathBuf]) -> String {
    paths.iter().filter_map(|p| p.file_name()).map(|n| n.to_string_lossy()).collect::<Vec<_>>().join(", ")
}

pub fn broken_notice() -> Option<String> {
    let mut trouble = crate::state::lock(&TROUBLE);
    let Trouble { reset, unread, told } = &mut *trouble;
    let fresh = |list: &[PathBuf]| -> Vec<PathBuf> { list.iter().filter(|p| !told.contains(p)).cloned().collect() };
    let (reset, unread) = (fresh(reset), fresh(unread));
    told.extend(reset.iter().chain(&unread).cloned());
    let mut text = Vec::new();
    if !unread.is_empty() {
        text.push(format!("Could not open {}. It is left as it was, and changes to it are not saved until tickr restarts.", names(&unread)));
    }
    if !reset.is_empty() {
        text.push(format!("Could not read all of {}. The rest was reset, and the original is kept beside it as .invalid.json in {}.", names(&reset), config_dir().display()));
    }
    (!text.is_empty()).then(|| text.join(" "))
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
    for _ in 0..10 {
        if !matches!(std::fs::File::open(path), Err(e) if is_locked(&e)) {
            break;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    read_or_keep(path, parse).unwrap_or_else(|e| {
        log::warn!("{}: {e}", path.display());
        crate::state::lock(&TROUBLE).unread.push(path.to_path_buf());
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
