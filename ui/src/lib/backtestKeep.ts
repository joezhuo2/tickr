import type { SweepRow } from "./backtest";
import { hashSource } from "./runLog";
import type { Axis } from "./sweepTune";

export const SWEEP_KEY = "tickr.backtestSweep";
export const MAX_KEPT = 200_000;

export interface Sweep {
  params: Axis[];
  rows: SweepRow[];
  skipped: number;
}

const COLUMNS = ["total_return", "profit_factor", "sharpe", "max_drawdown", "win_rate", "count"] as const;
const isValue = (v: unknown) => v === null || v === "inf" || typeof v === "number";
const plain = (v: number | null) => (v === Infinity ? "inf" : v);

export const setupSig = (setup: unknown): string => hashSource(JSON.stringify(setup));

export function keepSweep(market: string, sig: string, sweep: Sweep) {
  try {
    localStorage.removeItem(SWEEP_KEY);
    const text = JSON.stringify({ market, sig, params: sweep.params, skipped: sweep.skipped, rows: sweep.rows.map((r) => [...r.values, ...COLUMNS.map((k) => plain(r[k]))]) });
    if (text.length <= MAX_KEPT) localStorage.setItem(SWEEP_KEY, text);
  } catch (e) {
    console.warn("sweep not kept", e);
  }
}

export function keptSweep(market: string, sigFor: (ids: string[]) => string): Sweep | null {
  try {
    const v = JSON.parse(localStorage.getItem(SWEEP_KEY) ?? "null");
    if (v?.market !== market) return null;
    const params = v.params as Axis[];
    if (!params.every((p) => typeof p.id === "string" && typeof p.label === "string") || sigFor(params.map((p) => p.id)) !== v.sig) return null;
    const n = params.length;
    const rows = (v.rows as unknown[][]).map((r) => {
      if (r.length !== n + COLUMNS.length || !r.every(isValue)) throw new Error("bad row");
      const cells = r.map((x) => (x === "inf" ? Infinity : x)) as number[];
      return { values: cells.slice(0, n), ...Object.fromEntries(COLUMNS.map((k, i) => [k, cells[n + i]])) } as SweepRow;
    });
    return { params, rows, skipped: Number(v.skipped) || 0 };
  } catch {
    return null;
  }
}
