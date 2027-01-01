import type { FreshnessState } from "../freshness";
import type { Session } from "../types";

export type Side = "buy" | "sell";
export type OrderKind = "market" | "limit" | "stop" | "stop_limit" | "trailing_stop";
export type Direction = "long" | "short";

export interface Costs {
  commission: number;
  commission_bps: number;
  slippage_bps: number;
}

export interface Position {
  symbol: string;
  qty: number;
  avg_price: number;
  entry_costs: number;
  opened: number;
  fx?: number;
  currency?: string;
}

export interface Order {
  id: number;
  symbol: string;
  side: Side;
  qty: number;
  kind: OrderKind;
  price: number | null;
  created: number;
  /** Orders sharing this number cancel each other when one fills. */
  oco?: number;
  /** Exit orders to place when this order fills. */
  bracket?: Bracket;
  limit?: number;
  triggered?: boolean;
  trail_amount?: number;
  trail_pct?: number;
}

export interface Bracket {
  stop: number | null;
  target: number | null;
}

export interface Fill {
  id: number;
  order_id: number | null;
  symbol: string;
  side: Side;
  qty: number;
  price: number;
  commission: number;
  time: number;
  fx?: number;
  currency?: string;
  reason?: string;
}

export interface ClosedTrade {
  id: number;
  symbol: string;
  direction: Direction;
  qty: number;
  entry_price: number;
  exit_price: number;
  pnl: number;
  costs: number;
  opened: number;
  closed: number;
  currency?: string;
  reason?: string;
}

export interface Account {
  id?: number;
  name?: string;
  currency?: string;
  leverage?: number;
  maintenance_pct?: number;
  starting_cash: number;
  cash: number;
  realized: number;
  positions: Position[];
  orders: Order[];
  fills: Fill[];
  trades: ClosedTrade[];
  costs: Costs;
  next_id: number;
}

export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

export interface OrderRequest {
  symbol: string;
  side: Side;
  qty: number;
  kind: OrderKind;
  price?: number | null;
  bracket?: Bracket | null;
  limit?: number | null;
  trail_amount?: number | null;
  trail_pct?: number | null;
}

export type Outcome = { ok: true; account: Account; fill?: Fill; order?: Order } | { ok: false; error: string };

export type BarEvent = { kind: "fill"; order: Order; fill: Fill } | { kind: "rejected"; order: Order; error: string } | { kind: "margin_call"; fills: Fill[] };

export interface AccountInfo {
  id: number;
  name: string;
  currency: string;
  leverage: number;
}

export interface AccountList {
  active: number;
  accounts: AccountInfo[];
}

export interface Ctx {
  currency?: string;
  fx?: number;
  marks?: Record<string, number>;
  rates?: Record<string, number>;
  reason?: string;
}

export const CURRENCIES = ["USD", "CAD", "EUR", "GBP", "JPY", "AUD", "CHF", "HKD"];
export const LEVERAGES = [1, 2, 4, 5, 10, 20, 50, 100];
export const DEFAULT_MAINTENANCE = 50;
export const MARGIN_CALL = "margin call";
export const MAX_ACCOUNTS = 20;
export const MAX_NAME = 40;

export const DEFAULT_STARTING_CASH = 100_000;
export const DEFAULT_COSTS: Costs = { commission: 0, commission_bps: 0, slippage_bps: 0 };
export const LIMITS = {
  minCash: 100,
  maxCash: 1_000_000_000,
  maxQty: 10_000_000,
  maxCommission: 1000,
  maxBps: 1000,
  maxOrders: 100,
  maxHistory: 2000,
};

const EPS = 1e-6;

export function newAccount(startingCash = DEFAULT_STARTING_CASH, costs: Costs = DEFAULT_COSTS): Account {
  return { starting_cash: startingCash, cash: startingCash, realized: 0, positions: [], orders: [], fills: [], trades: [], costs: { ...costs }, next_id: 1 };
}

