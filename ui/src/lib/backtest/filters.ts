import { withParam, type Rules, type Side } from "./backtest";
import { check } from "../options/strategy";

export type Applies = Side | "both";

export interface Filter {
  id: number;
  label: string;
  expr: string;
  on: boolean;
  applies: Applies;
}

export type Preset = Omit<Filter, "id" | "on">;

export const PRESETS: Preset[] = [
  { label: "RSI not overbought", expr: "rsi(14) < 70", applies: "long" },
  { label: "RSI not oversold", expr: "rsi(14) > 30", applies: "short" },
  { label: "Above SMA 200", expr: "close > sma(200)", applies: "long" },
  { label: "Below SMA 200", expr: "close < sma(200)", applies: "short" },
  { label: "Volume above 20-bar average", expr: "volume > volume_sma(20)", applies: "both" },
  { label: "Volatility floor (ATR above 1% of price)", expr: "atr(14) / close > 0.01", applies: "both" },
  { label: "Volatility ceiling (ATR below 5% of price)", expr: "atr(14) / close < 0.05", applies: "both" },
  { label: "Trending (ADX above 20)", expr: "adx(14) > 20", applies: "both" },
  { label: "Session window 10:00 to 15:30", expr: "time >= 1000 and time < 1530", applies: "both" },
  { label: "Above VWAP", expr: "close > vwap", applies: "long" },
  { label: "Below VWAP", expr: "close < vwap", applies: "short" },
];

const NUMBER = /\d+(?:\.\d+)?/g;

export function addFilter(filters: readonly Filter[], preset: Preset): Filter[] {
  const id = filters.reduce((m, f) => Math.max(m, f.id), 0) + 1;
  return [...filters, { ...preset, id, on: true }];
}

export function filterError(f: Filter): string | null {
  return check(f.expr);
}

export function filtersError(filters: readonly Filter[]): string | null {
  const bad = filters.find((f) => f.on && filterError(f));
  return bad ? `Filter ${bad.label || bad.expr}: ${filterError(bad)}` : null;
}

const live = (filters: readonly Filter[], side: Side) => filters.filter((f) => f.on && (f.applies === "both" || f.applies === side) && !filterError(f));

const gate = (text: string | undefined, fs: readonly Filter[]) => (text?.trim() && fs.length ? [text, ...fs.map((f) => f.expr)].map((s) => `(${s.trim()})`).join(" and ") : text);

export function applyFilters(rules: Rules, filters: readonly Filter[]): Rules {
  const entrySide: Side = rules.side === "short" ? "short" : "long";
  const out = { ...rules, entry: gate(rules.entry, live(filters, entrySide)) ?? "" };
  if (rules.side === "both") out.short_entry = gate(rules.short_entry, live(filters, "short"));
  return out;
}

export function filtered(rules: Rules, filters: readonly Filter[]): boolean {
  const out = applyFilters(rules, filters);
  return out.entry !== rules.entry || out.short_entry !== rules.short_entry;
}

export function withFilterParam(rules: Rules, filters: readonly Filter[], id: string, value: number): { rules: Rules; filters: Filter[] } {
  const [field, index] = id.split(":");
  const own = (rules.entry.match(NUMBER) ?? []).length;
  if (field !== "entry" || Number(index) < own || !rules.entry.trim()) return { rules: withParam(rules, id, value), filters: [...filters] };
  let k = Number(index) - own;
  const used = new Set(live(filters, rules.side === "short" ? "short" : "long").map((f) => f.id));
  return {
    rules,
    filters: filters.map((f) => {
      if (!used.has(f.id) || k < 0) return f;
      const n = (f.expr.match(NUMBER) ?? []).length;
      if (k >= n) return (k -= n), f;
      const at = k;
      k = -1;
      let i = 0;
      return { ...f, expr: f.expr.replace(NUMBER, (m) => (i++ === at ? String(value) : m)) };
    }),
  };
}

export function restoreFilters(v: unknown): Filter[] {
  if (!Array.isArray(v)) return [];
  const out: Filter[] = [];
  for (const f of v) {
    if (!f || typeof f !== "object" || typeof f.expr !== "string") continue;
    const applies: Applies = f.applies === "long" || f.applies === "short" ? f.applies : "both";
    const id = Number.isInteger(f.id) && !out.some((o) => o.id === f.id) ? f.id : out.reduce((m, o) => Math.max(m, o.id), 0) + 1;
    out.push({ id, label: typeof f.label === "string" ? f.label : "", expr: f.expr, on: f.on !== false, applies });
  }
  return out;
}
