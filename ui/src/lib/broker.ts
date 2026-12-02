import { KIND_LABEL, type OrderKind, type OrderRequest, type Side } from "./paper";

export type Tif = "day" | "gtc";

export interface BrokerRequest {
  symbol: string;
  side: Side;
  qty: number;
  kind: OrderKind;
  tif: Tif;
  price: number | null;
  limit: number | null;
  trail_amount: number | null;
  trail_pct: number | null;
}

export interface BrokerOrder {
  id: string;
  symbol: string;
  side: string;
  kind: string;
  qty: number;
  filled_qty: number;
  tif: string;
  limit_price: number | null;
  stop_price: number | null;
  trail_price: number | null;
  trail_percent: number | null;
  status: string;
  created: number;
}

export interface BrokerPosition {
  symbol: string;
  qty: number;
  avg_price: number;
  current_price: number | null;
  market_value: number | null;
  unrealized: number | null;
}

export interface BrokerAccount {
  equity: number;
  cash: number;
  buying_power: number;
  last_equity: number | null;
  currency: string;
  status: string;
  trading_blocked: boolean;
}

export interface BrokerState {
  account: BrokerAccount;
  positions: BrokerPosition[];
  orders: BrokerOrder[];
}

export function brokerAvailable(hasKeys: boolean, replay: boolean, practice: boolean): boolean {
  return hasKeys && !replay && !practice;
}

export function toBrokerRequest(req: OrderRequest, tif: Tif): BrokerRequest | string {
  if (req.bracket && (req.bracket.stop != null || req.bracket.target != null)) return "Stop-loss and take-profit are simulated only; clear them to send to Alpaca";
  return {
    symbol: req.symbol,
    side: req.side,
    qty: req.qty,
    kind: req.kind,
    tif,
    price: req.price ?? null,
    limit: req.limit ?? null,
    trail_amount: req.trail_amount ?? null,
    trail_pct: req.trail_pct ?? null,
  };
}

export interface OrderRow {
  id: string;
  symbol: string;
  side: Side;
  qty: number;
  type: string;
  price: number | null;
  status: string;
}

export function orderRow(o: BrokerOrder, money: (v: number) => string): OrderRow {
  const kind = o.kind in KIND_LABEL ? KIND_LABEL[o.kind as OrderKind] : o.kind;
  const parts = [kind];
  if (o.kind === "stop_limit" && o.limit_price != null) parts.push(`limit ${money(o.limit_price)}`);
  if (o.kind === "trailing_stop") parts.push(`trail ${o.trail_percent != null ? `${o.trail_percent}%` : money(o.trail_price ?? 0)}`);
  parts.push(o.tif.toUpperCase());
  if (o.filled_qty > 0) parts.push(`${o.filled_qty} of ${o.qty} filled`);
  const price = o.kind === "limit" ? o.limit_price : o.stop_price ?? o.limit_price;
  return { id: o.id, symbol: o.symbol, side: o.side === "sell" ? "sell" : "buy", qty: o.qty, type: parts.join(" · "), price, status: o.status.replace(/_/g, " ") };
}

export interface PositionRow {
  symbol: string;
  direction: "long" | "short";
  qty: number;
  avg_price: number;
  mark: number | null;
  unrealized: number | null;
}

export function positionRow(p: BrokerPosition): PositionRow {
  const unrealized = p.unrealized ?? (p.current_price != null ? p.qty * (p.current_price - p.avg_price) : null);
  return { symbol: p.symbol, direction: p.qty < 0 ? "short" : "long", qty: Math.abs(p.qty), avg_price: p.avg_price, mark: p.current_price, unrealized };
}

export function dayChange(a: BrokerAccount): number | null {
  return a.last_equity != null && a.last_equity > 0 ? a.equity - a.last_equity : null;
}
