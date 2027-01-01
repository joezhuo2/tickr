import { afterEach, describe, expect, it } from "vitest";
import { axisTime, fullTime, isoDay, newsDate, stamp, useTimeFormat, type ClockFormat, type DateOrder } from "./format";
import { asOf, clock } from "./freshness";
import { formatDay } from "./market/calendar";
import { fireTime } from "./alerts/alerts";

const t = Date.UTC(2026, 9, 2, 14, 5, 9) / 1000;

afterEach(() => useTimeFormat({ clock: "system", date_order: "system" }));

const expected: Record<ClockFormat, Record<DateOrder, string>> = {
  system: { system: "Fri Oct 2, 2026 14:05", mdy: "Fri Oct 2, 2026 14:05", dmy: "Fri 2 Oct 2026 14:05", ymd: "Fri 2026-10-02 14:05" },
  "24": { system: "Fri Oct 2, 2026 14:05", mdy: "Fri Oct 2, 2026 14:05", dmy: "Fri 2 Oct 2026 14:05", ymd: "Fri 2026-10-02 14:05" },
  "12": { system: "Fri Oct 2, 2026 2:05 PM", mdy: "Fri Oct 2, 2026 2:05 PM", dmy: "Fri 2 Oct 2026 2:05 PM", ymd: "Fri 2026-10-02 2:05 PM" },
};

describe("time format prefs", () => {
  for (const c of ["system", "12", "24"] as ClockFormat[]) {
    for (const o of ["system", "mdy", "dmy", "ymd"] as DateOrder[]) {
      it(`formats the chart tooltip with clock ${c} and order ${o}`, () => {
        useTimeFormat({ clock: c, date_order: o });
        expect(fullTime(t, 0, "5m")).toBe(expected[c][o]);
      });
    }
  }

  it("keeps today's labels for system users", () => {
    expect(axisTime(t, 0, "5d")).toBe("Fri 14:05");
    expect(axisTime(t, 0, "6mo")).toBe("Oct 2");
    expect(axisTime(t, 0, "5y")).toBe("Oct 2026");
    expect(newsDate(t, 0)).toBe("Oct 2, 2026 14:05");
    expect(clock(t, 0, true)).toBe("14:05:09");
    expect(isoDay(t)).toBe("2026-10-02");
  });

  it("applies to axis labels, news, freshness and ISO day labels", () => {
    useTimeFormat({ clock: "12", date_order: "dmy" });
    expect(axisTime(t, 0, "1d")).toBe("2:05 PM");
    expect(axisTime(t, 0, "6mo")).toBe("2 Oct");
    expect(axisTime(t, 0, "6mo", "60m")).toBe("2 Oct 2:05 PM");
    expect(newsDate(t, 0)).toBe("2 Oct 2026 2:05 PM");
    expect(clock(t, 0, true)).toBe("2:05:09 PM");
    expect(asOf(t, t + 10 * 86400, 0)).toBe("2 Oct 2:05 PM");
    expect(isoDay(t)).toBe("2 Oct 2026");
    useTimeFormat({ clock: "24", date_order: "ymd" });
    expect(axisTime(t, 0, "5y")).toBe("2026-10");
    expect(axisTime(Date.UTC(2026, 9, 2, 0, 5) / 1000, 0, "1d")).toBe("00:05");
  });

  it("writes midnight and noon on the 12-hour clock", () => {
    useTimeFormat({ clock: "12", date_order: "system" });
    expect(axisTime(Date.UTC(2026, 9, 2, 0, 5) / 1000, 0, "1d")).toBe("12:05 AM");
    expect(axisTime(Date.UTC(2026, 9, 2, 12, 5) / 1000, 0, "1d")).toBe("12:05 PM");
  });

  it("drives locale formats: system order keeps the locale, a set order builds the date", () => {
    const ms = t * 1000;
    const opts = { hour: "numeric", minute: "2-digit", timeZone: "UTC" } as const;
    expect(stamp(ms, opts, "en-US")).toBe(new Date(ms).toLocaleTimeString("en-US", opts));
    useTimeFormat({ clock: "24", date_order: "system" });
    expect(stamp(ms, opts, "en-US")).toBe("14:05");
    useTimeFormat({ clock: "12", date_order: "system" });
    expect(stamp(ms, opts, "en-GB").replace(/ /g, " ").toLowerCase()).toBe("2:05 pm");
    useTimeFormat({ clock: "24", date_order: "dmy" });
    expect(formatDay("2026-10-02", { weekday: "short", month: "short", day: "numeric" })).toBe("Fri 2 Oct");
    expect(fireTime(t, "en-US", "America/New_York")).toBe("2 Oct 2026 10:05");
    useTimeFormat({ clock: "12", date_order: "ymd" });
    expect(stamp(ms, { year: "numeric", month: "numeric", day: "numeric", timeZone: "Asia/Tokyo" })).toBe("2026-10-02");
    expect(stamp(ms, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Tokyo" })).toBe("Oct 2 11:05 PM");
  });
});
