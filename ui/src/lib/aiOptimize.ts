import type { SweepRow } from "./backtest";
import { extractJson } from "./aiAssist";
import { defaultRange, type Axis } from "./sweepTune";

export const GOALS = [
  { key: "sharpe", label: "Sharpe" },
  { key: "total_return", label: "Total return" },
  { key: "profit_factor", label: "Profit factor" },
  { key: "return_dd", label: "Return / drawdown" },
] as const;
export type Goal = (typeof GOALS)[number]["key"];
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

export function score(m: Metrics, goal: Goal): number | null {
  if (!m.count) return null;
  const v = goal === "return_dd" ? m.total_return / Math.max(m.max_drawdown, 1) : m[goal];
  return v == null || Number.isNaN(v) ? null : v;
}

export function bestStep(history: readonly OptStep[], goal: Goal): OptStep | null {
  let best: OptStep | null = null;
  let top = -Infinity;
  for (const h of history) {
    const s = score(h.metrics, goal);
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

const fmt = (v: number | null) => (v == null || Number.isNaN(v) ? "-" : v === Infinity ? "inf" : String(Number(v.toFixed(2))));

export const OPTIMIZE_SYSTEM = `You tune the parameters of a trading strategy backtest. Each step you propose new parameter values, the app runs the backtest on them and shows you the results, and you repeat.
Reply with only JSON, no prose:
{"values":{"<axis id>":<number>, ...},"reason":"<one or two sentences>","done":false}
Rules:
- Include every axis id in values. Stay within each axis's min and max, on its step. For list or on/off axes give the choice number.
- Change only one to three parameters per step, starting from the best step so far, so the effect of each change is clear.
- Never repeat a combination already in the history.
- Distrust results with very few trades (under about 20): they are luck, not edge.
- Set "done": true when you see no further improvement worth testing.`;

export function optimizePrompt(axes: readonly Axis[], history: readonly OptStep[], goal: Goal, feedback = ""): { system: string; user: string } {
  const axisLines = axes.map((a) => {
    const b = bounds(a);
    const kind = a.choices ? `choices ${a.choices.map((c, i) => `${i}=${c}`).join(", ")}` : `${a.int ? "whole number" : "number"}, min ${fmt(b.min)}, max ${fmt(b.max)}, step ${fmt(b.step)}`;
    return `${a.id} (${a.label}): current ${fmt(a.value)}; ${kind}`;
  });
  const goalLabel = GOALS.find((g) => g.key === goal)?.label ?? goal;
  const head = [`Goal: maximise ${goalLabel}.`, "Axes:", ...axisLines, ""].join("\n");
  const tail = feedback ? `\n${feedback}` : "";
  const header = `step,${axes.map((a) => a.id).join(",")},return%,sharpe,profit_factor,max_dd%,win%,trades`;
  const line = (h: OptStep) =>
    [h.step, ...axes.map((a) => fmt(h.values[a.id] ?? a.value)), fmt(h.metrics.total_return), fmt(h.metrics.sharpe), fmt(h.metrics.profit_factor), fmt(h.metrics.max_drawdown), fmt(h.metrics.win_rate), h.metrics.count].join(",");
  const best = bestStep(history, goal);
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
