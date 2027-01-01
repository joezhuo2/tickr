import { tradeVenue, type Trade } from "./ticks";
import { intervalSpec, isTradeInterval, type Candle } from "../types";

export interface FootBar {
  low: number;
  sell: number[];
  buy: number[];
  poc: number;
  max: number;
}

export function footprintReason(symbol: string): string | null {
  return tradeVenue(symbol) === "coinbase" ? null : "Needs trades marked as buys or sells, which only Coinbase crypto pairs have";
}

export function firstTradeAt(trades: readonly Trade[], ms: number): number {
  let lo = 0;
  let hi = trades.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (trades[mid].t < ms) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function footSeconds(interval: string): number | null {
  if (isTradeInterval(interval) && !interval.endsWith("s")) return null;
  return intervalSpec(interval)?.seconds ?? null;
}

export function coveredFrom(candles: readonly Candle[], trades: readonly Trade[]): number {
  if (!trades.length) return candles.length;
  const from = trades[0].t / 1000;
  let i = candles.length;
  while (i > 0 && candles[i - 1].t >= from) i--;
  return i;
}

export function footBar(trades: readonly Trade[], a: number, b: number, tick: number): FootBar | null {
  if (a >= b || !(tick > 0)) return null;
  const row = (p: number) => Math.floor(p / tick + 1e-9);
  let low = Infinity;
  let high = -Infinity;
  for (let k = a; k < b; k++) {
    low = Math.min(low, trades[k].p);
    high = Math.max(high, trades[k].p);
  }
  low = row(low);
  const n = row(high) - low + 1;
  const sell = new Array<number>(n).fill(0);
  const buy = new Array<number>(n).fill(0);
  for (let k = a; k < b; k++) (trades[k].buy ? buy : sell)[row(trades[k].p) - low] += trades[k].s;
  let poc = 0;
  let max = 0;
  for (let r = 0; r < n; r++) {
    if (sell[r] + buy[r] > sell[poc] + buy[poc]) poc = r;
    max = Math.max(max, sell[r], buy[r]);
  }
  return { low, sell, buy, poc, max };
}

export type FootCache = Map<number, { key: string; bar: FootBar | null }>;

export function footprint(trades: readonly Trade[], from: number, to: number, tick: number, cache: FootCache): FootBar | null {
  const a = firstTradeAt(trades, from * 1000);
  const b = firstTradeAt(trades, to * 1000);
  const key = `${tick}|${b - a}|${trades[a]?.i}|${trades[b - 1]?.i}`;
  const hit = cache.get(from);
  if (hit?.key === key) return hit.bar;
  const bar = footBar(trades, a, b, tick);
  cache.set(from, { key, bar });
  return bar;
}

export function compactSize(v: number): string {
  if (v >= 999_500) return `${(v / 1e6).toFixed(v < 9.995e6 ? 2 : 1)}M`;
  if (v >= 999.5) return `${(v / 1000).toFixed(v < 99_950 ? 1 : 0)}K`;
  return v >= 99.95 ? v.toFixed(0) : v >= 9.995 ? v.toFixed(1) : v >= 0.9995 ? v.toFixed(2) : v >= 0.0005 ? v.toFixed(3) : v > 0 ? "<.001" : "0";
}
