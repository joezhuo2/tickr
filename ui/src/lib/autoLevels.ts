import { pivots, type Point } from "./chartPatterns";
import type { Candle } from "./types";

export const SWING_SPAN = 3;

export interface SwingLevel { price: number; touches: number; last: number; resistance: boolean }
export interface Trendline { a: Point; b: Point; high: boolean }
export interface Divergence { a: number; b: number; bullish: boolean }

function tolerance(candles: readonly Candle[], k: number): number {
  const recent = candles.slice(-50);
  return recent.length ? (recent.reduce((s, c) => s + c.h - c.l, 0) / recent.length) * k : 0;
}

export function swingLevels(candles: readonly Candle[], max = 4, span = SWING_SPAN): SwingLevel[] {
  const tol = tolerance(candles, 0.5);
  if (!(tol > 0)) return [];
  const groups: { sum: number; n: number; last: number }[] = [];
  for (const p of [...pivots(candles, span)].sort((a, b) => a.price - b.price)) {
    const g = groups[groups.length - 1];
    if (g && p.price - g.sum / g.n <= tol) {
      g.sum += p.price;
      g.n++;
      g.last = Math.max(g.last, p.i);
    } else groups.push({ sum: p.price, n: 1, last: p.i });
  }
  const close = candles[candles.length - 1].c;
  return groups
    .filter((g) => g.n >= 2)
    .sort((a, b) => b.n - a.n || b.last - a.last)
    .slice(0, max)
    .map((g) => ({ price: g.sum / g.n, touches: g.n, last: g.last, resistance: g.sum / g.n > close }))
    .sort((a, b) => b.price - a.price);
}

export function autoTrendlines(candles: readonly Candle[], span = SWING_SPAN): Trendline[] {
  const tol = tolerance(candles, 0.25);
  if (!(tol > 0)) return [];
  const ps = pivots(candles, span);
  const out: Trendline[] = [];
  for (const high of [false, true]) {
    const side = ps.filter((p) => p.high === high);
    search: for (let k = side.length - 1; k > 0; k--) {
      for (let j = k - 1; j >= Math.max(0, k - 4); j--) {
        const [a, b] = [side[j], side[k]];
        if (high ? b.price >= a.price : b.price <= a.price) continue;
        const line = (i: number) => a.price + ((b.price - a.price) * (i - a.i)) / (b.i - a.i);
        let ok = true;
        for (let i = a.i + 1; i < candles.length && ok; i++) {
          const c = candles[i];
          const v = i < b.i ? (high ? c.h : c.l) : c.c;
          ok = high ? v <= line(i) + tol : v >= line(i) - tol;
        }
        if (ok) {
          out.push({ a, b, high });
          break search;
        }
      }
    }
  }
  return out;
}

export function divergences(candles: readonly Candle[], values: readonly (number | null)[], max = 8, maxGap = 60, span = SWING_SPAN): Divergence[] {
  const ps = pivots(candles, span);
  const out: Divergence[] = [];
  for (const high of [true, false]) {
    const side = ps.filter((p) => p.high === high);
    for (let k = 1; k < side.length; k++) {
      const [a, b] = [side[k - 1], side[k]];
      const [va, vb] = [values[a.i], values[b.i]];
      if (b.i - a.i > maxGap || va == null || vb == null) continue;
      if (high ? b.price > a.price && vb < va : b.price < a.price && vb > va) out.push({ a: a.i, b: b.i, bullish: !high });
    }
  }
  return out.sort((x, y) => x.b - y.b).slice(-max);
}
