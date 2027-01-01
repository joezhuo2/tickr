import { barAt, barSpan } from "./chartsync";
import type { Candle, Chart, Quote } from "../types";

export type ComboOp = "/" | "-";

export interface Combo {
  a: string;
  b: string;
  op: ComboOp;
}

type Node =
  | { k: "n"; v: number; s: string }
  | { k: "s"; i: number; s: string }
  | { k: "u"; x: Node; s: string }
  | { k: "b"; op: string; l: Node; r: Node; s: string };

export interface Formula {
  text: string;
  name: string;
  legs: string[];
  node: Node;
}

export const MAX_LEGS = 8;

const DASHED_LEG = /^\^?[A-Z0-9][A-Z0-9.=^_-]{0,19}$/;
const NUMBER = /^(\d+\.?\d*|\.\d+)/;
const SYMBOL = /^\^?[A-Z0-9][A-Z0-9.=^_]{0,19}/;
const PURE_NUMBER = /^(\d+\.?\d*|\.\d+)$/;

function parseNode(s: string): { node: Node; legs: string[] } | null {
  const legs: string[] = [];
  let at = 0;
  const fail = () => {
    throw new Error("bad formula");
  };
  const primary = (): Node => {
    const rest = s.slice(at);
    if (rest[0] === "(") {
      at++;
      const x = expr();
      if (s[at++] !== ")") fail();
      return { ...x, s: `(${x.s})` };
    }
    const num = NUMBER.exec(rest);
    if (num && !/^[A-Z=^_]/.test(rest.slice(num[0].length))) {
      at += num[0].length;
      return { k: "n", v: Number(num[0]), s: num[0] };
    }
    const sym = SYMBOL.exec(rest);
    if (!sym) return fail() as never;
    at += sym[0].length;
    let i = legs.indexOf(sym[0]);
    if (i < 0) {
      if (legs.length >= MAX_LEGS) fail();
      i = legs.push(sym[0]) - 1;
    }
    return { k: "s", i, s: sym[0] };
  };
  const unary = (): Node => {
    if (s[at] === "-") {
      at++;
      const x = unary();
      return { k: "u", x, s: `-${x.s}` };
    }
    return primary();
  };
  const chain = (next: () => Node, ops: string): Node => {
    let l = next();
    while (at < s.length && ops.includes(s[at])) {
      const op = s[at++];
      const r = next();
      l = { k: "b", op, l, r, s: `${l.s} ${op} ${r.s}` };
    }
    return l;
  };
  const term = () => chain(unary, "*/");
  const expr = (): Node => chain(term, "+-");
  try {
    const node = expr();
    return at === s.length ? { node, legs } : null;
  } catch {
    return null;
  }
}

function pairNode(a: string, b: string, op: ComboOp): Formula {
  const same = a === b;
  const text = `${a}${op}${b}`;
  return { text, name: `${a} ${op} ${b}`, legs: same ? [a] : [a, b], node: { k: "b", op, l: { k: "s", i: 0, s: a }, r: { k: "s", i: same ? 0 : 1, s: b }, s: "" } };
}

export function parseFormula(text: string): Formula | null {
  const s = text.trim().toUpperCase().replace(/\s+/g, "");
  if (!s || s.length > 200) return null;
  const slash = s.split("/");
  if (slash.length === 2 && slash.every((p) => DASHED_LEG.test(p) && !p.endsWith("-") && !PURE_NUMBER.test(p))) return pairNode(slash[0], slash[1], "/");
  const parsed = parseNode(s);
  if (!parsed || !parsed.legs.length || !hasBinary(parsed.node)) return null;
  return { text: s, name: parsed.node.s, legs: parsed.legs, node: parsed.node };
}

function hasBinary(n: Node): boolean {
  return n.k === "b" || (n.k === "u" && hasBinary(n.x));
}

export function parseCombo(text: string): Combo | null {
  const f = parseFormula(text);
  if (!f || f.node.k !== "b" || (f.node.op !== "/" && f.node.op !== "-") || f.node.l.k !== "s" || f.node.r.k !== "s") return null;
  return { a: f.legs[f.node.l.i], b: f.legs[f.node.r.i], op: f.node.op };
}

