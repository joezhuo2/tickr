import { describe, expect, it } from "vitest";
import {
  CODE_PREFIX,
  MAX_SYMBOLS,
  cleanHeatDefs,
  decodeHeatCode,
  encodeHeatCode,
  heatListText,
  parseHeatList,
  perfFromCandles,
  cleanHeatDraft,
  quoteRows,
  watchlistText,
  type HeatDef,
} from "./customHeatmap";
import { ETF_UNIVERSE } from "./etfUniverse";
import type { Quote, WatchQuote } from "../types";

const def: HeatDef = {
  name: "Mega caps ✓",
  entries: [
    { symbol: "AAPL", group: "Big Tech", weight: 3 },
    { symbol: "MSFT", group: "Big Tech", weight: 0 },
    { symbol: "BRK-B", group: "", weight: 0 },
    { symbol: "EURUSD=X", group: "FX", weight: 1.5 },
  ],
  size: "custom",
  color: "perf_1w",
};

const code = (o: unknown) => CODE_PREFIX + btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

describe("parseHeatList", () => {
  it("reads plain lists, TICKER:Group, Group: lines and weights", () => {
    const got = parseHeatList("aapl msft, nvda\nTech: AMD, INTC=2\nXOM:Energy=4; brk-b\nEURUSD=X");
    expect(got).toEqual([
      { symbol: "AAPL", group: "", weight: 0 },
      { symbol: "MSFT", group: "", weight: 0 },
      { symbol: "NVDA", group: "", weight: 0 },
      { symbol: "AMD", group: "Tech", weight: 0 },
      { symbol: "INTC", group: "Tech", weight: 2 },
      { symbol: "XOM", group: "Energy", weight: 4 },
      { symbol: "BRK-B", group: "", weight: 0 },
      { symbol: "EURUSD=X", group: "", weight: 0 },
    ]);
  });

  it("drops junk symbols and caps the count", () => {
    expect(parseHeatList("<script>, $$$, ok").map((e) => e.symbol)).toEqual(["OK"]);
    const many = Array.from({ length: MAX_SYMBOLS + 20 }, (_, i) => `S${i}`).join(",");
    expect(parseHeatList(many)).toHaveLength(MAX_SYMBOLS);
  });

  it("round-trips through heatListText", () => {
    expect(parseHeatList(heatListText(def.entries))).toEqual([def.entries[2], def.entries[0], def.entries[1], def.entries[3]]);
  });
});

describe("watchlistText", () => {
  const groups = [{ name: "Chips", symbols: ["NVDA", "AMD"] }, { name: "Empty", symbols: [] }];
  it("writes one group or the whole watchlist with loose symbols first", () => {
    expect(watchlistText(["AAPL", "NVDA", "AMD"], groups, null)).toBe("AAPL\nChips: NVDA, AMD");
    expect(watchlistText(["AAPL", "NVDA", "AMD"], groups, "Chips")).toBe("Chips: NVDA, AMD");
  });
});

describe("heatmap codes", () => {
  it("round-trips a definition", () => {
    const c = encodeHeatCode(def);
    expect(c.startsWith(CODE_PREFIX)).toBe(true);
    expect(c.slice(CODE_PREFIX.length)).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeHeatCode(`  ${c}\n`)).toEqual(def);
  });

  it("rejects bad codes", () => {
    const ok = { n: "x", e: [["AAPL", "", 0]], s: "equal", c: "change" };
    expect(() => decodeHeatCode(code(ok))).not.toThrow();
    expect(() => decodeHeatCode("tickrhm2:abc")).toThrow("Not a tickr heatmap code");
    expect(() => decodeHeatCode(`${CODE_PREFIX}ab+c`)).toThrow("invalid characters");
    expect(() => decodeHeatCode(`${CODE_PREFIX}!!!`)).toThrow();
    expect(() => decodeHeatCode(`${CODE_PREFIX}${"A".repeat(40_000)}`)).toThrow("too long");
    expect(() => decodeHeatCode(`${CODE_PREFIX}bm90IGpzb24`)).toThrow("damaged");
    expect(() => decodeHeatCode(code([1, 2]))).toThrow("damaged");
    expect(() => decodeHeatCode(code({ ...ok, e: "AAPL" }))).toThrow("damaged");
    expect(() => decodeHeatCode(code({ ...ok, n: "" }))).toThrow("name");
    expect(() => decodeHeatCode(code({ ...ok, e: [] }))).toThrow("symbols");
    expect(() => decodeHeatCode(code({ ...ok, e: Array.from({ length: MAX_SYMBOLS + 1 }, (_, i) => [`S${i}`, "", 0]) }))).toThrow("symbols");
    expect(() => decodeHeatCode(code({ ...ok, s: "eval" }))).toThrow("Unknown metric");
    expect(() => decodeHeatCode(code({ ...ok, c: "market_cap" }))).toThrow("Unknown metric");
    expect(() => decodeHeatCode(code({ ...ok, e: [["<img>", "", 0]] }))).toThrow("Bad symbol");
    expect(() => decodeHeatCode(code({ ...ok, e: [["aapl", "", 0]] }))).toThrow("Bad symbol");
    expect(() => decodeHeatCode(code({ ...ok, e: [["AAPL", "", 0], ["AAPL", "", 0]] }))).toThrow("Duplicate");
    expect(() => decodeHeatCode(code({ ...ok, e: [["AAPL", "x".repeat(41), 0]] }))).toThrow("Bad group");
    expect(() => decodeHeatCode(code({ ...ok, e: [["AAPL", "", -1]] }))).toThrow("Bad weight");
    expect(() => decodeHeatCode(code({ ...ok, e: [["AAPL", "", "1"]] }))).toThrow("Bad weight");
  });
});

