import { describe, expect, it } from "vitest";
import { hourSeasonality, seasonRetryDue, seasonality, weekdaySeasonality } from "./seasonality";
import type { Candle } from "../types";

const bar = (y: number, m: number, o: number, c: number): Candle => ({ t: Date.UTC(y, m, 1) / 1000, o, h: c, l: c, c, v: 0 });
const NOW = Date.UTC(2024, 5, 15) / 1000;

describe("seasonality", () => {
  it("averages return by calendar month and counts positive years", () => {
    const s = seasonality([bar(2022, 0, 100, 110), bar(2022, 1, 110, 99), bar(2023, 0, 99, 99), bar(2023, 1, 99, 108.9)], undefined, NOW)!;
    expect(s[0].avg).toBeCloseTo(5);
    expect(s[0].positive).toBe(50);
    expect(s[0].years).toBe(2);
    expect(s[1].avg).toBeCloseTo(0);
    expect(s[1].positive).toBe(50);
    expect(s[2].years).toBe(0);
  });

  it("ignores the month still in progress", () => {
    const s = seasonality([bar(2024, 4, 100, 110), bar(2024, 5, 110, 50)], undefined, NOW)!;
    expect(s[5].years).toBe(0);
    expect(s[4].years).toBe(1);
  });

  it("uses the exchange offset to find the month", () => {
    const sydney = { t: Date.UTC(2023, 2, 31, 14) / 1000, o: 1, h: 1, l: 1, c: 2, v: 0 };
    expect(seasonality([sydney], { gmtoffset: 36000 }, NOW)![3].years).toBe(1);
  });

  it("returns null with no usable history", () => {
    expect(seasonality([], undefined, NOW)).toBeNull();
  });
});

it("counts summer months in the right month when read in winter", () => {
  const at = (m: number, hour: number, c: number): Candle => ({ t: Date.UTC(2025, m, 1, hour) / 1000, o: c, h: c, l: c, c, v: 0 });
  const s = seasonality([at(2, 5, 100), at(3, 4, 110), at(4, 4, 121)], { timezone: "America/New_York", gmtoffset: -18000 }, Date.UTC(2026, 11, 27) / 1000)!;
  expect(s.map((m) => m.years).slice(2, 5)).toEqual([1, 1, 1]);
  expect(s[3].avg).toBeCloseTo(10);
});

describe("weekdaySeasonality", () => {
  const day = (d: number, c: number): Candle => ({ t: Date.UTC(2024, 0, d, 14, 30) / 1000, o: c, h: c, l: c, c, v: 0 });
  it("averages close-to-close returns by weekday with win rate", () => {
    const s = weekdaySeasonality([day(5, 100), day(8, 110), day(9, 99), day(15, 99), day(16, 108.9)], { gmtoffset: 0 })!;
    expect(s.map((b) => b.key)).toEqual([1, 2]);
    expect(s[0]).toMatchObject({ key: 1, count: 2, positive: 50 });
    expect(s[0].avg).toBeCloseTo(5);
    expect(s[1].avg).toBeCloseTo(0);
  });
  it("uses the exchange time zone for the day", () => {
    const late = (t: number, c: number): Candle => ({ t, o: c, h: c, l: c, c, v: 0 });
    const s = weekdaySeasonality([late(Date.UTC(2024, 0, 7, 20) / 1000, 1), late(Date.UTC(2024, 0, 8, 20) / 1000, 2)], { gmtoffset: 36000 })!;
    expect(s[0].key).toBe(2);
  });
  it("returns null without two bars", () => expect(weekdaySeasonality([day(5, 1)], { gmtoffset: 0 })).toBeNull());
});

describe("hourSeasonality", () => {
  const bar = (h: number, o: number, c: number): Candle => ({ t: Date.UTC(2024, 0, 8, h, 30) / 1000, o, h: c, l: o, c, v: 0 });
  it("groups open-to-close bar returns by exchange hour", () => {
    const s = hourSeasonality([bar(14, 100, 101), bar(15, 101, 100), bar(14, 100, 103)], { gmtoffset: -18000 })!;
    expect(s.map((b) => b.key)).toEqual([9, 10]);
    expect(s[0].avg).toBeCloseTo(2);
    expect(s[0].positive).toBe(100);
    expect(s[1].positive).toBe(0);
  });
  it("returns null without bars", () => expect(hourSeasonality([], { gmtoffset: 0 })).toBeNull());
});

it("retries a failed load on the next refresh or another symbol, not on every tick", () => {
  const failed = { symbol: "AAPL", at: 100_000 };
  expect(seasonRetryDue(null, "AAPL", 100_000)).toBe(true);
  expect(seasonRetryDue(failed, "AAPL", 101_000)).toBe(false);
  expect(seasonRetryDue(failed, "AAPL", 115_000)).toBe(true);
  expect(seasonRetryDue(failed, "MSFT", 101_000)).toBe(true);
  expect(seasonRetryDue(failed, "AAPL", 115_000, 60_000)).toBe(false);
});
