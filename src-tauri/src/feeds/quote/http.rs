use std::sync::atomic::{AtomicI64, Ordering};

use crate::state::now_secs;

pub const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

pub fn client() -> reqwest::Client {
    client_with(reqwest::redirect::Policy::default())
}

pub(crate) fn client_with(redirects: reqwest::redirect::Policy) -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(std::time::Duration::from_secs(10))
        .redirect(redirects)
        .build()
        .expect("http client")
}

pub(crate) const RATE_LIMITED: &str = "rate limited, try again in a minute";
pub(super) const COOLDOWN_SECS: i64 = 20;

pub(crate) struct Cooldown(pub(super) AtomicI64);

impl Cooldown {
    pub(crate) const fn new() -> Self {
        Self(AtomicI64::new(0))
    }

    pub(crate) fn check(&self) -> Result<(), String> {
        let since = now_secs() - self.0.load(Ordering::Relaxed);
        if (0..COOLDOWN_SECS).contains(&since) { Err(RATE_LIMITED.into()) } else { Ok(()) }
    }

    pub(crate) fn hit(&self) -> String {
        self.0.store(now_secs(), Ordering::Relaxed);
        RATE_LIMITED.into()
    }
}

static YAHOO: Cooldown = Cooldown::new();

pub(crate) fn network(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "no answer in time, try again".into()
    } else if e.is_connect() {
        "could not connect, check your network".into()
    } else {
        format!("network: {}", e.without_url())
    }
}

pub(crate) fn json_body(body: &[u8]) -> Result<Vec<u8>, String> {
    match body.iter().find(|b| !b.is_ascii_whitespace()) {
        Some(b'{' | b'[') => Ok(body.to_vec()),
        _ => Err("Yahoo sent an unreadable answer, try again later".into()),
    }
}

pub(crate) async fn get(client: &reqwest::Client, url: &str, query: &[(&str, &str)]) -> Result<Vec<u8>, String> {
    get_with(&YAHOO, client, url, query).await
}

pub(super) async fn get_with(cooldown: &Cooldown, client: &reqwest::Client, url: &str, query: &[(&str, &str)]) -> Result<Vec<u8>, String> {
    cooldown.check()?;
    let res = client.get(url).query(query).send().await.map_err(network)?;
    let status = res.status();
    let body = res.bytes().await.map_err(network)?;
    // Yahoo returns a JSON error body with 404 for unknown symbols.
    if status.is_success() || status.as_u16() == 404 {
        json_body(&body)
    } else if status.as_u16() == 429 {
        Err(cooldown.hit())
    } else {
        Err(format!("HTTP {status}"))
    }
}
