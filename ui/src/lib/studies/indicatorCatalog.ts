import { OVERLAY_TOGGLES, toggleOverlay, togglePattern } from "./indicators";
import { CHART_PATTERN_INFO, CHART_PATTERN_KINDS, PATTERN_INFO, PATTERN_KINDS } from "./patternInfo";
import { STUDIES } from "./studies";
import type { IndicatorConfig, Overlays } from "../types";

export const INDICATOR_CATEGORIES = ["Trend", "Momentum", "Volume", "Volatility", "Levels", "Patterns", "Candlesticks", "Chart patterns", "Fundamentals", "Scripts"] as const;
export type IndicatorCategory = (typeof INDICATOR_CATEGORIES)[number];
export type IndicatorFilter = IndicatorCategory | "All" | "Active" | "Inactive" | "Favorites";
export const INDICATOR_FILTERS: readonly IndicatorFilter[] = ["All", "Active", "Inactive", "Favorites", ...INDICATOR_CATEGORIES];

export const ANALYSIS_CATEGORIES: Partial<Record<keyof Overlays, IndicatorCategory>> = {
  bollinger: "Volatility", vwap: "Volume", opening_range: "Levels", levels: "Levels", volume_ma: "Volume", volume_profile: "Volume",
  fib: "Levels", targets: "Levels", patterns: "Patterns", chart_patterns: "Patterns",
};

export interface IndicatorItem { id: string; label: string; category: IndicatorCategory; kind: "study" | "analysis" | "pine" | "patterns" | "chart_patterns" }

export function indicatorCatalog(scripts: readonly { id: number; name: string }[]): IndicatorItem[] {
  return [
    ...STUDIES.map((s): IndicatorItem => ({ id: `study:${s.id}`, label: s.label, category: s.category, kind: "study" })),
    ...OVERLAY_TOGGLES.flatMap((o): IndicatorItem[] => (ANALYSIS_CATEGORIES[o.key] ? [{ id: `analysis:${o.key}`, label: o.label, category: ANALYSIS_CATEGORIES[o.key]!, kind: "analysis" }] : [])),
    ...PATTERN_KINDS.map((k): IndicatorItem => ({ id: `patterns:${k}`, label: PATTERN_INFO[k].name, category: "Candlesticks", kind: "patterns" })),
    ...CHART_PATTERN_KINDS.map((k): IndicatorItem => ({ id: `chart_patterns:${k}`, label: CHART_PATTERN_INFO[k].name, category: "Chart patterns", kind: "chart_patterns" })),
    ...scripts.map((s): IndicatorItem => ({ id: `pine:${s.id}`, label: s.name, category: "Scripts", kind: "pine" })),
  ];
}

export function filterIndicators(items: readonly IndicatorItem[], query: string, filter: IndicatorFilter, favorites: readonly string[], active: ReadonlySet<string> = new Set()): IndicatorItem[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const fav = new Set(favorites);
  const keep = (x: IndicatorItem) =>
    filter === "All" ? true : filter === "Favorites" ? fav.has(x.id) : filter === "Active" ? active.has(x.id) : filter === "Inactive" ? !active.has(x.id) : x.category === filter;
  const shown = items.filter((x) => {
    if (!keep(x)) return false;
    const text = `${x.label} ${x.category} ${x.id.split(":")[1]}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  return [...shown.filter((x) => fav.has(x.id)), ...shown.filter((x) => !fav.has(x.id))];
}

export function flipId(list: readonly string[], id: string, on = !list.includes(id)): string[] {
  const rest = list.filter((x) => x !== id);
  return on ? [...rest, id] : rest;
}

export function cleanIds(v: unknown, max = 500): string[] {
  return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 80))].slice(0, max) : [];
}

export const BULK_LIMIT = 40;

export function bulkConfig(c: IndicatorConfig, items: readonly IndicatorItem[], on: boolean): IndicatorConfig {
  const ref = (x: IndicatorItem) => x.id.slice(x.id.indexOf(":") + 1);
  const layers = new Set(items.filter((x) => x.kind === "analysis").map(ref));
  return items.reduce((next, x) => {
    if (x.kind === "analysis") return toggleOverlay(next, ref(x) as keyof Overlays, on);
    if ((x.kind === "patterns" || x.kind === "chart_patterns") && (on || !layers.has(x.kind))) return togglePattern(next, x.kind, ref(x), on);
    return next;
  }, c);
}