const known = new Set<string>();

export function markCombo(symbol: string, on: boolean) {
  if (on) known.add(symbol.trim().toUpperCase());
  else known.delete(symbol.trim().toUpperCase());
}

export function mayBeSymbol(symbol: string): boolean {
  const s = symbol.trim().toUpperCase();
  return s.includes("-") && DASHED_LEG.test(s);
}

export function isCombo(symbol: string | null | undefined): boolean {
  const s = (symbol ?? "").trim().toUpperCase();
  return !!parseFormula(s) && (!mayBeSymbol(s) || known.has(s));
}

function evaluate(n: Node, v: readonly number[]): number {
  switch (n.k) {
    case "n": return n.v;
    case "s": return v[n.i];
    case "u": return -evaluate(n.x, v);
    case "b": {
      const x = evaluate(n.l, v);
      const y = evaluate(n.r, v);
      return n.op === "+" ? x + y : n.op === "-" ? x - y : n.op === "*" ? x * y : x / y;
    }
  }
}

export function combineLegs(f: Formula, legs: readonly (readonly Candle[])[]): Candle[] {
  const base = legs[0] ?? [];
  const others = legs.slice(1).map((l) => {
    const times = l.map((c) => c.t);
    return { l, times, span: barSpan(times) };
  });
  const out: Candle[] = [];
  for (const x of base) {
    const bars = [x];
    for (const o of others) {
      const i = barAt(o.times, x.t, o.span);
      if (i < 0) break;
      bars.push(o.l[i]);
    }
    if (bars.length !== legs.length) continue;
    const o = evaluate(f.node, bars.map((b) => b.o));
    const c = evaluate(f.node, bars.map((b) => b.c));
    if (!Number.isFinite(o) || !Number.isFinite(c)) continue;
    out.push({ t: x.t, o, h: Math.max(o, c), l: Math.min(o, c), c, v: 0 });
  }
  return out;
}

export function combineCandles(a: readonly Candle[], b: readonly Candle[], op: ComboOp): Candle[] {
  return combineLegs(pairNode("A", "B", op), [a, b]);
}

export function combineFormula(symbol: string, f: Formula, charts: readonly Chart[]): Chart {
  const first = charts[0];
  const candles = combineLegs(f, charts.map((c) => c.candles));
  const prevs = charts.map((c) => c.meta.prev_close);
  const prevValue = prevs.every((p) => p != null) ? evaluate(f.node, prevs as number[]) : NaN;
  const last = candles.at(-1);
  return {
    ...first,
    meta: { ...first.meta, symbol: symbol.trim().toUpperCase(), name: f.name, price: last?.c ?? 0, prev_close: Number.isFinite(prevValue) ? prevValue : null, market_time: last?.t ?? first.meta.market_time },
    candles,
    dividends: [],
    splits: [],
    last_bar_time: last?.t ?? null,
    delay_secs: Math.max(...charts.map((c) => c.delay_secs ?? 0)) || first.delay_secs,
  };
}

export function combineChart(symbol: string, combo: Combo, a: Chart, b: Chart): Chart {
  return combineFormula(symbol, pairNode(combo.a, combo.b, combo.op), [a, b]);
}

export function comboQuote(chart: Chart): Quote | null {
  const last = chart.candles.at(-1);
  if (!last) return null;
  const prev = chart.meta.prev_close;
  const change = prev != null ? last.c - prev : null;
  return {
    source: chart.source,
    symbol: chart.meta.symbol,
    name: chart.meta.name,
    exchange: "",
    currency: chart.meta.currency,
    price: last.c,
    prev_close: prev,
    change,
    change_pct: change != null && prev ? (change / Math.abs(prev)) * 100 : null,
    open: null,
    day_high: null,
    day_low: null,
    high_52w: null,
    low_52w: null,
    volume: null,
    session: "closed",
    extended: null,
    market_time: last.t,
    delay_secs: chart.delay_secs ?? null,
  };
}
