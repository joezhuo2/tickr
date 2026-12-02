import { describe, expect, it } from "vitest";
import { shouldPoll, tickerCell } from "./ticker";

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
