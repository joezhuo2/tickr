import { describe, expect, it, vi } from "vitest";
import { compactSize, coveredFrom, firstTradeAt, footBar, footSeconds, footprint, footprintReason, type FootCache } from "./footprint";
import { MAX_TRADES, coinbaseTrades, type Trade } from "./ticks";
import type { Candle } from "../types";
import { followFootprint, type FootFeed } from "./footprintFeed";

const trade = (t: number, p: number, s: number, buy: boolean, i = t): Trade => ({ t: t * 1000, p, s, i, buy });
const candle = (t: number): Candle => ({ t, o: 1, h: 1, l: 1, c: 1, v: 1 });

describe("footprint", () => {
  it("counts a trade against a resting sell order as buying", () => {
    const [buy, sell] = coinbaseTrades([
      { time: "2026-12-30T21:52:29Z", trade_id: 2, price: "48864.41", size: "1", side: "sell" },
      { time: "2026-12-30T21:52:29Z", trade_id: 1, price: "48864.40", size: "2", side: "buy" },
    ]);
    const bar = footBar([sell, buy], 0, 2, 0.01)!;
    expect([bar.buy, bar.sell]).toEqual([[0, 1], [2, 0]]);
  });
  it("splits buys and sells per price row and finds the busiest row", () => {
    const bar = footBar([trade(0, 10, 1, true), trade(1, 10.4, 2, false), trade(2, 11.2, 5, true), trade(3, 12, 1, false)], 0, 4, 1)!;
    expect(bar).toEqual({ low: 10, sell: [2, 0, 1], buy: [1, 5, 0], poc: 1, max: 5 });
    expect(footBar([], 0, 0, 1)).toBeNull();
    expect(footBar([trade(0, 1, 1, true)], 0, 1, 0)).toBeNull();
  });
  it("starts at the first candle whose trades are all loaded", () => {
    const candles = [0, 60, 120, 180].map(candle);
    expect(coveredFrom(candles, [trade(61, 1, 1, true)])).toBe(2);
    expect(coveredFrom(candles, [trade(60, 1, 1, true)])).toBe(1);
    expect(coveredFrom(candles, [trade(200, 1, 1, true)])).toBe(4);
    expect(coveredFrom(candles, [])).toBe(4);
  });
  it("only recounts a candle when its trades or the row size change", () => {
    const trades = [trade(0, 1, 1, true), trade(59, 2, 1, true), trade(60, 3, 1, false)];
    const cache: FootCache = new Map();
    const first = footprint(trades, 0, 60, 1, cache);
    expect(first!.buy).toEqual([1, 1]);
    expect(footprint([trade(-5, 9, 9, true), ...trades, trade(61, 1, 1, true)], 0, 60, 1, cache)).toBe(first);
    expect(footprint(trades, 0, 60, 0.5, cache)).not.toBe(first);
    expect(footprint(trades, 300, 360, 1, cache)).toBeNull();
    expect(firstTradeAt(trades, 59_000)).toBe(1);
  });
  it("is offered for Coinbase pairs on time candles only", () => {
    expect(footprintReason("BTC-USD")).toBeNull();
    for (const s of ["AAPL", "ES=F", "^GSPC", "EURUSD=X", "BTC-USD/ETH-USD"]) expect(footprintReason(s)).toContain("Coinbase");
    expect([footSeconds("5s"), footSeconds("5m"), footSeconds("100t"), footSeconds("auto")]).toEqual([5, 300, null, null]);
  });
  it("keeps sizes to five characters", () => {
    expect([0, 0.0001, 0.0123, 1.234, 12.34, 456.7, 999.7, 1234, 123_456, 2_345_678].map(compactSize)).toEqual(["0", "<.001", "0.012", "1.23", "12.3", "457", "1.0K", "1.2K", "123K", "2.35M"]);
  });
});

describe("followFootprint", () => {
  const row = (id: number) => ({ time: new Date(id * 1000).toISOString(), trade_id: id, price: "1", size: "1", side: "buy" });
  const server = (newest: () => number, oldest = 1) => async (url: string) => {
    const after = Number(new URL(url).searchParams.get("after") ?? newest() + 1);
    return Array.from({ length: Math.max(0, Math.min(1000, after - oldest)) }, (_, k) => row(after - 1 - k));
  };
  interface Fake { at: number; send: (trades: Trade[]) => void }
  async function run(get: (url: string) => Promise<unknown>, turns: number, have: Trade[] = [], step: (n: number, fake: Fake) => number | void = () => {}) {
    const seen: FootFeed[] = [];
    let stop = () => {};
    let turn = 0;
    const fake: Fake = { at: 0, send: () => {} };
    await new Promise<void>((done) => {
      stop = followFootprint("BTC-USD", have, (f) => { seen.push(f); if (!f.loading && f.error?.includes("does not trade")) done(); }, {
        get,
        live: (_, take) => { fake.send = take; return () => {}; },
        now: () => fake.at,
        sleep: async () => {
          if (++turn >= turns) { stop(); return done(); }
          fake.at += step(turn, fake) ?? 0;
        },
      });
    });
    return seen;
  }
  it("shows the newest page first, then walks back to the first trade", async () => {
    const seen = await run(server(() => 2500), 3);
    expect(seen.map((f) => [f.trades.length, f.loading])).toEqual([[1000, true], [2000, true], [2500, false]]);
    expect(seen[2].trades.map((x) => x.i)).toEqual(Array.from({ length: 2500 }, (_, k) => k + 1));
  });
  it("stops at the trade limit", async () => {
    const seen = await run(server(() => 900_000), 60);
    const done = seen.findIndex((f) => !f.loading);
    expect(seen[done].trades.length).toBeLessThanOrEqual(MAX_TRADES);
    expect(seen[done].trades.length).toBeGreaterThan(MAX_TRADES - 2000);
  });
  it("adds new trades and starts again after a gap", async () => {
    let newest = 500;
    const seen = await run(server(() => newest), 3, [], (n) => { newest = n === 1 ? 700 : 90_000; return 6000; });
    expect(seen.map((f) => f.trades.at(-1)!.i)).toEqual([500, 700, 90_000]);
    expect(seen[2].trades[0].i).toBe(85_001);
    expect(seen[2].loading).toBe(true);
  });
  it("shows live trades at once and closes the gap before them", async () => {
    vi.useFakeTimers();
    try {
      let newest = 500;
      const live = (id: number): Trade => ({ t: id * 1000, p: 1, s: 1, i: id, buy: false });
      const seen = await run(server(() => newest), 3, [], (n, fake) => {
        if (n === 1) { fake.send([live(504)]); vi.advanceTimersByTime(300); newest = 505; return 5000; }
        return 5000;
      });
      expect(seen[1].trades.slice(-2).map((x) => x.i)).toEqual([500, 504]);
      expect(seen[2].trades.slice(-6).map((x) => x.i)).toEqual([500, 501, 502, 503, 504, 505]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("keeps loaded trades when Coinbase is busy and gives up on unknown pairs", async () => {
    let calls = 0;
    const get = server(() => 5000);
    const seen = await run(async (url) => { if (++calls === 2) throw "api.exchange.coinbase.com: HTTP 429"; return get(url); }, 3);
    expect([seen[1].trades.length, seen[1].error?.includes("busy"), seen[1].loading]).toEqual([1000, true, true]);
    expect(seen[2].trades.length).toBe(2000);
    const missing = await run(async () => { throw "api.exchange.coinbase.com: HTTP 404"; }, 5);
    expect(missing).toEqual([{ trades: [], loading: false, error: "Coinbase does not trade BTC-USD" }]);
  });
});
