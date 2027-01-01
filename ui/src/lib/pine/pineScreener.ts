import { isCombo } from "../chart/combo";
import { isCsvSymbol } from "../chart/csvSymbol";
import { num } from "../format";
import type { PineIndicator } from "./pine";
import { pineKind } from "./pine";
import { TIMEFRAMES, type Timeframe } from "../market/screenExtras";
import type { Candle } from "../types";

export const PINE_SCREENER_KEY = "tickr.pineScreener";
export const MAX_FILTERS = 6;

export const FRAMES: Record<Timeframe, { interval: string; range: string }> = {
  "1d": { interval: "1d", range: "1y" },
  "1h": { interval: "60m", range: "6mo" },
  "15m": { interval: "15m", range: "1mo" },
  "5m": { interval: "5m", range: "1mo" },
};

export type FilterOp = "above" | "below" | "equals" | "true" | "false" | "crossAbove" | "crossBelow";

export interface PineFilter {
  id: number;
  column: string;
  op: FilterOp;
  value: number;
}

export interface PineColumn {
  key: string;
  label: string;
  alert: boolean;
}

export interface PineRow {
  symbol: string;
  price: number | null;
  change: number | null;
  values: Record<string, number | null>;
  before: Record<string, number | null>;
  flags: Record<string, boolean>;
  error: string | null;
}

export interface PineSettings {
  script: number | null;
  list: string;
  interval: Timeframe;
  filters: PineFilter[];
}

export const DEFAULT_SETTINGS: PineSettings = { script: null, list: "watchlist", interval: "1d", filters: [] };

export const PLOT_OPS: FilterOp[] = ["above", "below", "equals", "crossAbove", "crossBelow"];
export const ALERT_OPS: FilterOp[] = ["true", "false"];
export const OP_LABEL: Record<FilterOp, string> = {
  above: "above",
  below: "below",
  equals: "equals",
  true: "is true",
  false: "is false",
  crossAbove: "crossed above",
  crossBelow: "crossed below",
};

export function scannable(src: string): boolean {
  return pineKind(src) === "indicator" && !/^\s*library\s*\(/m.test(src);
}

export function scannableSymbol(symbol: string): boolean {
  return !isCsvSymbol(symbol) && !isCombo(symbol);
}

export function scanList(symbols: string[]): string[] {
  return [...new Set(symbols.map((s) => s.trim()).filter((s) => s && scannableSymbol(s)))];
}

export function columnsOf(ind: PineIndicator): PineColumn[] {
  const plots = ind.plots.map((p) => ({ key: `p:${p.title}`, label: p.title, alert: false }));
  const alerts = ind.alerts.map((a) => ({ key: `a:${a.title}`, label: a.title, alert: true }));
  return [...plots, ...alerts].filter((c, i, all) => all.findIndex((x) => x.key === c.key) === i);
}

function lastTwo(values: readonly (number | null)[]): [number | null, number | null] {
  let last: number | null = null;
  for (let i = values.length - 1; i >= 0; i--) {
    const v = values[i];
    if (v == null || !Number.isFinite(v)) continue;
    if (last == null) last = v;
    else return [last, v];
  }
  return [last, null];
}

export function failedRow(symbol: string, error: string): PineRow {
  return { symbol, price: null, change: null, values: {}, before: {}, flags: {}, error };
}

export function buildRow(symbol: string, candles: readonly Candle[], ind: PineIndicator): PineRow {
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const values: Record<string, number | null> = {};
  const before: Record<string, number | null> = {};
  const flags: Record<string, boolean> = {};
  for (const p of ind.plots) {
    const key = `p:${p.title}`;
    if (key in values) continue;
    [values[key], before[key]] = lastTwo(p.values);
  }
  for (const a of ind.alerts) {
    const key = `a:${a.title}`;
    if (!(key in flags)) flags[key] = a.last;
  }
  return {
    symbol,
    price: last ? last.c : null,
    change: last && prev && prev.c !== 0 ? ((last.c - prev.c) / prev.c) * 100 : null,
    values,
    before,
    flags,
    error: null,
  };
}

export function filterValid(f: PineFilter, columns: readonly PineColumn[]): boolean {
  const col = columns.find((c) => c.key === f.column);
  if (!col) return false;
  if (col.alert) return f.op === "true" || f.op === "false";
  return PLOT_OPS.includes(f.op) && Number.isFinite(f.value);
}

function same(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
}

export function matches(row: PineRow, f: PineFilter): boolean {
  if (row.error) return false;
  if (f.op === "true" || f.op === "false") return f.column in row.flags && row.flags[f.column] === (f.op === "true");
  const v = row.values[f.column];
  if (v == null) return false;
  switch (f.op) {
    case "above":
      return v > f.value;
    case "below":
      return v < f.value;
    case "equals":
      return same(v, f.value);
    case "crossAbove":
    case "crossBelow": {
      const p = row.before[f.column];
      if (p == null) return false;
      return f.op === "crossAbove" ? p <= f.value && v > f.value : p >= f.value && v < f.value;
    }
    default:
      return false;
  }
}

export function applyFilters(rows: readonly PineRow[], filters: readonly PineFilter[], columns: readonly PineColumn[]): PineRow[] {
  const active = filters.filter((f) => filterValid(f, columns));
  return rows.filter((r) => !r.error && active.every((f) => matches(r, f)));
}

function sortValue(row: PineRow, key: string): number | string | null {
  if (row.error) return null;
  if (key === "symbol") return row.symbol;
  if (key === "price") return row.price;
  if (key === "change") return row.change;
  if (key in row.flags) return row.flags[key] ? 1 : 0;
  return row.values[key] ?? null;
}

export function sortRows(rows: readonly PineRow[], key: string | null, dir: "asc" | "desc"): PineRow[] {
  if (!key) return [...rows];
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if (x == null || y == null) return x == null && y == null ? a.symbol.localeCompare(b.symbol) : x == null ? 1 : -1;
    const c = typeof x === "string" || typeof y === "string" ? String(x).localeCompare(String(y)) : x - y;
    return c * sign || a.symbol.localeCompare(b.symbol);
  });
}

export function cell(row: PineRow, col: PineColumn): string {
  if (row.error) return "";
  if (col.alert) return col.key in row.flags ? (row.flags[col.key] ? "●" : "○") : "—";
  const v = row.values[col.key];
  return v == null ? "—" : num(v);
}

export function cleanSettings(v: unknown): PineSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const interval = TIMEFRAMES.find((t) => t.id === o.interval)?.id ?? DEFAULT_SETTINGS.interval;
  const list = typeof o.list === "string" && o.list ? o.list.slice(0, 80) : DEFAULT_SETTINGS.list;
  const script = typeof o.script === "number" && Number.isInteger(o.script) ? o.script : null;
  const ops = Object.keys(OP_LABEL);
  const filters = (Array.isArray(o.filters) ? o.filters : []).slice(0, MAX_FILTERS).flatMap((raw, i): PineFilter[] => {
    const f = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    if (typeof f.column !== "string" || typeof f.op !== "string" || !ops.includes(f.op)) return [];
    return [{ id: i, column: f.column, op: f.op as FilterOp, value: typeof f.value === "number" && Number.isFinite(f.value) ? f.value : 0 }];
  });
  return { script, list, interval, filters };
}
