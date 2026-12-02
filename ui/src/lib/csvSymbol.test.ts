import { describe, expect, it } from "vitest";
import { isCsvSymbol, needsLive } from "./csvSymbol";

describe("csvSymbol", () => {
  it("recognises imported CSV symbols", () => {
    expect(["CSV:QQQ", " csv:spy", "Csv:BRK.B"].map(isCsvSymbol)).toEqual([true, true, true]);
    expect(["QQQ", "CSV", "", null, undefined, "SPY-CSV:X"].map(isCsvSymbol)).toEqual([false, false, false, false, false, false]);
  });

  it("explains why live-only features refuse a symbol", () => {
    expect(needsLive("CSV:QQQ", "Price alerts need")).toBe("Price alerts need live data, not an imported CSV");
    expect(needsLive("SPY/QQQ", "Price alerts need")).toBe("Price alerts need one real symbol, not a spread or ratio");
    expect(needsLive("AAPL", "Price alerts need")).toBeNull();
  });
});
