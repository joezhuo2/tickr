import { describe, expect, it } from "vitest";
import { bsPrice, cdf } from "./greeks";
import { atmIv, makeLeg, netGreeks, positionPnl, probabilityOfProfit, t0Curve, t0Pnl, type Chain, type Market } from "./payoff";

const NOW = 1_700_000_000;
const YEAR = NOW + 365 * 86400;

const chain = (iv: number | null, strikes = [90, 100, 110]): Chain => ({
  calls: strikes.map((strike) => ({ strike, bid: 1, ask: 1.2, last: 1.1, iv })),
  puts: strikes.map((strike) => ({ strike, bid: 1, ask: 1.2, last: 1.1, iv })),
});

const market = (over: Partial<Market> = {}): Market => ({ spot: 100, chain: chain(0.2), expiry: YEAR, now: NOW, rate: 0.05, ...over });

describe("bsPrice", () => {
  it("matches known Black-Scholes values", () => {
    expect(bsPrice("call", 100, 100, 1, 0.2, 0.05)).toBeCloseTo(10.4506, 3);
    expect(bsPrice("put", 100, 100, 1, 0.2, 0.05)).toBeCloseTo(5.5735, 3);
    expect(bsPrice("call", 42, 40, 0.5, 0.2, 0.1)).toBeCloseTo(4.7594, 3);
    expect(bsPrice("put", 42, 40, 0.5, 0.2, 0.1)).toBeCloseTo(0.8086, 3);
  });

  it("satisfies put-call parity", () => {
    for (const [s, k, t, v] of [[80, 100, 0.25, 0.4], [120, 95, 2, 0.15], [100, 100, 0.01, 0.6]]) {
      const lhs = bsPrice("call", s, k, t, v, 0.04) - bsPrice("put", s, k, t, v, 0.04);
      expect(lhs).toBeCloseTo(s - k * Math.exp(-0.04 * t), 6);
    }
  });

  it("falls back to intrinsic at expiry", () => {
    expect(bsPrice("call", 110, 100, 0, 0.2)).toBe(10);
    expect(bsPrice("put", 110, 100, 0, 0.2)).toBe(0);
  });
});

describe("t0Pnl", () => {
  it("prices a long call at today's Black-Scholes value less entry", () => {
    const legs = [makeLeg({ kind: "call", side: "long", strike: 100, quantity: 2, price: 8 })];
    expect(t0Pnl(legs, 100, market())).toBeCloseTo(2 * 100 * (10.4506 - 8), 0);
  });

  it("treats stock legs linearly and shorts with opposite sign", () => {
    const legs = [
      makeLeg({ kind: "stock", side: "long", strike: 0, quantity: 1, price: 100 }),
      makeLeg({ kind: "call", side: "short", strike: 100, quantity: 1, price: 10 }),
    ];
    expect(t0Pnl(legs, 100, market())).toBeCloseTo(-100 * (10.4506 - 10), 0);
  });

  it("converges to the expiry payoff when the expiry has passed", () => {
    const legs = [makeLeg({ kind: "put", side: "long", strike: 100, quantity: 1, price: 3 })];
    const m = market({ expiry: NOW - 10 });
    expect(t0Pnl(legs, 90, m)).toBeCloseTo(positionPnl(legs, 90), 6);
  });

  it("skips placeholder IVs from a closed market", () => {
    const m = market({ chain: { calls: [{ strike: 100, bid: 0, ask: 0, last: 5, iv: 0.00001 }, { strike: 105, bid: 0, ask: 0, last: 3, iv: 0.25 }], puts: [] } });
    const leg = makeLeg({ kind: "call", side: "long", strike: 100, quantity: 1, price: 0, iv: 0.00001 });
    expect(t0Pnl([leg], 100, m)).toBeCloseTo(t0Pnl([{ ...leg, iv: 0.25 }], 100, m)!, 9);
  });

  it("uses each leg's own expiry and IV", () => {
    const legs = [
      makeLeg({ kind: "call", side: "short", strike: 100, quantity: 1, price: 5, expiry: NOW + 0.25 * 365 * 86400, iv: 0.3 }),
      makeLeg({ kind: "call", side: "long", strike: 100, quantity: 1, price: 10 }),
    ];
    const want = 100 * (bsPrice("call", 100, 100, 1, 0.2, 0.05) - 10) - 100 * (bsPrice("call", 100, 100, 0.25, 0.3, 0.05) - 5);
    expect(t0Pnl(legs, 100, market())).toBeCloseTo(want, 6);
  });

  it("falls back to at-the-money IV, then gives up", () => {
    const legs = [makeLeg({ kind: "call", side: "long", strike: 105, quantity: 1, price: 1 })];
    const m = market({ chain: { calls: [{ strike: 100, bid: 1, ask: 2, last: null, iv: 0.25 }], puts: [] } });
    expect(t0Pnl(legs, 100, m)).toBeCloseTo(100 * (bsPrice("call", 100, 105, 1, 0.25, 0.05) - 1), 6);
    expect(t0Pnl(legs, 100, market({ chain: chain(null) }))).toBeNull();
  });

  it("builds an evenly spaced curve", () => {
    const legs = [makeLeg({ kind: "call", side: "long", strike: 100, quantity: 1, price: 5 })];
    const pts = t0Curve(legs, 50, 150, market(), 10)!;
    expect(pts).toHaveLength(11);
    expect(pts[5].x).toBe(100);
    expect(pts[0].y).toBeGreaterThan(-500);
    expect(t0Curve([], 50, 150, market())).toBeNull();
  });
});

