import { describe, expect, it, vi } from "vitest";

vi.mock("../webFetch", () => ({ fetchJson: vi.fn(async (url: string) => ({ url })) }));

import {
  cleanFilter,
  filterRows, parseBound,
  getJson,
  issuerOf,
  keepFailed,
  leverageOf,
  loadAssets,
  parseCoinbaseStats,
  parseEtfs,
  parseKraken,
  parseOkx,
  parsePools,
  parseTreasuries,
  poolsUrl,
  sortRows,
  toNum,
} from "./assetScreeners";
import { fetchJson } from "../webFetch";

const NOW = Date.parse("2026-12-04T12:00:00Z");

describe("toNum", () => {
  it("reads money and percent strings", () => {
    expect(toNum("$1,234.50")).toBe(1234.5);
    expect(toNum("+1.2%")).toBe(1.2);
    expect(toNum("-0.5%")).toBe(-0.5);
    expect(toNum("4.250000")).toBe(4.25);
    expect(toNum("N/A")).toBeNull();
    expect(toNum("")).toBeNull();
    expect(toNum(null)).toBeNull();
    expect(toNum(NaN)).toBeNull();
  });
});

describe("ETF names", () => {
  it("finds the issuer anywhere in the name", () => {
    expect(issuerOf("iShares Core S&P 500 ETF")).toBe("iShares");
    expect(issuerOf("The Technology Select Sector SPDR Fund")).toBe("SPDR");
    expect(issuerOf("Invesco QQQ Trust, Series 1")).toBe("Invesco");
    expect(issuerOf("Some Unknown Fund")).toBe("Other");
  });

  it("flags leveraged and inverse funds without catching short-term bonds", () => {
    expect(leverageOf("ProShares UltraPro QQQ")).toBe("Leveraged");
    expect(leverageOf("Direxion Daily Semiconductor Bull 3X Shares")).toBe("Leveraged");
    expect(leverageOf("ProShares UltraShort QQQ")).toBe("Lev inverse");
    expect(leverageOf("ProShares Short S&P500")).toBe("Inverse");
    expect(leverageOf("Vanguard Short-Term Treasury ETF")).toBeNull();
    expect(leverageOf("JPMorgan Ultra-Short Income ETF")).toBeNull();
    expect(leverageOf("iShares Short Duration Bond ETF")).toBeNull();
  });
});

describe("parseEtfs", () => {
  const row = { symbol: "spy", companyName: "SPDR S&P 500 ETF Trust", lastSalePrice: "$600.12", netChange: "1.10", percentageChange: "0.18%", oneYearPercentage: "24.5%" };
  it("handles both response shapes and skips bad rows", () => {
    const a = parseEtfs({ data: { data: { rows: [row, { companyName: "no symbol" }, null] } } });
    const b = parseEtfs({ data: { rows: [row] } });
    expect(a).toEqual(b);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ id: "SPY", symbol: "SPY", v: { issuer: "SPDR", lev: null, price: 600.12, change: 0.18, y1: 24.5 } });
  });
  it("returns nothing for junk", () => {
    expect(parseEtfs(null)).toEqual([]);
    expect(parseEtfs({ data: "x" })).toEqual([]);
  });
});

