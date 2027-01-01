import { describe, expect, it } from "vitest";
import { barSize, barsFromTrades, coinbasePages, coinbaseQuote, coinbaseTrades, mergeTrades, nextCursor, saneBidAsk, tickDelta, tradeReason, tradeVenue, type Trade } from "./ticks";
import { baseFor, intervalLabel, intervalSpec, isCustom, pickerIntervals, validInterval } from "../types";
import { candleCountdown, futureTimes, isIntraday } from "../session";
import { aggregateChart } from "./aggregate";

const tr = (t: number, p: number, s = 1, i = t, buy?: boolean): Trade => ({ t, p, s, i, ...(buy === undefined ? {} : { buy }) });

describe("trade intervals", () => {
  it("parses seconds under a minute and the listed tick intervals, on 1D and 5D", () => {
    expect(intervalSpec("5s")).toMatchObject({ count: 5, unit: "s", seconds: 5, bases: [] });
    expect(intervalSpec("100t")).toMatchObject({ count: 100, unit: "t", seconds: 0 });
    for (const bad of ["60s", "1t", "20t", "0s"]) expect(intervalSpec(bad)).toBeNull();
    expect(baseFor("5s", "1d")).toBe("5s");
    expect(baseFor("5s", "5d")).toBe("5s");
    expect(baseFor("5s", "1mo")).toBeNull();
    expect(validInterval("1mo", "500t")).toBe("auto");
    expect(isCustom("10t")).toBe(true);
    expect(intervalLabel("15s")).toBe("15s");
    expect(intervalLabel("1000t")).toBe("1000T");
    expect(pickerIntervals(["5s", "10t", "7m"])).not.toContain("5s");
    expect(pickerIntervals(["5s", "10t", "7m"])).toContain("7m");
    expect(barSize("30s")).toEqual({ seconds: 30 });
    expect(barSize("500t")).toEqual({ ticks: 500 });
    expect(barSize("5m")).toBeNull();
  });

  it("treats them as intraday without projecting tick bars into the future", () => {
    expect(isIntraday("5s") && isIntraday("100t")).toBe(true);
    expect(candleCountdown("5s", 100, 102)).toBe("0:03");
    expect(candleCountdown("100t", 100, 102)).toBeNull();
    const clock = { timezone: "UTC", gmtoffset: 0 };
    expect(futureTimes([0, 5, 10], "100t", clock, 3)).toEqual([]);
    const day = 86_400 * 5;
    expect(futureTimes([day - 86_400 + 50_000, day, day + 5], "5s", clock, 2)).toEqual([day + 10, day + 15]);
  });

  it("leaves trade charts alone when aggregating", () => {
    const chart = { interval: "5s", candles: [{ t: 0, o: 1, h: 1, l: 1, c: 1, v: 1 }] } as never;
    expect(aggregateChart(chart, "5s")).toBe(chart);
  });

  it("picks a source by symbol", () => {
    expect(tradeVenue("BTC-USD")).toBe("coinbase");
    expect(tradeVenue("aapl")).toBe("alpaca");
    expect(tradeVenue("SHOP.TO")).toBeNull();
    expect(tradeReason("BTC-USD", false)).toBeNull();
    expect(tradeReason("AAPL", false)).toMatch(/Alpaca keys/);
    expect(tradeReason("AAPL", true)).toBeNull();
    expect(tradeReason("^GSPC", true)).toMatch(/No tick data/);
  });
});

describe("barsFromTrades", () => {
  it("builds seconds bars with no bar for empty seconds", () => {
    const bars = barsFromTrades([tr(1000, 10, 2, 1, true), tr(1500, 12, 1, 2, false), tr(4200, 11, 3, 3, true), tr(4900, 9, 1, 4, false)], { seconds: 1 });
    expect(bars).toEqual([
      { t: 1, o: 10, h: 12, l: 10, c: 12, v: 3, d: 1 },
      { t: 4, o: 11, h: 11, l: 9, c: 9, v: 4, d: 2 },
    ]);
    expect(barsFromTrades([tr(1000, 1), tr(9999, 2), tr(10_000, 3)], { seconds: 5 }).map((b) => b.t)).toEqual([0, 5, 10]);
  });

  it("builds one bar per N trades with an irregular time axis", () => {
    const trades = [1, 2, 3, 4, 5].map((k) => tr(k * 300, k, 1, k));
    const bars = barsFromTrades(trades, { ticks: 2 });
    expect(bars.map((b) => [b.t, b.o, b.c, b.v])).toEqual([[0, 1, 2, 2], [0, 3, 4, 2], [1, 5, 5, 1]]);
  });

  it("classifies trades without a side by the tick rule", () => {
    const bars = barsFromTrades([tr(0, 10, 5), tr(10, 11, 2), tr(20, 11, 3), tr(30, 10, 4)], { ticks: 10 });
    expect(bars[0].d).toBe(2 + 3 - 4);
    expect(tickDelta(bars)).toEqual([1]);
    expect(tickDelta([{ t: 0, o: 1, h: 1, l: 1, c: 1, v: 1 }])).toBeNull();
  });
});

