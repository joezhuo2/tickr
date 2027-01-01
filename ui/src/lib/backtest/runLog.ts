import { thin, type CurvePoint, type Report, type Rules } from "./backtest";
import { readSetup, type FuturesSetup } from "../futures";
import { pineInputs, type PineInputs } from "../pine/pine";
import type { Candle } from "../types";

export const RUNS_KEY = "tickr.backtestRuns";
export const MAX_RUNS_KEPT = 50;
export const MAX_COMPARE = 6;
const CURVE_POINTS = 300;

export type RunParams = Record<string, number | string | boolean>;
export const RUN_METRICS = ["total_return", "profit_factor", "sharpe", "max_drawdown", "win_rate", "count"] as const;
export type RunMetric = (typeof RUN_METRICS)[number];
export type RunMetrics = Record<RunMetric, number | null>;

export interface RunEntry {
  id: number;
  time: number;
  symbol: string;
  bars: number;
  from: number;
  to: number;
  mode: "rules" | "pine";
  params: RunParams;
  metrics: RunMetrics;
  curve: CurvePoint[];
  pinned: boolean;
  label?: string;
  source?: "ai";
}

export interface ParamChange {
  key: string;
  from: number | string | boolean | undefined;
  to: number | string | boolean | undefined;
}

export function rulesParams(r: Rules): RunParams {
  return {
    entry: r.entry,
    exit: r.exit,
    entry_stop: r.entry_stop ?? "",
    short_entry: r.short_entry ?? "",
    short_exit: r.short_exit ?? "",
    side: r.side ?? "long",
    stop_pct: r.stop_pct ?? "none",
    target_pct: r.target_pct ?? "none",
    capital: r.capital ?? 0,
    size_mode: r.sizing?.mode ?? "percent",
    size: r.sizing?.value ?? 100,
    commission: r.costs?.commission ?? 0,
    commission_bps: r.costs?.commission_bps ?? 0,
    slippage_bps: r.costs?.slippage_bps ?? 0,
    ...(r.contract ? { stop_ticks: r.stop_ticks ?? "none", target_ticks: r.target_ticks ?? "none", tick_size: r.contract.tick, point_value: r.contract.point } : {}),
  };
}

export function paramsRules(p: RunParams): Rules {
  const str = (k: string) => String(p[k] ?? "");
  const pct = (k: string) => (typeof p[k] === "number" ? (p[k] as number) : null);
  const side = str("side");
  const mode = str("size_mode");
  return {
    entry: str("entry"),
    exit: str("exit"),
    entry_stop: str("entry_stop"),
    short_entry: str("short_entry"),
    short_exit: str("short_exit"),
    side: side === "short" || side === "both" ? side : "long",
    stop_pct: pct("stop_pct"),
    target_pct: pct("target_pct"),
    capital: Number(p.capital) || 0,
    ...(mode === "contracts" || mode === "risk" ? {} : { sizing: { mode: mode === "cash" || mode === "qty" ? mode : "percent", value: Number(p.size) || 0 } }),
    costs: { commission: Number(p.commission) || 0, commission_bps: Number(p.commission_bps) || 0, slippage_bps: Number(p.slippage_bps) || 0 },
  };
}

export function paramsFutures(p: RunParams): FuturesSetup | null {
  if (!("tick_size" in p)) return null;
  return readSetup({ on: true, tick: p.tick_size, point: p.point_value, stop_ticks: p.stop_ticks, target_ticks: p.target_ticks, sizing: p.size_mode, size: p.size });
}

