import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, cleanPrefs } from "./prefs";
import { applyLocal, collectLocal, parseLocal } from "./backupLocal";

describe("prefs", () => {
  it("keeps listed values and falls back to defaults for anything else", () => {
    expect(cleanPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(cleanPrefs("x")).toEqual(DEFAULT_PREFS);
    const custom = { max_candles: 100_000, live_candles: false, refresh_secs: 15, sweep_runs: 2500, compare_max: 8, pattern_min_bars: 50, symbol_memory: true, session_breaks: true, invert_scale: true, hilo_labels: true, bidask_labels: false, bidask_lines: true, axis_zone: "Asia/Tokyo", clock: "12", date_order: "dmy", home_currency: "EUR", adjusted: true, grid: false, watermark: true, hover_peek: false };
    expect(cleanPrefs(custom)).toEqual(custom);
    expect(cleanPrefs({ max_candles: 123, live_candles: "no", refresh_secs: "15", sweep_runs: 1e9, compare_max: -1, pattern_min_bars: NaN, extra: 1, session_breaks: 1, axis_zone: "Nowhere/Land", clock: "13", date_order: "dym", home_currency: "XXX" })).toEqual(DEFAULT_PREFS);
    expect(cleanPrefs({ max_candles: 50_000 })).toEqual({ ...DEFAULT_PREFS, max_candles: 50_000 });
  });

  it("round-trips through a backup", () => {
    const data = new Map<string, string>([["tickr.prefs", JSON.stringify({ ...DEFAULT_PREFS, compare_max: 6, junk: true })]]);
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
    const local = collectLocal(store);
    expect(local.prefs).toEqual({ ...DEFAULT_PREFS, compare_max: 6 });
    const parsed = parseLocal(JSON.stringify({ local }));
    data.clear();
    applyLocal(store, parsed);
    expect(JSON.parse(data.get("tickr.prefs") ?? "null")).toEqual({ ...DEFAULT_PREFS, compare_max: 6 });
  });
});