export function cashError(value: number): string | null {
  if (!Number.isFinite(value) || value < LIMITS.minCash || value > LIMITS.maxCash) return `Starting cash must be from ${LIMITS.minCash} to ${LIMITS.maxCash.toLocaleString("en-US")}`;
  return null;
}

export function costsError(c: Costs): string | null {
  if (!Number.isFinite(c.commission) || c.commission < 0 || c.commission > LIMITS.maxCommission) return `Commission per trade must be from 0 to ${LIMITS.maxCommission}`;
  if (!Number.isFinite(c.commission_bps) || c.commission_bps < 0 || c.commission_bps > LIMITS.maxBps) return `Commission bps must be from 0 to ${LIMITS.maxBps}`;
  if (!Number.isFinite(c.slippage_bps) || c.slippage_bps < 0 || c.slippage_bps > LIMITS.maxBps) return `Slippage bps must be from 0 to ${LIMITS.maxBps}`;
  return null;
}

export function qtyError(qty: number): string | null {
  if (!Number.isInteger(qty) || qty < 1) return "Quantity must be a whole number of shares, at least 1";
  if (qty > LIMITS.maxQty) return `Quantity must be at most ${LIMITS.maxQty.toLocaleString("en-US")}`;
  return null;
}

function priceError(price: unknown, label = "Price"): string | null {
  return typeof price === "number" && Number.isFinite(price) && price > 0 ? null : `${label} must be a positive number`;
}

export const currencyOf = (a: Account): string => a.currency ?? "USD";
export const leverageOf = (a: Account): number => a.leverage ?? 1;
const maintenanceOf = (a: Account): number => a.maintenance_pct ?? DEFAULT_MAINTENANCE;

export function blank(a: Account, startingCash = a.starting_cash): Account {
  const { id, name, currency, leverage, maintenance_pct } = a;
  return {
    ...newAccount(startingCash, a.costs),
    ...(id !== undefined && { id }),
    ...(name !== undefined && { name }),
    ...(currency !== undefined && { currency }),
    ...(leverage !== undefined && { leverage }),
    ...(maintenance_pct !== undefined && { maintenance_pct }),
  };
}

export function reset(a: Account, startingCash = a.starting_cash): Outcome {
  const error = cashError(startingCash);
  return error ? { ok: false, error } : { ok: true, account: blank(a, startingCash) };
}

export function leverageError(leverage: number): string | null {
  return Number.isFinite(leverage) && leverage >= 1 && leverage <= LEVERAGES[LEVERAGES.length - 1] ? null : `Leverage must be from 1x to ${LEVERAGES[LEVERAGES.length - 1]}x`;
}

export function maintenanceError(pct: number): string | null {
  return Number.isFinite(pct) && pct >= 1 && pct <= 100 ? null : "Maintenance margin must be from 1 to 100 percent of the initial requirement";
}

export function accountNameError(name: string, others: readonly string[]): string | null {
  const n = name.trim();
  if (!n || n.length > MAX_NAME) return `Account names must be 1 to ${MAX_NAME} characters`;
  return others.some((o) => o.trim().toLowerCase() === n.toLowerCase()) ? `Another account is already named ${n}` : null;
}

export function setMargin(a: Account, leverage: number, maintenance_pct: number): Outcome {
  const error = leverageError(leverage) ?? maintenanceError(maintenance_pct);
  return error ? { ok: false, error } : { ok: true, account: { ...a, leverage, maintenance_pct } };
}

export function setCosts(a: Account, costs: Costs): Outcome {
  const error = costsError(costs);
  return error ? { ok: false, error } : { ok: true, account: { ...a, costs: { ...costs } } };
}

export interface Sizing {
  side: Side;
  shares: number;
  /** Loss per share and in total if the stop is hit. */
  per_share: number;
  risk: number;
  cost: number;
  target: number;
}

