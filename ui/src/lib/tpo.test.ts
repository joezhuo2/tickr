import { describe, expect, it } from "vitest";
import { tpoProfiles, tpoTick, valueArea } from "./tpo";
import type { Candle } from "./types";

const k = (t: number, l: number, h: number): Candle => ({ t, o: l, h, l, c: h, v: 1 });

describe("tpo", () => {
  it("picks a nice tick", () => {
    expect(tpoTick(0, 40)).toBe(1);
    expect(tpoTick(0, 100)).toBe(5);
    expect(tpoTick(100, 100)).toBeGreaterThan(0);
  });

  it("marks every row each period touched and finds the POC", () => {
    const day = 1_700_000_000 - (1_700_000_000 % 86400);
    const bars = [k(day + 3600, 10, 12), k(day + 5400, 11, 13), k(day + 7200, 11, 12)];
    const [p] = tpoProfiles(bars, 0, 2, "30m", 0, 1);
    expect(p.low).toBe(10);
    expect(p.rows).toEqual([[0], [0, 1, 2], [0, 1, 2], [1]]);
    expect(p.poc).toBe(1);
    expect([p.vaLow, p.vaHigh]).toEqual([1, 3]);
  });

  it("merges bars in the same period and splits sessions by day", () => {
    const day = 1_700_000_000 - (1_700_000_000 % 86400);
    const bars = [k(day + 3600, 10, 11), k(day + 3900, 10, 11), k(day + 90000, 20, 21)];
    const ps = tpoProfiles(bars, 0, 2, "5m", 0, 1);
    expect(ps).toHaveLength(2);
    expect(ps[0].rows[0]).toEqual([0]);
    expect(ps[1].low).toBe(20);
  });

  it("uses one session per month on daily bars", () => {
    const d = (m: number, day: number) => Date.UTC(2024, m, day) / 1000;
    const ps = tpoProfiles([k(d(0, 2), 5, 6), k(d(0, 3), 5, 7), k(d(1, 1), 5, 6)], 0, 2, "1d", 0, 1);
    expect(ps.map((p) => [p.from, p.to])).toEqual([[0, 1], [2, 2]]);
    expect(ps[0].rows[0]).toEqual([0, 1]);
  });

  it("expands the value area toward the heavier side", () => {
    expect(valueArea([1, 5, 1, 1, 1], 1)).toEqual([1, 3]);
    expect(valueArea([], 0)).toEqual([0, 0]);
  });
});
