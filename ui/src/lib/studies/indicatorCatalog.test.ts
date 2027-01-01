import { describe, expect, it } from "vitest";
import { hasAnalyzeLines, mergeAnalyze } from "./analyzeMerge";
import { INDICATOR_CATEGORIES, INDICATOR_FILTERS, bulkConfig, cleanIds, filterIndicators, flipId, indicatorCatalog } from "./indicatorCatalog";
import { MTF_FRAMES, mtfDue, mtfKey, mtfPut, type MtfEntry } from "./mtf";
import { patternOn } from "./indicators";
import { STUDIES, type StudyId } from "./studies";
import { cleanSettings, defaultSettings, studyInstances } from "./studySettings";
import { applyTemplate, captureTemplate } from "./templates";
import type { IndicatorConfig, IndicatorPreset } from "../types";

const config = (): IndicatorConfig => ({
  sma: [{ length: 20, color: "#123456", visible: true }, { length: 50, color: "", visible: true }, { length: 200, color: "", visible: false }],
  ema: [{ length: 9, color: "", visible: true }],
  bollinger: { length: 20, k: 2, color: "", visible: true },
  vwap: { color: "", visible: true }, vwap_bands: 0, volume_profile: false, opening_range: { minutes: 15, extension: 1, color: "", visible: false }, levels: { color: "", visible: false }, volume_ma: { length: 20, color: "", visible: true }, rsi: { length: 7, color: "", visible: true },
  macd: { fast: 8, slow: 21, signal: 5, color: "", signal_color: "", visible: true },
  fib: true, targets: true, patterns: true, keep_analysis: false, chart_patterns: true, chart_patterns_off: [], patterns_off: [], patterns_on: [],
});
const none = () => Object.fromEntries(STUDIES.map((s) => [s.id, false])) as Record<StudyId, boolean>;

describe("indicator catalog", () => {
  const items = indicatorCatalog([{ id: 3, name: "My RSI" }]);

  it("gives every study a category and lists Analyze layers and scripts", () => {
    expect(STUDIES.every((s) => INDICATOR_CATEGORIES.includes(s.category))).toBe(true);
    expect(items.find((x) => x.id === "analysis:bollinger")).toMatchObject({ category: "Volatility", kind: "analysis" });
    expect(items.find((x) => x.id === "pine:3")).toMatchObject({ label: "My RSI", category: "Scripts" });
    expect(items.some((x) => x.id === "analysis:rsi" || x.id === "analysis:mas")).toBe(false);
    expect(items.find((x) => x.id === "patterns:hammer")).toMatchObject({ label: "Hammer", category: "Candlesticks", kind: "patterns" });
    expect(filterIndicators(items, "", "Chart patterns", []).every((x) => x.kind === "chart_patterns")).toBe(true);
  });

  it("filters by words and category and sorts favorites first", () => {
    expect(filterIndicators(items, "bollinger %", "All", []).map((x) => x.id)).toEqual(["study:bbpct"]);
    expect(filterIndicators(items, "", "Scripts", []).map((x) => x.id)).toEqual(["pine:3"]);
    const trend = filterIndicators(items, "", "Trend", ["study:kama"]);
    expect(trend[0].id).toBe("study:kama");
    expect(trend.every((x) => x.category === "Trend")).toBe(true);
    expect(filterIndicators(items, "", "Favorites", ["study:kama", "pine:3"]).map((x) => x.id)).toEqual(["study:kama", "pine:3"]);
    expect(filterIndicators(items, "momentum rsi", "All", []).map((x) => x.id)).toEqual(["study:stochrsi", "study:rsi_study", "study:divergence", "study:crsi"]);
  });

  it("splits the catalog into active and inactive and keeps search working", () => {
    const active = new Set(["study:kama", "pine:3", "analysis:vwap"]);
    expect(INDICATOR_FILTERS.slice(0, 4)).toEqual(["All", "Active", "Inactive", "Favorites"]);
    expect(filterIndicators(items, "", "Active", ["pine:3"], active).map((x) => x.id)).toEqual(["pine:3", "study:kama", "analysis:vwap"]);
    expect(filterIndicators(items, "vwap", "Active", [], active).map((x) => x.id)).toEqual(["analysis:vwap"]);
    const inactive = filterIndicators(items, "", "Inactive", [], active);
    expect(inactive).toHaveLength(items.length - 3);
    expect(inactive.some((x) => active.has(x.id))).toBe(false);
    expect(filterIndicators(items, "", "Active", [])).toEqual([]);
    expect(filterIndicators(items, "", "Inactive", [])).toHaveLength(items.length);
  });

  it("flips ids and cleans saved lists", () => {
    expect(flipId(["a"], "b")).toEqual(["a", "b"]);
    expect(flipId(["a", "b"], "a")).toEqual(["b"]);
    expect(flipId(["a"], "a", true)).toEqual(["a"]);
    expect(cleanIds(["sma-2", "sma-2", 4, "", "pine:1"])).toEqual(["sma-2", "pine:1"]);
    expect(cleanIds({ x: 1 })).toEqual([]);
  });
});

