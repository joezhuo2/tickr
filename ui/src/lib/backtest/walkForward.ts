import { summarize, type CurvePoint, type Report, type Trade } from "./backtest";
import type { Candle } from "../types";

export type Overrides = Record<string, number>;
export type Runner = (candles: readonly Candle[], overrides?: Overrides) => Report;

export const DEFAULT_SPLIT = 70;
export const DEFAULT_FOLDS = 5;
export const WARMUP = 300;
const YEAR_SECONDS = 365.25 * 86_400;

export function splitCandles<T>(candles: readonly T[], pct = DEFAULT_SPLIT): { at: number; is: T[]; oos: T[] } {
  const n = candles.length;
  const at = n < 2 ? n : Math.min(n - 1, Math.max(1, Math.round((n * pct) / 100)));
  return { at, is: candles.slice(0, at), oos: candles.slice(at) };
}

export function fromBar(r: Report, candles: readonly Candle[], start: number): Report {
  if (start <= 0) return r;
  const t0 = candles[start].t;
  const i = r.curve.findIndex((p) => p.t >= t0);
  const base = i > 0 ? r.curve[i - 1].equity : 1;
  let peak = 1;
  const curve = (i < 0 ? [] : r.curve.slice(i)).map((p) => {
    const equity = p.equity / base;
    peak = Math.max(peak, equity);
    return { t: p.t, equity, drawdown: 1 - equity / peak };
  });
  return summarize(r.side, r.trades.filter((t) => t.entry_time >= t0), curve, candles.slice(start), (1 + r.total_return / 100) / base);
}

export function runOos(run: Runner, candles: readonly Candle[], start: number, end: number, overrides?: Overrides, warm = WARMUP): Report {
  const from = Math.max(0, start - warm);
  const bars = candles.slice(from, end);
  return fromBar(run(bars, overrides), bars, start - from);
}

export function annualized(r: Report): number | null {
  const c = r.curve;
  const span = c.length > 1 ? c[c.length - 1].t - c[0].t : 0;
  const g = 1 + r.total_return / 100;
  return span > 0 && g > 0 ? (g ** (YEAR_SECONDS / span) - 1) * 100 : null;
}

export function ratio(oos: number | null, is: number | null): number | null {
  return oos != null && is != null && Number.isFinite(oos) && Number.isFinite(is) && is > 0 ? oos / is : null;
}

export interface Split {
  at: number;
  is: Report;
  oos: Report;
  annual: { is: number | null; oos: number | null };
  efficiency: { annual: number | null; sharpe: number | null };
}

export function inOutSample(candles: readonly Candle[], run: Runner, pct = DEFAULT_SPLIT, overrides?: Overrides): Split | null {
  const { at, is } = splitCandles(candles, pct);
  if (at < 2 || candles.length - at < 2) return null;
  const a = run(is, overrides);
  const b = runOos(run, candles, at, candles.length, overrides);
  const annual = { is: annualized(a), oos: annualized(b) };
  return { at, is: a, oos: b, annual, efficiency: { annual: ratio(annual.oos, annual.is), sharpe: ratio(b.sharpe, a.sharpe) } };
}

export interface Window {
  is: [number, number];
  oos: [number, number];
}

export function windows(len: number, folds: number, pct = DEFAULT_SPLIT, anchored = false): Window[] {
  const step = Math.floor((len * (1 - pct / 100)) / folds);
  const isLen = len - step * folds;
  if (folds < 1 || step < 2 || isLen < 2) return [];
  return Array.from({ length: folds }, (_, k) => {
    const s = isLen + k * step;
    return { is: [anchored ? 0 : k * step, s], oos: [s, k === folds - 1 ? len : s + step] };
  });
}

export interface Sweep {
  ids: readonly string[];
  points: readonly number[][];
}

export interface Fold extends Window {
  values: number[] | null;
  is_report: Report;
  oos_report: Report;
}

export interface WalkResult {
  folds: Fold[];
  curve: CurvePoint[];
  oos: Report;
  efficiency: number | null;
  skipped: number;
}

export function walkRuns(folds: number, sweep: Sweep): number {
  return folds * ((sweep.ids.length ? sweep.points.length : 1) + 1);
}

const pause = () => new Promise((r) => setTimeout(r));

function best(rows: { values: number[]; r: Report }[]): { values: number[]; r: Report } | null {
  const scored = rows.some((x) => x.r.sharpe != null) ? rows.filter((x) => x.r.sharpe != null) : rows;
  const score = (x: { r: Report }) => x.r.sharpe ?? x.r.total_return;
  return scored.reduce<(typeof scored)[number] | null>((a, x) => (a == null || score(x) > score(a) ? x : a), null);
}

export async function walkForward(candles: readonly Candle[], run: Runner, wins: readonly Window[], sweep: Sweep, progress?: (done: number) => void): Promise<WalkResult | null> {
  const folds: Fold[] = [];
  let done = 0;
  let skipped = 0;
  const tick = async () => {
    progress?.(++done);
    if (done % 10 === 0) await pause();
  };
  const overrides = (values: number[]) => Object.fromEntries(sweep.ids.map((id, k) => [id, values[k]]));
  for (const w of wins) {
    const bars = candles.slice(w.is[0], w.is[1]);
    let pick: { values: number[] | null; r: Report } | null;
    if (sweep.ids.length) {
      const rows: { values: number[]; r: Report }[] = [];
      for (const values of sweep.points) {
        try {
          rows.push({ values, r: run(bars, overrides(values)) });
        } catch {
          skipped++;
        }
        await tick();
      }
      pick = best(rows);
    } else {
      pick = { values: null, r: run(bars) };
      await tick();
    }
    if (!pick) continue;
    const oos = runOos(run, candles, w.oos[0], w.oos[1], pick.values ? overrides(pick.values) : undefined);
    await tick();
    folds.push({ ...w, values: pick.values, is_report: pick.r, oos_report: oos });
  }
  if (!folds.length) return null;
  let m = 1;
  let peak = 1;
  const curve: CurvePoint[] = [];
  const trades: Trade[] = [];
  for (const f of folds) {
    for (const p of f.oos_report.curve) {
      const equity = p.equity * m;
      peak = Math.max(peak, equity);
      curve.push({ t: p.t, equity, drawdown: 1 - equity / peak });
    }
    trades.push(...f.oos_report.trades);
    m *= 1 + f.oos_report.total_return / 100;
  }
  const oos = summarize(folds[0].oos_report.side, trades, curve, candles.slice(folds[0].oos[0], folds[folds.length - 1].oos[1]), m);
  const isAnnual = folds.map((f) => annualized(f.is_report)).filter((v): v is number => v != null);
  const mean = isAnnual.length ? isAnnual.reduce((a, b) => a + b, 0) / isAnnual.length : null;
  return { folds, curve, oos, efficiency: ratio(annualized(oos), mean), skipped };
}
