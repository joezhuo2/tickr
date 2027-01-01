import { COLOR_BY, SIZE_BY, type HeatColorBy, type HeatSizeBy } from "./heatmapMetrics";
import type { Candle, Group, HeatQuote, WatchQuote } from "../types";

export interface HeatEntry {
  symbol: string;
  group: string;
  weight: number;
}

export interface HeatDef {
  name: string;
  entries: HeatEntry[];
  size: HeatSizeBy;
  color: HeatColorBy;
}

export interface SavedHeatmap extends HeatDef {
  id: string;
}

export const MAX_SYMBOLS = 300;
export const MAX_SAVED = 50;
export const CODE_PREFIX = "tickrhm1:";
export const UNGROUPED = "Symbols";
const MAX_CODE = 30_000;
const NAME_MAX = 60;
const GROUP_MAX = 40;
const MAX_WEIGHT = 1e6;
const SYMBOL = /^[A-Z0-9^][A-Z0-9.^=-]{0,14}$/;
const DAY = 86_400;

const clean = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
const cleanGroup = (s: string) => clean(s.replace(/[,;:=]/g, " ").replace(/\s+/g, " "), GROUP_MAX);

export function parseHeatList(text: string): HeatEntry[] {
  const out = new Map<string, HeatEntry>();
  const add = (raw: string, group: string) => {
    let s = raw.trim();
    let weight = 0;
    const w = /=(\d+(?:\.\d+)?)$/.exec(s);
    if (w) {
      weight = Math.min(MAX_WEIGHT, Number(w[1]));
      s = s.slice(0, w.index);
    }
    const i = s.indexOf(":");
    if (i >= 0) {
      group = s.slice(i + 1);
      s = s.slice(0, i);
    }
    s = s.trim().toUpperCase();
    if (SYMBOL.test(s) && (out.has(s) || out.size < MAX_SYMBOLS)) out.set(s, { symbol: s, group: cleanGroup(group), weight });
  };
  for (const line of text.split(/\r?\n/)) {
    const g = /^([^:,;=]+):\s+(.*)$/.exec(line.trim());
    if (g) {
      for (const t of g[2].split(/[,;\s]+/)) if (t) add(t, g[1]);
      continue;
    }
    for (const piece of line.split(/[,;]/)) {
      if (piece.includes(":")) add(piece, "");
      else for (const t of piece.split(/\s+/)) if (t) add(t, "");
    }
  }
  return [...out.values()];
}

export function heatListText(entries: HeatEntry[]): string {
  const groups = new Map<string, string[]>();
  for (const e of entries) {
    const list = groups.get(e.group) ?? [];
    list.push(e.weight ? `${e.symbol}=${e.weight}` : e.symbol);
    groups.set(e.group, list);
  }
  const loose = groups.get("");
  groups.delete("");
  return [...(loose ? [loose.join(", ")] : []), ...[...groups].map(([g, list]) => `${g}: ${list.join(", ")}`)].join("\n");
}

export function watchlistText(watchlist: string[], groups: Group[], group: string | null): string {
  const picked = group == null ? groups : groups.filter((g) => g.name === group);
  const grouped = new Set(picked.flatMap((g) => g.symbols));
  const loose = group == null ? watchlist.filter((s) => !grouped.has(s)) : [];
  return [...(loose.length ? [loose.join(", ")] : []), ...picked.filter((g) => g.symbols.length).map((g) => `${cleanGroup(g.name)}: ${g.symbols.join(", ")}`)].join("\n");
}

function checkDef(o: { name: unknown; entries: unknown[]; size: unknown; color: unknown }): HeatDef {
  if (typeof o.name !== "string" || !clean(o.name, NAME_MAX)) throw new Error("Missing name");
  if (!o.entries.length || o.entries.length > MAX_SYMBOLS) throw new Error(`Needs 1 to ${MAX_SYMBOLS} symbols`);
  const size = SIZE_BY.find((s) => s.id === o.size)?.id;
  const color = COLOR_BY.find((c) => c.id === o.color)?.id;
  if (!size || !color) throw new Error("Unknown metric");
  const seen = new Set<string>();
  const entries = o.entries.map((e) => {
    const [symbol, group, weight] = Array.isArray(e) ? e : [];
    if (typeof symbol !== "string" || !SYMBOL.test(symbol)) throw new Error("Bad symbol");
    if (seen.has(symbol)) throw new Error(`Duplicate symbol ${symbol}`);
    seen.add(symbol);
    if (typeof group !== "string" || group.length > GROUP_MAX) throw new Error("Bad group");
    if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0 || weight > MAX_WEIGHT) throw new Error("Bad weight");
    return { symbol, group: cleanGroup(group), weight };
  });
  return { name: clean(o.name, NAME_MAX), entries, size, color };
}

