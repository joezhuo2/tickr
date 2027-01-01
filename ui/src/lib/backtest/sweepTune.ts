import type { Param, Range, SweepRow } from "./backtest";
import type { PineInput, PineInputs } from "../pine/pine";
import { valueOf } from "../pine/pineStyle";

export type Choice = number | string | boolean;
export interface Axis extends Param {
  int?: boolean;
  min?: number;
  max?: number;
  step?: number;
  choices?: Choice[];
}

export function ruleAxes(params: readonly Param[]): Axis[] {
  return params.map((p) => ({ ...p, int: Number.isInteger(p.value) }));
}

export function pineAxes(inputs: readonly PineInput[], overrides: PineInputs): Axis[] {
  const out: Axis[] = [];
  for (const x of inputs) {
    const cur = valueOf(x, overrides);
    const choices: Choice[] | null = x.options?.length ? x.options : x.type === "bool" ? [false, true] : null;
    if (choices) out.push({ id: x.id, label: x.title, value: Math.max(0, choices.indexOf(cur as never)), choices });
    else if (x.type === "int" || x.type === "float" || x.type === "price")
      out.push({ id: x.id, label: x.title, value: Number(cur), int: x.type === "int", min: x.minval, max: x.maxval, step: x.step });
  }
  return out;
}

const round = (v: number) => Number(v.toFixed(10));

export function defaultRange(a: Axis): Range {
  if (a.choices) return { from: 0, to: a.choices.length - 1, step: 1 };
  const v = a.value;
  const step = a.step && a.step > 0 ? a.step : a.int ? Math.max(1, Math.round(Math.abs(v) / 10)) : Number((Math.abs(v) / 10).toPrecision(1)) || 0.1;
  const lo = a.min ?? (v > 0 ? step : -Infinity);
  return { from: round(Math.max(lo, v - 5 * step)), to: round(Math.min(a.max ?? Infinity, v + 5 * step)), step };
}

export function spread(r: Range, n: number, a: Axis): Range {
  if (a.choices) return defaultRange(a);
  const span = r.to - r.from;
  let step = span > 0 ? span / (n - 1) : r.step > 0 ? r.step : 1;
  step = a.int ? Math.max(1, Math.round(step)) : Number(step.toPrecision(3));
  return { from: r.from, to: round(Math.min(a.max ?? Infinity, r.from + step * (n - 1))), step };
}

export function axisValue(a: Axis, v: number): Choice {
  return a.choices ? (a.choices[v] ?? a.choices[0]) : v;
}

export function axisText(a: Axis, v: number): string {
  const c = axisValue(a, v);
  return typeof c === "boolean" ? (c ? "On" : "Off") : String(c);
}

const sharpeOf = (r: SweepRow) => (r.sharpe != null && Number.isFinite(r.sharpe) ? r.sharpe : null);

export function bestRow(rows: readonly SweepRow[]): SweepRow | null {
  let best: SweepRow | null = null;
  for (const r of rows) {
    const s = sharpeOf(r);
    if (s == null) continue;
    const b = best ? sharpeOf(best)! : -Infinity;
    if (s > b || (best && s === b && (r.total_return > best.total_return || (r.total_return === best.total_return && r.max_drawdown < best.max_drawdown)))) best = r;
  }
  return best;
}

export function labelEvery(n: number, max = 8): number {
  return Math.max(1, Math.ceil(n / max));
}