describe("cleanHeatDefs", () => {
  it("keeps valid saved heatmaps and skips broken ones", () => {
    const saved = { id: "abc1", ...def };
    expect(cleanHeatDefs([saved, { ...saved }, { ...saved, id: "BAD ID" }, { id: "x2", name: "y", entries: [], size: "equal", color: "change" }, null])).toEqual([saved]);
    expect(cleanHeatDefs("nope")).toEqual([]);
  });
});

describe("cleanHeatDraft", () => {
  it("restores an unfinished heatmap and ignores what it does not know", () => {
    expect(cleanHeatDraft({ id: "a1", name: "Chips", text: "NVDA, AM", size: "custom", color: "change" }, ["a1"])).toEqual({ id: "a1", name: "Chips", text: "NVDA, AM", size: "custom", color: "change" });
    expect(cleanHeatDraft({ id: "gone", name: "", text: "", size: "nope" }, ["a1"])).toEqual({ name: "", text: "" });
    expect(cleanHeatDraft({}, [])).toBeNull();
    expect(cleanHeatDraft({ name: "x", text: 5 }, [])).toBeNull();
  });
});

describe("quoteRows", () => {
  const quote = (symbol: string, change_pct: number | null) => ({ symbol, name: `${symbol} Inc`, price: 10, change_pct, volume: 100 }) as Quote;
  it("maps quotes to heat rows with groups and caps and skips missing quotes", () => {
    const quotes: WatchQuote[] = [
      { symbol: "A", quote: quote("A", 1), error: null },
      { symbol: "B", quote: quote("B", null), error: null },
      { symbol: "C", quote: null, error: "no data" },
    ];
    const rows = quoteRows(quotes, [{ symbol: "A", group: "" }, { symbol: "B", group: "G" }, { symbol: "C", group: "G" }, { symbol: "D", group: "G" }], new Map([["A", 5e9]]));
    expect(rows).toEqual([{ symbol: "A", name: "A Inc", sector: "Symbols", price: 10, change_pct: 1, market_cap: 5e9, volume: 100 }]);
  });

  it("fails when no quote loaded, so a refresh does not empty the map", () => {
    const quotes: WatchQuote[] = [{ symbol: "A", quote: null, error: "offline" }, { symbol: "B", quote: null, error: "offline" }];
    expect(() => quoteRows(quotes, [{ symbol: "A", group: "" }], new Map())).toThrow("offline");
    expect(quoteRows([], [], new Map())).toEqual([]);
  });
});

describe("perfFromCandles", () => {
  it("measures 1W and 1M change from the last close", () => {
    const candles = Array.from({ length: 40 }, (_, d) => ({ t: d * 86_400, o: 0, h: 0, l: 0, c: 100 + d, v: 0 }));
    const p = perfFromCandles(candles);
    expect(p.perf_1w).toBeCloseTo((139 / 132 - 1) * 100, 9);
    expect(p.perf_1m).toBeCloseTo((139 / 109 - 1) * 100, 9);
    expect(perfFromCandles(candles.slice(0, 5))).toEqual({ perf_1w: null, perf_1m: null });
    expect(perfFromCandles([])).toEqual({ perf_1w: null, perf_1m: null });
  });
});

describe("ETF_UNIVERSE", () => {
  it("lists 150 to 200 unique ETFs across the categories", () => {
    expect(ETF_UNIVERSE.length).toBeGreaterThanOrEqual(150);
    expect(ETF_UNIVERSE.length).toBeLessThanOrEqual(200);
    expect(new Set(ETF_UNIVERSE.map((e) => e.symbol)).size).toBe(ETF_UNIVERSE.length);
    expect(ETF_UNIVERSE.every((e) => /^[A-Z]{1,5}$/.test(e.symbol) && e.name && e.category)).toBe(true);
    expect(new Set(ETF_UNIVERSE.map((e) => e.category)).size).toBeGreaterThanOrEqual(14);
    expect(parseHeatList(ETF_UNIVERSE.map((e) => e.symbol).join(","))).toHaveLength(ETF_UNIVERSE.length);
  });
});