describe("parseTreasuries", () => {
  const base = { cusip: "91282CLW9", securityType: "Note", securityTerm: "10-Year", issueDate: "2024-11-15T00:00:00", maturityDate: "2034-11-15T00:00:00", interestRate: "4.250000", highYield: "4.310000", pricePer100: "99.5", tips: "No", floatingRate: "No" };
  it("keeps outstanding securities, latest auction per CUSIP", () => {
    const rows = parseTreasuries(
      [
        { ...base, auctionDate: "2024-11-06T00:00:00" },
        { ...base, auctionDate: "2025-01-08T00:00:00", highYield: "4.680000", pricePer100: "96.1" },
        { ...base, cusip: "OLD", maturityDate: "2020-01-01T00:00:00" },
        { cusip: "912797XX1", securityType: "Bill", securityTerm: "13-Week", maturityDate: "2027-01-07T00:00:00", interestRate: "", highYield: "", highInvestmentRate: "4.40", tips: "No" },
        { cusip: "TIPS1", securityType: "Note", tips: "Yes", maturityDate: "2030-01-15T00:00:00" },
        { nothing: true },
      ],
      NOW,
    );
    expect(rows.map((r) => r.id)).toEqual(["912797XX1", "TIPS1", "91282CLW9"]);
    expect(rows[0].v).toMatchObject({ type: "Bill", coupon: null, yield: 4.4 });
    expect(rows[1].v.type).toBe("TIPS");
    expect(rows[2].v).toMatchObject({ coupon: 4.25, yield: 4.68, price: 96.1 });
    expect(rows[2].v.years).toBeCloseTo(7.95, 1);
  });
});

describe("CEX parsers", () => {
  it("reads Coinbase stats", () => {
    const rows = parseCoinbaseStats({ "BTC-USD": { stats_24hour: { open: "100", high: "110", low: "90", last: "105", volume: "2" } }, "ETH-EUR": { stats_24hour: {} }, bad: 1 });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ symbol: "BTC-USD", v: { pair: "BTC/USD", exchange: "Coinbase", volume: 210, range: 75 } });
    expect(rows[0].v.change).toBeCloseTo(5);
  });
  it("reads Kraken tickers with pair names", () => {
    const rows = parseKraken(
      { error: [], result: { XXBTZUSD: { c: ["50000.0", "1"], v: ["1", "10"], p: ["1", "49000"], l: ["1", "48000"], h: ["1", "52000"], o: "49000" }, XETHXXBT: { c: ["0.05", "1"] }, NONAME: { c: ["1", "1"] } } },
      { result: { XXBTZUSD: { wsname: "XBT/USD" }, XETHXXBT: { wsname: "ETH/XBT" } } },
    );
    expect(rows.map((r) => r.v.pair)).toEqual(["BTC/USD", "ETH/BTC"]);
    expect(rows[0]).toMatchObject({ symbol: "BTC-USD", v: { volume: 490000, high: 52000, low: 48000 } });
    expect(rows[1].symbol).toBeUndefined();
    expect(rows[1].v.change).toBeNull();
  });
  it("reads OKX tickers", () => {
    const rows = parseOkx({ code: "0", data: [{ instId: "SOL-USDT", last: "200", open24h: "250", high24h: "260", low24h: "190", volCcy24h: "1000000" }, { instId: "bad" }] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ symbol: undefined, v: { quote: "USDT", volume: 1e6 } });
    expect(rows[0].v.change).toBeCloseTo(-20);
  });
});

describe("parsePools", () => {
  it("reads GeckoTerminal pools", () => {
    const rows = parsePools(
      {
        data: [
          {
            id: "eth_0xabc",
            attributes: { name: "WETH / USDC 0.05%", address: "0xabc", base_token_price_usd: "3000.5", fdv_usd: null, market_cap_usd: "9000", reserve_in_usd: "1500000", pool_created_at: "2026-12-04T09:00:00Z", price_change_percentage: { m5: "0.1", h1: "-1.5", h24: "3" }, volume_usd: { h24: "250000" }, transactions: { h24: { buys: 120, sells: 80 } } },
            relationships: { dex: { data: { id: "uniswap_v3" } } },
          },
          { attributes: {} },
        ],
      },
      "eth",
      NOW,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ url: "https://www.geckoterminal.com/eth/pools/0xabc", v: { network: "Ethereum", dex: "uniswap_v3", price: 3000.5, h1: -1.5, fdv: 9000, age: 3, buys: 120 } });
  });
  it("builds list URLs", () => {
    expect(poolsUrl("solana", "new", "")).toBe("https://api.geckoterminal.com/api/v2/networks/solana/new_pools");
    expect(poolsUrl("eth", "top", " pepe ")).toBe("https://api.geckoterminal.com/api/v2/search/pools?query=pepe&network=eth");
  });
});

