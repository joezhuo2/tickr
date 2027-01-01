import { describe, expect, it } from "vitest";
import { autoVwaps, expectedMove, insiderMarks, insiderRadius, insiderSide } from "./chartContext";
import type { Candle, Insider, OptionContract, Options } from "../types";

const DAY = 86400;
const contract = (strike: number, iv: number | null, bid: number | null = null, ask: number | null = null): OptionContract => ({
  symbol: "X", strike, last: null, bid, ask, change: null, change_pct: null, volume: null, open_interest: null, iv, last_trade: null, itm: false,
});
const chain = (expiry: number, iv: number | null, bid: number | null = null, ask: number | null = null): Options => ({
  price: 100, expirations: [], expiry, calls: [contract(100, iv, bid, ask)], puts: [contract(100, iv, bid, ask)],
});

describe("expectedMove", () => {
  const from = 1_000_000;
  it("uses at-the-money IV for one and two sigma moves", () => {
    const [step] = expectedMove([chain(from + 30 * DAY, 0.3)], from, 100);
    expect(step.t).toBe(from + 30 * DAY);
    expect(step.one).toBeCloseTo(100 * 0.3 * Math.sqrt(30 / 365), 6);
    expect(step.two).toBeCloseTo(step.one * 2, 6);
  });

  it("falls back to the straddle price without IV, sorts and keeps two expirations", () => {
    const steps = expectedMove([chain(from + 60 * DAY, 0.2), chain(from + 9 * DAY, null, 2, 3), chain(from + 90 * DAY, 0.2)], from, 100);
    expect(steps.map((s) => s.t)).toEqual([from + 9 * DAY, from + 60 * DAY]);
    expect(steps[0]).toEqual({ t: from + 9 * DAY, one: 5, two: null });
  });

  it("shows nothing for expired chains, no quotes or no price", () => {
    expect(expectedMove([chain(from - DAY, 0.3)], from, 100)).toEqual([]);
    expect(expectedMove([chain(from + DAY, null)], from, 100)).toEqual([]);
    expect(expectedMove([chain(from + DAY, 0.3)], from, 0)).toEqual([]);
  });
});

describe("insiders", () => {
  const ins = (text: string, date: number | null, value: number | null = 50_000): Insider => ({ name: "A", relation: null, text, shares: 10, value, date });
  const times = [10 * DAY + 50_000, 11 * DAY + 50_000, 12 * DAY + 50_000];

  it("reads buys and sells from the transaction text", () => {
    expect(insiderSide("Purchase at price 10.00 per share.")).toBe("buy");
    expect(insiderSide("Sale at price 230.00 per share.")).toBe("sell");
    expect(insiderSide("Stock Gift")).toBeNull();
    expect(insiderSide("")).toBeNull();
  });

  it("sizes dots by value bucket", () => {
    expect([null, 5e4, 5e5, 5e6, 5e7].map(insiderRadius)).toEqual([3, 3, 4.5, 6, 8]);
  });

  it("places trades on the bar of their day and skips dates outside the bars", () => {
    const marks = insiderMarks([ins("Sale at price 1", 11 * DAY), ins("Purchase at 2", 10 * DAY, 2e6), ins("Sale", 5 * DAY), ins("Sale", 30 * DAY), ins("Gift", 11 * DAY), ins("Sale", null)], times);
    expect(marks.map((m) => [m.i, m.buy, m.r])).toEqual([[1, false, 3], [0, true, 6]]);
  });
});

describe("autoVwaps", () => {
  const daily = (n: number, peak: number): Candle[] => Array.from({ length: n }, (_, i) => ({ t: i * DAY, o: 10, h: i === peak ? 20 : 11, l: 9, c: 10, v: 100 }));

  it("anchors at the last reported earnings bar", () => {
    const cs = daily(30, 3);
    const [a] = autoVwaps(cs, [5 * DAY + 100, 20 * DAY + 100, 99 * DAY]);
    expect(a.label).toBe("Earnings");
    expect(a.i).toBe(20);
    expect(a.values[19]).toBeNull();
    expect(a.values[20]).toBeCloseTo(10, 6);
  });

  it("adds the 52-week high only when the bars cover a year", () => {
    expect(autoVwaps(daily(30, 3), []).length).toBe(0);
    const cs = daily(400, 200);
    cs[10].h = 99;
    expect(autoVwaps(cs, []).map((a) => [a.label, a.i])).toEqual([["52W high", 200]]);
  });
});