/** Whole shares that lose at most `riskPct` of `account` between `entry` and `stop`, with the target `reward` times that distance away. */
export function positionSize(account: number, riskPct: number, entry: number, stop: number, reward = 2): Sizing | null {
  if (![account, riskPct, entry, stop, reward].every(Number.isFinite)) return null;
  if (account <= 0 || riskPct <= 0 || riskPct > 100 || entry <= 0 || stop <= 0 || entry === stop) return null;
  const per_share = Math.abs(entry - stop);
  const shares = Math.floor((account * riskPct) / 100 / per_share);
  return { side: entry > stop ? "buy" : "sell", shares, per_share, risk: shares * per_share, cost: shares * entry, target: entry + (entry - stop) * reward };
}

export function slipped(side: Side, price: number, bps: number): number {
  return side === "buy" ? price * (1 + bps / 10_000) : price * (1 - bps / 10_000);
}

export function commissionFor(costs: Costs, qty: number, price: number): number {
  return costs.commission + (qty * price * costs.commission_bps) / 10_000;
}

export function positionOf(a: Account, symbol: string): Position | null {
  return a.positions.find((p) => p.symbol === symbol) ?? null;
}

export function shortExposure(a: Account): number {
  return a.positions.reduce((sum, p) => (p.qty < 0 ? sum - p.qty * p.avg_price : sum), 0);
}

type Rates = Record<string, number>;

function rateOf(p: Position, rates: Rates): number {
  const r = rates[p.symbol];
  return typeof r === "number" && Number.isFinite(r) && r > 0 ? r : (p.fx ?? 1);
}

export function unrealized(p: Position, mark: number, rate = p.fx ?? 1): number {
  return p.qty * (mark * rate - p.avg_price * (p.fx ?? 1)) - p.entry_costs;
}

export function equity(a: Account, marks: Record<string, number> = {}, rates: Rates = {}): number {
  return a.positions.reduce((sum, p) => sum + p.qty * markFor(p, marks) * rateOf(p, rates), a.cash);
}

export function usedMargin(a: Account, marks: Record<string, number> = {}, rates: Rates = {}): number {
  return a.positions.reduce((sum, p) => sum + Math.abs(p.qty) * markFor(p, marks) * rateOf(p, rates), 0) / leverageOf(a);
}

export function freeMargin(a: Account, marks: Record<string, number> = {}, rates: Rates = {}): number {
  return equity(a, marks, rates) - usedMargin(a, marks, rates);
}

export function buyingPower(a: Account, marks: Record<string, number> = {}, rates: Rates = {}): number {
  return freeMargin(a, marks, rates) * leverageOf(a);
}

export function marginLevel(a: Account, marks: Record<string, number> = {}, rates: Rates = {}): number | null {
  const used = usedMargin(a, marks, rates);
  return used > 0 ? equity(a, marks, rates) / used : null;
}

export function maintenanceMargin(a: Account, marks: Record<string, number> = {}, rates: Rates = {}): number {
  return (usedMargin(a, marks, rates) * maintenanceOf(a)) / 100;
}

function hasMark(marks: Record<string, number>, symbol: string): boolean {
  const m = marks[symbol];
  return typeof m === "number" && Number.isFinite(m) && m > 0;
}

function markFor(p: Position, marks: Record<string, number>): number {
  return hasMark(marks, p.symbol) ? marks[p.symbol] : p.avg_price;
}

export interface Summary {
  cash: number;
  equity: number;
  buying_power: number;
  used_margin: number;
  free_margin: number;
  margin_level: number | null;
  realized: number;
  unrealized: number;
  return_pct: number;
  unmarked: string[];
}

export function summary(a: Account, marks: Record<string, number> = {}, rates: Rates = {}): Summary {
  const eq = equity(a, marks, rates);
  return {
    cash: a.cash,
    equity: eq,
    buying_power: buyingPower(a, marks, rates),
    used_margin: usedMargin(a, marks, rates),
    free_margin: freeMargin(a, marks, rates),
    margin_level: marginLevel(a, marks, rates),
    realized: a.realized,
    unrealized: a.positions.reduce((sum, p) => sum + unrealized(p, markFor(p, marks), rateOf(p, rates)), 0),
    return_pct: ((eq - a.starting_cash) / a.starting_cash) * 100,
    unmarked: a.positions.filter((p) => !hasMark(marks, p.symbol)).map((p) => p.symbol),
  };
}

