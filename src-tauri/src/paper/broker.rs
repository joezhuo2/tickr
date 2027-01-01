use std::sync::{Arc, OnceLock};
use std::time::Duration;
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;
use crate::feeds::alpaca::{self, AlpacaCreds};
use crate::paper::{OrderKind, Side, MAX_QTY};
use crate::state::{lock, Shared};

const PAPER_HOST: &str = "https://paper-api.alpaca.markets";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tif { Day, Gtc }

#[derive(Debug, Clone, Deserialize)]
pub struct OrderRequest {
    pub symbol: String,
    pub side: Side,
    pub qty: i64,
    pub kind: OrderKind,
    pub tif: Tif,
    pub price: Option<f64>,
    pub limit: Option<f64>,
    pub trail_amount: Option<f64>,
    pub trail_pct: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BrokerOrder {
    pub id: String,
    pub symbol: String,
    pub side: String,
    pub kind: String,
    pub qty: f64,
    pub filled_qty: f64,
    pub tif: String,
    pub limit_price: Option<f64>,
    pub stop_price: Option<f64>,
    pub trail_price: Option<f64>,
    pub trail_percent: Option<f64>,
    pub status: String,
    pub created: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BrokerPosition {
    pub symbol: String,
    pub qty: f64,
    pub avg_price: f64,
    pub current_price: Option<f64>,
    pub market_value: Option<f64>,
    pub unrealized: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BrokerAccount {
    pub equity: f64,
    pub cash: f64,
    pub buying_power: f64,
    pub last_equity: Option<f64>,
    pub currency: String,
    pub status: String,
    pub trading_blocked: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BrokerState {
    pub account: BrokerAccount,
    pub positions: Vec<BrokerPosition>,
    pub orders: Vec<BrokerOrder>,
}

fn valid_id(id: &str) -> bool {
    (1..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
}

pub fn url(path: &str) -> Result<String, String> {
    let ok = path.strip_prefix("/v2/").is_some_and(|rest| !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'/' || b == b'-' || b == b'_'));
    if ok { Ok(format!("{PAPER_HOST}{path}")) } else { Err("Invalid Alpaca path".into()) }
}

fn positive(v: Option<f64>, label: &str) -> Result<String, String> {
    match v { Some(p) if p.is_finite() && p > 0.0 => Ok(p.to_string()), _ => Err(format!("{label} must be a positive number")) }
}

pub fn order_body(req: &OrderRequest) -> Result<Value, String> {
    if !crate::feeds::provider::eligible(&req.symbol) { return Err("Alpaca paper orders support US stock symbols only".into()); }
    if !(1..=MAX_QTY).contains(&req.qty) { return Err("Quantity must be a whole number of shares, at least 1".into()); }
    let tif = match req.tif { Tif::Day => "day", Tif::Gtc => "gtc" };
    let mut body = json!({ "symbol": req.symbol, "qty": req.qty.to_string(), "side": req.side, "type": req.kind, "time_in_force": tif });
    match req.kind {
        OrderKind::Market => {}
        OrderKind::Limit => body["limit_price"] = positive(req.price, "Limit price")?.into(),
        OrderKind::Stop => body["stop_price"] = positive(req.price, "Stop price")?.into(),
        OrderKind::StopLimit => {
            body["stop_price"] = positive(req.price, "Stop price")?.into();
            body["limit_price"] = positive(req.limit, "Limit price")?.into();
        }
        OrderKind::TrailingStop => match (req.trail_amount, req.trail_pct) {
            (Some(_), None) => body["trail_price"] = positive(req.trail_amount, "Trail amount")?.into(),
            (None, Some(p)) if p.is_finite() && p > 0.0 && p < 100.0 => body["trail_percent"] = p.to_string().into(),
            (None, Some(_)) => return Err("Trail percent must be between 0 and 100".into()),
            _ => return Err("Set a trail amount or a trail percent".into()),
        },
    }
    Ok(body)
}

fn dec(v: &Value) -> Option<f64> {
    v.as_f64().or_else(|| v.as_str().and_then(|s| s.parse().ok())).filter(|n: &f64| n.is_finite())
}

fn text(v: &Value) -> String { v.as_str().unwrap_or_default().to_string() }

pub fn parse_order(v: &Value) -> Result<BrokerOrder, String> {
    let id = v["id"].as_str().filter(|id| valid_id(id)).ok_or("Invalid Alpaca order")?;
    Ok(BrokerOrder {
        id: id.into(), symbol: text(&v["symbol"]), side: text(&v["side"]),
        kind: v["type"].as_str().or(v["order_type"].as_str()).unwrap_or_default().into(),
        qty: dec(&v["qty"]).unwrap_or(0.0), filled_qty: dec(&v["filled_qty"]).unwrap_or(0.0), tif: text(&v["time_in_force"]),
        limit_price: dec(&v["limit_price"]), stop_price: dec(&v["stop_price"]),
        trail_price: dec(&v["trail_price"]), trail_percent: dec(&v["trail_percent"]),
        status: text(&v["status"]), created: v["created_at"].as_str().and_then(alpaca::parse_time).unwrap_or(0),
    })
}

pub fn parse_orders(v: &Value) -> Result<Vec<BrokerOrder>, String> {
    v.as_array().ok_or("Invalid Alpaca orders")?.iter().map(parse_order).collect()
}

pub fn parse_positions(v: &Value) -> Result<Vec<BrokerPosition>, String> {
    v.as_array().ok_or("Invalid Alpaca positions")?.iter().map(|p| {
        let position = || Some(BrokerPosition {
            symbol: p["symbol"].as_str()?.into(), qty: dec(&p["qty"])?, avg_price: dec(&p["avg_entry_price"])?,
            current_price: dec(&p["current_price"]), market_value: dec(&p["market_value"]), unrealized: dec(&p["unrealized_pl"]),
        });
        position().ok_or_else(|| "Invalid Alpaca position".into())
    }).collect()
}

pub fn parse_account(v: &Value) -> Result<BrokerAccount, String> {
    let account = || Some(BrokerAccount {
        equity: dec(&v["equity"])?, cash: dec(&v["cash"])?, buying_power: dec(&v["buying_power"])?, last_equity: dec(&v["last_equity"]),
        currency: v["currency"].as_str().unwrap_or("USD").into(), status: text(&v["status"]),
        trading_blocked: v["trading_blocked"].as_bool().unwrap_or(false) || v["account_blocked"].as_bool().unwrap_or(false),
    });
    account().ok_or_else(|| "Invalid Alpaca account".into())
}

pub fn error_text(status: u16, body: &[u8]) -> String {
    let message = serde_json::from_slice::<Value>(body).ok().and_then(|v| v["message"].as_str().map(|m| m.trim().chars().take(200).collect::<String>())).filter(|m| !m.is_empty());
    match (status, message) {
        (401, _) | (403, None) => format!("Alpaca rejected the keys (HTTP {status}). Use API keys from your Alpaca paper account; live-account keys do not work here."),
        (429, _) => "Alpaca rate limit reached, try again shortly".into(),
        (_, Some(m)) => format!("Alpaca: {m}"),
        _ => format!("Alpaca HTTP {status}"),
    }
}

fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    // No redirects: the key headers must never follow a redirect off the paper host.
    CLIENT.get_or_init(|| reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(10)).build().expect("http client"))
}

async fn send(keys: &AlpacaCreds, method: Method, path: &str, query: &[(&str, &str)], body: Option<&Value>) -> Result<Value, String> {
    let mut request = client().request(method, url(path)?)
        .header("APCA-API-KEY-ID", &keys.key_id).header("APCA-API-SECRET-KEY", &keys.secret).query(query);
    if let Some(body) = body { request = request.header("Content-Type", "application/json").body(body.to_string()); }
    let response = request.send().await.map_err(|_| "Alpaca network error")?;
    let status = response.status();
    let bytes = response.bytes().await.map_err(|_| "Alpaca response error")?;
    if !status.is_success() { return Err(error_text(status.as_u16(), &bytes)); }
    if bytes.is_empty() { return Ok(Value::Null); }
    serde_json::from_slice(&bytes).map_err(|_| "Invalid Alpaca response".into())
}

fn keys() -> Result<AlpacaCreds, String> {
    alpaca::load_keys(&crate::ai::env_path()).ok_or_else(|| "No saved Alpaca keys".into())
}

#[tauri::command]
pub async fn broker_state() -> Result<BrokerState, String> {
    let keys = keys()?;
    let (account, positions, orders) = tokio::try_join!(
        send(&keys, Method::GET, "/v2/account", &[], None),
        send(&keys, Method::GET, "/v2/positions", &[], None),
        send(&keys, Method::GET, "/v2/orders", &[("status", "open"), ("limit", "100")], None),
    )?;
    Ok(BrokerState { account: parse_account(&account)?, positions: parse_positions(&positions)?, orders: parse_orders(&orders)? })
}

#[tauri::command]
pub async fn broker_place(shared: State<'_, Arc<Shared>>, order: OrderRequest) -> Result<BrokerOrder, String> {
    if !lock(&shared.settings).paper_alpaca { return Err("Alpaca paper routing is off".into()); }
    let body = order_body(&order)?;
    parse_order(&send(&keys()?, Method::POST, "/v2/orders", &[], Some(&body)).await?)
}

#[tauri::command]
pub async fn broker_cancel(id: String) -> Result<(), String> {
    if !valid_id(&id) { return Err("Invalid order id".into()); }
    send(&keys()?, Method::DELETE, &format!("/v2/orders/{id}"), &[], None).await.map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req(kind: OrderKind) -> OrderRequest {
        OrderRequest { symbol: "AAPL".into(), side: Side::Buy, qty: 3, kind, tif: Tif::Day, price: None, limit: None, trail_amount: None, trail_pct: None }
    }

    #[test]
    fn url_builder_only_produces_the_paper_host() {
        assert_eq!(PAPER_HOST, "https://paper-api.alpaca.markets");
        for path in ["/v2/account", "/v2/positions", "/v2/orders", "/v2/orders/61e69015-8549-4bfd-b9c3-01e75843f47d"] {
            let built = url(path).unwrap();
            let parsed = reqwest::Url::parse(&built).unwrap();
            assert_eq!(parsed.scheme(), "https");
            assert_eq!(parsed.host_str(), Some("paper-api.alpaca.markets"));
            assert_eq!(parsed.port(), None);
            assert_eq!(parsed.path(), path);
            assert!(!built.contains("://api.alpaca.markets"));
        }
        for path in ["", "/", "/v2/", "v2/account", "@api.alpaca.markets/v2/orders", "/v2/../account", "/v2/orders?x=1", "/v2/orders#x", "//api.alpaca.markets/v2/orders", "/v2/a.b", "/v2/orders/x@y", "/v2/orders/%2e"] {
            assert!(url(path).is_err(), "{path}");
        }
        assert!(valid_id("61e69015-8549-4bfd-b9c3-01e75843f47d"));
        for id in ["", "../account", "a/b", "x@y", "a.b", &"a".repeat(65)] { assert!(!valid_id(id), "{id}"); }
    }

    #[test]
    fn order_body_per_kind() {
        let body = order_body(&req(OrderKind::Market)).unwrap();
        assert_eq!(body, json!({"symbol":"AAPL","qty":"3","side":"buy","type":"market","time_in_force":"day"}));
        let body = order_body(&OrderRequest { price: Some(150.25), tif: Tif::Gtc, side: Side::Sell, ..req(OrderKind::Limit) }).unwrap();
        assert_eq!(body, json!({"symbol":"AAPL","qty":"3","side":"sell","type":"limit","time_in_force":"gtc","limit_price":"150.25"}));
        let body = order_body(&OrderRequest { price: Some(140.0), ..req(OrderKind::Stop) }).unwrap();
        assert_eq!(body, json!({"symbol":"AAPL","qty":"3","side":"buy","type":"stop","time_in_force":"day","stop_price":"140"}));
        let body = order_body(&OrderRequest { price: Some(140.0), limit: Some(141.5), ..req(OrderKind::StopLimit) }).unwrap();
        assert_eq!(body, json!({"symbol":"AAPL","qty":"3","side":"buy","type":"stop_limit","time_in_force":"day","stop_price":"140","limit_price":"141.5"}));
        let body = order_body(&OrderRequest { trail_amount: Some(2.5), ..req(OrderKind::TrailingStop) }).unwrap();
        assert_eq!(body, json!({"symbol":"AAPL","qty":"3","side":"buy","type":"trailing_stop","time_in_force":"day","trail_price":"2.5"}));
        let body = order_body(&OrderRequest { trail_pct: Some(1.5), ..req(OrderKind::TrailingStop) }).unwrap();
        assert_eq!(body, json!({"symbol":"AAPL","qty":"3","side":"buy","type":"trailing_stop","time_in_force":"day","trail_percent":"1.5"}));
    }

    #[test]
    fn order_body_rejects_bad_requests() {
        for bad in [
            OrderRequest { symbol: "aapl".into(), ..req(OrderKind::Market) },
            OrderRequest { symbol: "BTC-USD".into(), ..req(OrderKind::Market) },
            OrderRequest { qty: 0, ..req(OrderKind::Market) },
            OrderRequest { qty: MAX_QTY + 1, ..req(OrderKind::Market) },
            req(OrderKind::Limit),
            OrderRequest { price: Some(f64::NAN), ..req(OrderKind::Limit) },
            OrderRequest { price: Some(-1.0), ..req(OrderKind::Stop) },
            OrderRequest { price: Some(1.0), ..req(OrderKind::StopLimit) },
            req(OrderKind::TrailingStop),
            OrderRequest { trail_amount: Some(1.0), trail_pct: Some(1.0), ..req(OrderKind::TrailingStop) },
            OrderRequest { trail_pct: Some(100.0), ..req(OrderKind::TrailingStop) },
            OrderRequest { trail_amount: Some(0.0), ..req(OrderKind::TrailingStop) },
        ] { assert!(order_body(&bad).is_err(), "{bad:?}"); }
    }

    #[test]
    fn request_deserializes_from_the_ui_shape() {
        let r: OrderRequest = serde_json::from_str(r#"{"symbol":"AAPL","side":"sell","qty":2,"kind":"stop_limit","tif":"gtc","price":10,"limit":9.5}"#).unwrap();
        assert_eq!((r.side, r.kind, r.tif, r.price, r.limit, r.trail_pct), (Side::Sell, OrderKind::StopLimit, Tif::Gtc, Some(10.0), Some(9.5), None));
    }

    const ORDER: &str = r#"{"id":"61e69015-8549-4bfd-b9c3-01e75843f47d","client_order_id":"x","created_at":"2026-01-02T15:00:00.123456Z","symbol":"AAPL","qty":"3","filled_qty":"1","type":"stop_limit","order_type":"stop_limit","side":"buy","time_in_force":"gtc","limit_price":"141.5","stop_price":"140","trail_price":null,"trail_percent":null,"status":"accepted"}"#;

    #[test]
    fn parses_orders_positions_and_account() {
        let order = parse_order(&serde_json::from_str(ORDER).unwrap()).unwrap();
        assert_eq!(order, BrokerOrder {
            id: "61e69015-8549-4bfd-b9c3-01e75843f47d".into(), symbol: "AAPL".into(), side: "buy".into(), kind: "stop_limit".into(), qty: 3.0, filled_qty: 1.0,
            tif: "gtc".into(), limit_price: Some(141.5), stop_price: Some(140.0), trail_price: None, trail_percent: None, status: "accepted".into(), created: 1767366000,
        });
        assert_eq!(parse_orders(&serde_json::from_str(&format!("[{ORDER}]")).unwrap()).unwrap(), vec![order]);
        assert!(parse_orders(&json!([])).unwrap().is_empty());
        assert!(parse_order(&json!({"id":"../x"})).is_err());
        assert!(parse_orders(&json!({"message":"x"})).is_err());

        let positions = parse_positions(&serde_json::from_str(r#"[{"symbol":"AAPL","qty":"-10","avg_entry_price":"150.5","current_price":"149","market_value":"-1490","unrealized_pl":"15","side":"short"}]"#).unwrap()).unwrap();
        assert_eq!(positions, vec![BrokerPosition { symbol: "AAPL".into(), qty: -10.0, avg_price: 150.5, current_price: Some(149.0), market_value: Some(-1490.0), unrealized: Some(15.0) }]);
        assert!(parse_positions(&json!([{"symbol":"AAPL","qty":"x"}])).is_err());

        let account = parse_account(&serde_json::from_str(r#"{"account_number":"PA123","status":"ACTIVE","currency":"USD","cash":"99000.5","equity":"100100","last_equity":"100000","buying_power":"198000","trading_blocked":false,"account_blocked":false}"#).unwrap()).unwrap();
        assert_eq!(account, BrokerAccount { equity: 100100.0, cash: 99000.5, buying_power: 198000.0, last_equity: Some(100000.0), currency: "USD".into(), status: "ACTIVE".into(), trading_blocked: false });
        assert!(parse_account(&json!({"cash":"1"})).is_err());
    }

    #[test]
    fn readable_errors() {
        assert!(error_text(401, br#"{"code":40110000,"message":"request is not authorized"}"#).contains("live-account keys do not work"));
        assert!(error_text(403, b"").contains("paper account"));
        assert_eq!(error_text(403, br#"{"code":40310000,"message":"insufficient buying power"}"#), "Alpaca: insufficient buying power");
        assert_eq!(error_text(422, br#"{"code":42210000,"message":"qty must be > 0"}"#), "Alpaca: qty must be > 0");
        assert_eq!(error_text(429, b"{}"), "Alpaca rate limit reached, try again shortly");
        assert_eq!(error_text(500, b"<html>"), "Alpaca HTTP 500");
        assert_eq!(error_text(301, b""), "Alpaca HTTP 301");
    }
}
