use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use base64::Engine;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::practice::{MAX_NOTE, MAX_TAGS, MAX_TAG_LEN};
use crate::state::{lock, now_secs, Shared};

pub const MAX_ENTRIES: usize = 2500;
pub const MAX_SNAPSHOTS: usize = 300;
pub const MAX_PER_ENTRY: usize = 4;
pub const MAX_SNAPSHOT_BYTES: usize = 4 * 1024 * 1024;
const PNG_PREFIX: &str = "data:image/png;base64,";
const PNG_MAGIC: &[u8] = b"\x89PNG\r\n\x1a\n";

static FILE: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Snapshot {
    pub file: String,
    pub at: i64,
    pub label: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Entry {
    pub key: String,
    pub note: String,
    pub tags: Vec<String>,
    pub snapshots: Vec<Snapshot>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Journal {
    pub entries: Vec<Entry>,
}

pub fn journal_path(settings_path: &Path) -> PathBuf {
    settings_path.with_file_name("paper-journal.json")
}

pub fn snapshot_dir(settings_path: &Path) -> PathBuf {
    settings_path.with_file_name("paper-journal")
}

fn short(s: &str, max: usize) -> bool {
    s.chars().count() <= max && !s.chars().any(char::is_control)
}

pub fn valid_key(key: &str) -> bool {
    (3..=64).contains(&key.len()) && short(key, 64) && key.contains(':')
}

pub fn valid_file(name: &str) -> bool {
    name.strip_suffix(".png").is_some_and(|stem| !stem.is_empty() && stem.len() <= 40 && stem.chars().all(|c| c.is_ascii_digit() || c == '-'))
}

pub fn decode_png(data: &str) -> Result<Vec<u8>, String> {
    let b64 = data.strip_prefix(PNG_PREFIX).ok_or("The snapshot must be a PNG image")?;
    if b64.len() > MAX_SNAPSHOT_BYTES / 3 * 4 + 4 {
        return Err("The snapshot is too large".into());
    }
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|_| "The snapshot is not valid base64")?;
    if bytes.len() > MAX_SNAPSHOT_BYTES {
        return Err("The snapshot is too large".into());
    }
    if !bytes.starts_with(PNG_MAGIC) {
        return Err("The snapshot must be a PNG image".into());
    }
    Ok(bytes)
}

impl Entry {
    fn validate(&self) -> Result<(), String> {
        if !valid_key(&self.key) {
            return Err("Invalid journal trade".into());
        }
        if self.note.chars().count() > MAX_NOTE || self.note.chars().any(|c| c.is_control() && c != '\n') {
            return Err("Invalid journal note".into());
        }
        if self.tags.len() > MAX_TAGS || self.tags.iter().any(|t| t.trim().is_empty() || !short(t, MAX_TAG_LEN)) {
            return Err(format!("Use up to {MAX_TAGS} tags of at most {MAX_TAG_LEN} characters"));
        }
        if self.snapshots.len() > MAX_PER_ENTRY || self.snapshots.iter().any(|s| !valid_file(&s.file) || !matches!(s.label.as_str(), "entry" | "manual")) {
            return Err("Invalid journal snapshot".into());
        }
        Ok(())
    }

    fn is_empty(&self) -> bool {
        self.note.is_empty() && self.tags.is_empty() && self.snapshots.is_empty()
    }
}

impl Journal {
    pub fn validate(&self) -> Result<(), String> {
        if self.entries.len() > MAX_ENTRIES {
            return Err(format!("At most {MAX_ENTRIES} journal entries can be saved"));
        }
        if self.entries.iter().map(|e| e.snapshots.len()).sum::<usize>() > MAX_SNAPSHOTS {
            return Err(format!("At most {MAX_SNAPSHOTS} journal snapshots can be saved; delete some first"));
        }
        let mut keys = std::collections::HashSet::new();
        for e in &self.entries {
            if !keys.insert(e.key.as_str()) {
                return Err("Duplicate journal trade".into());
            }
            e.validate()?;
        }
        Ok(())
    }

    fn edit(&self, key: &str, change: impl FnOnce(&mut Entry) -> Result<(), String>) -> Result<Self, String> {
        let mut next = self.clone();
        let i = match next.entries.iter().position(|e| e.key == key) {
            Some(i) => i,
            None => {
                next.entries.push(Entry { key: key.to_string(), ..Entry::default() });
                next.entries.len() - 1
            }
        };
        change(&mut next.entries[i])?;
        if next.entries[i].is_empty() {
            next.entries.remove(i);
        }
        next.validate()?;
        Ok(next)
    }

    pub fn annotate(&self, key: &str, note: &str, tags: &[String]) -> Result<Self, String> {
        let mut clean: Vec<String> = Vec::new();
        for t in tags.iter().map(|t| t.trim()).filter(|t| !t.is_empty()) {
            if !clean.iter().any(|c| c == t) {
                clean.push(t.to_string());
            }
        }
        self.edit(key, |e| {
            e.note = note.trim().to_string();
            e.tags = clean;
            Ok(())
        })
    }

    pub fn has_entry_snapshot(&self, key: &str) -> bool {
        self.entries.iter().any(|e| e.key == key && e.snapshots.iter().any(|s| s.label == "entry"))
    }

    pub fn add_snapshot(&self, key: &str, snap: Snapshot) -> Result<Self, String> {
        self.edit(key, |e| {
            if e.snapshots.len() >= MAX_PER_ENTRY {
                return Err(format!("At most {MAX_PER_ENTRY} snapshots per trade; delete one first"));
            }
            e.snapshots.push(snap);
            Ok(())
        })
    }

    pub fn remove_snapshot(&self, key: &str, file: &str) -> Result<Self, String> {
        self.edit(key, |e| {
            e.snapshots.retain(|s| s.file != file);
            Ok(())
        })
    }

    pub fn load(path: &Path) -> Self {
        let Ok(bytes) = std::fs::read(path) else { return Self::default() };
        match serde_json::from_slice::<Self>(&bytes).map_err(|e| e.to_string()).and_then(|j| j.validate().map(|_| j)) {
            Ok(j) => j,
            Err(e) => {
                log::warn!("paper journal {}: {e}", path.display());
                if let Err(e) = std::fs::copy(path, path.with_extension("invalid.json")) {
                    log::warn!("back up paper journal: {e}");
                }
                Self::default()
            }
        }
    }

    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec(self)?)?;
        std::fs::rename(tmp, path)
    }
}

