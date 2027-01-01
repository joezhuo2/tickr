import { heatColor } from "./heatmap";
import type { HeatQuote } from "../types";

export const HEAT_INDEXES = [
  { id: "sp500", label: "S&P 500" },
  { id: "ndx", label: "Nasdaq 100" },
  { id: "russell1000", label: "Russell 1000" },
  { id: "crypto", label: "Crypto" },
  { id: "etf", label: "ETFs" },
] as const;
export type HeatIndex = (typeof HEAT_INDEXES)[number]["id"];
export type HeatUniverse = HeatIndex | `custom:${string}`;

export type HeatColorBy = "change" | "perf_1w" | "perf_1m" | "volume";
export type HeatSizeBy = "market_cap" | "dollar_volume" | "equal" | "custom" | HeatColorBy;

export const COLOR_BY: { id: HeatColorBy; label: string; clamp: number }[] = [
  { id: "change", label: "Day change", clamp: 5 },
  { id: "perf_1w", label: "1W performance", clamp: 10 },
  { id: "perf_1m", label: "1M performance", clamp: 20 },
  { id: "volume", label: "Volume", clamp: 0 },
];
export const SIZE_BY: { id: HeatSizeBy; label: string }[] = [
  { id: "market_cap", label: "Market cap" },
  { id: "dollar_volume", label: "Dollar volume" },
  { id: "equal", label: "Equal" },
  { id: "custom", label: "Custom weights" },
  ...COLOR_BY.map(({ id, label }) => ({ id, label })),
];

export interface HeatPrefs {
  index: HeatUniverse;
  size: HeatSizeBy;
  color: HeatColorBy;
}

export const HEAT_PREFS_KEY = "tickr.heatmapPrefs";
export const DEFAULT_HEAT_PREFS: HeatPrefs = { index: "sp500", size: "market_cap", color: "change" };
const MIN_SHARE = 0.15;
const VOLUME_MAX_MIX = 60;

export function cleanHeatPrefs(v: unknown): HeatPrefs {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const custom = typeof o.index === "string" && /^custom:[a-z0-9]{1,24}$/.test(o.index) ? (o.index as HeatUniverse) : undefined;
  return {
    index: custom ?? HEAT_INDEXES.find((x) => x.id === o.index)?.id ?? DEFAULT_HEAT_PREFS.index,
    size: SIZE_BY.find((x) => x.id === o.size)?.id ?? DEFAULT_HEAT_PREFS.size,
    color: COLOR_BY.find((x) => x.id === o.color)?.id ?? DEFAULT_HEAT_PREFS.color,
  };
}

export function needsPerf(prefs: Pick<HeatPrefs, "size" | "color">): boolean {
  return [prefs.size, prefs.color].some((m) => m === "perf_1w" || m === "perf_1m");
}

export function metricOf(r: HeatQuote, m: HeatSizeBy): number | null {
  const v = m === "change" ? r.change_pct : m === "dollar_volume" ? (r.volume ?? NaN) * r.price : m === "equal" || m === "custom" ? 1 : r[m];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function sizeWeights(rows: HeatQuote[], size: HeatSizeBy, custom?: Map<string, number>): Map<string, number> {
  if (size === "custom") return new Map(rows.map((r) => [r.symbol, custom?.get(r.symbol) ?? 1]));
  if (size === "market_cap" || size === "volume" || size === "dollar_volume" || size === "equal") return new Map(rows.map((r) => [r.symbol, Math.max(0, metricOf(r, size) ?? 0)]));
  const mags = rows.map((r) => Math.abs(metricOf(r, size) ?? 0));
  const floor = Math.max(0, ...mags) * MIN_SHARE;
  return new Map(rows.map((r, i) => [r.symbol, metricOf(r, size) == null ? 0 : Math.max(mags[i], floor) || 1]));
}

function volumeColor(v: number | null, maxVolume: number): string {
  if (v == null || !(v > 0) || !(maxVolume > 1)) return "var(--surface)";
  const mix = Math.round((Math.log(1 + v) / Math.log(1 + maxVolume)) * VOLUME_MAX_MIX);
  return mix > 0 ? `color-mix(in srgb, var(--accent) ${mix}%, var(--surface))` : "var(--surface)";
}

export function tileColor(r: HeatQuote | undefined, color: HeatColorBy, maxVolume: number): string {
  if (!r) return "var(--surface)";
  const v = metricOf(r, color);
  if (color !== "volume") return heatColor(v, COLOR_BY.find((c) => c.id === color)?.clamp);
  return volumeColor(v, maxVolume);
}

export function legendStops(color: HeatColorBy): { color: string; label: string }[] {
  if (color === "volume") return [0, 0.25, 0.5, 0.75, 1].map((f, i) => ({ color: volumeColor(1e6 ** f, 1e6), label: i === 0 ? "Low" : i === 4 ? "High" : "" }));
  const clamp = COLOR_BY.find((c) => c.id === color)?.clamp ?? 5;
  return [-1, -0.5, 0, 0.5, 1].map((f) => ({ color: heatColor(f * clamp, clamp), label: `${f > 0 ? "+" : ""}${f * clamp}%` }));
}
