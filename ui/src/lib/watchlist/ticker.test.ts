import { describe, expect, it } from "vitest";
import { chartDue, closedRest, shouldPoll, tickerCell } from "./ticker";
import type { Quote } from "../types";

describe("mini ticker cells", () => {
  const row = { symbol: "AAPL", price: 190.5, change: -1.25, change_pct: -0.65, currency: "USD" };

  it("formats price and change as percent or points", () => {
    expect(tickerCell(row, true)).toEqual({ price: "$190.50", change: "−0.65%", tone: "down" });
    expect(tickerCell(row, false)).toEqual({ price: "$190.50", change: "−1.25", tone: "down" });
  });

  it("shows a dash for a symbol without a quote", () => {
    expect(tickerCell({ symbol: "AAPL", price: null, change: null, change_pct: null, currency: "" }, true)).toEqual({ price: "—", change: "—", tone: "flat" });
  });

  it("handles missing changes", () => {
    expect(tickerCell({ ...row, change: null, change_pct: null }, true)).toEqual({ price: "$190.50", change: "—", tone: "flat" });
  });
});

describe("chart window polling", () => {
  it("polls without a live stream", () => {
    expect(shouldPoll(0, 1000, 61_000)).toBe(true);
  });

  it("skips polls while trades arrive, but falls back when they stop", () => {
    const now = 1_000_000;
    expect(shouldPoll(now - 5_000, now - 15_000, now)).toBe(false);
    expect(shouldPoll(now - 61_000, now - 15_000, now)).toBe(true);
    expect(shouldPoll(now - 5_000, now - 301_000, now)).toBe(true);
  });
});

describe("closed market refresh", () => {
  const q = (session: string) => ({ session }) as Quote;

  it("reloads a settled chart on the quarter hour, not every refresh", () => {
    expect(chartDue(0, 61_000, 60, false)).toBe(true);
    expect(chartDue(0, 61_000, 60, true)).toBe(false);
    expect(chartDue(0, 901_000, 60, true)).toBe(true);
    expect(chartDue(800_000, 901_000, 60, true)).toBe(true);
    expect(chartDue(899_000, 901_000, 60, true)).toBe(false);
  });

  it("rests a list only while everything in it is closed", () => {
    expect(closedRest([q("closed"), null], 0, 120_000)).toBe(true);
    expect(closedRest([q("closed"), q("closed")], 899_000, 900_000)).toBe(false);
    expect(closedRest([q("closed"), q("regular")], 0, 120_000)).toBe(false);
    expect(closedRest([null], 0, 120_000)).toBe(false);
    expect(closedRest([], 0, 120_000)).toBe(false);
  });
});