fn store(settings_path: &Path, journal: &Journal) -> Result<(), String> {
    journal.save(&journal_path(settings_path)).map_err(|e| format!("Could not save the journal: {e}"))
}

#[tauri::command]
pub fn get_paper_journal(shared: State<'_, Arc<Shared>>) -> Journal {
    let _guard = lock(&FILE);
    Journal::load(&journal_path(&shared.settings_path))
}

#[tauri::command]
pub fn annotate_paper_trade(shared: State<'_, Arc<Shared>>, key: String, note: String, tags: Vec<String>) -> Result<Journal, String> {
    let _guard = lock(&FILE);
    let next = Journal::load(&journal_path(&shared.settings_path)).annotate(&key, &note, &tags)?;
    store(&shared.settings_path, &next)?;
    Ok(next)
}

#[tauri::command]
pub fn add_paper_snapshot(shared: State<'_, Arc<Shared>>, key: String, label: String, png: String) -> Result<Journal, String> {
    let _guard = lock(&FILE);
    let current = Journal::load(&journal_path(&shared.settings_path));
    if label == "entry" && current.has_entry_snapshot(&key) {
        return Ok(current);
    }
    let bytes = decode_png(&png)?;
    let at = now_secs();
    let dir = snapshot_dir(&shared.settings_path);
    std::fs::create_dir_all(&dir).map_err(|e| format!("Could not save the snapshot: {e}"))?;
    let file = (0..1000).map(|n| format!("{at}-{n}.png")).find(|f| !dir.join(f).exists()).ok_or("Could not name the snapshot")?;
    let path = dir.join(&file);
    let next = current.add_snapshot(&key, Snapshot { file, at, label })?;
    std::fs::write(&path, bytes).map_err(|e| format!("Could not save the snapshot: {e}"))?;
    if let Err(e) = store(&shared.settings_path, &next) {
        let _ = std::fs::remove_file(path);
        return Err(e);
    }
    Ok(next)
}

