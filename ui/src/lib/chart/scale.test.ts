import { describe, expect, it } from "vitest";
import { fitScale, forward, fromY, inverse, placeable, scaleLabel, scaleTicks, shiftRange, stretchRange, toY, visibleExtremes } from "./scale";
import { niceTicks } from "../format";

describe("price scales", () => {
  it("takes any finite price except zero and below on a log scale", () => {
    for (const scale of ["linear", "percent", "indexed"] as const) expect([-5, 0, 5, NaN, Infinity].map((p) => placeable(p, scale))).toEqual([true, true, true, false, false]);
    expect([-5, 0, 5, NaN].map((p) => placeable(p, "log"))).toEqual([false, false, true, false]);
  });
  it("preserves linear geometry and ticks", () => {
    const fit = fitScale([100, 200], [80, 220], "linear", 100);
    expect(fit).toEqual({ lo: 71.6, hi: 228.4, scale: "linear" });
    expect(forward(125, 100, 200, "linear")).toBe(0.25);
    expect(scaleTicks(100, 200, "linear", 100)).toEqual(niceTicks(100, 200));
  });

  it.each(["linear", "log", "percent"] as const)("round trips %s positions", (scale) => {
    for (const position of [-0.06, 0, 0.25, 0.5, 1, 1.06]) {
      expect(forward(inverse(position, 10, 1000, scale), 10, 1000, scale)).toBeCloseTo(position, 12);
    }
  });

  it("spaces equal ratios evenly and uses price levels for log ticks", () => {
    expect(forward(10, 1, 100, "log")).toBeCloseTo(0.5);
    expect(scaleTicks(1, 100, "log", 1)).toEqual([1, 2, 5, 10, 20, 50, 100]);
    const ticks = scaleTicks(100, 110, "log", 100);
    expect(ticks.length).toBeGreaterThan(1);
    expect(ticks.every((v) => v >= 100 && v <= 110)).toBe(true);
  });

  it("excludes non-positive overlays and falls back without positive candles", () => {
    const fit = fitScale([10, 100], [-20, 0, 200], "log", 10);
    expect(fit.scale).toBe("log");
    expect(fit.lo).toBeGreaterThan(0);
    expect(forward(10, fit.lo, fit.hi, fit.scale)).toBeCloseTo(0.06 / 1.12);
    expect(fitScale([-10, 0], [200], "log", 0).scale).toBe("linear");
    expect(Number.isFinite(forward(0, fit.lo, fit.hi, fit.scale))).toBe(true);
  });

  it("rebases percent ticks and labels to the first visible close", () => {
    expect(scaleLabel(112.5, "percent", 100)).toBe("+12.5%");
    expect(scaleLabel(97, "percent", 100)).toBe("-3.0%");
    expect(scaleLabel(100, "percent", 100)).toBe("0%");
    expect(scaleLabel(100, "percent", 125)).toBe("-20.0%");
    expect(scaleTicks(90, 110, "percent", 100)).toEqual([90, 95, 100, 105, 110]);
    expect(fitScale([0, 10], [], "percent", 0).scale).toBe("linear");
  });

  it("keeps empty and flat fits finite", () => {
    for (const values of [[], [5, 5]]) {
      for (const mode of ["linear", "log", "percent"] as const) {
        const fit = fitScale(values, [], mode, 5);
        expect(Number.isFinite(fit.lo)).toBe(true);
        expect(fit.hi).toBeGreaterThan(fit.lo);
      }
    }
  });
});

describe("manual price range", () => {
  it("stretches around the middle and shifts by a fraction of the range", () => {
    expect(stretchRange(100, 200, "linear", 2)).toEqual({ lo: 50, hi: 250 });
    expect(shiftRange(100, 200, "linear", 0.1)).toEqual({ lo: 110, hi: 210 });
    const log = stretchRange(10, 1000, "log", 0.5);
    expect(log.lo).toBeCloseTo(10 ** 1.5);
    expect(log.hi).toBeCloseTo(10 ** 2.5);
  });
});

describe("inverted and indexed scales", () => {
  it.each(["linear", "log", "indexed"] as const)("maps %s prices to screen fractions both ways, inverted or not", (scale) => {
    for (const invert of [false, true]) {
      for (const price of [10, 55, 400, 1000]) {
        expect(fromY(toY(price, 10, 1000, scale, invert), 10, 1000, scale, invert)).toBeCloseTo(price, 9);
      }
    }
    expect(toY(1000, 10, 1000, scale)).toBeCloseTo(0);
    expect(toY(1000, 10, 1000, scale, true)).toBeCloseTo(1);
    expect(toY(10, 10, 1000, scale, true)).toBeCloseTo(0);
  });

  it("labels and ticks relative to 100 at the first visible bar", () => {
    expect(scaleLabel(50, "indexed", 50)).toBe("100.0");
    expect(scaleLabel(56.5, "indexed", 50)).toBe("113.0");
    expect(scaleLabel(40, "indexed", 50)).toBe("80.0");
    const ticks = scaleTicks(40, 60, "indexed", 50);
    expect(ticks.map((t) => +(t / 50 * 100).toFixed(6))).toEqual(niceTicks(80, 120));
  });

  it("falls back to linear when the indexed base is not positive", () => {
    expect(fitScale([10, 20], [], "indexed", 10).scale).toBe("indexed");
    expect(fitScale([10, 20], [], "indexed", 0).scale).toBe("linear");
    expect(fitScale([10, 20], [], "indexed", -5).scale).toBe("linear");
  });
});

describe("visibleExtremes", () => {
  const bars = [
    { h: 12, l: 9, c: 10 },
    { h: 15, l: 11, c: 14 },
    { h: 13, l: 8, c: 9 },
    { h: 20, l: 1, c: 5 },
  ];

  it("stops stretching before the axis range collapses or overflows", () => {
    for (const scale of ["linear", "log"] as const) {
      for (const factor of [0.9, 1.5]) {
        let r = { lo: 85_000, hi: 95_000 };
        for (let i = 0; i < 2000; i++) r = stretchRange(r.lo, r.hi, scale, factor);
        expect(r.hi - r.lo).toBeGreaterThan(1e-6);
        expect(Number.isFinite(r.hi) && Number.isFinite(r.lo)).toBe(true);
        if (scale === "log") expect(r.lo).toBeGreaterThan(0);
        expect(stretchRange(r.lo, r.hi, scale, factor > 1 ? 0.5 : 2)).not.toEqual(r);
      }
    }
  });

  it("picks the visible high and low with their bars", () => {
    expect(visibleExtremes(bars, 0, 2, true)).toEqual({ hi: { i: 1, price: 15 }, lo: { i: 2, price: 8 } });
    expect(visibleExtremes(bars, 0, 2, false)).toEqual({ hi: { i: 1, price: 14 }, lo: { i: 2, price: 9 } });
    expect(visibleExtremes(bars, -3, 9, true)).toEqual({ hi: { i: 3, price: 20 }, lo: { i: 3, price: 1 } });
    expect(visibleExtremes([], 0, 5, true)).toBeNull();
  });
});