function capped<T>(list: T[]): T[] {
  return list.length > LIMITS.maxHistory ? list.slice(list.length - LIMITS.maxHistory) : list;
}

const money2 = (v: number): string => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function applyFill(a: Account, symbol: string, side: Side, qty: number, price: number, time: number, orderId: number | null = null, ctx: Ctx = {}): Outcome {
  const qErr = qtyError(qty);
  if (qErr) return { ok: false, error: qErr };
  const pErr = priceError(price, "Fill price");
  if (pErr) return { ok: false, error: pErr };
  const acct = currencyOf(a);
  const foreign = ctx.currency && ctx.currency !== acct ? ctx.currency : undefined;
  const fx = foreign ? ctx.fx : 1;
  if (fx == null || !Number.isFinite(fx) || fx <= 0) return { ok: false, error: `No ${foreign} to ${acct} exchange rate is available, so the order was rejected` };
  const commission = commissionFor(a.costs, qty, price * fx);
  const delta = side === "buy" ? qty : -qty;
  const old = positionOf(a, symbol);
  const held = old?.qty ?? 0;
  const oldFx = old?.fx ?? 1;
  let nextId = a.next_id;
  const fill: Fill = { id: nextId++, order_id: orderId, symbol, side, qty, price, commission, time, ...(fx !== 1 && { fx }), ...(foreign && { currency: foreign }), ...(ctx.reason && { reason: ctx.reason }) };
  let pos: Position | null;
  let realized = 0;
  const closed: ClosedTrade[] = [];
  if (!old || held === 0 || Math.sign(held) === Math.sign(delta)) {
    const total = held + delta;
    const avg = old ? (Math.abs(held) * old.avg_price + qty * price) / Math.abs(total) : price;
    const blended = oldFx !== 1 || fx !== 1 ? ((old ? Math.abs(held) * old.avg_price * oldFx : 0) + qty * price * fx) / (Math.abs(total) * avg) : 1;
    const tag = old?.currency ?? foreign;
    pos = {
      symbol,
      qty: total,
      avg_price: avg,
      entry_costs: (old?.entry_costs ?? 0) + commission,
      opened: old?.opened ?? time,
      ...(blended !== 1 && { fx: blended }),
      ...(tag && { currency: tag }),
    };
  } else {
    const size = Math.abs(held);
    const closeQty = Math.min(qty, size);
    const openQty = qty - closeQty;
    const exitCost = (commission * closeQty) / qty;
    const entryCost = (old.entry_costs * closeQty) / size;
    const gross = closeQty * (price * fx - old.avg_price * oldFx) * Math.sign(held);
    realized = gross - entryCost - exitCost;
    const tradeCurrency = old.currency ?? foreign;
    closed.push({
      id: nextId++,
      symbol,
      direction: held > 0 ? "long" : "short",
      qty: closeQty,
      entry_price: old.avg_price,
      exit_price: price,
      pnl: realized,
      costs: entryCost + exitCost,
      opened: old.opened,
      closed: time,
      ...(tradeCurrency && { currency: tradeCurrency }),
      ...(ctx.reason && { reason: ctx.reason }),
    });
    const rest = size - closeQty;
    if (rest > 0) pos = { ...old, qty: Math.sign(held) * rest, entry_costs: Math.max(0, old.entry_costs - entryCost) };
    else if (openQty > 0) pos = { symbol, qty: Math.sign(delta) * openQty, avg_price: price, entry_costs: Math.max(0, commission - exitCost), opened: time, ...(fx !== 1 && { fx }), ...(foreign && { currency: foreign }) };
    else pos = null;
  }
  const positions = a.positions.filter((p) => p.symbol !== symbol);
  if (pos) {
    const at = a.positions.findIndex((p) => p.symbol === symbol);
    positions.splice(at < 0 ? positions.length : at, 0, pos);
  }
  const now = pos?.qty ?? 0;
  const ended = held !== 0 && Math.sign(now) !== Math.sign(held);
  const next: Account = {
    ...a,
    orders: ended ? a.orders.filter((o) => o.symbol !== symbol || o.oco == null) : a.orders,
    cash: a.cash - delta * price * fx - commission,
    realized: a.realized + realized,
    positions,
    fills: capped([...a.fills, fill]),
    trades: closed.length ? capped([...a.trades, ...closed]) : a.trades,
    next_id: nextId,
  };
  const opens = Math.abs(now) > Math.abs(held) || (now !== 0 && held !== 0 && Math.sign(now) !== Math.sign(held));
  if (opens) {
    const marks = ctx.marks ?? {};
    const rates = { ...ctx.rates, [symbol]: fx };
    if (freeMargin(next, marks, rates) < -EPS) {
      if (leverageOf(a) === 1) return { ok: false, error: "Insufficient buying power" };
      const need = usedMargin(next, marks, rates) - usedMargin(a, marks, rates);
      return { ok: false, error: `Insufficient margin: this order needs ${money2(need)} ${acct} of margin but only ${money2(Math.max(0, freeMargin(a, marks, rates)))} ${acct} is free` };
    }
  }
  return { ok: true, account: next, fill };
}

