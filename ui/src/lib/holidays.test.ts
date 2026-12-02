import { describe, expect, it } from "vitest";
import { isEarlyClose, isMarketHoliday, isTradingDay } from "./holidays";

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

function holidaysIn(year: number): string[] {
  const out: string[] = [];
  for (let d = day(`${year}-01-01`); d < day(`${year + 1}-01-01`); d++) {
    if (isMarketHoliday(d)) out.push(new Date(d * 86_400_000).toISOString().slice(5, 10));
  }
  return out;
}

describe("isMarketHoliday", () => {
  it("matches the NYSE calendar across years", () => {
    expect(holidaysIn(2025)).toEqual(["01-01", "01-20", "02-17", "04-18", "05-26", "06-19", "07-04", "09-01", "11-27", "12-25"]);
    expect(holidaysIn(2026)).toEqual(["01-01", "01-19", "02-16", "04-03", "05-25", "06-19", "07-03", "09-07", "11-26", "12-25"]);
    expect(holidaysIn(2027)).toEqual(["01-01", "01-18", "02-15", "03-26", "05-31", "06-18", "07-05", "09-06", "11-25", "12-24"]);
  });

  it("applies the weekend observance rules", () => {
    expect(holidaysIn(2022)).toEqual(["01-17", "02-21", "04-15", "05-30", "06-20", "07-04", "09-05", "11-24", "12-26"]);
    expect(isMarketHoliday(day("2021-12-31"))).toBe(false);
    expect(isMarketHoliday(day("2023-01-02"))).toBe(true);
  });

  it("has no Juneteenth before 2022", () => {
    expect(holidaysIn(2021)).not.toContain("06-18");
    expect(holidaysIn(2021)).not.toContain("06-19");
  });
});

describe("isEarlyClose", () => {
  it("closes early before Independence Day, after Thanksgiving and on Christmas Eve", () => {
    for (const d of ["2025-07-03", "2025-11-28", "2025-12-24", "2026-11-27", "2026-12-24"]) expect(isEarlyClose(day(d))).toBe(true);
  });

  it("does not when the eve is a Friday or a holiday", () => {
    for (const d of ["2026-07-02", "2026-07-03", "2027-12-24", "2027-12-23", "2026-12-23"]) expect(isEarlyClose(day(d))).toBe(false);
  });
});

describe("isTradingDay", () => {
  it("excludes weekends and holidays", () => {
    expect(isTradingDay(day("2026-11-25"))).toBe(true);
    expect(isTradingDay(day("2026-11-26"))).toBe(false);
    expect(isTradingDay(day("2026-11-28"))).toBe(false);
  });
});
