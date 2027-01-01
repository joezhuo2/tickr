import type { Earnings } from "../types";

export interface Fundamental { t: number; eps: number | null; revenue: number | null }
export interface Point { t: number; value: number | null }
export type Series = (number | null)[];

const DAY = 86_400;

export function fundamentalPoints(e: Earnings | null | undefined): Fundamental[] {
  if (!e) return [];
  // shortcut: older quarters only carry the fiscal period end, not the report date
  const older = e.older.map((o) => ({ t: Date.parse(`${o.date}T00:00:00Z`) / 1000, eps: o.eps_actual, revenue: o.revenue }));
  const recent = e.history.map((r) => ({ t: r.reported, eps: r.eps_actual, revenue: r.revenue }));
  return [...older, ...recent].filter((p) => Number.isFinite(p.t)).sort((a, b) => a.t - b.t);
}

export function stepSeries(times: readonly number[], points: readonly Point[]): Series {
  const known = points.filter((p) => p.value != null && Number.isFinite(p.value));
  const out: Series = [];
  let k = -1;
  for (const t of times) {
    while (k + 1 < known.length && known[k + 1].t <= t) k++;
    out.push(k >= 0 ? known[k].value : null);
  }
  return out;
}

export function ttmEps(points: readonly Fundamental[]): Point[] {
  const out: Point[] = [];
  for (let k = 3; k < points.length; k++) {
    const four = points.slice(k - 3, k + 1);
    if (four.some((p) => p.eps == null) || points[k].t - points[k - 3].t > 320 * DAY) continue;
    out.push({ t: points[k].t, value: four.reduce((sum, p) => sum + p.eps!, 0) });
  }
  return out;
}

export function fundamentalSeries(candles: readonly { t: number; c: number }[], points: readonly Fundamental[]) {
  const times = candles.map((c) => c.t);
  const ttm = stepSeries(times, ttmEps(points));
  return {
    revenue: stepSeries(times, points.map((p) => ({ t: p.t, value: p.revenue }))),
    eps: stepSeries(times, points.map((p) => ({ t: p.t, value: p.eps }))),
    pe: candles.map((c, i) => (ttm[i] != null && ttm[i]! > 0 ? c.c / ttm[i]! : null)),
  };
}
