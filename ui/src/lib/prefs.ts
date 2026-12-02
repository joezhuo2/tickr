import { isZone } from "./session";

export interface Prefs {
  max_candles: number;
  live_candles: boolean;
  refresh_secs: number;
  sweep_runs: number;
  compare_max: number;
  pattern_min_bars: number;
  symbol_memory: boolean;
  session_breaks: boolean;
  invert_scale: boolean;
  hilo_labels: boolean;
  axis_zone: string;
  adjusted: boolean;
  grid: boolean;
  watermark: boolean;
}

export const DEFAULT_PREFS: Prefs = { max_candles: 20_000, live_candles: true, refresh_secs: 60, sweep_runs: 400, compare_max: 4, pattern_min_bars: 20, symbol_memory: false, session_breaks: false, invert_scale: false, hilo_labels: false, axis_zone: "", adjusted: false, grid: true, watermark: false };

export const PREF_OPTIONS = {
  max_candles: [10_000, 20_000, 50_000, 100_000, 200_000],
  refresh_secs: [15, 30, 60, 120, 300],
  sweep_runs: [100, 400, 1000, 2500],
  compare_max: [2, 4, 6, 8],
  pattern_min_bars: [10, 20, 30, 50],
} as const;

export const STREAM_MS_OPTIONS = [100, 250, 500, 1000, 2000];

export function cleanPrefs(v: unknown): Prefs {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_PREFS };
  for (const key of Object.keys(PREF_OPTIONS) as (keyof typeof PREF_OPTIONS)[]) {
    if ((PREF_OPTIONS[key] as readonly unknown[]).includes(o[key])) out[key] = o[key] as number;
  }
  for (const key of ["live_candles", "symbol_memory", "session_breaks", "invert_scale", "hilo_labels", "adjusted", "grid", "watermark"] as const) {
    if (typeof o[key] === "boolean") out[key] = o[key];
  }
  if (typeof o.axis_zone === "string" && isZone(o.axis_zone)) out.axis_zone = o.axis_zone;
  return out;
}
