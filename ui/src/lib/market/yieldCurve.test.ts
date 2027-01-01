import { describe, expect, it } from "vitest";
import { parseFredCsv } from "./econSeries";
import { buildCurve, fetchFredIds, longId, oecdCurve, OECD_ECONOMIES, parseEcbCsv, shortId, toSeries, US_TENORS, yieldRow } from "./yieldCurve";
import { splitCsvLine } from "../watchlist/watchMeta";

const d = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;

describe("yieldCurve", () => {
  it("lists 40+ economies", () => {
    expect(OECD_ECONOMIES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(OECD_ECONOMIES.map(([cc]) => cc)).size).toBe(OECD_ECONOMIES.length);
  });

  it("builds today, 1 month and 1 year ago points", () => {
    const csv = `DATE,${shortId("DE")},${longId("DE")}\n2025-10-01,2.0,2.6\n2026-09-01,1.9,2.5\n2026-10-01,2.1,.\n`;
    const c = oecdCurve("DE", "Germany", toSeries([parseFredCsv(csv)]));
    expect(c.asOf).toBe(d("2026-10-01"));
    expect(c.points).toEqual([
      { label: "3M", years: 0.25, now: 2.1, m1: 1.9, y1: 2.0 },
      { label: "10Y", years: 10, now: 2.5, m1: 2.5, y1: 2.6 },
    ]);
    expect(yieldRow(c, "FRED:X")).toMatchObject({ m3: 2.1, y10: 2.5, inverted: false });
    expect(yieldRow(oecdCurve("JP", "Japan", new Map()), "")).toMatchObject({ m3: null, y10: null, spread: null, inverted: false });
  });

  it("flags inverted curves", () => {
    const s = toSeries([parseFredCsv("DATE,DGS3MO,DGS10\n2026-12-01,5.1,4.2\n")]);
    const row = yieldRow(buildCurve("US", "United States", "FRED", s, US_TENORS), "FRED:DGS10");
    expect(row.inverted).toBe(true);
    expect(row.spread).toBeCloseTo(-0.9);
  });

  it("parses ECB csvdata with quoted titles", () => {
    expect(splitCsvLine('a,"b, c",d')).toEqual(["a", "b, c", "d"]);
    const csv = 'KEY,FREQ,TITLE,TIME_PERIOD,OBS_VALUE\nYC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y,B,"Yield, 10y",2026-12-02,2.61\nYC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_3M,B,"Yield, 3m",2026-12-02,1.95\n';
    const s = parseEcbCsv(csv);
    expect(s.get("SR_10Y")).toEqual([[d("2026-12-02"), 2.61]]);
    expect(s.get("SR_3M")?.[0][1]).toBe(1.95);
    expect(() => parseEcbCsv("<html></html>")).toThrow(/ECB/);
  });

  it("splits a failing batch so one missing series leaves only its own gap", async () => {
    const urls: string[] = [];
    const get = async (url: string) => {
      urls.push(url);
      const ids = new URL(url).searchParams.get("id")!.split(",");
      if (ids.includes("BAD")) throw new Error("400");
      return `DATE,${ids.join(",")}\n2026-10-01,${ids.map(() => 1).join(",")}\n`;
    };
    const tables = await fetchFredIds(["A", "BAD", "C", "D"], "2025-01-01", get);
    expect([...toSeries(tables).keys()].sort()).toEqual(["A", "C", "D"]);
    await expect(fetchFredIds(["BAD"], "2025-01-01", get)).rejects.toThrow("400");
  });
});
