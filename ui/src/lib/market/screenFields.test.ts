import { describe, expect, it } from "vitest";
import { blankRow } from "./marketUniverse";
import {
  CATALOGUE,
  cleanFieldColumns,
  fieldById,
  filterItems,
  formatValue,
  rankForBars,
  ruleOk,
  searchFields,
  sortByField,
  splitRules,
  toRule,
  uiOpOf,
  type Item,
} from "./screenFields";
import type { Candle } from "../types";

const START = Date.UTC(2021, 0, 4) / 1000;
const rising = (n: number): Candle[] =>
  Array.from({ length: n }, (_, i) => {
    const c = 100 + i * 0.5 + Math.sin(i / 3) * 2;
    return { t: START + i * 86_400, o: c - 0.3, h: c + 1, l: c - 1, c, v: 1_000_000 + (i % 7) * 50_000 } as Candle;
  });

const item = (extra: Partial<Item> = {}): Item => ({ ...blankRow("AAA"), ...extra });

describe("catalogue", () => {
  it("has at least 400 unique, saveable field ids", () => {
    const ids = CATALOGUE.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(400);
    expect(ids.every((id) => /^[a-z0-9_]{1,32}$/.test(id))).toBe(true);
    expect(CATALOGUE.every((f) => f.label && f.group && (f.stage === 1 || f.stage === 2))).toBe(true);
  });

  it("returns sane values on synthetic bars", () => {
    const daily = rising(800);
    const r = item({ daily, price: daily.at(-1)!.c });
    const v = (id: string) => fieldById(id)!.get(r) as number;
    expect(v("rsi_14")).toBeGreaterThan(0);
    expect(v("rsi_14")).toBeLessThan(100);
    expect(v("rsi")).toBe(v("rsi_14"));
    expect(v("perf_1y")).toBeGreaterThan(0);
    expect(v("perf_5y")).toBeNull();
    expect(v("from_high_52w")).toBeLessThanOrEqual(0);
    expect(v("from_low_52w")).toBeGreaterThan(0);
    expect(v("vs_sma200")).toBeGreaterThan(0);
    expect(v("atr_pct")).toBeGreaterThan(0);
    expect(v("hv_20")).toBeGreaterThan(0);
    expect(v("rel_volume")).toBeGreaterThan(0);
    expect(v("bbpct_20_2")).toEqual(expect.any(Number));
    expect(v("adx_14")).toBeGreaterThan(0);
    expect(v("stoch_k_14_3_3")).toBeGreaterThanOrEqual(0);
    expect(v("macd_hist")).toBe(v("macd_hist_12_26_9"));
    expect(fieldById("above_sma200")!.get(r)).toBe(true);
    expect(fieldById("sma50_above_sma200")!.get(r)).toBe(true);
    expect(typeof fieldById("pat_double_top")!.get(r)).toBe("boolean");
    expect(fieldById("cdl_doji")!.get(r)).toBeNull();
    expect(fieldById("cdl_doji")!.get(item({ patterns: ["doji"] }))).toBe(true);
    expect(fieldById("rsi_14")!.get(item())).toBeNull();
  });

  it("prefers scan values over bar fallbacks", () => {
    expect(fieldById("rsi")!.get(item({ rsi: 42, daily: rising(300) }))).toBe(42);
    expect(fieldById("market_cap")!.get(item({ market_cap: 5e9 }))).toBe(5);
    expect(fieldById("cap_size")!.get(item({ market_cap: 5e9 }))).toBe("Mid");
  });
});

describe("rules", () => {
  it("builds and validates every operator", () => {
    expect(ruleOk(toRule("above_sma50", "true", 0, 0, []))).toBe(true);
    expect(ruleOk(toRule("rsi_14", "equals", 50, 0, []))).toBe(true);
    expect(ruleOk(toRule("rsi_14", "between", 30, 70, []))).toBe(true);
    expect(ruleOk(toRule("industry", "is", 0, 0, []))).toBe(false);
    expect(ruleOk(toRule("industry", "any", 0, 0, ["Banks", "Software"]))).toBe(true);
    expect(ruleOk({ kind: "rsi", op: "below", value: 140 })).toBe(false);
    expect(ruleOk({ kind: "nope", op: "above", value: 1 })).toBe(false);
    expect(ruleOk({ kind: "sma", op: "above", value: 50 })).toBe(true);
    expect(uiOpOf(toRule("above_sma50", "false", 0, 0, []), fieldById("above_sma50"))).toBe("false");
    expect(uiOpOf(toRule("price", "equals", 3, 0, []), fieldById("price"))).toBe("equals");
  });

  it("filters, splits by stage and ranks survivors", () => {
    const a = item({ symbol: "A", price: 10, market_cap: 1e9, sector: "Technology", volume: 100 });
    const b = item({ symbol: "B", price: 50, market_cap: 9e9, sector: "Energy", volume: 10 });
    const c = item({ symbol: "C", price: 70, market_cap: null, volume: 1e6 });
    const rules = [toRule("price", "above", 20, 0, []), toRule("rsi", "below", 30, 0, [])];
    const { pre, post } = splitRules(rules, false);
    expect(pre.map((r) => r.kind)).toEqual(["price"]);
    expect(post.map((r) => r.kind)).toEqual(["rsi"]);
    expect(splitRules(rules, true).post).toEqual([]);
    expect(filterItems([a, b, c], pre).map((r) => r.symbol)).toEqual(["B", "C"]);
    expect(filterItems([a, b], [toRule("sector", "any", 0, 0, ["energy"])]).map((r) => r.symbol)).toEqual(["B"]);
    expect(rankForBars([a, b, c], 2).map((r) => r.symbol)).toEqual(["B", "A"]);
    expect(sortByField([a, b, c], "price", "desc").map((r) => r.symbol)).toEqual(["C", "B", "A"]);
    expect(sortByField([a, b, c], "market_cap", "asc").map((r) => r.symbol)).toEqual(["A", "B", "C"]);
  });

  it("formats and searches fields, and cleans columns", () => {
    expect(formatValue(fieldById("above_sma50")!, item())).toBe("—");
    expect(formatValue(fieldById("change")!, item({ change_pct: 1.234 }))).toBe("+1.23%");
    expect(formatValue(fieldById("price")!, item({ price: 1234.5 }))).toBe("1,234.50");
    expect(formatValue(fieldById("price")!, item({ symbol: "EURUSD=X", price: 1.0704 }))).toBe("1.07040");
    expect(formatValue(fieldById("price")!, item({ symbol: "SHIB-USD", price: 0.0000123 }))).toBe("0.00001230");
    expect(searchFields("golden cross").length).toBeGreaterThan(0);
    expect(searchFields("rsi 14").some((f) => f.id === "rsi_14")).toBe(true);
    expect(cleanFieldColumns(["bogus"])).toEqual(["price", "change", "rsi"]);
    expect(cleanFieldColumns(["hv_20", "hv_20", "x"])).toEqual(["hv_20"]);
  });
});