export function marginCall(a: Account, marks: Record<string, number>, rates: Rates, time: number): { account: Account; fills: Fill[] } {
  let account = a;
  const fills: Fill[] = [];
  while (account.positions.length && equity(account, marks, rates) < maintenanceMargin(account, marks, rates) - EPS) {
    const loss = (p: Position) => unrealized(p, markFor(p, marks), rateOf(p, rates));
    const worst = account.positions.reduce((w, p) => (loss(p) < loss(w) ? p : w));
    const rest = { ...account, orders: account.orders.filter((o) => o.symbol !== worst.symbol) };
    const r = applyFill(rest, worst.symbol, worst.qty > 0 ? "sell" : "buy", Math.abs(worst.qty), markFor(worst, marks), time, null, { currency: worst.currency, fx: rateOf(worst, rates), marks, rates, reason: MARGIN_CALL });
    if (!r.ok) break;
    account = r.account;
    fills.push(r.fill!);
  }
  return { account, fills };
}

export function marketFillPrice(side: Side, reference: number, costs: Costs): number {
  return slipped(side, reference, costs.slippage_bps);
}

/** Why a stop-loss / take-profit pair cannot bracket an entry on `side` near `reference`; null when it can. */
export function bracketError(side: Side, bracket: Bracket | null | undefined, reference: number | null = null): string | null {
  if (!bracket) return null;
  const { stop, target } = bracket;
  for (const [p, label] of [[stop, "Stop-loss"], [target, "Take-profit"]] as const) {
    if (p != null && priceError(p, label)) return priceError(p, label);
  }
  const long = side === "buy";
  const below = (a: number | null, b: number | null) => a == null || b == null || (long ? a < b : a > b);
  if (!below(stop, target)) return `Stop-loss must be ${long ? "below" : "above"} take-profit`;
  if (!below(stop, reference)) return `Stop-loss must be ${long ? "below" : "above"} the entry price`;
  if (!below(reference, target)) return `Take-profit must be ${long ? "above" : "below"} the entry price`;
  return null;
}

/** After `order` fills: cancels its one-cancels-other siblings and places its bracket's exit orders. */
function afterFill(a: Account, order: Pick<Order, "symbol" | "side" | "qty" | "oco" | "bracket">, time: number): Account {
  const next = order.oco != null ? { ...a, orders: a.orders.filter((o) => o.oco !== order.oco) } : a;
  const { stop = null, target = null } = order.bracket ?? {};
  if (stop == null && target == null) return next;
  const base = { symbol: order.symbol, side: order.side === "buy" ? ("sell" as const) : ("buy" as const), qty: order.qty, created: time, oco: next.next_id };
  let id = next.next_id;
  const exits: Order[] = [];
  if (stop != null) exits.push({ ...base, id: id++, kind: "stop", price: stop });
  if (target != null) exits.push({ ...base, id: id++, kind: "limit", price: target });
  return { ...next, orders: [...next.orders, ...exits], next_id: id };
}

