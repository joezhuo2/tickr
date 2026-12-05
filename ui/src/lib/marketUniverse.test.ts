import { describe, expect, it } from "vitest";
import { isMarketUniverse, loadMarketUniverse, nasdaqUrl, parseNasdaq, parseYahooRegion, textNum } from "./marketUniverse";

const NASDAQ = {
  data: {
    rows: [
      { symbol: "AAPL", name: "Apple Inc. Common Stock", lastsale: "$227.52", netchange: "-1.23", pctchange: "-0.537%", marketCap: "3,458,123,456,789", country: "United States", ipoyear: "1980", volume: "45,123,456", sector: "Technology", industry: "Computer Manufacturing", url: "/market-activity/stocks/aapl" },
      { symbol: "BRK/B", name: "Berkshire", lastsale: "$450.00", netchange: "UNCH", pctchange: "", marketCap: "", country: "", ipoyear: "", volume: "3,000", sector: "", industry: "" },
      { symbol: "ABR^D", name: "Preferred", lastsale: "$20", netchange: "0", pctchange: "0%", marketCap: "0", volume: "1" },
      { symbol: "AAPL", name: "duplicate" },
      null,
      { name: "no symbol" },
    ],
  },
};

describe("textNum", () => {
  it("parses dollar, percent and comma strings", () => {
    expect(textNum("$12.34")).toBe(12.34);
    expect(textNum("1.2%")).toBe(1.2);
    expect(textNum("-0.5%")).toBe(-0.5);
    expect(textNum("1,234")).toBe(1234);
    expect(textNum("")).toBeNull();
    expect(textNum("NA")).toBeNull();
    expect(textNum("UNCH")).toBeNull();
    expect(textNum(7)).toBe(7);
    expect(textNum(NaN)).toBeNull();
  });
});

describe("parseNasdaq", () => {
  it("keeps common stocks and parses every column defensively", () => {
    const rows = parseNasdaq(NASDAQ, "NASDAQ");
    expect(rows.map((r) => r.symbol)).toEqual(["AAPL", "BRK-B"]);
    const [a, b] = rows;
    expect(a).toMatchObject({ name: "Apple Inc. Common Stock", price: 227.52, net_change: -1.23, change_pct: -0.537, market_cap: 3458123456789, country: "United States", ipo_year: 1980, volume: 45123456, sector: "Technology", industry: "Computer Manufacturing", exchange: "NASDAQ", rsi: null });
    expect(b).toMatchObject({ price: 450, net_change: null, change_pct: null, market_cap: null, country: null, ipo_year: null, sector: null });
    expect(parseNasdaq(null)).toEqual([]);
    expect(parseNasdaq({ data: { table: { rows: [{ symbol: "msft", lastsale: "$1" }] } } })[0].symbol).toBe("MSFT");
  });
});

describe("parseYahooRegion", () => {
  it("reads raw numbers or {raw} objects", () => {
    const got = parseYahooRegion(
      {
        total: 3,
        quotes: [
          { symbol: "SHEL.L", longName: "Shell plc", regularMarketPrice: 2700.5, regularMarketChangePercent: { raw: 1.5 }, marketCap: 1.7e11, currency: "GBp", fullExchangeName: "LSE", trailingPE: 12, averageAnalystRating: "1.8 - Buy", fiftyTwoWeekHigh: 3000 },
          { symbol: "" },
          { symbol: "AZN.L", shortName: "AstraZeneca", regularMarketPrice: "bad" },
        ],
      },
      "United Kingdom",
    );
    expect(got.total).toBe(3);
    expect(got.rows.map((r) => r.symbol)).toEqual(["SHEL.L", "AZN.L"]);
    expect(got.rows[0]).toMatchObject({ name: "Shell plc", price: 2700.5, change_pct: 1.5, market_cap: 1.7e11, currency: "GBp", exchange: "LSE", pe: 12, analyst_rating: 1.8, high_52w: 3000, country: "United Kingdom" });
    expect(got.rows[1].price).toBeNull();
    expect(parseYahooRegion(null)).toEqual({ total: 0, rows: [] });
  });
});

describe("loadMarketUniverse", () => {
  it("uses Nasdaq for US universes", async () => {
    expect(nasdaqUrl("us_nyse")).toContain("&exchange=NYSE");
    expect(nasdaqUrl("us_all")).not.toContain("exchange=");
    const got = await loadMarketUniverse("us_all", async () => NASDAQ, async () => null);
    expect(got.rows).toHaveLength(2);
    await expect(loadMarketUniverse("us_all", async () => ({}), async () => null)).rejects.toThrow();
  });

  it("pages Yahoo regions until the total", async () => {
    const offsets: number[] = [];
    const page = async (region: string, offset: number) => {
      offsets.push(offset);
      expect(region).toBe("jp");
      const n = offset === 0 ? 250 : 10;
      return { total: 260, quotes: Array.from({ length: n }, (_, i) => ({ symbol: `${offset + i}.T`, regularMarketPrice: 1 })) };
    };
    const got = await loadMarketUniverse("region_jp", async () => null, page);
    expect(offsets).toEqual([0, 250]);
    expect(got).toMatchObject({ total: 260 });
    expect(got.rows).toHaveLength(260);
    expect(isMarketUniverse("region_jp")).toBe(true);
    expect(isMarketUniverse("sp500")).toBe(false);
  });
});
