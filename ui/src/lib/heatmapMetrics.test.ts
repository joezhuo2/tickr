import { describe, expect, it } from "vitest";
import { heatColor } from "./heatmap";
import { DEFAULT_HEAT_PREFS, cleanHeatPrefs, metricOf, needsPerf, sizeWeights, tileColor } from "./heatmapMetrics";
import type { HeatQuote } from "./types";

const q = (symbol: string, extra: Partial<HeatQuote> = {}): HeatQuote => ({
  symbol,
  name: symbol,
  sector: "Tech",
  price: 10,
  change_pct: 1,
  market_cap: 100,
  ...extra,
});

describe("cleanHeatPrefs", () => {
  it("keeps known values and falls back otherwise", () => {
    expect(cleanHeatPrefs({ index: "ndx", size: "volume", color: "perf_1m" })).toEqual({ index: "ndx", size: "volume", color: "perf_1m" });
    expect(cleanHeatPrefs({ index: "dow", size: "x", color: "market_cap" })).toEqual(DEFAULT_HEAT_PREFS);
    expect(cleanHeatPrefs(undefined)).toEqual(DEFAULT_HEAT_PREFS);
  });
});

describe("needsPerf", () => {
  it("is true when size or color uses 1W or 1M", () => {
    expect(needsPerf({ size: "market_cap", color: "change" })).toBe(false);
    expect(needsPerf({ size: "perf_1w", color: "change" })).toBe(true);
    expect(needsPerf({ size: "volume", color: "perf_1m" })).toBe(true);
  });
});

describe("metricOf", () => {
  it("reads the chosen metric and treats missing values as null", () => {
    const r = q("A", { change_pct: -2, perf_1w: 4, volume: 5e6 });
    expect(metricOf(r, "change")).toBe(-2);
    expect(metricOf(r, "perf_1w")).toBe(4);
    expect(metricOf(r, "perf_1m")).toBeNull();
    expect(metricOf(r, "volume")).toBe(5e6);
    expect(metricOf(q("B", { volume: Number.NaN }), "volume")).toBeNull();
  });
});

describe("sizeWeights", () => {
  it("uses raw market cap or volume", () => {
    const rows = [q("A", { market_cap: 50, volume: 3 }), q("B", { market_cap: 20, volume: null })];
    expect([...sizeWeights(rows, "market_cap")]).toEqual([["A", 50], ["B", 20]]);
    expect([...sizeWeights(rows, "volume")]).toEqual([["A", 3], ["B", 0]]);
  });

  it("sizes performance by magnitude with a floor", () => {
    const rows = [q("A", { perf_1w: -10 }), q("B", { perf_1w: 0.5 }), q("C", { perf_1w: null })];
    const w = sizeWeights(rows, "perf_1w");
    expect(w.get("A")).toBe(10);
    expect(w.get("B")).toBeCloseTo(1.5);
    expect(w.get("C")).toBe(0);
  });

  it("gives equal tiles when nothing moved", () => {
    const w = sizeWeights([q("A", { change_pct: 0 }), q("B", { change_pct: 0 })], "change");
    expect([...w.values()]).toEqual([1, 1]);
  });
});

describe("tileColor", () => {
  it("uses the heat scale with a wider clamp for longer windows", () => {
    expect(tileColor(q("A", { change_pct: 5 }), "change", 0)).toBe(heatColor(5, 5));
    expect(tileColor(q("A", { perf_1m: 10 }), "perf_1m", 0)).toBe(heatColor(10, 20));
    expect(tileColor(undefined, "change", 0)).toBe("var(--surface)");
  });

  it("shades volume on a log scale", () => {
    expect(tileColor(q("A", { volume: 1e6 }), "volume", 1e6)).toBe("color-mix(in srgb, var(--accent) 60%, var(--surface))");
    expect(tileColor(q("A", { volume: 1e3 }), "volume", 1e6)).toMatch(/var\(--accent\) (2\d|3\d)%/);
    expect(tileColor(q("A", { volume: null }), "volume", 1e6)).toBe("var(--surface)");
  });
});