export function marketOrder(a: Account, symbol: string, side: Side, qty: number, reference: number, time: number, bracket: Bracket | null = null, ctx: Ctx = {}): Outcome {
  const error = priceError(reference, "Reference price") ?? bracketError(side, bracket, reference);
  if (error) return { ok: false, error };
  if (bracket && a.orders.length + 2 > LIMITS.maxOrders) return { ok: false, error: `At most ${LIMITS.maxOrders} open orders are allowed` };
  const r = applyFill(a, symbol, side, qty, marketFillPrice(side, reference, a.costs), time, null, ctx);
  return r.ok && bracket ? { ...r, account: afterFill(r.account, { symbol, side, qty, bracket }, time) } : r;
}

export const KIND_LABEL: Record<OrderKind, string> = { market: "Market", limit: "Limit", stop: "Stop", stop_limit: "Stop-limit", trailing_stop: "Trailing stop" };

type Trail = Pick<Order, "side" | "trail_amount" | "trail_pct">;

export function trailFrom(o: Trail, extreme: number): number {
  const gap = o.trail_amount != null ? o.trail_amount : (extreme * (o.trail_pct ?? 0)) / 100;
  return o.side === "sell" ? extreme - gap : extreme + gap;
}

function trailOf(req: OrderRequest): { trail_amount: number } | { trail_pct: number } | string {
  const amount = req.trail_amount ?? null;
  const pct = req.trail_pct ?? null;
  if ((amount == null) === (pct == null)) return "Set a trail amount or a trail percent";
  if (amount != null) return priceError(amount, "Trail amount") ?? { trail_amount: amount };
  return Number.isFinite(pct) && pct! > 0 && pct! < 100 ? { trail_pct: pct! } : "Trail percent must be between 0 and 100";
}

export function placeOrder(a: Account, req: OrderRequest, time: number, estimate: number | null = null, ctx: Ctx = {}): Outcome {
  if (!req.symbol) return { ok: false, error: "No symbol" };
  if (req.side !== "buy" && req.side !== "sell") return { ok: false, error: "Unknown side" };
  if (!(req.kind in KIND_LABEL)) return { ok: false, error: "Unknown order type" };
  const qErr = qtyError(req.qty);
  if (qErr) return { ok: false, error: qErr };
  let price: number | null = null;
  let extra: Partial<Order> = {};
  if (req.kind === "trailing_stop") {
    const trail = trailOf(req);
    if (typeof trail === "string") return { ok: false, error: trail };
    if (estimate == null || priceError(estimate)) return { ok: false, error: "A trailing stop needs a current price to trail from" };
    extra = trail;
    price = trailFrom({ side: req.side, ...trail }, estimate);
    if (priceError(price)) return { ok: false, error: "The trail must be smaller than the current price" };
  } else if (req.kind !== "market") {
    price = req.price ?? null;
    const error = priceError(price, req.kind === "limit" ? "Limit price" : "Stop price") ?? (req.kind === "stop_limit" ? priceError(req.limit, "Limit price") : null);
    if (error) return { ok: false, error };
    if (req.kind === "stop_limit") extra = { limit: req.limit! };
  }
  const bracket = req.bracket && (req.bracket.stop != null || req.bracket.target != null) ? req.bracket : undefined;
  const bErr = bracketError(req.side, bracket, price ?? estimate);
  if (bErr) return { ok: false, error: bErr };
  if (a.orders.length + (bracket ? 3 : 1) > LIMITS.maxOrders) return { ok: false, error: `At most ${LIMITS.maxOrders} open orders are allowed` };
  const check = req.kind === "limit" ? price! : req.kind === "stop_limit" ? extra.limit! : req.kind !== "market" ? slipped(req.side, price!, a.costs.slippage_bps) : estimate != null ? marketFillPrice(req.side, estimate, a.costs) : null;
  if (check != null) {
    const trial = applyFill(a, req.symbol, req.side, req.qty, check, time, null, ctx);
    if (!trial.ok) return trial;
  }
  const order: Order = { id: a.next_id, symbol: req.symbol, side: req.side, qty: req.qty, kind: req.kind, price, created: time, ...extra, ...(bracket ? { bracket } : {}) };
  return { ok: true, account: { ...a, orders: [...a.orders, order], next_id: a.next_id + 1 }, order };
}

