import { describe, expect, it } from "vitest";
import { corrMatrix, correlate, dailyCloses, pearson, type Closes } from "./correlation";

const DAY = 86400;
const start = Date.UTC(2026, 0, 5) / 1000 + 14.5 * 3600;

function closes(values: number[], skip: number[] = []): Closes {
  return dailyCloses(values.flatMap((c, i) => (skip.includes(i) ? [] : [{ t: start + i * DAY, o: c, h: c, l: c, c, v: 0 }])));
}

const wave = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));

describe("pearson", () => {
  it("is 1 for linear, -1 for inverse, null for flat", () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
    expect(pearson([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1);
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull();
    expect(pearson([1], [1])).toBeNull();
  });
});

describe("dailyCloses", () => {
  it("keys by UTC day and drops bad closes", () => {
    const m = dailyCloses([
      { t: start, o: 1, h: 1, l: 1, c: 10, v: 0 },
      { t: start + DAY, o: 1, h: 1, l: 1, c: 0, v: 0 },
      { t: start + 2 * DAY, o: 1, h: 1, l: 1, c: NaN, v: 0 },
    ]);
    expect([...m.entries()]).toEqual([["2026-01-05", 10]]);
  });
});

describe("correlate", () => {
  const base = wave(80, (i) => 100 + 5 * Math.sin(i / 3) + i * 0.1);
  it("matches identical moves and opposite moves on aligned days", () => {
    const a = closes(base);
    const b = closes(base.map((c) => c * 2));
    const inv = closes(base.map((c) => 300 - c));
    expect(correlate(a, b, 60)).toBeCloseTo(1);
    expect(correlate(a, inv, 60)!).toBeLessThan(-0.9);
  });

  it("aligns on shared days only and needs enough returns", () => {
    const a = closes(base, [3, 10]);
    const b = closes(base, [20]);
    expect(correlate(a, b, 250)).toBeCloseTo(1);
    expect(correlate(closes(base.slice(0, 15)), closes(base.slice(0, 15)), 60)).toBeNull();
  });
});

describe("corrMatrix", () => {
  it("is symmetric with a unit diagonal and nulls for missing series", () => {
    const a = closes(wave(70, (i) => 50 + Math.sin(i)));
    const b = closes(wave(70, (i) => 50 + Math.cos(i * 0.7)));
    const m = corrMatrix([a, b, null], 60);
    expect(m[0][0]).toBe(1);
    expect(m[0][1]).toBe(m[1][0]);
    expect(m[2]).toEqual([null, null, null]);
    expect(m[0][2]).toBeNull();
  });
});