export function hashSource(src: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < src.length; i++) h = Math.imul(h ^ src.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function scriptName(src: string): string {
  const m = /\bstrategy\s*\(\s*(?:title\s*=\s*)?(["'])(.*?)\1/.exec(src);
  const line = src.split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("//")) ?? "";
  return (m?.[2] || line).slice(0, 40);
}

export function pineParams(src: string, inputs: PineInputs, libraries?: Record<string, string>): RunParams {
  const resolved = Object.fromEntries(pineInputs(src, "strategy", { libraries }).map((i) => [i.id, inputs[i.id] ?? i.defval]));
  return { ...resolved, script: scriptName(src), hash: hashSource(src) };
}

export function paramsInputs(src: string, p: RunParams, libraries?: Record<string, string>): PineInputs {
  return Object.fromEntries(pineInputs(src, "strategy", { libraries }).flatMap((i) => (i.id in p && p[i.id] !== i.defval ? [[i.id, p[i.id]]] : [])));
}

export function makeRun(o: { id: number; time: number; symbol: string; mode: "rules" | "pine"; params: RunParams; report: Report; candles: readonly Candle[]; source?: "ai" }): RunEntry {
  const r = o.report;
  return {
    id: o.id,
    time: o.time,
    symbol: o.symbol,
    bars: o.candles.length,
    from: o.candles[0]?.t ?? 0,
    to: o.candles[o.candles.length - 1]?.t ?? 0,
    mode: o.mode,
    params: o.params,
    metrics: Object.fromEntries(RUN_METRICS.map((k) => [k, Number.isFinite(r[k]) ? r[k] : null])) as RunMetrics,
    curve: thin(r.curve, CURVE_POINTS).points.map((p) => ({ t: p.t, equity: p.equity, drawdown: p.drawdown })),
    pinned: false,
    ...(o.source ? { source: o.source } : {}),
  };
}

export function paramDiff(base: RunParams, run: RunParams): ParamChange[] {
  const keys = [...new Set([...Object.keys(base), ...Object.keys(run)])];
  return keys.filter((k) => base[k] !== run[k]).map((k) => ({ key: k, from: base[k], to: run[k] }));
}

function sameRun(a: RunEntry, b: RunEntry): boolean {
  return a.symbol === b.symbol && a.bars === b.bars && a.from === b.from && a.to === b.to && a.mode === b.mode && !paramDiff(a.params, b.params).length;
}

export function trimRuns(list: RunEntry[], max = MAX_RUNS_KEPT): RunEntry[] {
  const out = list.slice();
  while (out.length > max) {
    let i = out.length - 1;
    while (i >= 0 && out[i].pinned) i--;
    if (i < 0) break;
    out.splice(i, 1);
  }
  return out;
}

export function addRun(list: RunEntry[], run: RunEntry): RunEntry[] {
  return list[0] && sameRun(list[0], run) ? list : trimRuns([run, ...list]);
}

export function baselineOf(list: readonly RunEntry[]): RunEntry | null {
  return list.find((r) => r.pinned) ?? list[list.length - 1] ?? null;
}

export function pinRun(list: RunEntry[], id: number): RunEntry[] {
  return list.map((r) => ({ ...r, pinned: r.id === id }));
}

export function metricDelta(key: RunMetric, run: RunEntry, base: RunEntry): { delta: number; tone: "up" | "down" | "" } | null {
  const a = run.metrics[key];
  const b = base.metrics[key];
  if (a == null || b == null) return null;
  const delta = a - b;
  const good = key === "max_drawdown" ? -delta : delta;
  return { delta, tone: Math.abs(delta) < 1e-9 ? "" : good > 0 ? "up" : "down" };
}

export type RunSort = "time" | "symbol" | "label" | RunMetric;

export function sortValue(r: RunEntry, key: RunSort): number | string | null | undefined {
  return key === "time" || key === "symbol" || key === "label" ? r[key] : r.metrics[key];
}

export function compareValues(a: unknown, b: unknown, desc = false): number {
  const miss = (v: unknown) => v == null || v === "" || Number.isNaN(v);
  if (miss(a) || miss(b)) return Number(miss(a)) - Number(miss(b));
  const c = typeof a === "number" && typeof b === "number" ? (a < b ? -1 : a > b ? 1 : 0) : String(a).localeCompare(String(b));
  return desc ? -c : c;
}

export function sameRange(runs: readonly RunEntry[]): boolean {
  return runs.every((r) => r.from === runs[0].from && r.to === runs[0].to);
}

export function pointAt(curve: readonly CurvePoint[], f: number, t?: number): CurvePoint | undefined {
  const n = curve.length;
  if (!n) return undefined;
  if (t == null) return curve[Math.round(f * (n - 1))];
  let best = 0;
  for (let i = 1; i < n; i++) if (Math.abs(curve[i].t - t) < Math.abs(curve[best].t - t)) best = i;
  return curve[best];
}

const isNum = (v: unknown) => v === null || typeof v === "number";

export function cleanRuns(v: unknown): RunEntry[] {
  if (!Array.isArray(v)) return [];
  let pinned = false;
  const out: RunEntry[] = [];
  for (const r of v) {
    if (!r || typeof r !== "object" || typeof r.id !== "number" || typeof r.time !== "number" || typeof r.symbol !== "string") continue;
    if (!r.params || typeof r.params !== "object" || !r.metrics || typeof r.metrics !== "object" || !Array.isArray(r.curve)) continue;
    const params = Object.fromEntries(Object.entries(r.params as Record<string, unknown>).filter(([, x]) => ["number", "string", "boolean"].includes(typeof x))) as RunParams;
    const metrics = Object.fromEntries(RUN_METRICS.map((k) => [k, isNum(r.metrics[k]) ? r.metrics[k] : null])) as RunMetrics;
    const curve = (r.curve as unknown[]).filter((p): p is CurvePoint => !!p && typeof p === "object" && ["t", "equity", "drawdown"].every((k) => typeof (p as Record<string, unknown>)[k] === "number")).slice(0, CURVE_POINTS + 1);
    const pin: boolean = r.pinned === true && !pinned;
    pinned ||= pin;
    out.push({
      id: r.id,
      time: r.time,
      symbol: r.symbol.slice(0, 32),
      bars: typeof r.bars === "number" ? r.bars : 0,
      from: typeof r.from === "number" ? r.from : 0,
      to: typeof r.to === "number" ? r.to : 0,
      mode: r.mode === "pine" ? "pine" : "rules",
      params,
      metrics,
      curve,
      pinned: pin,
      ...(typeof r.label === "string" && r.label ? { label: r.label.slice(0, 80) } : {}),
      ...(r.source === "ai" ? { source: "ai" as const } : {}),
    });
  }
  return trimRuns(out);
}
