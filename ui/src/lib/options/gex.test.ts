import { describe, expect, it } from "vitest";
import { gex } from "./gex";
import { greeks } from "./greeks";
import type { OptionContract, Options } from "../types";

const DAY = 86400;
const now = 1_000_000;
const c = (strike: number, oi: number | null, iv: number | null = 0.3, volume: number | null = null): OptionContract => ({
  symbol: "X", strike, last: null, bid: null, ask: null, change: null, change_pct: null, volume, open_interest: oi, iv, last_trade: null, itm: false,
});
const chain = (calls: OptionContract[], puts: OptionContract[], expiry = now + 30 * DAY, price: number | null = 100): Options => ({
  price, expirations: [], expiry, calls, puts,
});

describe("gex", () => {
  it("computes dollar GEX per 1% move with calls positive", () => {
    const g = gex([chain([c(100, 1000)], [])], now)!;
    const gamma = greeks("call", 100, 100, 30 / 365, 0.3)!.gamma;
    expect(g.total).toBeCloseTo(gamma * 1000 * 100 * 100 * 100 * 0.01, 6);
    expect(g.strikes).toEqual([{ strike: 100, gex: g.total }]);
  });

  it("calls-only chain is positive gamma with no flip and no put wall", () => {
    const g = gex([chain([c(95, 500), c(105, 2000)], [])], now)!;
    expect(g.regime).toBe("positive");
    expect(g.flip).toBeNull();
    expect(g.callWall).toBe(105);
    expect(g.putWall).toBeNull();
  });

  it("put-heavy chain is negative gamma and flips above spot", () => {
    const g = gex([chain([c(110, 1000)], [c(90, 3000)])], now)!;
    expect(g.regime).toBe("negative");
    expect(g.total).toBeLessThan(0);
    expect(g.flip).not.toBeNull();
    expect(g.flip!).toBeGreaterThan(100);
    expect(g.flip!).toBeLessThan(115);
  });

  it("symmetric chain flips near spot", () => {
    const g = gex([chain([c(110, 1000)], [c(90, 1000)])], now)!;
    expect(Math.abs(g.flip! - 100)).toBeLessThan(5);
  });

  it("walls pick the largest positive and most negative strikes, netting calls and puts", () => {
    const g = gex([chain([c(100, 1000), c(105, 3000), c(110, 1000)], [c(95, 4000), c(90, 1000), c(100, 500)])], now)!;
    expect(g.callWall).toBe(105);
    expect(g.putWall).toBe(95);
    expect(g.strikes.map((s) => s.strike)).toEqual([90, 95, 100, 105, 110]);
    expect(g.strikes.find((s) => s.strike === 100)!.gex).toBeGreaterThan(0);
  });

  it("counts the chain that expires today until the close", () => {
    const today = Date.UTC(2027, 0, 15) / 1000;
    const zero = [chain([c(100, 1000)], [], today)];
    expect(gex(zero, today + 15 * 3600)!.total).toBeGreaterThan(0);
    expect(gex(zero, today + 21 * 3600)).toBeNull();
  });

  it("ignores the placeholder IV Yahoo sends while the market is closed", () => {
    const good = [c(105, 1000)];
    expect(gex([chain([...good, c(100, 1000, 0.00001)], [])], now)!.total).toBeCloseTo(gex([chain(good, [])], now)!.total, 6);
  });

  it("put/call ratios by open interest and volume", () => {
    const g = gex([chain([c(100, 1000, 0.3, 200)], [c(100, 1400, 0.3, 500)])], now)!;
    expect(g.pcOi).toBeCloseTo(1.4, 9);
    expect(g.pcVolume).toBeCloseTo(2.5, 9);
    const none = gex([chain([c(100, 0, 0.3, 0)], [c(90, 1000, 0.3, 10)])], now)!;
    expect(none.pcOi).toBeNull();
    expect(none.pcVolume).toBeNull();
  });

  it("skips expired, no-IV and no-OI contracts and keeps each chain's expiry", () => {
    const live = gex([chain([c(100, 1000)], [])], now)!;
    const mixed = gex([
      chain([c(100, 1000), c(120, 5000, null), c(130, null)], []),
      chain([c(80, 9000)], [c(80, 9000)], now - DAY),
    ], now)!;
    expect(mixed.total).toBeCloseTo(live.total, 6);
    const far = gex([chain([c(100, 1000)], [], now + 365 * DAY)], now)!;
    expect(far.total).toBeLessThan(live.total);
    expect(gex([chain([c(100, 1000)], [], now - DAY)], now)).toBeNull();
    expect(gex([chain([c(100, 1000, null)], [])], now)).toBeNull();
    expect(gex([chain([c(100, 1000)], [], now + DAY, null)], now)).toBeNull();
  });
});
