import { describe, expect, it } from "vitest";
import { byDay, matches, mergeDays, monthLabel, monthOf, shiftMonth, weekdays, type MarketDate } from "./marketCalendar";

const row = (symbol: string, date: string, market_cap: number | null = null): MarketDate => ({
  symbol,
  name: `${symbol} Inc`,
  date,
  time: null,
  eps_estimate: null,
  market_cap,
  amount: null,
  pay_date: null,
});

describe("weekdays", () => {
  it("keeps Monday to Friday of the seven days", () => {
    expect(weekdays("2026-12-03")).toEqual(["2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09"]);
  });
});

describe("mergeDays", () => {
  const dates = ["2026-12-28", "2026-12-29"];
  const ok = (...value: MarketDate[]) => ({ status: "fulfilled", value }) as const;
  const bad = { status: "rejected", reason: "timed out" } as const;

  it("keeps the days that loaded and names the one that failed", () => {
    expect(mergeDays(dates, [ok(row("A", dates[0])), bad], undefined)).toEqual({ rows: [row("A", dates[0])], failed: [dates[1]], error: "timed out" });
  });

  it("keeps the old rows of a day whose refresh failed", () => {
    const old = [row("OLD", dates[0]), row("B", dates[1])];
    expect(mergeDays(dates, [ok(row("NEW", dates[0])), bad], old).rows?.map((r) => r.symbol)).toEqual(["NEW", "B"]);
    expect(mergeDays(dates, [bad, bad], old).rows).toEqual(old);
  });

  it("has no rows when every day failed the first time and no error when all loaded", () => {
    expect(mergeDays(dates, [bad, bad], undefined)).toEqual({ rows: undefined, failed: dates, error: "timed out" });
    expect(mergeDays(dates, [ok(), ok()], undefined)).toEqual({ rows: [], failed: [], error: null });
  });
});

describe("matches", () => {
  it("finds symbol or name, case-insensitive, and blank matches all", () => {
    expect(matches({ symbol: "CRM", name: "Salesforce" }, "sales")).toBe(true);
    expect(matches({ symbol: "CRM", name: "Salesforce" }, " crm ")).toBe(true);
    expect(matches({ symbol: "CRM", name: "Salesforce" }, "ko")).toBe(false);
    expect(matches({ symbol: "CRM", name: "Salesforce" }, "")).toBe(true);
  });
});

describe("byDay", () => {
  it("groups by date, biggest market cap first", () => {
    const g = byDay([row("B", "2026-12-02", 5), row("A", "2026-12-01"), row("C", "2026-12-02", 50), row("D", "2026-12-02")]);
    expect(g.map((d) => d.key)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(g[1].items.map((r) => r.symbol)).toEqual(["C", "B", "D"]);
  });
});

describe("months", () => {
  it("shifts across years and labels", () => {
    expect(monthOf("2026-12-01")).toBe("2026-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthLabel("2026-12", "en-US")).toBe("December 2026");
    expect(monthLabel("bad")).toBe("bad");
  });
});
