import { pivots, type Point } from "./chartPatterns";
import type { SrSort } from "./studySettings";
import type { Candle } from "../types";

export const SWING_SPAN = 3;
export const SR_HISTORY_SECS = 30 * 86_400;

export interface SwingLevel { price: number; lo: number; hi: number; touches: number; last: number; resistance: boolean }
export interface Trendline { a: Point; b: Point; high: boolean }
export interface Divergence { a: number; b: number; bullish: boolean }

function tolerance(candles: readonly Candle[], k: number): number {
  const recent = candles.slice(-50);
  return recent.length ? (recent.reduce((s, c) => s + c.h - c.l, 0) / recent.length) * k : 0;
}

export function swingLevels(candles: readonly Candle[], max = 4, span = SWING_SPAN, merge = 0, history: readonly Candle[] = [], days = 0, sort: SrSort = "touches", minTouches = 2): SwingLevel[] {
  const tol = tolerance(candles, 0.5);
  if (!(tol > 0)) return [];
  const older = history.filter((c) => c.t < candles[0].t);
  const groups: { sum: number; n: number; last: number }[] = [];
  for (const p of [...pivots(older, span), ...pivots(candles, span)].sort((a, b) => a.price - b.price)) {
    const g = groups[groups.length - 1];
    if (g && p.price - g.sum / g.n <= tol) {
      g.sum += p.price;
      g.n++;
      g.last = Math.max(g.last, p.t);
    } else groups.push({ sum: p.price, n: 1, last: p.t });
  }
  const bands: { lo: number; hi: number; sum: number; n: number; last: number }[] = [];
  for (const g of groups) {
    const price = g.sum / g.n;
    const b = bands[bands.length - 1];
    if (b && merge > 0 && price - b.lo <= merge) {
      b.hi = price;
      b.sum += g.sum;
      b.n += g.n;
      b.last = Math.max(b.last, g.last);
    } else bands.push({ lo: price, hi: price, sum: g.sum, n: g.n, last: g.last });
  }
  const { c: close, t: now } = candles[candles.length - 1];
  const levels = bands
    .filter((b) => b.n >= Math.max(2, minTouches) && (days <= 0 || now - b.last <= days * 86_400))
    .map((b): SwingLevel => ({ price: b.sum / b.n, lo: b.lo, hi: b.hi, touches: b.n, last: b.last, resistance: b.sum / b.n > close }));
  const gap = (l: SwingLevel) => Math.max(l.lo - close, close - l.hi, 0);
  const rank = (l: SwingLevel) => levels.filter((x) => x.resistance === l.resistance && gap(x) < gap(l)).length;
  const order: Record<SrSort, (a: SwingLevel, b: SwingLevel) => number> = {
    touches: (a, b) => b.touches - a.touches || b.last - a.last,
    recent: (a, b) => b.last - a.last || b.touches - a.touches,
    closest: (a, b) => gap(a) - gap(b) || b.touches - a.touches,
    sides: (a, b) => rank(a) - rank(b) || gap(a) - gap(b),
  };
  return [...levels].sort(order[sort]).slice(0, max > 0 ? max : undefined).sort((a, b) => b.price - a.price);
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
