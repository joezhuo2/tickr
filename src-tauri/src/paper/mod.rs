pub mod broker;
pub mod paper_journal;
pub mod practice;

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::state::{lock, Shared};

pub const DEFAULT_STARTING_CASH: f64 = 100_000.0;
pub const MIN_CASH: f64 = 100.0;
pub const MAX_CASH: f64 = 1_000_000_000.0;
pub const MAX_QTY: i64 = 10_000_000;
pub const MAX_COMMISSION: f64 = 1000.0;
pub const MAX_BPS: f64 = 1000.0;
pub const MAX_ORDERS: usize = 100;
pub const MAX_HISTORY: usize = 2000;
pub const MAX_POSITIONS: usize = 500;
pub const MAX_ACCOUNTS: usize = 20;
pub const MAX_NAME: usize = 40;
pub const MAX_LEVERAGE: f64 = 100.0;
pub const DEFAULT_MAINTENANCE_PCT: f64 = 50.0;
pub const CURRENCIES: [&str; 8] = ["USD", "CAD", "EUR", "GBP", "JPY", "AUD", "CHF", "HKD"];
pub const STORE_VERSION: u32 = 2;
pub const STALE: &str = "The simulated account changed in another window";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Buy,
    Sell,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OrderKind {
    Market,
    Limit,
    Stop,
    StopLimit,
    TrailingStop,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Long,
    Short,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Costs {
    pub commission: f64,
    pub commission_bps: f64,
    pub slippage_bps: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Position {
    pub symbol: String,
    pub qty: i64,
    pub avg_price: f64,
    #[serde(default)]
    pub entry_costs: f64,
    #[serde(default)]
    pub opened: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fx: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub currency: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Order {
    pub id: u64,
    pub symbol: String,
    pub side: Side,
    pub qty: i64,
    pub kind: OrderKind,
    pub price: Option<f64>,
    #[serde(default)]
    pub created: i64,
    /// Orders sharing this number cancel each other when one fills.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub oco: Option<u64>,
    /// Exit orders to place when this order fills.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bracket: Option<Bracket>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<f64>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub triggered: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trail_amount: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trail_pct: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Bracket {
    pub stop: Option<f64>,
    pub target: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Fill {
    pub id: u64,
    #[serde(default)]
    pub order_id: Option<u64>,
    pub symbol: String,
    pub side: Side,
    pub qty: i64,
    pub price: f64,
    #[serde(default)]
    pub commission: f64,
    pub time: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fx: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub currency: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ClosedTrade {
    pub id: u64,
    pub symbol: String,
    pub direction: Direction,
    pub qty: i64,
    pub entry_price: f64,
    pub exit_price: f64,
    pub pnl: f64,
    #[serde(default)]
    pub costs: f64,
    pub opened: i64,
    pub closed: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub currency: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct PaperAccount {
    pub id: u64,
    pub name: String,
    pub currency: String,
    pub leverage: f64,
    pub maintenance_pct: f64,
    pub starting_cash: f64,
    pub cash: f64,
    pub realized: f64,
    pub positions: Vec<Position>,
    pub orders: Vec<Order>,
    pub fills: Vec<Fill>,
    pub trades: Vec<ClosedTrade>,
    pub costs: Costs,
    pub next_id: u64,
    pub rev: u64,
}

impl Default for PaperAccount {
    fn default() -> Self {
        Self::new(DEFAULT_STARTING_CASH, Costs::default())
    }
}

pub fn paper_path(settings_path: &Path) -> PathBuf {
    settings_path.with_file_name("paper.json")
}

fn valid_symbol(symbol: &str) -> bool {
    (1..=32).contains(&symbol.chars().count()) && symbol.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || ".-^=_".contains(c))
}

fn finite(v: f64) -> bool {
    v.is_finite()
}

fn positive(v: f64) -> bool {
    v.is_finite() && v > 0.0
}

fn valid_qty(q: i64) -> bool {
    (1..=MAX_QTY).contains(&q)
}

fn valid_currency_code(c: &Option<String>) -> bool {
    c.as_ref().is_none_or(|c| (3..=4).contains(&c.len()) && c.chars().all(|ch| ch.is_ascii_alphabetic()))
}

fn valid_rate(r: Option<f64>) -> bool {
    r.is_none_or(positive)
}

fn valid_reason(r: &Option<String>) -> bool {
    r.as_ref().is_none_or(|r| r.chars().count() <= 64 && !r.chars().any(char::is_control))
}

pub fn validate_name(name: &str) -> Result<(), String> {
    let n = name.chars().count();
    if name.trim() != name || !(1..=MAX_NAME).contains(&n) || name.chars().any(char::is_control) {
        return Err(format!("Account names must be 1 to {MAX_NAME} characters"));
    }
    Ok(())
}

pub fn validate_cash(cash: f64) -> Result<(), String> {
    if !cash.is_finite() || !(MIN_CASH..=MAX_CASH).contains(&cash) {
        return Err(format!("Starting cash must be from {MIN_CASH} to {MAX_CASH}"));
    }
    Ok(())
}

impl Costs {
    pub fn validate(&self) -> Result<(), String> {
        if !self.commission.is_finite() || !(0.0..=MAX_COMMISSION).contains(&self.commission) {
            return Err(format!("Commission per trade must be from 0 to {MAX_COMMISSION}"));
        }
        if !self.commission_bps.is_finite() || !(0.0..=MAX_BPS).contains(&self.commission_bps) {
            return Err(format!("Commission bps must be from 0 to {MAX_BPS}"));
        }
        if !self.slippage_bps.is_finite() || !(0.0..=MAX_BPS).contains(&self.slippage_bps) {
            return Err(format!("Slippage bps must be from 0 to {MAX_BPS}"));
        }
        Ok(())
    }
}

impl PaperAccount {
    pub fn new(starting_cash: f64, costs: Costs) -> Self {
        Self {
            id: 1,
            name: "Main".into(),
            currency: "USD".into(),
            leverage: 1.0,
            maintenance_pct: DEFAULT_MAINTENANCE_PCT,
            starting_cash,
            cash: starting_cash,
            realized: 0.0,
            positions: Vec::new(),
            orders: Vec::new(),
            fills: Vec::new(),
            trades: Vec::new(),
            costs,
            next_id: 1,
            rev: 0,
        }
    }

    pub fn blank(&self, starting_cash: f64, costs: Costs) -> Self {
        Self { id: self.id, name: self.name.clone(), currency: self.currency.clone(), leverage: self.leverage, maintenance_pct: self.maintenance_pct, ..Self::new(starting_cash, costs) }
    }

    pub fn validate(&self) -> Result<(), String> {
        validate_cash(self.starting_cash)?;
        self.costs.validate()?;
        if self.id == 0 {
            return Err("Invalid paper account ID".into());
        }
        validate_name(&self.name)?;
        if !CURRENCIES.contains(&self.currency.as_str()) {
            return Err(format!("Account currency must be one of {}", CURRENCIES.join(", ")));
        }
        if !finite(self.leverage) || !(1.0..=MAX_LEVERAGE).contains(&self.leverage) {
            return Err(format!("Leverage must be from 1 to {MAX_LEVERAGE}"));
        }
        if !finite(self.maintenance_pct) || !(1.0..=100.0).contains(&self.maintenance_pct) {
            return Err("Maintenance margin must be from 1 to 100 percent of the initial requirement".into());
        }
        if !finite(self.cash) || !finite(self.realized) {
            return Err("Cash and realized P&L must be finite".into());
        }
        if self.positions.len() > MAX_POSITIONS {
            return Err(format!("At most {MAX_POSITIONS} positions are allowed"));
        }
        if self.orders.len() > MAX_ORDERS {
            return Err(format!("At most {MAX_ORDERS} open orders are allowed"));
        }
        if self.fills.len() > MAX_HISTORY || self.trades.len() > MAX_HISTORY {
            return Err(format!("At most {MAX_HISTORY} fills and trades are kept"));
        }
        let mut symbols = HashSet::new();
        for p in &self.positions {
            if !valid_symbol(&p.symbol) || !symbols.insert(p.symbol.as_str()) {
                return Err(format!("Invalid or duplicate position symbol {}", p.symbol));
            }
            if p.qty == 0 || !positive(p.avg_price) || !finite(p.entry_costs) || p.entry_costs < 0.0 || !valid_rate(p.fx) || !valid_currency_code(&p.currency) {
                return Err(format!("Invalid position for {}", p.symbol));
            }
        }
        let mut ids = HashSet::new();
        for o in &self.orders {
            if !ids.insert(o.id) || o.id >= self.next_id {
                return Err("Invalid or duplicate order ID".into());
            }
            if !valid_symbol(&o.symbol) || !valid_qty(o.qty) {
                return Err(format!("Invalid order for {}", o.symbol));
            }
            if o.bracket.is_some_and(|b| [b.stop, b.target].into_iter().flatten().any(|p| !positive(p))) {
                return Err("Bracket prices must be positive".into());
            }
            match (o.kind, o.price) {
                (OrderKind::Market, _) => return Err("Market orders cannot rest on the saved account".into()),
                (_, Some(p)) if positive(p) => {}
                _ => return Err("Limit and stop orders need a positive price".into()),
            }
            if o.kind == OrderKind::StopLimit && !o.limit.is_some_and(positive) {
                return Err("Stop-limit orders need a positive limit price".into());
            }
            if o.kind == OrderKind::TrailingStop {
                let ok = match (o.trail_amount, o.trail_pct) {
                    (Some(a), None) => positive(a),
                    (None, Some(p)) => positive(p) && p < 100.0,
                    _ => false,
                };
                if !ok {
                    return Err("Trailing stops need one positive trail amount or percent under 100".into());
                }
            }
        }
        for f in &self.fills {
            if f.id >= self.next_id || !valid_symbol(&f.symbol) || !valid_qty(f.qty) || !positive(f.price) || !finite(f.commission) || f.commission < 0.0 || !valid_rate(f.fx) || !valid_currency_code(&f.currency) || !valid_reason(&f.reason) {
                return Err("Invalid fill".into());
            }
        }
        for t in &self.trades {
            if t.id >= self.next_id || !valid_symbol(&t.symbol) || !valid_qty(t.qty) || !positive(t.entry_price) || !positive(t.exit_price) || !finite(t.pnl) || !finite(t.costs) || t.costs < 0.0 || !valid_currency_code(&t.currency) || !valid_reason(&t.reason) {
                return Err("Invalid closed trade".into());
            }
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct PaperStore {
    pub version: u32,
    pub active: u64,
    pub next_account: u64,
    pub rev: u64,
    pub accounts: Vec<PaperAccount>,
}

impl Default for PaperStore {
    fn default() -> Self {
        Self { version: STORE_VERSION, active: 1, next_account: 2, rev: 0, accounts: vec![PaperAccount::default()] }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AccountInfo {
    pub id: u64,
    pub name: String,
    pub currency: String,
    pub leverage: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct AccountList {
    pub active: u64,
    pub accounts: Vec<AccountInfo>,
}

impl PaperStore {
    pub fn validate(&self) -> Result<(), String> {
        if self.version > STORE_VERSION {
            return Err("The paper accounts file was saved by a newer version".into());
        }
        if self.accounts.is_empty() || self.accounts.len() > MAX_ACCOUNTS {
            return Err(format!("Between 1 and {MAX_ACCOUNTS} paper accounts are allowed"));
        }
        let mut ids = HashSet::new();
        let mut names = HashSet::new();
        for a in &self.accounts {
            a.validate()?;
            if !ids.insert(a.id) {
                return Err("Duplicate paper account ID".into());
            }
            if !names.insert(a.name.to_lowercase()) {
                return Err(format!("Another paper account is already named {}", a.name));
            }
        }
        if !ids.contains(&self.active) {
            return Err("The active paper account does not exist".into());
        }
        Ok(())
    }

    pub fn from_value(value: serde_json::Value) -> Result<Self, String> {
        let store = if value.get("accounts").is_some() {
            serde_json::from_value::<Self>(value)
        } else {
            serde_json::from_value::<PaperAccount>(value).map(|a| Self { active: a.id, next_account: a.id + 1, accounts: vec![a], ..Self::default() })
        }
        .map_err(|e| e.to_string())?;
        store.validate()?;
        Ok(store)
    }

    pub fn load(path: &Path) -> Self {
        crate::settings::load_or_keep(path, |b| serde_json::from_slice(b).map_err(|e| e.to_string()).and_then(Self::from_value))
    }

    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        crate::settings::write_file(path, &serde_json::to_vec_pretty(self)?)
    }

    pub fn active_account(&self) -> &PaperAccount {
        self.accounts.iter().find(|a| a.id == self.active).unwrap_or(&self.accounts[0])
    }

    pub fn list(&self) -> AccountList {
        AccountList {
            active: self.active,
            accounts: self.accounts.iter().map(|a| AccountInfo { id: a.id, name: a.name.clone(), currency: a.currency.clone(), leverage: a.leverage }).collect(),
        }
    }

    fn slot(&mut self, id: u64) -> Result<&mut PaperAccount, String> {
        self.accounts.iter_mut().find(|a| a.id == id).ok_or_else(|| "That paper account no longer exists".to_string())
    }

    fn touch(&mut self) -> u64 {
        self.rev += 1;
        self.rev
    }

    fn fresh_slot(&mut self, id: u64, rev: u64) -> Result<&mut PaperAccount, String> {
        let slot = self.slot(id)?;
        if slot.rev != rev {
            return Err(STALE.into());
        }
        Ok(slot)
    }

    pub fn replaced_by(&self, mut store: Self) -> Self {
        store.rev = self.accounts.iter().chain(&store.accounts).map(|a| a.rev).max().unwrap_or(0).max(self.rev).max(store.rev) + 1;
        for a in &mut store.accounts {
            a.rev = store.rev;
        }
        store
    }

    pub fn save_account(&mut self, mut account: PaperAccount) -> Result<PaperAccount, String> {
        let rev = self.touch();
        let slot = self.fresh_slot(account.id, account.rev)?;
        account.rev = rev;
        account.name = slot.name.clone();
        account.currency = slot.currency.clone();
        account.validate()?;
        *slot = account.clone();
        Ok(account)
    }

    pub fn reset(&mut self, id: u64, rev: u64, starting_cash: f64, costs: Option<Costs>) -> Result<PaperAccount, String> {
        let next = self.touch();
        let slot = self.fresh_slot(id, rev)?;
        *slot = PaperAccount { rev: next, ..slot.blank(starting_cash, costs.unwrap_or(slot.costs)) };
        Ok(slot.clone())
    }

    pub fn create(&mut self, name: &str, currency: &str, starting_cash: f64, leverage: f64) -> Result<(), String> {
        if self.accounts.len() >= MAX_ACCOUNTS {
            return Err(format!("At most {MAX_ACCOUNTS} paper accounts are allowed"));
        }
        let id = self.next_account.max(self.accounts.iter().map(|a| a.id).max().unwrap_or(0) + 1);
        self.next_account = id + 1;
        let rev = self.touch();
        self.accounts.push(PaperAccount { id, rev, name: name.trim().to_string(), currency: currency.to_string(), leverage, ..PaperAccount::new(starting_cash, Costs::default()) });
        self.active = id;
        Ok(())
    }

    pub fn rename(&mut self, id: u64, name: &str) -> Result<(), String> {
        self.slot(id)?.name = name.trim().to_string();
        Ok(())
    }

    pub fn switch(&mut self, id: u64) -> Result<(), String> {
        self.slot(id)?;
        self.active = id;
        Ok(())
    }

    pub fn delete(&mut self, id: u64) -> Result<(), String> {
        self.slot(id)?;
        if self.accounts.len() == 1 {
            return Err("The last paper account cannot be deleted".into());
        }
        self.accounts.retain(|a| a.id != id);
        if self.active == id {
            self.active = self.accounts[0].id;
        }
        Ok(())
    }
}

pub fn update<T>(shared: &Shared, edit: impl FnOnce(&mut PaperStore) -> Result<T, String>) -> Result<T, String> {
    let mut current = lock(&shared.paper);
    let mut next = current.clone();
    let out = edit(&mut next)?;
    next.validate()?;
    next.save(&shared.paper_path).map_err(|e| format!("Could not save paper accounts: {e}"))?;
    *current = next;
    Ok(out)
}

pub fn replace(shared: &Shared, store: PaperStore) -> Result<(), String> {
    update(shared, |s| {
        *s = s.replaced_by(store);
        Ok(())
    })
}

#[tauri::command]
pub fn paper_accounts(shared: State<'_, Arc<Shared>>) -> AccountList {
    lock(&shared.paper).list()
}

#[tauri::command]
pub fn create_paper_account(shared: State<'_, Arc<Shared>>, name: String, currency: String, starting_cash: f64, leverage: f64) -> Result<AccountList, String> {
    update(&shared, |s| {
        s.create(&name, &currency, starting_cash, leverage)?;
        Ok(s.list())
    })
}

#[tauri::command]
pub fn rename_paper_account(shared: State<'_, Arc<Shared>>, id: u64, name: String) -> Result<AccountList, String> {
    update(&shared, |s| {
        s.rename(id, &name)?;
        Ok(s.list())
    })
}

#[tauri::command]
pub fn switch_paper_account(shared: State<'_, Arc<Shared>>, id: u64) -> Result<AccountList, String> {
    update(&shared, |s| {
        s.switch(id)?;
        Ok(s.list())
    })
}

#[tauri::command]
pub fn delete_paper_account(shared: State<'_, Arc<Shared>>, id: u64) -> Result<AccountList, String> {
    update(&shared, |s| {
        s.delete(id)?;
        Ok(s.list())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> PaperAccount {
        PaperAccount {
            id: 1,
            name: "Main".into(),
            currency: "USD".into(),
            leverage: 1.0,
            maintenance_pct: DEFAULT_MAINTENANCE_PCT,
            starting_cash: 10_000.0,
            cash: 9_000.5,
            realized: 12.5,
            positions: vec![
                Position { symbol: "AAPL".into(), qty: 10, avg_price: 100.0, entry_costs: 1.0, opened: 1_700_000_000, fx: None, currency: None },
                Position { symbol: "BRK-B".into(), qty: -3, avg_price: 400.0, entry_costs: 0.0, opened: 1_700_000_100, fx: Some(0.75), currency: Some("CAD".into()) },
            ],
            orders: vec![Order { id: 5, symbol: "AAPL".into(), side: Side::Sell, qty: 5, kind: OrderKind::Limit, price: Some(120.0), created: 1_700_000_200, oco: Some(4), bracket: Some(Bracket { stop: Some(110.0), target: None }), limit: None, triggered: false, trail_amount: None, trail_pct: None }],
            fills: vec![Fill { id: 1, order_id: None, symbol: "AAPL".into(), side: Side::Buy, qty: 10, price: 100.0, commission: 1.0, time: 1_700_000_000, fx: None, currency: None, reason: None }],
            trades: vec![ClosedTrade { id: 3, symbol: "MSFT".into(), direction: Direction::Short, qty: 2, entry_price: 300.0, exit_price: 293.75, pnl: 12.5, costs: 0.0, opened: 1, closed: 2, currency: None, reason: Some("margin call".into()) }],
            costs: Costs { commission: 1.0, commission_bps: 0.5, slippage_bps: 2.0 },
            next_id: 6,
            rev: 0,
        }
    }

    fn store_of(a: PaperAccount) -> PaperStore {
        PaperStore { active: a.id, next_account: a.id + 1, accounts: vec![a], ..PaperStore::default() }
    }

    #[test]
    fn defaults_for_missing_and_partial_files() {
        let a = PaperAccount::default();
        assert_eq!(a.cash, DEFAULT_STARTING_CASH);
        assert_eq!(a.starting_cash, DEFAULT_STARTING_CASH);
        assert_eq!(a.next_id, 1);
        assert!(a.validate().is_ok());
        let old: PaperAccount = serde_json::from_str(r#"{"starting_cash":5000,"cash":4000}"#).unwrap();
        assert_eq!(old.cash, 4000.0);
        assert_eq!(old.costs, Costs::default());
        assert!(old.positions.is_empty() && old.trades.is_empty());
        let partial: PaperAccount = serde_json::from_str(r#"{"costs":{"slippage_bps":5}}"#).unwrap();
        assert_eq!(partial.costs.slippage_bps, 5.0);
        assert_eq!(partial.costs.commission, 0.0);
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(PaperStore::load(&dir.path().join("paper.json")), PaperStore::default());
    }

    #[test]
    fn roundtrips_with_frontend_field_names() {
        let a = sample();
        assert!(a.validate().is_ok());
        let v = serde_json::to_value(&a).unwrap();
        assert_eq!(v["orders"][0]["kind"], "limit");
        assert_eq!(v["orders"][0]["side"], "sell");
        assert_eq!(v["trades"][0]["direction"], "short");
        assert_eq!(v["fills"][0]["order_id"], serde_json::Value::Null);
        let dir = tempfile::tempdir().unwrap();
        let p = paper_path(&dir.path().join("settings.json"));
        assert_eq!(p.file_name().unwrap(), "paper.json");
        store_of(a.clone()).save(&p).unwrap();
        assert_eq!(PaperStore::load(&p).accounts, vec![a]);
    }

    #[test]
    fn rejects_invalid_accounts() {
        let invalid: Vec<fn(&mut PaperAccount)> = vec![
            |a| a.starting_cash = 99.0,
            |a| a.starting_cash = f64::NAN,
            |a| a.cash = f64::INFINITY,
            |a| a.realized = f64::NAN,
            |a| a.costs.commission = -1.0,
            |a| a.costs.commission_bps = 1001.0,
            |a| a.costs.slippage_bps = f64::NAN,
            |a| a.positions[0].qty = 0,
            |a| a.positions[0].avg_price = 0.0,
            |a| a.positions[0].entry_costs = -1.0,
            |a| a.positions[1].symbol = "AAPL".into(),
            |a| a.positions[0].symbol = "a b".into(),
            |a| a.orders[0].kind = OrderKind::Market,
            |a| a.orders[0].price = None,
            |a| a.orders[0].price = Some(-2.0),
            |a| a.orders[0].qty = 0,
            |a| a.orders[0].qty = MAX_QTY + 1,
            |a| a.orders[0].id = 6,
            |a| a.orders.push(a.orders[0].clone()),
            |a| a.orders = vec![a.orders[0].clone(); MAX_ORDERS + 1],
            |a| a.fills[0].price = f64::NAN,
            |a| a.fills = vec![a.fills[0].clone(); MAX_HISTORY + 1],
            |a| a.trades[0].pnl = f64::INFINITY,
            |a| a.trades[0].exit_price = 0.0,
            |a| a.id = 0,
            |a| a.name = " x".into(),
            |a| a.name = String::new(),
            |a| a.currency = "XXX".into(),
            |a| a.leverage = 0.5,
            |a| a.leverage = 101.0,
            |a| a.leverage = f64::NAN,
            |a| a.maintenance_pct = 0.0,
            |a| a.maintenance_pct = 101.0,
            |a| a.positions[1].fx = Some(0.0),
            |a| a.positions[1].currency = Some("c d".into()),
            |a| a.fills[0].fx = Some(f64::NAN),
        ];
        for edit in invalid {
            let mut a = sample();
            edit(&mut a);
            assert!(a.validate().is_err(), "{a:?}");
        }
        assert!(serde_json::from_str::<PaperAccount>(r#"{"orders":[{"id":1,"symbol":"A","side":"hold","qty":1,"kind":"limit","price":1}]}"#).is_err());
    }

    #[test]
    fn stop_limit_and_trailing_orders_roundtrip_and_validate() {
        let mut a = sample();
        let base = a.orders[0].clone();
        a.orders = vec![
            Order { id: 1, kind: OrderKind::StopLimit, limit: Some(121.0), triggered: true, bracket: None, oco: None, ..base.clone() },
            Order { id: 2, kind: OrderKind::TrailingStop, trail_pct: Some(5.0), bracket: None, oco: None, ..base.clone() },
            Order { id: 4, kind: OrderKind::TrailingStop, trail_amount: Some(2.5), bracket: None, oco: None, ..base },
        ];
        assert!(a.validate().is_ok());
        let v = serde_json::to_value(&a).unwrap();
        assert_eq!(v["orders"][0]["kind"], "stop_limit");
        assert_eq!(v["orders"][0]["triggered"], true);
        assert_eq!(v["orders"][1]["kind"], "trailing_stop");
        assert!(v["orders"][1].get("triggered").is_none() && v["orders"][1].get("limit").is_none());
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("paper.json");
        store_of(a.clone()).save(&p).unwrap();
        assert_eq!(PaperStore::load(&p).accounts, vec![a.clone()]);
        let invalid: Vec<fn(&mut PaperAccount)> = vec![
            |a| a.orders[0].limit = None,
            |a| a.orders[0].limit = Some(0.0),
            |a| a.orders[1].trail_pct = Some(100.0),
            |a| a.orders[1].trail_amount = Some(1.0),
            |a| a.orders[2].trail_amount = None,
            |a| a.orders[2].trail_amount = Some(-1.0),
        ];
        for edit in invalid {
            let mut b = a.clone();
            edit(&mut b);
            assert!(b.validate().is_err(), "{b:?}");
        }
    }

    #[test]
    fn invalid_file_loads_defaults_and_keeps_a_backup() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("paper.json");
        std::fs::write(&p, r#"{"starting_cash":1}"#).unwrap();
        assert_eq!(PaperStore::load(&p), PaperStore::default());
        assert!(dir.path().join("paper.invalid.json").exists());
        std::fs::write(&p, "not json").unwrap();
        assert_eq!(PaperStore::load(&p), PaperStore::default());
    }

    #[test]
    fn old_single_account_file_becomes_the_main_account() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("paper.json");
        let old = r#"{"starting_cash":25000,"cash":24000.5,"realized":3,"positions":[{"symbol":"AAPL","qty":10,"avg_price":100,"entry_costs":1,"opened":5}],"orders":[],"fills":[{"id":1,"order_id":null,"symbol":"AAPL","side":"buy","qty":10,"price":100,"commission":1,"time":5}],"trades":[],"costs":{"commission":1,"commission_bps":0,"slippage_bps":5},"next_id":2}"#;
        std::fs::write(&p, old).unwrap();
        let s = PaperStore::load(&p);
        assert_eq!(s.version, STORE_VERSION);
        assert_eq!((s.active, s.accounts.len()), (1, 1));
        let a = s.active_account();
        assert_eq!((a.id, a.name.as_str(), a.currency.as_str(), a.leverage, a.maintenance_pct), (1, "Main", "USD", 1.0, DEFAULT_MAINTENANCE_PCT));
        assert_eq!((a.starting_cash, a.cash, a.realized, a.next_id), (25_000.0, 24_000.5, 3.0, 2));
        assert_eq!((a.positions.len(), a.fills.len(), a.costs.slippage_bps), (1, 1, 5.0));
        assert!(a.positions[0].fx.is_none() && a.fills[0].reason.is_none());
        assert!(!dir.path().join("paper.invalid.json").exists());
        s.save(&p).unwrap();
        assert_eq!(PaperStore::load(&p), s);
    }

    #[test]
    fn accounts_are_created_renamed_switched_and_deleted() {
        let mut s = PaperStore::default();
        s.create(" Swing ", "CAD", 50_000.0, 5.0).unwrap();
        assert_eq!(s.active, 2);
        let b = s.active_account().clone();
        assert_eq!((b.name.as_str(), b.currency.as_str(), b.leverage, b.cash), ("Swing", "CAD", 5.0, 50_000.0));
        assert!(s.validate().is_ok());
        s.create("Third", "EUR", 1_000.0, 1.0).unwrap();
        s.delete(3).unwrap();
        assert_eq!(s.active, 1);
        s.create("Again", "EUR", 1_000.0, 1.0).unwrap();
        assert_eq!(s.active, 4);
        s.switch(2).unwrap();
        s.rename(2, "Swing 2").unwrap();
        assert_eq!(s.list().accounts[1].name, "Swing 2");
        assert!(s.switch(9).is_err() && s.rename(9, "x").is_err() && s.delete(9).is_err());
        s.rename(1, "swing 2").unwrap();
        assert!(s.validate().is_err());
        s.rename(1, "Main").unwrap();
        s.delete(2).unwrap();
        assert_eq!(s.active, 1);
        s.delete(4).unwrap();
        assert!(s.delete(1).is_err());
        assert_eq!(s.accounts.len(), 1);
        s.create("Bad", "ZZZ", 1_000.0, 1.0).unwrap();
        assert!(s.validate().is_err());
    }

    #[test]
    fn saving_an_account_keeps_its_name_and_currency_and_other_accounts() {
        let mut s = PaperStore::default();
        s.create("Other", "JPY", 1_000_000.0, 10.0).unwrap();
        let mut edited = s.accounts[0].clone();
        edited.name = "Hijack".into();
        edited.currency = "EUR".into();
        edited.cash = 1.0;
        edited.leverage = 4.0;
        let saved = s.save_account(edited).unwrap();
        assert_eq!((saved.name.as_str(), saved.currency.as_str(), saved.cash, saved.leverage), ("Main", "USD", 1.0, 4.0));
        assert_eq!(s.accounts[1].currency, "JPY");
        assert_eq!(s.active, 2);
        let other = s.accounts[1].rev;
        let mut ghost = s.accounts[0].clone();
        ghost.id = 77;
        assert!(s.save_account(ghost).is_err());
        let reset = s.reset(2, other, 5_000.0, None).unwrap();
        assert_eq!((reset.id, reset.name.as_str(), reset.currency.as_str(), reset.leverage, reset.cash), (2, "Other", "JPY", 10.0, 5_000.0));
        assert_eq!(s.accounts[0].cash, 1.0);
    }

    #[test]
    fn an_outdated_account_cannot_undo_what_happened_since() {
        let mut s = PaperStore::default();
        let held_by_another_window = s.accounts[0].clone();
        let mut traded = s.accounts[0].clone();
        traded.cash = 50_000.0;
        let traded = s.save_account(traded).unwrap();
        assert_eq!(s.save_account(held_by_another_window.clone()), Err(STALE.to_string()));
        assert_eq!(s.accounts[0].cash, 50_000.0);
        assert!(s.reset(1, held_by_another_window.rev, 1_000.0, None).is_err());
        let again = s.save_account(traded).unwrap();
        let reset = s.reset(1, again.rev, 20_000.0, None).unwrap();
        assert!(s.save_account(again).is_err());
        assert_eq!(s.accounts[0], reset);

        let mut backup = PaperStore::default();
        backup.accounts[0].rev = reset.rev;
        backup.accounts[0].cash = 7.0;
        let mut imported = s.replaced_by(backup);
        assert!(imported.save_account(reset).is_err());
        assert_eq!(imported.accounts[0].cash, 7.0);

        imported.create("Second", "USD", 1_000.0, 1.0).unwrap();
        let second = imported.accounts[1].clone();
        imported.delete(2).unwrap();
        let mut restored = imported.replaced_by(PaperStore { accounts: vec![PaperAccount::default(), PaperAccount { id: 2, name: "Second".into(), ..PaperAccount::default() }], ..PaperStore::default() });
        assert!(restored.save_account(second).is_err());
    }
}
