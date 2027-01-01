import { describe, expect, it } from "vitest";
import { runIndicator } from "./pine";
import { applyFilters, buildRow, cleanSettings, columnsOf, failedRow, matches, scanList, scannable, sortRows, type PineFilter } from "./pineScreener";
import type { Candle } from "../types";

const candles = (...closes: number[]): Candle[] => closes.map((c, i) => ({ t: 1_700_000_000 + i * 86_400, o: c, h: c, l: c, c, v: 1 }));
const SRC = `//@version=6
indicator("t")
plot(close, "Close")
plot(close > 11 ? close : na, "Gap")
alertcondition(close > 11, "Up", "up")
`;
const rowFor = (symbol: string, ...closes: number[]) => {
  const c = candles(...closes);
  return buildRow(symbol, c, runIndicator(c, SRC, {}, { symbol, interval: "1d" }));
};
const f = (column: string, op: PineFilter["op"], value = 0): PineFilter => ({ id: 0, column, op, value });

describe("pine screener rows", () => {
  it("takes the latest non-null plot value, the previous one, alerts and the price move", () => {
    const r = rowFor("AAA", 10, 12, 8);
    expect(r).toMatchObject({ symbol: "AAA", price: 8, error: null });
    expect(r.change).toBeCloseTo(-33.333, 2);
    expect(r.values["p:Close"]).toBe(8);
    expect(r.before["p:Close"]).toBe(12);
    expect(r.values["p:Gap"]).toBe(12);
    expect(r.flags["a:Up"]).toBe(false);
  });

  it("lists plot then alert columns", () => {
    const c = candles(1, 2);
    expect(columnsOf(runIndicator(c, SRC)).map((x) => x.key)).toEqual(["p:Close", "p:Gap", "a:Up"]);
  });

  it("filters scannable scripts and symbols", () => {
    expect(scannable(SRC)).toBe(true);
    expect(scannable('//@version=6\nstrategy("s")')).toBe(false);
    expect(scannable('//@version=6\nlibrary("l")')).toBe(false);
    expect(scanList(["AAPL", "AAPL", "csv:x", "SPY/QQQ", " MSFT "])).toEqual(["AAPL", "MSFT"]);
  });
});

describe("pine screener filters", () => {
  const rows = [rowFor("UP", 10, 9, 12), rowFor("DOWN", 10, 12, 9), failedRow("ERR", "boom")];
  const cols = columnsOf(runIndicator(candles(1, 2), SRC));

  it("evaluates plot comparisons", () => {
    expect(matches(rows[0], f("p:Close", "above", 11))).toBe(true);
    expect(matches(rows[1], f("p:Close", "below", 10))).toBe(true);
    expect(matches(rows[1], f("p:Close", "equals", 9))).toBe(true);
    expect(matches(rows[2], f("p:Close", "above", 0))).toBe(false);
  });

  it("uses the previous bar for crosses", () => {
    expect(matches(rows[0], f("p:Close", "crossAbove", 10))).toBe(true);
    expect(matches(rows[0], f("p:Close", "crossBelow", 10))).toBe(false);
    expect(matches(rows[1], f("p:Close", "crossBelow", 10))).toBe(true);
  });

  it("evaluates alert conditions", () => {
    expect(matches(rows[0], f("a:Up", "true"))).toBe(true);
    expect(matches(rows[1], f("a:Up", "false"))).toBe(true);
  });

  it("combines filters, ignores invalid ones and drops failed rows", () => {
    expect(applyFilters(rows, [], cols).map((r) => r.symbol)).toEqual(["UP", "DOWN"]);
    expect(applyFilters(rows, [f("p:Close", "above", 10), f("a:Up", "true")], cols).map((r) => r.symbol)).toEqual(["UP"]);
    expect(applyFilters(rows, [f("p:Gone", "above", 10), f("p:Close", "above", Number.NaN)], cols)).toHaveLength(2);
  });
});

describe("pine screener sorting and settings", () => {
  const rows = [rowFor("B", 10, 11), failedRow("X", "err"), rowFor("A", 10, 12), rowFor("C", 10, 9)];

  it("sorts with failures and gaps last in either direction", () => {
    expect(sortRows(rows, "p:Close", "asc").map((r) => r.symbol)).toEqual(["C", "B", "A", "X"]);
    expect(sortRows(rows, "p:Close", "desc").map((r) => r.symbol)).toEqual(["A", "B", "C", "X"]);
    expect(sortRows(rows, "symbol", "desc").map((r) => r.symbol)).toEqual(["C", "B", "A", "X"]);
    expect(sortRows(rows, "a:Up", "desc").map((r) => r.symbol)).toEqual(["A", "B", "C", "X"]);
    expect(sortRows(rows, null, "asc")).toEqual(rows);
  });

  it("cleans stored settings", () => {
    expect(cleanSettings(null)).toEqual({ script: null, list: "watchlist", interval: "1d", filters: [] });
    expect(cleanSettings({ script: 3, list: "group:Tech", interval: "1h", filters: [{ column: "p:x", op: "above", value: 2 }, { column: "p:y", op: "bogus" }] })).toEqual({
      script: 3,
      list: "group:Tech",
      interval: "1h",
      filters: [{ id: 0, column: "p:x", op: "above", value: 2 }],
    });
    expect(cleanSettings({ interval: "9y" }).interval).toBe("1d");
  });
});
