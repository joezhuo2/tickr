import { describe, expect, it } from "vitest";
import { dayChange, periodReturn, relativeStrength, SECTOR_ETF } from "./peers";

const DAY = 86400;
const bars = (closes: number[]) => closes.map((c, i) => ({ t: i * DAY, o: c, h: c, l: c, c, v: 0 }));

describe("periodReturn", () => {
  it("measures from the last close on or before the target day", () => {
    const b = bars(Array.from({ length: 40 }, (_, i) => 100 + i));
    expect(periodReturn(b, 30)).toBeCloseTo((139 / 109 - 1) * 100);
  });

  it("allows a few days of slack at the start, else unknown", () => {
    expect(periodReturn(bars(Array.from({ length: 28 }, () => 10)), 30)).toBe(0);
    expect(periodReturn(bars([10, 11]), 30)).toBeNull();
    expect(periodReturn([], 30)).toBeNull();
  });
});

describe("dayChange", () => {
  it("is the last close against the one before", () => {
    expect(dayChange(bars([100, 102]))).toBeCloseTo(2);
    expect(dayChange(bars([100]))).toBeNull();
    expect(dayChange(bars([0, 1]))).toBeNull();
  });
});

describe("relativeStrength", () => {
  it("compounds the symbol against the ETF per period", () => {
    const sym = bars(Array.from({ length: 400 }, (_, i) => 100 * 1.002 ** i));
    const etf = bars(Array.from({ length: 400 }, () => 50));
    const rs = relativeStrength(sym, etf);
    expect(rs.map((r) => r.label)).toEqual(["1M", "3M", "6M", "1Y"]);
    expect(rs[0].etf).toBe(0);
    expect(rs[0].relative).toBeCloseTo(rs[0].symbol!);
    expect(relativeStrength(sym, [])[3].relative).toBeNull();
  });

  it("maps every S&P sector to an SPDR ETF", () => {
    expect(Object.keys(SECTOR_ETF)).toHaveLength(11);
  });
});
