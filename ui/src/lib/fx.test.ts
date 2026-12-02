import { describe, expect, it } from "vitest";
import { convertPrice, converts, fxPairs, fxRate, majorUnit } from "./fx";

describe("fx", () => {
  it("maps minor-unit currencies to their major unit", () => {
    expect(majorUnit("GBp")).toEqual({ code: "GBP", div: 100 });
    expect(majorUnit("GBX")).toEqual({ code: "GBP", div: 100 });
    expect(majorUnit("ILA")).toEqual({ code: "ILS", div: 100 });
    expect(majorUnit("ZAc")).toEqual({ code: "ZAR", div: 100 });
    expect(majorUnit("EUR")).toEqual({ code: "EUR", div: 1 });
    expect(majorUnit("")).toBeNull();
    expect(majorUnit("eur")).toBeNull();
  });

  it("asks for the direct pair and the USD legs", () => {
    expect(fxPairs("EUR", "JPY")).toEqual(["EURJPY=X", "EURUSD=X", "JPYUSD=X"]);
    expect(fxPairs("EUR", "USD")).toEqual(["EURUSD=X"]);
    expect(fxPairs("USD", "USD")).toEqual([]);
  });

  it("uses the direct rate, then crosses through USD", () => {
    expect(fxRate("EUR", "USD", { "EURUSD=X": 1.1 })).toBe(1.1);
    expect(fxRate("USD", "EUR", { "EURUSD=X": 1.25 })).toBe(0.8);
    expect(fxRate("GBP", "EUR", { "GBPUSD=X": 1.3, "EURUSD=X": 1.04 })).toBeCloseTo(1.25);
    expect(fxRate("GBP", "EUR", { "GBPEUR=X": 1.2, "GBPUSD=X": 1.3, "EURUSD=X": 1.04 })).toBe(1.2);
    expect(fxRate("GBP", "EUR", { "GBPUSD=X": 1.3 })).toBeNull();
    expect(fxRate("GBP", "EUR", { "GBPUSD=X": 1.3, "EURUSD=X": 0 })).toBeNull();
    expect(fxRate("GBP", "EUR", { "GBPUSD=X": NaN, "EURUSD=X": 1 })).toBeNull();
  });

  it("converts pence, agorot and cents to the home currency", () => {
    expect(convertPrice(250, "GBp", "USD", { "GBPUSD=X": 1.3 })).toBeCloseTo(3.25);
    expect(convertPrice(250, "GBp", "GBP", {})).toBe(2.5);
    expect(convertPrice(1000, "ILA", "USD", { "ILSUSD=X": 0.27 })).toBeCloseTo(2.7);
    expect(convertPrice(5000, "ZAc", "EUR", { "ZARUSD=X": 0.055, "EURUSD=X": 1.1 })).toBeCloseTo(2.5);
    expect(convertPrice(100, "EUR", "USD", {})).toBeNull();
  });

  it("only converts priced symbols in another currency", () => {
    expect(converts("EUR", "USD", "SAP.DE")).toBe(true);
    expect(converts("GBp", "GBP", "VOD.L")).toBe(true);
    expect(converts("USD", "USD", "AAPL")).toBe(false);
    expect(converts("EUR", "", "SAP.DE")).toBe(false);
    expect(converts("USD", "EUR", "^GSPC")).toBe(false);
    expect(converts("USD", "EUR", "EURUSD=X")).toBe(false);
  });
});
