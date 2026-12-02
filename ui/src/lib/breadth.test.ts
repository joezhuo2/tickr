import { describe, expect, it } from "vitest";
import { breadth, share } from "./breadth";

const row = (change_pct: number | null, price: number | null, sma50: number | null, sma200: number | null, error: string | null = null) => ({
  change_pct,
  price,
  sma50,
  sma200,
  error,
});

describe("breadth", () => {
  it("counts advancers, decliners and members above their averages", () => {
    const b = breadth([row(1.2, 110, 100, 120), row(-0.5, 90, 100, 80), row(0, 100, 100, null), row(2, 50, null, null), row(5, 200, 100, 100, "boom")]);
    expect(b).toEqual({ advancers: 2, decliners: 1, unchanged: 1, above50: 1, with50: 3, above200: 1, with200: 2 });
  });

  it("skips missing and non-finite values", () => {
    expect(breadth([row(null, null, 1, 1), row(NaN, Infinity, 1, 1)])).toEqual({
      advancers: 0,
      decliners: 0,
      unchanged: 0,
      above50: 0,
      with50: 0,
      above200: 0,
      with200: 0,
    });
  });

  it("shares guard an empty whole", () => {
    expect(share(1, 4)).toBe(25);
    expect(share(0, 0)).toBeNull();
  });
});
