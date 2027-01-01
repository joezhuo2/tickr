import { detectChartPatterns } from "../studies/chartPatterns";
import { isMarketUniverse, type MarketUniverse } from "./marketUniverse";
import { CHART_PATTERN_KINDS, OPT_IN_PATTERNS, isChartPatternKind } from "../studies/patternInfo";
import type { Candle, ScreenRow, ScreenRule } from "../types";

const ADDED_KINDS = CHART_PATTERN_KINDS.filter((k) => OPT_IN_PATTERNS.has(k));

export const UNIVERSES = [
  { id: "watchlist", label: "Watchlist" },
  { id: "sp500", label: "S&P 500" },
  { id: "ndx", label: "Nasdaq 100" },
  { id: "russell1000", label: "Russell 1000" },
  { id: "crypto", label: "Crypto" },
  { id: "forex", label: "Forex" },
] as const;
export type Universe = (typeof UNIVERSES)[number]["id"];
export type ScreenUniverse = Universe | MarketUniverse;

export const TIMEFRAMES = [
  { id: "1d", label: "Daily", bars: "daily bars" },
  { id: "1h", label: "1h", bars: "1h bars" },
  { id: "15m", label: "15m", bars: "15m bars" },
  { id: "5m", label: "5m", bars: "5m bars" },
] as const;
export type Timeframe = (typeof TIMEFRAMES)[number]["id"];

export const REFRESHES = [
  { secs: 0, label: "Off" },
  { secs: 60, label: "1 min" },
  { secs: 300, label: "5 min" },
  { secs: 900, label: "15 min" },
] as const;

export interface ScreenOptions {
  universe: ScreenUniverse;
  interval: Timeframe;
  refresh: number;
  alert: boolean;
}

export const OPTIONS_KEY = "tickr.screenOptions";
export const DEFAULT_OPTIONS: ScreenOptions = { universe: "watchlist", interval: "1d", refresh: 0, alert: false };
const RECENT_BARS = 5;

export function cleanScreenOptions(v: unknown, legacyUniverse?: string | null): ScreenOptions {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const wanted = String(o.universe ?? legacyUniverse ?? "");
  const universe = UNIVERSES.find((u) => u.id === wanted)?.id ?? (isMarketUniverse(wanted) ? wanted : DEFAULT_OPTIONS.universe);
  const interval = TIMEFRAMES.find((t) => t.id === o.interval)?.id ?? DEFAULT_OPTIONS.interval;
  const refresh = REFRESHES.find((r) => r.secs === o.refresh)?.secs ?? DEFAULT_OPTIONS.refresh;
  return { universe, interval, refresh, alert: o.alert === true };
}

export function needsBars(rules: ScreenRule[]): boolean {
  return rules.some((r) => r.kind === "pattern" && (r.values ?? []).some(isChartPatternKind));
}

export function recentChartPatterns(bars: readonly Candle[]): string[] {
  return [...new Set([...detectChartPatterns(bars), ...detectChartPatterns(bars, ADDED_KINDS)].filter((p) => p.end >= bars.length - RECENT_BARS).map((p) => p.kind))];
}

export function withChartPatterns(row: ScreenRow): ScreenRow {
  const { bars, ...rest } = row;
  if (!bars?.length) return rest;
  return { ...rest, patterns: [...new Set([...(row.patterns ?? []), ...recentChartPatterns(bars)])] };
}

export function newMatches(previous: ReadonlySet<string> | null, current: readonly string[]): string[] {
  return previous ? current.filter((s) => !previous.has(s)) : [];
}

export function matchAlert(symbols: readonly string[], screen: string): { title: string; body: string; symbol?: string } {
  const name = screen.trim() || "Screener";
  const shown = symbols.slice(0, 5).join(", ");
  const more = symbols.length > 5 ? ` and ${symbols.length - 5} more` : "";
  return {
    title: `tickr · ${name}: ${symbols.length === 1 ? "new match" : `${symbols.length} new matches`}`,
    body: `${shown}${more} now match${symbols.length === 1 ? "es" : ""} the screen.`,
    symbol: symbols.length === 1 ? symbols[0] : undefined,
  };
}