describe("atmIv", () => {
  it("averages call and put IV at the strike nearest spot", () => {
    const c: Chain = {
      calls: [{ strike: 95, bid: null, ask: null, last: null, iv: 0.5 }, { strike: 100, bid: null, ask: null, last: null, iv: 0.2 }],
      puts: [{ strike: 100, bid: null, ask: null, last: null, iv: 0.3 }],
    };
    expect(atmIv(c, 99)).toBeCloseTo(0.25, 9);
    expect(atmIv(chain(null), 100)).toBeNull();
  });
});

describe("netGreeks", () => {
  it("scales by contracts, multiplier and side", () => {
    const legs = [makeLeg({ kind: "call", side: "short", strike: 100, quantity: 3, price: 10 })];
    const g = netGreeks(legs, market())!;
    expect(g.delta).toBeCloseTo(-300 * 0.6368, 0);
    expect(g.gamma).toBeCloseTo(-300 * 0.01876, 2);
    expect(g.vega).toBeCloseTo(-300 * 0.3752, 0);
    expect(g.theta * 365).toBeCloseTo(300 * 6.414, -1);
  });

  it("counts shares as delta only and matches finite differences of the T+0 curve", () => {
    const legs = [
      makeLeg({ kind: "stock", side: "long", strike: 0, quantity: 1, price: 100 }),
      makeLeg({ kind: "call", side: "short", strike: 110, quantity: 1, price: 2 }),
      makeLeg({ kind: "put", side: "long", strike: 90, quantity: 1, price: 2 }),
    ];
    const m = market();
    const g = netGreeks(legs, m)!;
    const h = 0.01;
    const up = t0Pnl(legs, 100 + h, m)!;
    const mid = t0Pnl(legs, 100, m)!;
    const dn = t0Pnl(legs, 100 - h, m)!;
    expect(g.delta).toBeCloseTo((up - dn) / (2 * h), 1);
    expect(g.gamma).toBeCloseTo((up - 2 * mid + dn) / (h * h), 2);
    const later = t0Pnl(legs, 100, { ...m, now: NOW + 86400 })!;
    expect(g.theta).toBeCloseTo(later - mid, 0);
  });

  it("is null without IV or spot", () => {
    const legs = [makeLeg({ kind: "put", side: "long", strike: 100, quantity: 1, price: 3 })];
    expect(netGreeks(legs, market({ chain: chain(null) }))).toBeNull();
    expect(netGreeks(legs, market({ spot: null }))).toBeNull();
  });
});

describe("probabilityOfProfit", () => {
  const sigma = 0.2;
  const z = (x: number) => (Math.log(x / 100) - (0.05 - sigma * sigma / 2)) / sigma;

  it("is the lognormal tail above a long call's break-even", () => {
    const legs = [makeLeg({ kind: "call", side: "long", strike: 100, quantity: 1, price: 5 })];
    expect(probabilityOfProfit(legs, market())).toBeCloseTo(1 - cdf(z(105)), 6);
  });

  it("sums both tails for a long straddle", () => {
    const legs = [
      makeLeg({ kind: "call", side: "long", strike: 100, quantity: 1, price: 5 }),
      makeLeg({ kind: "put", side: "long", strike: 100, quantity: 1, price: 5 }),
    ];
    expect(probabilityOfProfit(legs, market())).toBeCloseTo(cdf(z(90)) + 1 - cdf(z(110)), 6);
  });

  it("is the middle band for a short strangle and complements the long one", () => {
    const short = [
      makeLeg({ kind: "put", side: "short", strike: 90, quantity: 1, price: 1 }),
      makeLeg({ kind: "call", side: "short", strike: 110, quantity: 1, price: 1 }),
    ];
    const long = short.map((l) => ({ ...l, side: "long" as const }));
    const p = probabilityOfProfit(short, market())!;
    expect(p).toBeCloseTo(cdf(z(112)) - cdf(z(88)), 6);
    expect(p + probabilityOfProfit(long, market())!).toBeCloseTo(1, 6);
  });

  it("is null without IV", () => {
    const legs = [makeLeg({ kind: "call", side: "long", strike: 100, quantity: 1, price: 5 })];
    expect(probabilityOfProfit(legs, market({ chain: chain(null) }))).toBeNull();
  });
});
