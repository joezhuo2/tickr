use std::collections::HashMap;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::state::{lock, Shared};

pub const FLAGS: [&str; 6] = ["red", "orange", "yellow", "green", "blue", "purple"];
pub const MAX_NOTE: usize = 280;
pub const MAX_SYMBOLS: usize = 1000;
pub const MAX_LISTS: usize = 100;
pub const MAX_DIVIDERS: usize = 50;
pub const MAX_DIVIDER_NAME: usize = 40;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Divider {
    pub id: u64,
    pub name: String,
    #[serde(default)]
    pub before: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct WatchMeta {
    pub flags: HashMap<String, String>,
    pub notes: HashMap<String, String>,
    pub dividers: HashMap<String, Vec<Divider>>,
}

fn symbol_key(s: &str) -> String {
    s.trim().to_uppercase()
}

fn valid_symbol(s: &str) -> bool {
    !s.is_empty() && s.chars().count() <= 32 && !s.chars().any(char::is_control)
}

fn clean_text(s: &str, max: usize) -> String {
    let flat: String = s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    flat.trim().chars().take(max).collect::<String>().trim().to_string()
}

fn clean_dividers(list: Vec<Divider>) -> Vec<Divider> {
    let mut out: Vec<Divider> = Vec::new();
    for d in list {
        let name = clean_text(&d.name, MAX_DIVIDER_NAME);
        if name.is_empty() || out.iter().any(|o| o.id == d.id) {
            continue;
        }
        out.push(Divider { id: d.id, name, before: symbol_key(&d.before) });
        if out.len() >= MAX_DIVIDERS {
            break;
        }
    }
    out
}

impl WatchMeta {
    pub fn cleaned(self) -> Self {
        let flags = self
            .flags
            .into_iter()
            .map(|(k, v)| (symbol_key(&k), v))
            .filter(|(k, v)| valid_symbol(k) && FLAGS.contains(&v.as_str()))
            .take(MAX_SYMBOLS)
            .collect();
        let notes = self
            .notes
            .into_iter()
            .map(|(k, v)| (symbol_key(&k), clean_text(&v, MAX_NOTE)))
            .filter(|(k, v)| valid_symbol(k) && !v.is_empty())
            .take(MAX_SYMBOLS)
            .collect();
        let dividers = self
            .dividers
            .into_iter()
            .filter(|(k, _)| k.chars().count() <= 64)
            .map(|(k, list)| (k, clean_dividers(list)))
            .filter(|(_, list)| !list.is_empty())
            .take(MAX_LISTS)
            .collect();
        Self { flags, notes, dividers }
    }
}

#[tauri::command]
pub fn get_watch_meta(shared: State<'_, Arc<Shared>>) -> WatchMeta {
    lock(&shared.settings).watch_meta.clone().cleaned()
}

#[tauri::command]
pub fn set_watch_meta(shared: State<'_, Arc<Shared>>, meta: WatchMeta) -> WatchMeta {
    let meta = meta.cleaned();
    shared.update_settings(|s| s.watch_meta = meta.clone());
    meta
}

#[cfg(test)]
mod tests {
    use super::*;

    fn div(id: u64, name: &str, before: &str) -> Divider {
        Divider { id, name: name.into(), before: before.into() }
    }

    #[test]
    fn cleans_flags_and_notes() {
        let mut m = WatchMeta::default();
        m.flags.insert(" aapl ".into(), "red".into());
        m.flags.insert("MSFT".into(), "pink".into());
        m.flags.insert("".into(), "blue".into());
        m.notes.insert("nvda".into(), "  buy\nthe dip ".into());
        m.notes.insert("TSLA".into(), "   ".into());
        m.notes.insert("AMD".into(), "x".repeat(MAX_NOTE + 10));
        let c = m.cleaned();
        assert_eq!(c.flags.len(), 1);
        assert_eq!(c.flags["AAPL"], "red");
        assert_eq!(c.notes["NVDA"], "buy the dip");
        assert!(!c.notes.contains_key("TSLA"));
        assert_eq!(c.notes["AMD"].chars().count(), MAX_NOTE);
    }

    #[test]
    fn cleans_dividers() {
        let mut m = WatchMeta::default();
        m.dividers.insert("".into(), vec![div(1, " Tech ", "aapl"), div(1, "Dup", ""), div(2, "  ", ""), div(3, "Banks", "")]);
        m.dividers.insert("Empty".into(), vec![div(4, "", "")]);
        let c = m.cleaned();
        assert_eq!(c.dividers[""], vec![div(1, "Tech", "AAPL"), div(3, "Banks", "")]);
        assert!(!c.dividers.contains_key("Empty"));
    }

    #[test]
    fn old_settings_without_meta_load() {
        let m: WatchMeta = serde_json::from_str("{}").unwrap();
        assert_eq!(m, WatchMeta::default());
        let d: Divider = serde_json::from_str(r#"{"id":5,"name":"A"}"#).unwrap();
        assert_eq!(d.before, "");
    }
}
