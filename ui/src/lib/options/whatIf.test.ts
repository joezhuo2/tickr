import { describe, expect, it } from "vitest";
import { bsPrice } from "./greeks";
import { BASE_SCENARIO, daysLeft, makeLeg, netGreeks, occSymbol, parseSaved, pnlGrid, saveStrategy, t0Pnl, whatIf, type Chain, type Market } from "./payoff";
import { mergeChains, oiByStrike, profileStats } from "./optionsStats";
import type { OptionContract, Options } from "../types";

const NOW = 1_700_000_000;
const YEAR = NOW + 365 * 86400;
const chain: Chain = { calls: [{ strike: 100, bid: 1, ask: 1.2, last: 1.1, iv: 0.2 }], puts: [{ strike: 100, bid: 1, ask: 1.2, last: 1.1, iv: 0.2 }] };
const market: Market = { spot: 100, chain, expiry: YEAR, now: NOW, rate: 0.05 };
const call = () => [makeLeg({ kind: "call", side: "long", strike: 100, quantity: 1, price: 8 })];

describe("what-if", () => {
  it("matches T+0 at the base scenario", () => {
    const w = whatIf(call(), market, { ...BASE_SCENARIO, rate: 0.05 })!;
    expect(w.price).toBe(100);
    expect(w.pnl).toBeCloseTo(t0Pnl(call(), 100, market)!, 9);
    expect(w.delta).toBeCloseTo(netGreeks(call(), market)!.delta, 9);
  });

  it("applies days, IV change, rate and price move", () => {
    const w = whatIf(call(), market, { days: 365 / 2, iv: 0.5, move: 0.1, rate: 0.02 })!;
    expect(w.price).toBeCloseTo(110, 9);
    expect(w.pnl).toBeCloseTo(100 * (bsPrice("call", 110, 100, 0.5, 0.3, 0.02) - 8), 6);
  });

  it("builds a price by date grid that reaches expiry value", () => {
    const g = pnlGrid(call(), market, BASE_SCENARIO, [90, 120], [0, 365]);
    expect(g).toHaveLength(2);
    expect(g[0][1]).toBeCloseTo(-800, 6);
    expect(g[1][1]).toBeCloseTo(1200, 6);
    expect(g[1][0]!).toBeGreaterThan(g[1][1]!);
  });

  it("counts days to the latest expiry", () => {
    expect(daysLeft([call()], YEAR, NOW)).toBe(365);
    expect(daysLeft([], null, NOW)).toBe(0);
    expect(daysLeft([], NOW - 86400, NOW)).toBe(0);
  });
});

describe("occSymbol", () => {
  it("formats OCC contract symbols", () => {
    const t = Date.UTC(2026, 11, 18) / 1000;
    expect(occSymbol("aapl", t, "call", 200)).toBe("AAPL261218C00200000");
    expect(occSymbol("^SPX", t, "put", 5912.5)).toBe("SPX261218P05912500");
  });
});

describe("parseSaved", () => {
  it("round-trips saved strategies", () => {
    const saved = saveStrategy([], "Call", [makeLeg({ kind: "call", side: "long", strike: 100, quantity: 2, price: 3, expiry: YEAR, iv: 0.3 })])!;
    const back = parseSaved(JSON.stringify(saved));
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ slot: 0, name: "Call", visible: true });
    expect(back[0].legs[0]).toMatchObject({ kind: "call", side: "long", strike: 100, quantity: 2, price: 3, expiry: YEAR, iv: 0.3 });
  });

  it("drops bad input", () => {
    expect(parseSaved(null)).toEqual([]);
    expect(parseSaved("{")).toEqual([]);
    expect(parseSaved('{"a":1}')).toEqual([]);
    const bad = [
      { slot: 9, name: "x", legs: [{ kind: "call", side: "long", strike: 1, quantity: 1, price: 1 }] },
      { slot: 0, name: "y", legs: [{ kind: "future", side: "long", strike: 1, quantity: 1, price: 1 }] },
      { slot: 1, name: "z", legs: [{ kind: "put", side: "short", strike: 1, quantity: 1, price: 1 }] },
      { slot: 1, name: "dupe", legs: [{ kind: "put", side: "short", strike: 1, quantity: 1, price: 1 }] },
    ];
    expect(parseSaved(JSON.stringify(bad)).map((s) => s.name)).toEqual(["z"]);
  });
});

const c = (strike: number, open_interest: number, volume: number): OptionContract => ({
  symbol: `X${strike}`, strike, last: null, bid: null, ask: null, change: null, change_pct: null, volume, open_interest, iv: null, last_trade: null, itm: false,
});
const opts = (calls: OptionContract[], puts: OptionContract[]): Options => ({ price: 100, expirations: [], expiry: 1, calls, puts });

describe("volume profile", () => {
  it("finds walls and the put/call ratio for volume or open interest", () => {
    const o = opts([c(100, 10, 50), c(110, 300, 5)], [c(90, 200, 20), c(100, 40, 80)]);
    expect(profileStats(oiByStrike(o, Infinity))).toEqual({ callWall: 110, putWall: 90, calls: 310, puts: 240, ratio: 240 / 310 });
    const v = profileStats(oiByStrike(o, Infinity, "volume"));
    expect([v.callWall, v.putWall, v.ratio]).toEqual([100, 100, 100 / 55]);
  });

  it("sums chains across expiries", () => {
    const merged = mergeChains([opts([c(100, 10, 0)], []), opts([c(100, 5, 0)], [c(95, 1, 0)])])!;
    expect(oiByStrike(merged, Infinity)).toEqual([{ strike: 95, calls: 0, puts: 1 }, { strike: 100, calls: 15, puts: 0 }]);
    expect(mergeChains([])).toBeNull();
    expect(profileStats([])).toEqual({ callWall: null, putWall: null, calls: 0, puts: 0, ratio: null });
  });
});