const tuples = (entries: HeatEntry[]) => entries.map((e) => [e.symbol, e.group, e.weight]);

export function encodeHeatCode(def: HeatDef): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ n: def.name, e: tuples(def.entries), s: def.size, c: def.color }));
  const b64 = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
  return CODE_PREFIX + b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeHeatCode(code: string): HeatDef {
  const t = code.trim();
  if (t.length > MAX_CODE) throw new Error("Code is too long");
  if (!t.startsWith(CODE_PREFIX)) throw new Error("Not a tickr heatmap code");
  const body = t.slice(CODE_PREFIX.length);
  if (!/^[A-Za-z0-9_-]+$/.test(body)) throw new Error("Code has invalid characters");
  let v: unknown;
  try {
    const bin = atob(body.replace(/-/g, "+").replace(/_/g, "/"));
    v = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch {
    throw new Error("Code is damaged");
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Code is damaged");
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.e)) throw new Error("Code is damaged");
  return checkDef({ name: o.n, entries: o.e, size: o.s, color: o.c });
}

export function cleanHeatDefs(v: unknown): SavedHeatmap[] {
  if (!Array.isArray(v)) return [];
  const out: SavedHeatmap[] = [];
  for (const x of v.slice(0, MAX_SAVED)) {
    if (!x || typeof x !== "object" || typeof x.id !== "string" || !/^[a-z0-9]{1,24}$/.test(x.id) || !Array.isArray(x.entries)) continue;
    if (out.some((h) => h.id === x.id)) continue;
    try {
      const entries = x.entries.map((e: Partial<HeatEntry> | null) => [e?.symbol, e?.group, e?.weight]);
      out.push({ id: x.id, ...checkDef({ name: x.name, entries, size: x.size, color: x.color }) });
    } catch {
      continue;
    }
  }
  return out;
}

export interface HeatDraft {
  id?: string;
  name: string;
  text: string;
  size?: HeatSizeBy;
  color?: HeatColorBy;
}

export function cleanHeatDraft(v: Record<string, unknown>, ids: string[]): HeatDraft | null {
  if (typeof v.name !== "string" || typeof v.text !== "string") return null;
  return {
    id: ids.find((id) => id === v.id),
    name: v.name,
    text: v.text,
    size: SIZE_BY.find((s) => s.id === v.size)?.id,
    color: COLOR_BY.find((c) => c.id === v.color)?.id,
  };
}

export function quoteRows(quotes: WatchQuote[], entries: { symbol: string; group: string; name?: string }[], caps: Map<string, number>): HeatQuote[] {
  const failure = quotes.find((w) => w.error)?.error;
  if (failure && quotes.every((w) => !w.quote)) throw failure;
  const bySymbol = new Map(quotes.map((w) => [w.symbol, w.quote]));
  return entries.flatMap((e) => {
    const q = bySymbol.get(e.symbol);
    if (!q || q.change_pct == null || !Number.isFinite(q.price)) return [];
    return [{ symbol: e.symbol, name: e.name || q.name || e.symbol, sector: e.group || UNGROUPED, price: q.price, change_pct: q.change_pct, market_cap: caps.get(e.symbol) ?? 0, volume: q.volume }];
  });
}

export function perfFromCandles(candles: Candle[]): { perf_1w: number | null; perf_1m: number | null } {
  const last = candles.at(-1);
  const over = (days: number) => {
    if (!last) return null;
    for (let i = candles.length - 1; i >= 0; i--) {
      const c = candles[i];
      if (c.t <= last.t - days * DAY) return c.c > 0 ? (last.c / c.c - 1) * 100 : null;
    }
    return null;
  };
  return { perf_1w: over(7), perf_1m: over(30) };
}
