import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Candle, Chart } from "../types";

const known: Record<string, Candle[]> = {};
const calls: string[] = [];

vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, args: { symbol: string }) => {
    calls.push(`${cmd} ${args.symbol}`);
    const candles = known[args.symbol];
    if (!candles) throw `No data for ${args.symbol}`;
    if (cmd === "get_older") return candles;
    return { source: "yahoo", meta: { symbol: args.symbol, name: args.symbol, exchange: "", currency: "USD", price: 0, prev_close: null, gmtoffset: 0, periods: null }, range: "1mo", interval: "1d", candles, dividends: [], splits: [] } satisfies Chart;
  },
}));

const { chartCacheKey, fetchChart, fetchOlder } = await import("./chartFetch");
const { isCombo } = await import("./combo");

const T = 1_767_623_400;
const bar = (o: number, c: number): Candle[] => [{ t: T, o, h: c, l: o, c, v: 1 }];
const args = { range: "1mo", interval: "1d", extended: false };

beforeEach(() => {
  calls.length = 0;
  for (const k of Object.keys(known)) delete known[k];
  Object.assign(known, { AAPL: bar(10, 20), MSFT: bar(4, 5), BRK: bar(1, 1), B: bar(1, 1), "BRK-B": bar(400, 410), "BTC-USD": bar(90, 95) });
});

describe("fetchChart", () => {
  it("charts a dashed ticker as itself when it resolves", async () => {
    expect((await fetchChart("BRK-B", args)).candles[0].c).toBe(410);
    expect(calls).toEqual(["get_chart BRK-B"]);
    expect(isCombo("BRK-B")).toBe(false);
    expect((await fetchChart("BTC-USD", args)).meta.symbol).toBe("BTC-USD");
  });
  it("falls back to a spread when the whole text is unknown and both legs resolve", async () => {
    const c = await fetchChart("AAPL-MSFT", args);
    expect(calls).toEqual(["get_chart AAPL-MSFT", "get_chart AAPL", "get_chart MSFT"]);
    expect(c.meta.symbol).toBe("AAPL-MSFT");
    expect(c.candles[0]).toMatchObject({ o: 6, c: 15, v: 0 });
    expect(isCombo("AAPL-MSFT")).toBe(true);
  });
  it("charts a ratio without trying the whole text", async () => {
    const c = await fetchChart("AAPL/MSFT", args);
    expect(calls).toEqual(["get_chart AAPL", "get_chart MSFT"]);
    expect(c.candles[0]).toMatchObject({ o: 2.5, c: 4 });
  });
  it("reports the whole-symbol error when a leg is unknown", async () => {
    await expect(fetchChart("AAPL-ZZZZ", args)).rejects.toBe("No data for AAPL-ZZZZ");
    await expect(fetchChart("AAPL/ZZZZ", args)).rejects.toBe("No data for ZZZZ");
    await expect(fetchChart("ZZZZ", args)).rejects.toBe("No data for ZZZZ");
  });
  it("fetches every leg of a formula and names the failing one", async () => {
    const c = await fetchChart("(AAPL+MSFT)/2", args);
    expect(calls).toEqual(["get_chart AAPL", "get_chart MSFT"]);
    expect(c.candles[0]).toMatchObject({ o: 7, c: 12.5 });
    await expect(fetchChart("AAPL*ZZZZ+MSFT", args)).rejects.toBe("No data for ZZZZ");
  });
});

describe("fetchOlder", () => {
  it("combines older candles of both legs for a combination", async () => {
    const older = await fetchOlder("AAPL/MSFT", { interval: "1d", start: 0, end: T + 1, extended: false });
    expect(older).toEqual([{ t: T, o: 2.5, h: 4, l: 2.5, c: 4, v: 0 }]);
    expect(await fetchOlder("BRK-B", { interval: "1d", start: 0, end: T + 1, extended: false })).toEqual(bar(400, 410));
  });
});

describe("chartCacheKey", () => {
  it("splits extended and overnight charts and ignores both outside the 1d range", () => {
    const keys = [[false, false], [true, false], [true, true]].map(([e, o]) => chartCacheKey("AAPL", "1d", "5m", e, o));
    expect(new Set(keys).size).toBe(3);
    expect(chartCacheKey("AAPL", "1d", "5m", false, true)).toBe(keys[0]);
    expect(chartCacheKey("AAPL", "5d", "5m", true, true)).toBe(chartCacheKey("AAPL", "5d", "5m", false, false));
  });
});
