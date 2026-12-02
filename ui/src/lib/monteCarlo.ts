import { thin, type Report } from "./backtest";
import { equityReturns } from "./metrics";

export type McMode = "bootstrap" | "shuffle";
export const MC_PERCENTILES = [5, 25, 50, 75, 95] as const;
export const MC_MIN_TRADES = 30;
const MAX_STEPS = 2_000_000;
const FAN_POINTS = 120;

export interface McResult {
  mode: McMode;
  sims: number;
  trades: number;
  capped: boolean;
  profit: number[];
  drawdown_worst: number;
  drawdown_p95: number;
  loss_chance: number;
  fan: { steps: number[]; bands: number[][] };
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedOf(xs: readonly number[]): number {
  let h = 2166136261;
  for (const x of xs) h = Math.imul(h ^ Math.round(x * 1e9), 16777619);
  return h >>> 0;
}

export function percentile(sorted: ArrayLike<number>, p: number): number {
  const n = sorted.length;
  if (!n) return NaN;
  const i = (p / 100) * (n - 1);
  const lo = Math.floor(i);
  const hi = Math.min(n - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

export function monteCarlo(report: Report, sims = 1000, mode: McMode = "bootstrap", seed?: number): McResult | null {
  const r = equityReturns(report);
  const n = r.length;
  if (!n) return null;
  const runs = Math.max(1, Math.min(sims, Math.floor(MAX_STEPS / n)));
  const rand = mulberry32(seed ?? seedOf(r));
  const steps = thin(
    Array.from({ length: n + 1 }, (_, i) => i),
    FAN_POINTS,
  ).points;
  const cols = steps.map(() => new Float64Array(runs));
  const finals = new Float64Array(runs);
  const dds = new Float64Array(runs);
  const order = r.slice();
  for (let s = 0; s < runs; s++) {
    if (mode === "shuffle") {
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    let equity = 1;
    let peak = 1;
    let dd = 0;
    let c = 0;
    if (steps[0] === 0) cols[c++][s] = 1;
    for (let i = 0; i < n; i++) {
      const x = mode === "shuffle" ? order[i] : r[Math.floor(rand() * n)];
      equity = Math.max(0, equity * (1 + x));
      peak = Math.max(peak, equity);
      dd = Math.max(dd, 1 - equity / peak);
      if (steps[c] === i + 1) cols[c++][s] = equity;
    }
    finals[s] = equity;
    dds[s] = dd;
  }
  finals.sort();
  dds.sort();
  for (const col of cols) col.sort();
  let losses = 0;
  for (const f of finals) if (f < 1) losses++;
  return {
    mode,
    sims: runs,
    trades: n,
    capped: runs < sims,
    profit: MC_PERCENTILES.map((p) => (percentile(finals, p) - 1) * 100),
    drawdown_worst: dds[runs - 1] * 100,
    drawdown_p95: percentile(dds, 95) * 100,
    loss_chance: (losses / runs) * 100,
    fan: {
      steps,
      bands: MC_PERCENTILES.map((p) => cols.map((col) => percentile(col, p))),
    },
  };
}
