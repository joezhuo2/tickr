import { barAt, barSpan } from "./chartsync";
import type { Candle, Chart, Quote } from "./types";

export type ComboOp = "/" | "-";

export interface Combo {
  a: string;
  b: string;
  op: ComboOp;
}

const LEG = /^\^?[A-Z0-9][A-Z0-9.=^_]{0,19}$/;
const DASHED_LEG = /^\^?[A-Z0-9][A-Z0-9.=^_-]{0,19}$/;

export function parseCombo(text: string): Combo | null {
  const s = text.trim().toUpperCase().replace(/\s+/g, "");
  const slash = s.split("/");
  if (slash.length === 2) {
    const [a, b] = slash;
    return DASHED_LEG.test(a) && DASHED_LEG.test(b) && !a.endsWith("-") && !b.endsWith("-") ? { a, b, op: "/" } : null;
  }
  if (slash.length > 2) return null;
  const dash = s.split("-");
  if (dash.length !== 2) return null;
  const [a, b] = dash;
  return LEG.test(a) && LEG.test(b) ? { a, b, op: "-" } : null;
}

const known = new Set<string>();

export function markCombo(symbol: string, on: boolean) {
  if (on) known.add(symbol.trim().toUpperCase());
  else known.delete(symbol.trim().toUpperCase());
}

export function isCombo(symbol: string | null | undefined): boolean {
  const c = parseCombo(symbol ?? "");
  return !!c && (c.op === "/" || known.has((symbol ?? "").trim().toUpperCase()));
}

function apply(op: ComboOp, x: number, y: number): number {
  return op === "/" ? x / y : x - y;
}

export function combineCandles(a: readonly Candle[], b: readonly Candle[], op: ComboOp): Candle[] {
  const times = b.map((c) => c.t);
  const span = barSpan(times);
  const out: Candle[] = [];
  for (const x of a) {
    const i = barAt(times, x.t, span);
    if (i < 0) continue;
    const y = b[i];
    if (op === "/" && (!y.o || !y.c)) continue;
    const o = apply(op, x.o, y.o);
    const c = apply(op, x.c, y.c);
    if (!Number.isFinite(o) || !Number.isFinite(c)) continue;
    out.push({ t: x.t, o, h: Math.max(o, c), l: Math.min(o, c), c, v: 0 });
  }
  return out;
}

export function combineChart(symbol: string, combo: Combo, a: Chart, b: Chart): Chart {
  const candles = combineCandles(a.candles, b.candles, combo.op);
  const prev = a.meta.prev_close != null && b.meta.prev_close != null && (combo.op === "-" || b.meta.prev_close) ? apply(combo.op, a.meta.prev_close, b.meta.prev_close) : null;
  const last = candles.at(-1);
  return {
    ...a,
    meta: { ...a.meta, symbol: symbol.trim().toUpperCase(), name: `${combo.a} ${combo.op} ${combo.b}`, price: last?.c ?? 0, prev_close: prev, market_time: last?.t ?? a.meta.market_time },
    candles,
    dividends: [],
    splits: [],
    last_bar_time: last?.t ?? null,
    delay_secs: Math.max(a.delay_secs ?? 0, b.delay_secs ?? 0) || a.delay_secs,
  };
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