export function cancelOrder(a: Account, id: number): Account {
  return a.orders.some((o) => o.id === id) ? { ...a, orders: a.orders.filter((o) => o.id !== id) } : a;
}

export function triggerPrice(order: Order, bar: Bar, costs: Costs): number | null {
  if (order.kind === "market") return slipped(order.side, bar.o, costs.slippage_bps);
  const p = order.price!;
  if (order.kind === "stop_limit") {
    const buy = order.side === "buy";
    const limit = order.limit!;
    if (!order.triggered && !(buy ? bar.h >= p : bar.l <= p)) return null;
    const start = order.triggered ? bar.o : buy ? Math.max(bar.o, p) : Math.min(bar.o, p);
    if (buy ? bar.l <= limit : bar.h >= limit) return buy ? Math.min(start, limit) : Math.max(start, limit);
    return null;
  }
  if (order.kind === "limit") {
    if (order.side === "buy") return bar.l <= p ? Math.min(bar.o, p) : null;
    return bar.h >= p ? Math.max(bar.o, p) : null;
  }
  if (order.side === "buy") return bar.h >= p ? slipped("buy", Math.max(bar.o, p), costs.slippage_bps) : null;
  return bar.l <= p ? slipped("sell", Math.min(bar.o, p), costs.slippage_bps) : null;
}

export function processBar(a: Account, symbol: string, bar: Bar, instr: Pick<Ctx, "currency" | "fx"> = {}): { account: Account; events: BarEvent[] } {
  let account = a;
  const events: BarEvent[] = [];
  const ctx: Ctx = { ...instr, marks: { [symbol]: bar.c }, rates: instr.fx != null ? { [symbol]: instr.fx } : {} };
  for (const order of a.orders) {
    if (order.symbol !== symbol || !(bar.t > order.created) || !account.orders.some((o) => o.id === order.id)) continue;
    const price = triggerPrice(order, bar, account.costs);
    if (price == null) continue;
    const rest = cancelOrder(account, order.id);
    const held = positionOf(account, symbol)?.qty ?? 0;
    const qty = order.oco == null ? order.qty : Math.min(order.qty, order.side === "sell" ? held : -held);
    if (qty <= 0) {
      account = rest;
      continue;
    }
    const result = applyFill(rest, symbol, order.side, qty, price, bar.t, order.id, ctx);
    if (result.ok) {
      account = afterFill(result.account, order, bar.t);
      events.push({ kind: "fill", order, fill: result.fill! });
    } else {
      account = rest;
      events.push({ kind: "rejected", order, error: result.error });
    }
  }
  const orders = account.orders.map((o) => (o.symbol === symbol && bar.t > o.created ? advanceOrder(o, bar) : o));
  if (orders.some((o, i) => o !== account.orders[i])) account = { ...account, orders };
  if (account.positions.length) {
    const call = marginCall(account, ctx.marks!, ctx.rates!, bar.t);
    if (call.fills.length) {
      account = call.account;
      events.push({ kind: "margin_call", fills: call.fills });
    }
  }
  return { account, events };
}

export function advanceOrder(o: Order, bar: Bar): Order {
  if (o.kind === "stop_limit" && !o.triggered && (o.side === "buy" ? bar.h >= o.price! : bar.l <= o.price!)) return { ...o, triggered: true };
  if (o.kind === "trailing_stop") {
    const next = o.side === "sell" ? Math.max(o.price!, trailFrom(o, bar.h)) : Math.min(o.price!, trailFrom(o, bar.l));
    if (next !== o.price) return { ...o, price: next };
  }
  return o;
}

export function processPrice(a: Account, symbol: string, price: number, time: number, instr: Pick<Ctx, "currency" | "fx"> = {}): { account: Account; events: BarEvent[] } {
  if (!(price > 0) || !Number.isFinite(price)) return { account: a, events: [] };
  return processBar(a, symbol, { t: time, o: price, h: price, l: price, c: price }, instr);
}

