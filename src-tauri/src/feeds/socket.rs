use std::time::Duration;

use futures_util::SinkExt;
use tokio::net::TcpStream;
use tokio::time::Instant;
use tokio_tungstenite::{connect_async, tungstenite::Message, MaybeTlsStream, WebSocketStream};

pub const COINBASE_URL: &str = "wss://ws-feed.exchange.coinbase.com";
pub const PING_EVERY: Duration = Duration::from_secs(20);
pub const START_WITHIN: Duration = Duration::from_secs(15);
const SILENT_AFTER: Duration = Duration::from_secs(60);

pub type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;

pub async fn connect(url: &str) -> Option<Socket> {
    let (socket, _) = tokio::time::timeout(START_WITHIN, connect_async(url)).await.ok()?.ok()?;
    Some(socket)
}

pub async fn keep_alive(socket: &mut Socket, heard: Instant) -> Option<()> {
    if heard.elapsed() > SILENT_AFTER { return None; }
    socket.send(Message::Ping(Default::default())).await.ok()
}

pub fn backoff(failures: u32) -> Duration { Duration::from_secs((1u64 << failures.min(6)).min(60)) }
pub fn retry_failures(failures: u32, healthy: Duration) -> u32 { if healthy >= Duration::from_secs(60) { 0 } else { failures } }
