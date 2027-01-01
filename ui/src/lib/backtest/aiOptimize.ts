import type { SweepRow } from "./backtest";
import { extractJson } from "../aiAssist";
import { defaultRange, type Axis } from "./sweepTune";
import { RUN_METRICS, type RunEntry } from "./runLog";

export const GOALS = [
  { key: "sharpe", label: "Sharpe", ref: 2, low: false },
  { key: "total_return", label: "Total return", ref: 50, low: false },
  { key: "profit_factor", label: "Profit factor", ref: 2, low: false },
  { key: "return_dd", label: "Return / drawdown", ref: 5, low: false },
  { key: "win_rate", label: "Win rate", ref: 50, low: false },
  { key: "max_drawdown", label: "Max drawdown", ref: 20, low: true },
  { key: "count", label: "Trades", ref: 100, low: false },
] as const;
export type Goal = (typeof GOALS)[number]["key"];
export type Weights = Partial<Record<Goal, number>>;
export type Metrics = Omit<SweepRow, "values">;
export type Values = Record<string, number>;
export interface OptStep {
  step: number;
  values: Values;
  metrics: Metrics;
  reason: string;
}
export interface Proposal {
  values: Values;
  reason: string;
  done: boolean;
}

export const MAX_USER = 6_000;
const MAX_REASON = 300;

export function bounds(a: Axis): { min: number; max: number; step: number } {
  if (a.choices) return { min: 0, max: a.choices.length - 1, step: 1 };
  const step = defaultRange(a).step;
  const span = 20 * step;
  return { min: a.min ?? (a.value > 0 ? step : a.value - span), max: a.max ?? a.value + span, step };
}

export function metric(m: Metrics, goal: Goal): number | null {
  if (!m.count) return null;
  const v = goal === "return_dd" ? m.total_return / Math.max(m.max_drawdown, 1) : m[goal];
  return v == null || Number.isNaN(v) ? null : v;
}

export function normalise(v: number, goal: Goal): number {
  const g = GOALS.find((x) => x.key === goal)!;
  const x = g.low ? -v : v;
  return x === Infinity ? 1 : x === -Infinity ? 0 : 0.5 + x / (2 * (Math.abs(x) + g.ref));
}

export function score(m: Metrics, weights: Weights): number | null {
  let sum = 0;
  let total = 0;
  for (const g of GOALS) {
    const w = weights[g.key] ?? 0;
    if (!(w > 0)) continue;
    const v = metric(m, g.key);
    if (v == null) return null;
    sum += w * normalise(v, g.key);
    total += w;
  }
  return total ? sum / total : null;
}

export function objective(weights: Weights): string {
  return GOALS.filter((g) => (weights[g.key] ?? 0) > 0).map((g) => `${g.label}${g.low ? " (lower is better)" : ""} weight ${fmt(weights[g.key]!)}`).join(", ");
}

export function bestStep(history: readonly OptStep[], weights: Weights): OptStep | null {
  let best: OptStep | null = null;
  let top = -Infinity;
  for (const h of history) {
    const s = score(h.metrics, weights);
    if (s != null && s > top) (best = h), (top = s);
  }
  return best;
}

export function seen(history: readonly OptStep[], values: Values): boolean {
  return history.some((h) => {
    const ids = new Set([...Object.keys(h.values), ...Object.keys(values)]);
    return [...ids].every((id) => Math.abs((h.values[id] ?? NaN) - (values[id] ?? NaN)) < 1e-9);
  });
}

const fmt = (v: number | null, d = 2) => (v == null || Number.isNaN(v) ? "-" : v === Infinity ? "inf" : String(Number(v.toFixed(d))));

export function savedRuns(runs: readonly RunEntry[], weights: Weights, describe: (r: RunEntry) => string, max = 8): string {
  const rank = runs.map((r) => ({ r, s: score({ ...r.metrics, count: r.metrics.count ?? 0 } as Metrics, weights) })).sort((a, b) => (b.s ?? -Infinity) - (a.s ?? -Infinity)).slice(0, max);
  if (!rank.length) return "";
  const lines = rank.map(({ r, s }) => [...RUN_METRICS.map((k) => fmt(r.metrics[k])), fmt(s, 3), describe(r) || "same as current"].join(",").slice(0, 300));
  return [`Saved runs on this symbol, best first (avoid repeating poor ones, build on good ones):`, "return%,profit_factor,sharpe,max_dd%,win%,trades,score,parameters", ...lines].join("\n");
}

