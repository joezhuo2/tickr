import { describe, expect, it } from "vitest";
import { dividendsSince, holdings, lotError, removeLot, totals, trailingDividends, upsertLot, validDay, type Lot } from "./portfolio";
import type { Quote } from "../types";

const day = (s: string) => Date.parse(`${s}T14:30:00Z`) / 1000;
const quote = (symbol: string, price: number, change: number, currency = "USD"): Quote =>
  ({ symbol, price, change, change_pct: (change / (price - change)) * 100, currency }) as Quote;

const lots: Lot[] = [
  { id: 1, symbol: "AAPL", shares: 10, cost: 100, date: "2024-01-10" },
  { id: 2, symbol: "AAPL", shares: 10, cost: 200, date: "2024-06-10" },
  { id: 3, symbol: "MSFT", shares: 5, cost: 300, date: "2023-01-01" },
];
const divs = { AAPL: [{ t: day("2024-02-09"), amount: 0.25 }, { t: day("2024-08-12"), amount: 0.25 }, { t: day("2024-11-08"), amount: 0.25 }] };
const now = day("2024-12-01");

describe("portfolio", () => {
  it("validates days and lots", () => {
    expect(validDay("2024-02-29")).toBe(true);
    expect(validDay("2023-02-29")).toBe(false);
    expect(validDay("2024-1-01")).toBe(false);
    const ok = { symbol: "BRK.B", shares: 1.5, cost: 0, date: "2024-01-01" };
    expect(lotError(ok, "2024-12-01")).toBeNull();
    expect(lotError({ ...ok, symbol: "" }, "2024-12-01")).toMatch(/symbol/);
    expect(lotError({ ...ok, shares: 0 }, "2024-12-01")).toMatch(/Shares/);
    expect(lotError({ ...ok, cost: -1 }, "2024-12-01")).toMatch(/Cost/);
    expect(lotError({ ...ok, cost: NaN }, "2024-12-01")).toMatch(/Cost/);
    expect(lotError({ ...ok, date: "2025-01-01" }, "2024-12-01")).toMatch(/future/);
  });

  it("adds, edits and removes lots", () => {
    const added = upsertLot(lots, { symbol: "NVDA", shares: 1, cost: 1, date: "2024-01-01" });
    expect(added.at(-1)?.id).toBe(4);
    const edited = upsertLot(added, { id: 4, symbol: "NVDA", shares: 2, cost: 1, date: "2024-01-01" });
    expect(edited.find((l) => l.id === 4)?.shares).toBe(2);
    expect(edited).toHaveLength(4);
    expect(removeLot(edited, 4)).toEqual(lots);
    expect(upsertLot([], { symbol: "X", shares: 1, cost: 1, date: "2024-01-01" })[0].id).toBe(1);
  });

  it("counts dividends after the purchase day and over the trailing year", () => {
    expect(dividendsSince(divs.AAPL, "2024-01-10")).toBeCloseTo(0.75);
    expect(dividendsSince(divs.AAPL, "2024-08-12")).toBeCloseTo(0.25);
    expect(dividendsSince(divs.AAPL, "2024-08-11")).toBeCloseTo(0.5);
    expect(trailingDividends(divs.AAPL, day("2025-02-10"))).toBeCloseTo(0.5);
  });

  it("rolls lots up into holdings with P&L, weight and dividends", () => {
    const rows = holdings(lots, { AAPL: quote("AAPL", 180, 2), MSFT: quote("MSFT", 400, -4) }, divs, now);
    expect(rows.map((r) => r.symbol)).toEqual(["AAPL", "MSFT"]);
    const [aapl, msft] = rows;
    expect(aapl.shares).toBe(20);
    expect(aapl.avgCost).toBe(150);
    expect(aapl.basis).toBe(3000);
    expect(aapl.value).toBe(3600);
    expect(aapl.dayPnl).toBe(40);
    expect(aapl.pnl).toBe(600);
    expect(aapl.pnlPct).toBe(20);
    expect(aapl.weight).toBeCloseTo((3600 / 5600) * 100);
    expect(aapl.received).toBeCloseTo(10 * 0.75 + 10 * 0.5);
    expect(aapl.ttm).toBeCloseTo(20 * 0.75);
    expect(aapl.yoc).toBeCloseTo((15 / 3000) * 100);
    expect(aapl.lots.map((l) => l.id)).toEqual([1, 2]);
    expect(msft.dayPnl).toBe(-20);
    expect(msft.received).toBe(0);
    expect(msft.yoc).toBe(0);
  });

  it("totals per currency and skips unpriced holdings in value", () => {
    const rows = holdings([...lots, { id: 4, symbol: "SHOP.TO", shares: 2, cost: 50, date: "2024-01-01" }, { id: 5, symbol: "ZZZ", shares: 1, cost: 10, date: "2024-01-01" }], { AAPL: quote("AAPL", 180, 2), MSFT: quote("MSFT", 400, -4), "SHOP.TO": quote("SHOP.TO", 100, 0, "CAD") }, divs, now);
    expect(rows.at(-1)?.symbol).toBe("ZZZ");
    expect(rows.find((r) => r.symbol === "ZZZ")?.weight).toBeNull();
    const t = totals(rows);
    const usd = t.find((x) => x.currency === "USD")!;
    expect(usd.value).toBe(5600);
    expect(usd.basis).toBe(4510);
    expect(usd.pnl).toBe(1100);
    expect(usd.pnlPct).toBeCloseTo((1100 / 4500) * 100);
    expect(usd.dayPnl).toBe(20);
    expect(usd.dayPct).toBeCloseTo((20 / 5580) * 100);
    expect(usd.missing).toBe(1);
    expect(usd.ttm).toBeCloseTo(15);
    const cad = t.find((x) => x.currency === "CAD")!;
    expect(cad.value).toBe(200);
    expect(rows.find((r) => r.symbol === "SHOP.TO")?.weight).toBe(100);
    expect(totals([])).toEqual([]);
  });
});