#[tauri::command]
pub fn paper_snapshot(shared: State<'_, Arc<Shared>>, file: String) -> Result<String, String> {
    if !valid_file(&file) {
        return Err("Invalid snapshot".into());
    }
    let bytes = std::fs::read(snapshot_dir(&shared.settings_path).join(file)).map_err(|e| format!("Could not read the snapshot: {e}"))?;
    Ok(format!("{PNG_PREFIX}{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

#[tauri::command]
pub fn delete_paper_snapshot(shared: State<'_, Arc<Shared>>, key: String, file: String) -> Result<Journal, String> {
    if !valid_file(&file) {
        return Err("Invalid snapshot".into());
    }
    let _guard = lock(&FILE);
    let next = Journal::load(&journal_path(&shared.settings_path)).remove_snapshot(&key, &file)?;
    store(&shared.settings_path, &next)?;
    if let Err(e) = std::fs::remove_file(snapshot_dir(&shared.settings_path).join(&file)).or_else(|e| if e.kind() == std::io::ErrorKind::NotFound { Ok(()) } else { Err(e) }) {
        log::warn!("delete journal snapshot {file}: {e}");
    }
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snap(file: &str, label: &str) -> Snapshot {
        Snapshot { file: file.into(), at: 1, label: label.into() }
    }

    #[test]
    fn annotates_and_drops_empty_entries() {
        let j = Journal::default().annotate("AAPL:100", " note ", &[" a ".into(), "a".into(), "".into(), "b".into()]).unwrap();
        assert_eq!(j.entries[0].note, "note");
        assert_eq!(j.entries[0].tags, ["a", "b"]);
        let j = j.annotate("AAPL:100", "", &[]).unwrap();
        assert!(j.entries.is_empty());
    }

    #[test]
    fn rejects_bad_keys_notes_and_tags() {
        let j = Journal::default();
        assert!(j.annotate("bad", "n", &[]).is_err());
        assert!(j.annotate("A:1", &"x".repeat(MAX_NOTE + 1), &[]).is_err());
        assert!(j.annotate("A:1", "bell\u{7}", &[]).is_err());
        assert!(j.annotate("A:1", "", &["x".repeat(MAX_TAG_LEN + 1)]).is_err());
        assert!(j.annotate("A:1", "", &(0..=MAX_TAGS).map(|i| i.to_string()).collect::<Vec<_>>()).is_err());
        assert!(j.annotate("A:1", "two\nlines", &[]).is_ok());
    }

    #[test]
    fn snapshots_are_capped_and_removable() {
        let mut j = Journal::default();
        for i in 0..MAX_PER_ENTRY {
            j = j.add_snapshot("A:1", snap(&format!("1-{i}.png"), "manual")).unwrap();
        }
        assert!(j.add_snapshot("A:1", snap("2-0.png", "manual")).is_err());
        assert!(!j.has_entry_snapshot("A:1"));
        assert!(Journal::default().add_snapshot("A:1", snap("../x.png", "manual")).is_err());
        assert!(Journal::default().add_snapshot("A:1", snap("1-0.png", "other")).is_err());
        let mut j = Journal::default().add_snapshot("B:2", snap("3-0.png", "entry")).unwrap();
        assert!(j.has_entry_snapshot("B:2"));
        j = j.remove_snapshot("B:2", "3-0.png").unwrap();
        assert!(j.entries.is_empty());
    }

    #[test]
    fn total_snapshot_cap_holds() {
        let mut j = Journal::default();
        for i in 0..MAX_SNAPSHOTS {
            j = j.add_snapshot(&format!("S:{i}"), snap(&format!("1-{i}.png"), "manual")).unwrap();
        }
        assert!(j.add_snapshot("S:x", snap("2-0.png", "manual")).is_err());
    }

    #[test]
    fn file_names_cannot_escape() {
        assert!(valid_file("1700000000-0.png"));
        assert!(!valid_file("../1.png"));
        assert!(!valid_file("a.png"));
        assert!(!valid_file(".png"));
        assert!(!valid_file("1.jpg"));
        assert!(!valid_file("1/2.png"));
    }

    #[test]
    fn decodes_only_small_pngs() {
        let mut png = PNG_MAGIC.to_vec();
        png.extend_from_slice(b"rest");
        let uri = format!("{PNG_PREFIX}{}", base64::engine::general_purpose::STANDARD.encode(&png));
        assert_eq!(decode_png(&uri).unwrap(), png);
        assert!(decode_png("data:image/jpeg;base64,AAAA").is_err());
        assert!(decode_png(&format!("{PNG_PREFIX}!!!")).is_err());
        assert!(decode_png(&format!("{PNG_PREFIX}{}", base64::engine::general_purpose::STANDARD.encode(b"GIF89a"))).is_err());
        let big = vec![0u8; MAX_SNAPSHOT_BYTES + 1];
        assert!(decode_png(&format!("{PNG_PREFIX}{}", base64::engine::general_purpose::STANDARD.encode(big))).is_err());
    }

    #[test]
    fn roundtrips_and_quarantines_bad_files() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("paper-journal.json");
        assert_eq!(Journal::load(&p), Journal::default());
        let j = Journal::default().annotate("A:1", "n", &["t".into()]).unwrap();
        j.save(&p).unwrap();
        assert_eq!(Journal::load(&p), j);
        std::fs::write(&p, "{nope").unwrap();
        assert_eq!(Journal::load(&p), Journal::default());
        assert!(p.with_extension("invalid.json").exists());
    }
}
