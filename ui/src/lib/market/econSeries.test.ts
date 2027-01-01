import { describe, expect, it, vi } from "vitest";

vi.mock("../webFetch", () => ({
  fetchPublic: vi.fn(async () => "observation_date,UNRATE\n2026-08-01,4.3\n2026-09-01,.\n2026-10-01,4.4\n"),
  fetchJson: vi.fn(async () => [
    { page: 1 },
    [
      { indicator: { value: "GDP growth (annual %)" }, country: { value: "Canada" }, date: "2024", value: 1.5 },
      { indicator: { value: "GDP growth (annual %)" }, country: { value: "Canada" }, date: "2023", value: 1.2 },
      { indicator: { value: "GDP growth (annual %)" }, country: { value: "Canada" }, date: "2025", value: null },
    ],
  ]),
}));

import { needsLive } from "../chart/csvSymbol";
import { econCandles, econHits, fetchEconChart, FRED_SERIES, isEconSymbol, parseEconSymbol, parseFredCsv, parseWbSeries, rangeFrom } from "./econSeries";

describe("econSeries", () => {
  it("recognises FRED and World Bank symbols", () => {
    expect(parseEconSymbol(" fred:unrate ")).toEqual({ kind: "fred", id: "UNRATE" });
    expect(parseEconSymbol("WB:USA:NY.GDP.MKTP.KD.ZG")).toEqual({ kind: "wb", country: "USA", indicator: "NY.GDP.MKTP.KD.ZG" });
    expect(["AAPL", "FRED:", "CSV:QQQ", "WB:US:X", null].map(isEconSymbol)).toEqual([false, false, false, false, false]);
    expect(needsLive("FRED:UNRATE", "Price alerts need")).toBe("Price alerts need live market data, not an economic series");
  });

  it("parses FRED CSV with missing values and several columns", () => {
    const t = parseFredCsv("DATE,DGS2,DGS10\r\n2026-11-02,3.9,.\r\n2026-11-03,,4.2\r\n");
    expect(t.ids).toEqual(["DGS2", "DGS10"]);
    expect(t.rows.map((r) => r.v)).toEqual([[3.9, null], [null, 4.2]]);
    expect(t.rows[0].t).toBe(Date.UTC(2026, 10, 2) / 1000);
    expect(() => parseFredCsv("<html>Error</html>")).toThrow(/no data/);
  });

  it("parses World Bank series and surfaces API errors", () => {
    const wb = parseWbSeries([{}, [{ date: "2021", value: 2 }, { date: "2020", value: -1 }, { date: "2022", value: null }]]);
    expect(wb.points).toEqual([{ year: 2020, value: -1 }, { year: 2021, value: 2 }]);
    expect(() => parseWbSeries([{ message: [{ value: "Invalid value" }] }])).toThrow("World Bank: Invalid value");
  });

  it("suggests curated series", () => {
    expect(FRED_SERIES.length).toBeGreaterThanOrEqual(60);
    expect(new Set(FRED_SERIES.map(([id]) => id)).size).toBe(FRED_SERIES.length);
    expect(econHits("FRED:UNR")[0].symbol).toBe("FRED:UNRATE");
    expect(econHits("mortgage").map((h) => h.symbol)).toContain("FRED:MORTGAGE30US");
    expect(econHits("FRED:UNR").at(-1)?.symbol).toBe("FRED:UNR");
    expect(econHits("FRED:XYZ1")[0]).toMatchObject({ symbol: "FRED:XYZ1", exchange: "FRED" });
    expect(econHits("AA")).toEqual([]);
  });

  it("keeps the range but never fewer than two points", () => {
    const pts = [1, 2, 3].map((t) => ({ t: t * 100, value: t }));
    expect(econCandles(pts, 250).map((c) => c.t)).toEqual([200, 300]);
    expect(econCandles(pts, 150)[0]).toEqual({ t: 200, o: 2, h: 2, l: 2, c: 2, v: 0 });
    expect(rangeFrom("max", 1e9)).toBeNull();
    expect(rangeFrom("ytd", Date.UTC(2026, 5, 1) / 1000)).toBe(Date.UTC(2026, 0, 1) / 1000);
  });

  it("builds a chart for FRED and World Bank symbols", async () => {
    const fred = await fetchEconChart("fred:unrate", { range: "max", interval: "1d" });
    expect(fred.meta).toMatchObject({ symbol: "FRED:UNRATE", name: "Unemployment rate", exchange: "FRED", price: 4.4, prev_close: 4.3, currency: "%" });
    expect(fred.candles).toHaveLength(2);
    const wb = await fetchEconChart("WB:CAN:NY.GDP.MKTP.KD.ZG", { range: "max", interval: "1d" });
    expect(wb.meta.name).toBe("GDP growth (annual %) · Canada");
    expect(wb.candles.map((c) => c.c)).toEqual([1.2, 1.5]);
  });
});
