import { isCrypto } from "../links";
import { isTradeInterval, type Candle } from "../types";

export interface Trade {
  t: number;
  p: number;
  s: number;
  i: number;
  buy?: boolean;
}

export type TickCandle = Candle & { d: number };
export type BarSize = { seconds: number } | { ticks: number };
export type Venue = "coinbase" | "alpaca";

export const MAX_TRADES = 50_000;
export const COINBASE_PAGE = 1000;
const ALPACA_SYMBOL = /^[A-Z]{1,5}$/;

export function barSize(interval: string): BarSize | null {
  if (!isTradeInterval(interval)) return null;
  const n = parseInt(interval, 10);
  return interval.endsWith("s") ? { seconds: n } : { ticks: n };
}

export function tradeVenue(symbol: string): Venue | null {
  const s = symbol.trim().toUpperCase();
  return isCrypto(s) ? "coinbase" : ALPACA_SYMBOL.test(s) ? "alpaca" : null;
}

export function tradeReason(symbol: string, hasKeys: boolean): string | null {
  const venue = tradeVenue(symbol);
  if (!venue) return "No tick data for this symbol";
  return venue === "alpaca" && !hasKeys ? "Needs Alpaca keys (Settings)" : null;
}

const key = (x: Trade) => `${x.t}|${x.i}|${x.p}|${x.s}`;

export function mergeTrades(old: readonly Trade[], add: readonly Trade[], cap = MAX_TRADES): Trade[] {
  if (!add.length) return old.slice();
  const from = add.reduce((m, x) => Math.min(m, x.t), Infinity);
  let k = old.length;
  while (k > 0 && old[k - 1].t >= from) k--;
  const seen = new Set<string>();
  const tail: Trade[] = [];
  for (const x of [...old.slice(k), ...add]) {
    const id = key(x);
    if (seen.has(id)) continue;
    seen.add(id);
    tail.push(x);
  }
  tail.sort((a, b) => a.t - b.t || a.i - b.i);
  const all = old.slice(0, k).concat(tail);
  const extra = all.length - cap;
  return extra > 0 ? all.slice(Math.ceil(extra / 1000) * 1000) : all;
}

export function barsFromTrades(trades: readonly Trade[], size: BarSize): TickCandle[] {
  const out: TickCandle[] = [];
  let side = 0;
  let prev = NaN;
  trades.forEach((x, n) => {
    if (x.buy !== undefined) side = x.buy ? 1 : -1;
    else if (x.p > prev) side = 1;
    else if (x.p < prev) side = -1;
    prev = x.p;
    const sec = Math.floor(x.t / 1000);
    const t = "seconds" in size ? Math.floor(sec / size.seconds) * size.seconds : sec;
    const bar = out[out.length - 1];
    const same = bar && ("seconds" in size ? t <= bar.t : n % size.ticks !== 0);
    if (same) {
      bar.h = Math.max(bar.h, x.p);
      bar.l = Math.min(bar.l, x.p);
      bar.c = x.p;
      bar.v += x.s;
      bar.d += side * x.s;
    } else out.push({ t, o: x.p, h: x.p, l: x.p, c: x.p, v: x.s, d: side * x.s });
  });
  return out;
}

export function tickDelta(candles: readonly Candle[]): number[] | null {
  if (!candles.length || !candles.every((c) => typeof (c as Partial<TickCandle>).d === "number")) return null;
  return candles.map((c) => (c as TickCandle).d);
}

interface CoinbaseTrade {
  time?: unknown;
  trade_id?: unknown;
  price?: unknown;
  size?: unknown;
  side?: unknown;
}

export function coinbaseTrades(rows: unknown): Trade[] {
  if (!Array.isArray(rows)) throw new Error("Coinbase sent no trades");
  const out: Trade[] = [];
  for (const r of rows as CoinbaseTrade[]) {
    const t = Date.parse(String(r?.time));
    const p = Number(r?.price);
    const s = Number(r?.size);
    if (Number.isFinite(t) && p > 0 && Number.isFinite(p) && s >= 0 && Number.isInteger(r.trade_id)) out.push({ t, p, s, i: r.trade_id as number, buy: r.side === "sell" });
  }
  return out;
}

export function nextCursor(page: readonly Trade[]): number | null {
  return page.length ? page.reduce((m, x) => Math.min(m, x.i), Infinity) : null;
}

export async function coinbasePages(product: string, known: number | null, get: (url: string) => Promise<unknown>, onPage?: (count: number) => void, pages = 25, before: number | null = null): Promise<{ trades: Trade[]; joined: boolean }> {
  const trades: Trade[] = [];
  let cursor: number | null = before;
  for (let page = 0; page < pages; page++) {
    let rows: Trade[];
    try {
      rows = coinbaseTrades(await get(`https://api.exchange.coinbase.com/products/${encodeURIComponent(product)}/trades?limit=${COINBASE_PAGE}${cursor != null ? `&after=${cursor}` : ""}`));
    } catch (e) {
      if (!trades.length) throw e;
      break;
    }
    trades.push(...rows);
    onPage?.(trades.length);
    cursor = nextCursor(rows);
    if (cursor == null || (known != null && cursor <= known + 1)) return { trades, joined: true };
    if (rows.length < COINBASE_PAGE) break;
  }
  return { trades, joined: known == null };
}

export function coinbaseQuote(v: unknown): { bid: number; ask: number } | null {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const bid = Number(o.bid);
  const ask = Number(o.ask);
  return Number.isFinite(bid) && Number.isFinite(ask) ? { bid, ask } : null;
}

export function saneBidAsk(q: { bid?: number | null; ask?: number | null } | null | undefined, last: number | null | undefined, band = 0.03): { bid: number; ask: number } | null {
  const bid = q?.bid;
  const ask = q?.ask;
  if (bid == null || ask == null || !(bid > 0) || !(ask >= bid) || !Number.isFinite(ask) || !last || !(last > 0)) return null;
  return Math.abs((bid + ask) / 2 - last) / last <= band ? { bid, ask } : null;
}