describe("mergeTrades", () => {
  it("sorts out-of-order trades and drops duplicates across pages", () => {
    const a = [tr(1, 1, 1, 1), tr(2, 2, 1, 2), tr(3, 3, 1, 3)];
    const b = [tr(5, 5, 1, 5), tr(3, 3, 1, 3), tr(4, 4, 1, 4), tr(2, 2, 1, 2)];
    expect(mergeTrades(a, b).map((x) => x.i)).toEqual([1, 2, 3, 4, 5]);
    expect(mergeTrades(a, []).map((x) => x.i)).toEqual([1, 2, 3]);
    expect(mergeTrades([], [tr(2, 1, 1, 9), tr(2, 1, 1, 8)]).map((x) => x.i)).toEqual([8, 9]);
  });

  it("trims the oldest trades in thousands so tick bars keep their boundaries", () => {
    const old = Array.from({ length: 2500 }, (_, k) => tr(k, 1, 1, k));
    const out = mergeTrades(old, [tr(5000, 1, 1, 5000)], 2000);
    expect(out.length).toBe(1501);
    expect(out[0].i).toBe(1000);
  });
});

describe("coinbase", () => {
  const rows = (ids: number[]) => ids.map((id) => ({ time: new Date(id * 1000).toISOString(), trade_id: id, price: "100.5", size: "0.2", side: id % 2 ? "buy" : "sell" }));

  it("parses trades, treating the maker side as the opposite aggressor", () => {
    const [x, y] = coinbaseTrades([...rows([3, 2]), { time: "bad", trade_id: 1, price: "1", size: "1" }]);
    expect(x).toEqual({ t: 3000, p: 100.5, s: 0.2, i: 3, buy: false });
    expect(y.buy).toBe(true);
    expect(() => coinbaseTrades({ message: "NotFound" })).toThrow();
    expect(nextCursor(coinbaseTrades(rows([9, 7, 8])))).toBe(7);
    expect(nextCursor([])).toBeNull();
  });

  it("pages back with the smallest trade id until a short page or the page cap", async () => {
    const urls: string[] = [];
    const get = async (url: string) => {
      urls.push(url);
      const after = Number(new URL(url).searchParams.get("after") ?? 2501);
      return rows(Array.from({ length: Math.min(1000, after - 1) }, (_, k) => after - 1 - k));
    };
    const all = await coinbasePages("BTC-USD", null, get);
    expect(all.trades.length).toBe(2500);
    expect(all.joined).toBe(true);
    expect(urls.map((u) => new URL(u).searchParams.get("after"))).toEqual([null, "1501", "501"]);
    urls.length = 0;
    const capped = await coinbasePages("BTC-USD", null, get, undefined, 2);
    expect(capped.trades.length).toBe(2000);
    urls.length = 0;
    const live = await coinbasePages("BTC-USD", 1800, get);
    expect(live).toMatchObject({ joined: true });
    expect(urls.length).toBe(1);
    const gap = await coinbasePages("BTC-USD", 10, get, undefined, 1);
    expect(gap.joined).toBe(false);
  });

  it("reads the ticker", () => {
    expect(coinbaseQuote({ bid: "99.5", ask: "100.5", price: "100" })).toEqual({ bid: 99.5, ask: 100.5 });
    expect(coinbaseQuote({ message: "NotFound" })).toBeNull();
  });
});

describe("saneBidAsk", () => {
  it("needs both sides, ask at or above bid, and a mid near the last price", () => {
    expect(saneBidAsk({ bid: 99.9, ask: 100.1 }, 100)).toEqual({ bid: 99.9, ask: 100.1 });
    expect(saneBidAsk({ bid: 100, ask: 100 }, 100)).toEqual({ bid: 100, ask: 100 });
    expect(saneBidAsk({ bid: 0, ask: 0 }, 100)).toBeNull();
    expect(saneBidAsk({ bid: 101, ask: 100 }, 100)).toBeNull();
    expect(saneBidAsk({ bid: 90, ask: 91 }, 100)).toBeNull();
    expect(saneBidAsk({ bid: null, ask: 100 }, 100)).toBeNull();
    expect(saneBidAsk({ bid: 99, ask: 101 }, null)).toBeNull();
    expect(saneBidAsk(null, 100)).toBeNull();
  });
});

describe("trade intervals", () => {
  it("takes any length under a minute", () => {
    expect(barSize("45s")).toEqual({ seconds: 45 });
    for (const bad of ["0s", "60s", "05s", "s", "7t"]) expect(barSize(bad)).toBeNull();
  });
  it("keeps the pages it got when Coinbase refuses more", async () => {
    const row = (id: number) => ({ time: "2026-12-30T10:00:00Z", trade_id: id, price: "1", size: "1", side: "buy" });
    const full = Array.from({ length: 1000 }, (_, i) => row(5000 - i));
    let calls = 0;
    const get = async () => { if (calls++) throw new Error("HTTP 429"); return full; };
    expect((await coinbasePages("BTC-USD", null, get)).trades).toHaveLength(1000);
    await expect(coinbasePages("BTC-USD", null, async () => { throw new Error("HTTP 429"); })).rejects.toThrow("429");
  });
  it("starts older pages before a known trade", async () => {
    const urls: string[] = [];
    await coinbasePages("BTC-USD", null, async (url) => { urls.push(url); return []; }, undefined, 10, 500);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("after=500");
  });
});
