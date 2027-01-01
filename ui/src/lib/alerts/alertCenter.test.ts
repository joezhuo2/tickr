import { describe, expect, it } from "vitest";
import { childIds, firedRelease, groupProgress, historyPrice, soloAlerts, type GroupAlert } from "./alertCenter";
import { num } from "../format";

const group = (children: Record<string, number>): GroupAlert => ({ id: 1, group: "Tech", kind: "day_percent", direction: "below", level: 5, recurring: false, cooldown_mins: 15, regular_only: false, enabled: true, children });

describe("alert center", () => {
  it("hides group children from the single-symbol list", () => {
    const groups = [group({ AAPL: 2, MSFT: 3 }), group({ NVDA: 5 })];
    expect([...childIds(groups)].sort()).toEqual([2, 3, 5]);
    expect(soloAlerts([{ id: 1 }, { id: 2 }, { id: 4 }, { id: 5 }], groups).map((a) => a.id)).toEqual([1, 4]);
  });

  it("counts armed and fired children", () => {
    const alerts = [
      { id: 2, enabled: true, triggered_at: null },
      { id: 3, enabled: false, triggered_at: 10 },
      { id: 9, enabled: true, triggered_at: null },
    ];
    expect(groupProgress(group({ AAPL: 2, MSFT: 3 }), alerts, 2)).toEqual({ total: 2, skipped: 0, armed: 1, fired: 1 });
    expect(groupProgress(group({}), alerts, 0)).toEqual({ total: 0, skipped: 0, armed: 0, fired: 0 });
    expect(groupProgress(group({ AAPL: 2, MSFT: 3 }), alerts, 5)).toMatchObject({ total: 5, skipped: 3, armed: 1 });
  });

  it("tells an economic release from a ticker in the history", () => {
    expect(firedRelease({ symbol: "CPI", text: "CPI is released in 10 min.", price: null })).toBe(true);
    expect(firedRelease({ symbol: "CPI", text: "CPI is 30.0000 USD, at or above your 30.0000 alert.", price: 30 })).toBe(false);
    expect(firedRelease({ symbol: "AAPL", text: "AAPL: a report is released today", price: null })).toBe(false);
  });

  it("shows a dash for history without a price", () => {
    expect(historyPrice({ price: null })).toBe("—");
    expect(historyPrice({ price: Number.NaN })).toBe("—");
    expect(historyPrice({ price: 101.5 })).toBe(num(101.5));
  });
});