export const OPTIMIZE_SYSTEM = `You tune the parameters of a trading strategy backtest. Each step you propose new parameter values, the app runs the backtest on them and shows you the results, and you repeat.
Reply with only JSON, no prose:
{"values":{"<axis id>":<number>, ...},"reason":"<one or two sentences>","done":false}
Rules:
- Include every axis id in values. Stay within each axis's min and max, on its step. For list or on/off axes give the choice number.
- Change only one to three parameters per step, starting from the best step so far, so the effect of each change is clear.
- Never repeat a combination already in the history.
- Distrust results with very few trades (under about 20): they are luck, not edge.
- Set "done": true when you see no further improvement worth testing.`;

export function optimizePrompt(axes: readonly Axis[], history: readonly OptStep[], weights: Weights, feedback = "", saved = ""): { system: string; user: string } {
  const axisLines = axes.map((a) => {
    const b = bounds(a);
    const kind = a.choices ? `choices ${a.choices.map((c, i) => `${i}=${c}`).join(", ")}` : `${a.int ? "whole number" : "number"}, min ${fmt(b.min)}, max ${fmt(b.max)}, step ${fmt(b.step)}`;
    return `${a.id} (${a.label}): current ${fmt(a.value)}; ${kind}`;
  });
  const goal = `Goal: maximise the score, a weighted average of ${objective(weights)}. Each metric is first scaled to 0..1 (0.5 at zero, rising towards 1 as it improves), and a run with no trades has no score.`;
  const head = [goal, "Axes:", ...axisLines, ...(saved ? [saved] : []), ""].join("\n");
  const tail = feedback ? `\n${feedback}` : "";
  const header = `step,${axes.map((a) => a.id).join(",")},return%,sharpe,profit_factor,max_dd%,win%,trades,score`;
  const line = (h: OptStep) =>
    [h.step, ...axes.map((a) => fmt(h.values[a.id] ?? a.value)), fmt(h.metrics.total_return), fmt(h.metrics.sharpe), fmt(h.metrics.profit_factor), fmt(h.metrics.max_drawdown), fmt(h.metrics.win_rate), h.metrics.count, fmt(score(h.metrics, weights), 3)].join(",");
  const best = bestStep(history, weights);
  const lines = history.map(line);
  let room = MAX_USER - head.length - tail.length - header.length - 80;
  const keep = new Set<number>();
  const take = (i: number) => {
    if (keep.has(i) || lines[i].length + 1 > room) return false;
    keep.add(i);
    room -= lines[i].length + 1;
    return true;
  };
  if (best) take(history.indexOf(best));
  for (let i = history.length - 1; i >= 0 && (keep.has(i) || take(i)); i--);
  const kept = history.map((_, i) => i).filter((i) => keep.has(i));
  const omitted = history.length - kept.length;
  const table = history.length
    ? [`History (${omitted ? `${omitted} older steps omitted; ` : ""}best is step ${best?.step ?? "none"}):`, header, ...kept.map((i) => lines[i])].join("\n")
    : "History: none yet.";
  return { system: OPTIMIZE_SYSTEM, user: `${head}${table}${tail}` };
}

function snap(a: Axis, raw: unknown): number | null {
  let v = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (a.choices && !Number.isFinite(v)) {
    const i = a.choices.findIndex((c) => String(c) === String(raw));
    v = i < 0 ? NaN : i;
  }
  if (!Number.isFinite(v)) return null;
  const b = bounds(a);
  const clamp = (x: number) => Math.min(b.max, Math.max(b.min, x));
  const base = a.choices ? 0 : a.value;
  let out = clamp(Number((base + Math.round((clamp(v) - base) / b.step) * b.step).toFixed(10)));
  if (a.int || a.choices) out = Math.round(out);
  return out;
}

export function parseStep(reply: string, axes: readonly Axis[]): Proposal | string {
  try {
    const r = extractJson(reply);
    if (!r || typeof r !== "object" || Array.isArray(r)) return "The reply must be a JSON object";
    const o = r as Record<string, unknown>;
    const raw = o.values && typeof o.values === "object" && !Array.isArray(o.values) ? (o.values as Record<string, unknown>) : null;
    const done = o.done === true;
    if (!raw && !done) return "The reply has no values";
    const values: Values = {};
    for (const a of axes) values[a.id] = (raw && a.id in raw ? snap(a, raw[a.id]) : null) ?? a.value;
    const reason = typeof o.reason === "string" ? o.reason.trim().slice(0, MAX_REASON) : "";
    return { values, reason, done };
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
