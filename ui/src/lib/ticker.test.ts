import { describe, expect, it } from "vitest";
import { chartDue, closedRest, shouldPoll, tickerCell } from "./ticker";
import type { Quote } from "./types";

describe("mini ticker cells", () => {
  const row = { symbol: "AAPL", price: 190.5, change: -1.25, change_pct: -0.65, currency: "USD" };

  it("formats price and change as percent or points", () => {
    expect(tickerCell(row, true)).toEqual({ price: "$190.50", change: "−0.65%", tone: "down" });
    expect(tickerCell(row, false)).toEqual({ price: "$190.50", change: "−1.25", tone: "down" });
  });

  it("handles missing changes", () => {
    expect(tickerCell({ ...row, change: null, change_pct: null }, true)).toEqual({ price: "$190.50", change: "—", tone: "flat" });
  });
});

describe("chart window polling", () => {
  it("polls without a live stream", () => {
    expect(shouldPoll(false, 1000, 1000, 2000)).toBe(true);
  });

  it("skips polls while trades arrive, but falls back when they stop", () => {
    const now = 1_000_000;
    expect(shouldPoll(true, now - 5_000, now - 15_000, now)).toBe(false);
    expect(shouldPoll(true, now - 61_000, now - 15_000, now)).toBe(true);
    expect(shouldPoll(true, now - 5_000, now - 301_000, now)).toBe(true);
  });
});

describe("closed market refresh", () => {
  const q = (session: string) => ({ session }) as Quote;

  it("reloads a settled chart every 15 minutes, not every refresh", () => {
    expect(chartDue(61_000, 60, false)).toBe(true);
    expect(chartDue(61_000, 60, true)).toBe(false);
    expect(chartDue(901_000, 60, true)).toBe(true);
  });

  it("rests a list only while everything in it is closed", () => {
    expect(closedRest([q("closed"), null], 120_000)).toBe(true);
    expect(closedRest([q("closed"), q("closed")], 900_000)).toBe(false);
    expect(closedRest([q("closed"), q("regular")], 120_000)).toBe(false);
    expect(closedRest([null], 120_000)).toBe(false);
    expect(closedRest([], 120_000)).toBe(false);
  });
});
