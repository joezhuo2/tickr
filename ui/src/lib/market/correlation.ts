import type { Candle } from "../types";

export const CORR_WINDOWS = [60, 120, 250] as const;
export const CORR_MAX = 20;
export const CORR_MIN_RETURNS = 20;

export type Closes = Map<string, number>;

export function dailyCloses(candles: Candle[]): Closes {
  const out: Closes = new Map();
  for (const c of candles) {
    if (Number.isFinite(c.t) && Number.isFinite(c.c) && c.c > 0) out.set(new Date(c.t * 1000).toISOString().slice(0, 10), c.c);
  }
  return out;
}

export function pearson(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 2) return null;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    cov += da * db;
    va += da * da;
    vb += db * db;
  }
  if (!(va > 0) || !(vb > 0)) return null;
  return Math.max(-1, Math.min(1, cov / Math.sqrt(va * vb)));
}

export function correlate(x: Closes, y: Closes, window: number): number | null {
  const days = [...x.keys()].filter((d) => y.has(d)).sort();
  const take = days.slice(-(window + 1));
  if (take.length - 1 < CORR_MIN_RETURNS) return null;
  const rx: number[] = [];
  const ry: number[] = [];
  for (let i = 1; i < take.length; i++) {
    rx.push(x.get(take[i])! / x.get(take[i - 1])! - 1);
    ry.push(y.get(take[i])! / y.get(take[i - 1])! - 1);
  }
  return pearson(rx, ry);
}

export function corrMatrix(series: (Closes | null)[], window: number): (number | null)[][] {
  const out = series.map(() => series.map((): number | null => null));
  for (let i = 0; i < series.length; i++) {
    const a = series[i];
    if (!a) continue;
    for (let j = i; j < series.length; j++) {
      const b = series[j];
      if (!b) continue;
      const r = i === j ? (a.size > CORR_MIN_RETURNS ? 1 : null) : correlate(a, b, window);
      out[i][j] = r;
      out[j][i] = r;
    }
  }
  return out;
}