describe("filters and sorting", () => {
  const rows = parseEtfs({ data: { rows: [
    { symbol: "TQQQ", companyName: "ProShares UltraPro QQQ", lastSalePrice: "$80", percentageChange: "3%" },
    { symbol: "VOO", companyName: "Vanguard S&P 500 ETF", lastSalePrice: "$550", percentageChange: "1%" },
    { symbol: "XYZ", companyName: "Mystery Fund", lastSalePrice: "N/A" },
  ] } });

  it("applies text, select and range filters", () => {
    const f = cleanFilter("etf", null);
    expect(filterRows("etf", rows, f)).toHaveLength(3);
    expect(filterRows("etf", rows, { ...f, q: "vanguard" }).map((r) => r.id)).toEqual(["VOO"]);
    expect(filterRows("etf", rows, { ...f, sel: { ...f.sel, lev: "exclude" } }).map((r) => r.id)).toEqual(["VOO", "XYZ"]);
    expect(filterRows("etf", rows, { ...f, sel: { ...f.sel, issuer: "Other" } }).map((r) => r.id)).toEqual(["XYZ"]);
    expect(filterRows("etf", rows, { ...f, min: { price: "100" } }).map((r) => r.id)).toEqual(["VOO"]);
  });

  it("reads comma decimals and thousands in bounds", () => {
    expect(["1,5", "1,000", "-1,234.5", "12", " .5 "].map(parseBound)).toEqual([1.5, 1000, -1234.5, 12, 0.5]);
    expect(["", undefined, "abc", "1,2,3"].map(parseBound).every(Number.isNaN)).toBe(true);
  });

  it("sorts with blanks last", () => {
    expect(sortRows(rows, "price", "asc").map((r) => r.id)).toEqual(["TQQQ", "VOO", "XYZ"]);
    expect(sortRows(rows, "price", "desc").map((r) => r.id)).toEqual(["VOO", "TQQQ", "XYZ"]);
  });

  it("cleans stored filters", () => {
    const f = cleanFilter("cex", { q: 5, sel: { exchange: "Binance", quote: "USDT" }, min: { change: "1", bogus: "2" }, max: [] });
    expect(f).toEqual({ q: "", sel: { exchange: "", quote: "USDT" }, min: { change: "1" }, max: {} });
    expect(cleanFilter("dex", undefined).sel).toEqual({ network: "eth", list: "trending" });
  });
});

describe("keepFailed", () => {
  const row = (source: string, id: string) => ({ id, source, v: {} });

  it("keeps the old rows of a source that failed and replaces the others", () => {
    const old = [row("Kraken", "Kraken:BTC/USD"), row("OKX", "OKX:BTC/USDT"), row("OKX", "OKX:OLD/USDT")];
    const got = { rows: [row("OKX", "OKX:BTC/USDT")], errors: ["Kraken: offline"], failed: ["Kraken"] };
    expect(keepFailed(old, got).map((r) => r.id)).toEqual(["OKX:BTC/USDT", "Kraken:BTC/USD"]);
    expect(keepFailed(old, { rows: [], errors: [], failed: [] })).toEqual([]);
  });

  it("keeps every row when a real load fails", async () => {
    vi.mocked(fetchJson).mockRejectedValueOnce("offline");
    const got = await loadAssets("etf", cleanFilter("etf", null), true);
    expect(got).toMatchObject({ rows: [], failed: ["Nasdaq"] });
    const old = [row("Nasdaq", "SPY")];
    expect(keepFailed(old, got)).toEqual(old);
  });
});

describe("getJson", () => {
  it("caches for a minute unless fresh", async () => {
    const mock = vi.mocked(fetchJson);
    mock.mockClear();
    await getJson("https://x.test/a", false, 0);
    await getJson("https://x.test/a", false, 30_000);
    expect(mock).toHaveBeenCalledTimes(1);
    await getJson("https://x.test/a", false, 61_000);
    await getJson("https://x.test/a", true, 62_000);
    expect(mock).toHaveBeenCalledTimes(3);
  });
});