describe("Analyze lines into studies", () => {
  it("turns on one study per visible line and turns the Analyze lines off", () => {
    const c = config();
    expect(hasAnalyzeLines(c)).toBe(true);
    const m = mergeAnalyze(c, none(), defaultSettings());
    expect(hasAnalyzeLines(m.config)).toBe(false);
    expect(m.config.sma.map((l) => [l.length, l.color])).toEqual([[20, "#123456"], [50, ""], [200, ""]]);
    expect(m.config.bollinger.visible).toBe(true);
    const insts = studyInstances(m.on, m.settings).map((x) => [x.key, x.params.length ?? x.params.fast]);
    expect(insts).toEqual([["sma", 20], ["ema", 9], ["rsi_study", 7], ["macd_study", 8], ["sma-2", 50]]);
    expect(m.settings.macd_study).toMatchObject({ fast: 8, slow: 21, signal: 5 });
  });

  it("keeps studies already on and skips lines a study already draws", () => {
    const on = { ...none(), sma: true, rsi_study: true };
    const s = cleanSettings({ sma: { length: 50 } });
    const m = mergeAnalyze(config(), on, s);
    const smas = studyInstances(m.on, m.settings).filter((x) => x.study === "sma").map((x) => x.params.length);
    expect(smas).toEqual([50, 20]);
    expect(studyInstances(m.on, m.settings).filter((x) => x.study === "rsi_study").map((x) => x.params.length)).toEqual([14, 7]);
    expect(mergeAnalyze(m.config, m.on, m.settings).settings).toEqual(m.settings);
  });

  it("leaves everything alone when nothing Analyze-drawn is on", () => {
    const c = config();
    const quiet = { ...c, sma: c.sma.map((l) => ({ ...l, visible: false })), ema: [], rsi: { ...c.rsi, visible: false }, macd: { ...c.macd, visible: false } };
    const m = mergeAnalyze(quiet, none(), defaultSettings());
    expect(m.on).toEqual(none());
    expect(m.config).toEqual(quiet);
  });
});

describe("templates", () => {
  const scripts = [{ id: 1, on: true }, { id: 2, on: false }];

  it("saves studies, their settings and scripts' on/off and applies them back", () => {
    const s = cleanSettings({ kama: { length: 12 } });
    const extra = captureTemplate({ ...none(), kama: true }, s, scripts);
    expect(extra.studies).toEqual({ kama: true });
    const preset: IndicatorPreset = { name: "Swing", config: { ...config(), rsi: { ...config().rsi, visible: false }, macd: { ...config().macd, visible: false }, sma: [], ema: [] }, extra };
    const out = applyTemplate(preset, { ...none(), obv: true }, defaultSettings(), [{ id: 1, on: false }, { id: 2, on: true }, { id: 9, on: true }]);
    expect(out.on.kama).toBe(true);
    expect(out.on.obv).toBe(false);
    expect(out.settings.kama.length).toBe(12);
    expect([...out.pine]).toEqual([[1, true], [2, false]]);
  });

  it("loads an old preset without studies: keeps current studies and moves its RSI, MACD and MAs into them", () => {
    const old: IndicatorPreset = { name: "Old", config: config() };
    const out = applyTemplate(old, { ...none(), obv: true }, defaultSettings(), scripts);
    expect(out.on.obv).toBe(true);
    expect(out.on.rsi_study && out.on.macd_study && out.on.sma && out.on.ema).toBe(true);
    expect(hasAnalyzeLines(out.config)).toBe(false);
    expect(out.pine.size).toBe(0);
  });
});

describe("multi-timeframe cache", () => {
  const ok = (at: number): MtfEntry => ({ at, rating: { score: 10, bias: "bullish", confidence_label: "high" }, error: null });

  it("asks only for missing or stale timeframes per symbol", () => {
    let cache = new Map<string, MtfEntry>();
    expect(mtfDue(cache, "nvda", 0)).toEqual([...MTF_FRAMES]);
    for (const f of MTF_FRAMES) cache = mtfPut(cache, "NVDA", f.interval, ok(1000));
    expect(mtfDue(cache, "nvda", 1100)).toEqual([]);
    expect(mtfDue(cache, "NVDA", 1000 + 300).map((f) => f.label)).toEqual(["5m"]);
    expect(mtfDue(cache, "NVDA", 1000 + 3600).map((f) => f.label)).toEqual(["5m", "1h", "1D"]);
    expect(mtfDue(cache, "AAPL", 1100)).toHaveLength(4);
  });

  it("retries an error after a minute and keeps at most 64 entries", () => {
    let cache = mtfPut(new Map(), "X", "1wk", { at: 0, rating: null, error: "down" });
    expect(mtfDue(cache, "X", 59).map((f) => f.label)).not.toContain("1W");
    expect(mtfDue(cache, "X", 60).map((f) => f.label)).toContain("1W");
    cache = mtfPut(cache, "X", "1wk", ok(100));
    expect(mtfDue(cache, "X", 159).map((f) => f.label)).not.toContain("1W");
    for (let k = 0; k < 70; k++) cache = mtfPut(cache, `S${k}`, "1d", ok(0));
    expect(cache.size).toBe(64);
    expect(cache.has(mtfKey("S69", "1d"))).toBe(true);
    expect(cache.has(mtfKey("X", "1wk"))).toBe(false);
  });
});

describe("bulkConfig", () => {
  const items = indicatorCatalog([]);
  const candles = items.filter((x) => x.kind === "patterns");

  it("turns a whole pattern category off and on in one config", () => {
    const off = bulkConfig(config(), candles, false);
    expect(candles.every((x) => !patternOn(off, "patterns", x.id.slice(9)))).toBe(true);
    expect(off.patterns).toBe(true);
    const on = bulkConfig({ ...off, patterns: false }, candles, true);
    expect(candles.every((x) => patternOn(on, "patterns", x.id.slice(9)))).toBe(true);
  });

  it("turns the layer off without clearing its pattern picks", () => {
    const off = bulkConfig(config(), [items.find((x) => x.id === "analysis:patterns")!, ...candles], false);
    expect(off.patterns).toBe(false);
    expect(off.patterns_off).toEqual([]);
  });

  it("ignores studies and scripts", () => {
    expect(bulkConfig(config(), items.filter((x) => x.kind === "study"), true)).toEqual(config());
  });
});