export function liveBlock(session: Session | null, state: FreshnessState | null, price: number | null): string | null {
  if (price == null || !Number.isFinite(price) || price <= 0 || session == null || state == null) return "No live quote yet";
  if (session === "closed" || state === "closed") return "Market is closed";
  if (session !== "regular") return "Market orders fill only during the regular session";
  if (state === "stale") return "Quote is stale";
  if (state === "unknown") return "Quote time is unknown";
  return null;
}

export interface Book {
  start: number;
  states: Account[];
}

export function openBook(account: Account, cursor: number): Book {
  return { start: cursor, states: [account] };
}

export function bookCursor(book: Book): number {
  return book.start + book.states.length - 1;
}

export function bookAccount(book: Book): Account {
  return book.states[book.states.length - 1];
}

export function updateBook(book: Book, account: Account): Book {
  return { ...book, states: [...book.states.slice(0, -1), account] };
}

export function seekBook(book: Book, bars: readonly Bar[], cursor: number, symbol: string, instr: Pick<Ctx, "currency" | "fx"> = {}): { book: Book; events: BarEvent[] } {
  const target = Math.max(book.start, Math.min(cursor, bars.length - 1));
  const k = target - book.start;
  if (k < book.states.length) return { book: k === book.states.length - 1 ? book : { ...book, states: book.states.slice(0, k + 1) }, events: [] };
  const states = [...book.states];
  const events: BarEvent[] = [];
  for (let i = bookCursor(book) + 1; i <= target; i++) {
    const r = processBar(states[states.length - 1], symbol, bars[i], instr);
    states.push(r.account);
    events.push(...r.events);
  }
  return { book: { ...book, states }, events };
}

export interface OrderLine {
  id: string;
  price: number;
  side: Side;
  label: string;
}

export function orderLines(a: Account | null, symbol: string): OrderLine[] {
  const lines: OrderLine[] = [];
  for (const o of a?.orders ?? []) {
    if (o.symbol !== symbol) continue;
    const exit: Side = o.side === "buy" ? "sell" : "buy";
    if (o.price != null) lines.push({ id: `price:${o.id}`, price: o.price, side: o.side, label: `${o.side === "buy" ? "Buy" : "Sell"} ${KIND_LABEL[o.kind].toLowerCase()} ${o.qty}` });
    if (o.kind === "stop_limit" && o.limit != null) lines.push({ id: `limit:${o.id}`, price: o.limit, side: o.side, label: `${o.side === "buy" ? "Buy" : "Sell"} limit ${o.qty}` });
    if (o.bracket?.stop != null) lines.push({ id: `stop:${o.id}`, price: o.bracket.stop, side: exit, label: `Stop-loss ${o.qty}` });
    if (o.bracket?.target != null) lines.push({ id: `target:${o.id}`, price: o.bracket.target, side: exit, label: `Take-profit ${o.qty}` });
  }
  return lines;
}

export function moveOrder(a: Account, lineId: string, to: number): Outcome {
  const [field, raw] = lineId.split(":");
  const order = a.orders.find((o) => o.id === Number(raw));
  if (!order) return { ok: false, error: "That order is no longer open" };
  const price = to >= 1 ? Math.round(to * 100) / 100 : Math.round(to * 10000) / 10000;
  const error = priceError(price, "Price");
  if (error) return { ok: false, error };
  let next: Order;
  if (field === "price" && order.price != null) next = { ...order, price };
  else if (field === "limit" && order.limit != null) next = { ...order, limit: price };
  else if ((field === "stop" || field === "target") && order.bracket) next = { ...order, bracket: { ...order.bracket, [field]: price } };
  else return { ok: false, error: "That order has no such price" };
  const bErr = bracketError(next.side, next.bracket, next.price);
  if (bErr) return { ok: false, error: bErr };
  return { ok: true, account: { ...a, orders: a.orders.map((o) => (o === order ? next : o)) }, order: next };
}
