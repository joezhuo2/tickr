import { describe, expect, it } from "vitest";
import { isUsEquity, siteLinks, tradingViewSymbol } from "./links";

const urls = (symbol: string, currency?: string) => Object.fromEntries(siteLinks(symbol, currency).map((l) => [l.site, l.url]));

describe("links", () => {
  it("encodes the symbol for Yahoo and EDGAR", () => {
    const u = urls("brk-b", "USD");
    expect(u.yahoo).toBe("https://finance.yahoo.com/quote/BRK-B/");
    expect(u.tradingview).toBe("https://www.tradingview.com/chart/?symbol=BRK.B");
    expect(u.sec).toContain("CIK=BRK-B&");
    expect(urls("^GSPC").yahoo).toBe("https://finance.yahoo.com/quote/%5EGSPC/");
    expect(urls("EURUSD=X").yahoo).toBe("https://finance.yahoo.com/quote/EURUSD%3DX/");
  });

  it("maps share classes, indexes, forex, futures, crypto and foreign listings for TradingView", () => {
    expect(tradingViewSymbol("BRK-B")).toBe("BRK.B");
    expect(tradingViewSymbol("^GSPC")).toBe("SP:SPX");
    expect(tradingViewSymbol("^STOXX50E")).toBe("STOXX50E");
    expect(tradingViewSymbol("EURUSD=X")).toBe("FX:EURUSD");
    expect(tradingViewSymbol("JPY=X")).toBe("FX:USDJPY");
    expect(tradingViewSymbol("CL=F")).toBe("CL1!");
    expect(tradingViewSymbol("BTC-USD")).toBe("BTCUSD");
    expect(tradingViewSymbol("SHOP.TO")).toBe("TSX:SHOP");
    expect(tradingViewSymbol("RCI-B.TO")).toBe("TSX:RCI.B");
    expect(tradingViewSymbol("XYZ.QQ")).toBe("XYZ.QQ");
    expect(urls("^GSPC").tradingview).toBe("https://www.tradingview.com/chart/?symbol=SP%3ASPX");
  });

  it("offers SEC only for US equities", () => {
    for (const s of ["AAPL", "BRK-B", "SPY"]) expect(isUsEquity(s), s).toBe(true);
    for (const s of ["^GSPC", "BTC-USD", "EURUSD=X", "CL=F", "SHOP.TO", "NVDA/SPY", ""]) expect(isUsEquity(s), s).toBe(false);
    expect(isUsEquity("TM", "JPY")).toBe(false);
    expect(Object.keys(urls("BTC-USD"))).toEqual(["yahoo", "tradingview"]);
    expect(Object.keys(urls("AAPL", "USD"))).toEqual(["yahoo", "tradingview", "sec"]);
    expect(siteLinks("NVDA/SPY")).toEqual([]);
  });
});
