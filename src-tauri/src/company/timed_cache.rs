use std::borrow::Borrow;
use std::collections::HashMap;
use std::hash::Hash;
use std::sync::Mutex;

use crate::state::lock;

pub struct TimedCache<K, V, const TTL: i64> {
    pub(super) entries: Mutex<HashMap<K, (i64, V)>>,
}

impl<K, V, const TTL: i64> Default for TimedCache<K, V, TTL> {
    fn default() -> Self {
        Self { entries: Mutex::new(HashMap::new()) }
    }
}

impl<K: Eq + Hash, V: Clone, const TTL: i64> TimedCache<K, V, TTL> {
    pub fn get<Q: Eq + Hash + ?Sized>(&self, key: &Q, now: i64) -> Option<V>
    where
        K: Borrow<Q>,
    {
        lock(&self.entries).get(key).filter(|(at, _)| (0..TTL).contains(&(now - at))).map(|(_, v)| v.clone())
    }

    pub fn insert(&self, key: K, now: i64, value: V) {
        lock(&self.entries).insert(key, (now, value));
    }

    pub fn prune_and_insert(&self, key: K, now: i64, value: V) {
        let mut entries = lock(&self.entries);
        entries.retain(|_, (at, _)| (0..TTL).contains(&(now - *at)));
        entries.insert(key, (now, value));
    }
}
