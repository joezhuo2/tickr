import type { Param, Report } from "../backtest/backtest";
import type { Candle } from "../types";
import { fail, frame } from "./pineBase";
import { Broker } from "./pineBroker";
import { isDecl, program } from "./pineCompile";
import { dummy, type Input } from "./pineContext";
import { parse, type Node } from "./pineParse";
import { assemble, execute, profileOut, resolveInputs } from "./pineRun";
import { secTarget, short } from "./pineSecurity";
import { period, tfFromInterval } from "./pineTime";
import type { PineContext, PineIndicator, PineInput, PineInputs, PineKind, PineSecurityRequest } from "./pineTypes";

export type * from "./pineTypes";

export function pineSecurityRequests(src: string, inputs: PineInputs = {}, ctx: PineContext = {}): PineSecurityRequest[] {
  const kind = pineKind(src);
  if (kind === "library") return [];
  const prog = program(src, kind === "strategy" ? "strategy" : "indicator", ctx.libraries);
  if (!prog.secs.length) return [];
  const chart = tfFromInterval(ctx.interval ?? "1d");
  const x = dummy(frame(prog.g, ""), prog.v6);
  x.inp = resolveInputs(prog, inputs);
  x.symbol = ctx.symbol || "SYMBOL";
  x.tf = chart;
  for (const [slot, k] of prog.inputSlots) x.g.v[slot] = prog.inputs[k].type === "source" ? NaN : x.inp[k];
  const out = new Map<string, PineSecurityRequest>();
  for (const s of prog.secs) {
    const { sym, tf, other } = secTarget(s, x, chart);
    if (other && !s.lower && tf.secs >= chart.secs) out.set(`${short(sym)}|${period(tf, true)}`, { symbol: short(sym), timeframe: period(tf, true) });
  }
  return [...out.values()];
}

export function checkPine(src: string, kind: PineKind = "strategy", ctx: PineContext = {}): string | null {
  try {
    program(src, kind, ctx.libraries);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export function pineInputs(src: string, kind: PineKind = "strategy", ctx: PineContext = {}): PineInput[] {
  try {
    return program(src, kind, ctx.libraries).inputs.map(({ name: _n, lit: _l, call: _c, top: _t, titleArg: _a, vals: _v, ...rest }) => rest);
  } catch {
    return [];
  }
}

const kindOf = (name: string): PineKind => (name === "strategy" ? "strategy" : name === "library" ? "library" : "indicator");

export function pineKind(src: string): PineKind | null {
  try {
    for (const s of parse(src)) if (isDecl(s)) return kindOf(s.e.name);
    return null;
  } catch {
    const m = /^\s*(strategy|indicator|study|library)\s*\(/m.exec(src);
    return m ? kindOf(m[1]) : null;
  }
}

export function pineLibraryName(src: string): string | null {
  return /^\s*library\s*\(/m.test(src) && pineKind(src) === "library" ? (/^\s*library\s*\(\s*(?:title\s*=\s*)?(["'])(.+?)\1/m.exec(src)?.[2] ?? null) : null;
}

const legacy = (src: string) =>
  program(src, "indicator").inputs.filter((i): i is Input & { name: string; lit: Extract<Node, { k: "lit" }> } => i.top && !!i.name && i.lit?.k === "lit" && typeof i.lit.v === "number" && ["input", "input.int", "input.float"].includes(i.call));

export function pineParameters(src: string): Param[] {
  try {
    return legacy(src).map((i) => ({ id: `input:${i.name}`, label: i.titleArg || i.name, value: i.lit.v as number }));
  } catch {
    return [];
  }
}

export function withInput(src: string, id: string, value: number): string {
  const input = legacy(src).find((i) => `input:${i.name}` === id);
  return input ? src.slice(0, input.lit.pos) + String(value) + src.slice(input.lit.pos + input.lit.len) : src;
}

export function runPine(candles: readonly Candle[], src: string, inputs: PineInputs = {}, ctx: PineContext = {}): Report {
  const { x } = execute(candles, program(src, "strategy", ctx.libraries, ctx.profile === true), inputs, ctx, false);
  const report = x.broker ? x.broker.finish() : new Broker({ capital: 1, qtyType: "units", qtyValue: 1, pyramiding: 1, commType: "percent", commValue: 0, slippage: 0, mintick: 0.01, onClose: false }, candles).finish();
  if (x.logs.length) report.logs = x.logs.slice(-1000);
  if (x.prof) report.profile = profileOut(x.prof);
  return report;
}

export function runIndicator(candles: readonly Candle[], src: string, inputs: PineInputs = {}, ctx: PineContext = {}): PineIndicator {
  const prog = program(src, "indicator", ctx.libraries, ctx.profile === true);
  if (prog.kind === "library") fail(1, "a library cannot run on its own; import it from another script");
  const { x, out } = execute(candles, prog, inputs, ctx, true);
  return assemble(prog, out!, x, candles.length);
}

export function pineValues(candles: readonly Candle[], src: string, name: string, ctx: PineContext = {}): (number | boolean | string)[] {
  return execute(candles, program(src, "indicator", ctx.libraries), {}, ctx, false, name).watched as (number | boolean | string)[];
}
