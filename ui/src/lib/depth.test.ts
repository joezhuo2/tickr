import { describe, expect, it } from "vitest";
import { bookDigits, bookRows, bookSteps, decimals, failText, spreadOf, stepScale, type LiveBook } from "./depth";

const book: LiveBook = { state: "live", bid: 99.5, ask: 100, bids: [[99.5, 2], [99.25, 1], [99, 4]], asks: [[100, 1], [100.125, 3]] };

describe("order book", () => {
  it("offers price steps that suit the price", () => {
    expect(bookSteps(stepScale(48_864)!)).toEqual([1, 5, 10, 50, 100]);
    expect(bookSteps(stepScale(1572)!)).toEqual([0.1, 0.5, 1, 5, 10]);
    expect(bookSteps(stepScale(0.046)!)).toEqual([0.000001, 0.000005, 0.00001, 0.00005, 0.0001]);
    expect(stepScale(1000)).toBe(0.1);
    for (const v of [0, -1, NaN, Infinity, null, undefined]) expect(stepScale(v)).toBeNull();
  });
  it("shows as many decimals as the step or the prices need", () => {
    expect([1, 0.5, 0.05, 1e-7, 2.5e-7, 100].map(decimals)).toEqual([0, 1, 2, 7, 8, 0]);
    expect(bookDigits(book, 0)).toBe(3);
    expect(bookDigits(book, 0.5)).toBe(1);
    expect(bookDigits({ ...book, bids: [], asks: [] }, 0)).toBe(0);
  });
  it("adds sizes up from the best price", () => {
    expect(bookRows(book.bids, 2)).toEqual([{ price: 99.5, size: 2, total: 2 }, { price: 99.25, size: 1, total: 3 }]);
    expect(bookRows([], 5)).toEqual([]);
  });
  it("measures the spread, unless the book is one-sided or crossed", () => {
    expect(spreadOf(book)).toEqual({ value: 0.5, pct: (0.5 / 99.75) * 100 });
    expect(spreadOf({ ...book, ask: null })).toBeNull();
    expect(spreadOf({ ...book, bid: 101 })).toBeNull();
  });
  it("says when Coinbase does not list the pair", () => {
    expect(failText("ZZZ-USD", "ZZZ-USD is not a valid product")).toBe("Coinbase does not trade ZZZ-USD");
    expect(failText("BTC-USD", "boom")).toContain("boom");
  });
});
