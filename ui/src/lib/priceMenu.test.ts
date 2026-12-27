import { describe, expect, it } from "vitest";
import { priceActions, roundPrice } from "./priceMenu";

const ids = (items: ReturnType<typeof priceActions>) => items.map((x) => x.action);

describe("priceActions", () => {
  it("offers only a level and a copy at zero and below", () => {
    for (const price of [0, -3]) expect(ids(priceActions(price, 5, "x")).map((a) => a.id)).toEqual(["level", "copy"]);
  });
  it("offers a buy limit and sell stop below the last price", () => {
    expect(ids(priceActions(95, 100, "95.00"))).toEqual([
      { id: "alert", direction: "below" },
      { id: "level" },
      { id: "order", side: "buy", kind: "limit" },
      { id: "order", side: "sell", kind: "stop" },
      { id: "copy" },
    ]);
  });

  it("offers a buy stop and sell limit above the last price", () => {
    const items = priceActions(105, 100, "105.00");
    expect(ids(items).slice(2, 4)).toEqual([{ id: "order", side: "buy", kind: "stop" }, { id: "order", side: "sell", kind: "limit" }]);
    expect(items[0]).toEqual({ action: { id: "alert", direction: "above" }, label: "Add alert above 105.00" });
    expect(items.at(-1)?.label).toBe("Copy price 105.00");
  });

  it("offers limits at the last price and every order type without one", () => {
    expect(ids(priceActions(100, 100, "100")).slice(2, 4)).toEqual([{ id: "order", side: "buy", kind: "limit" }, { id: "order", side: "sell", kind: "limit" }]);
    expect(ids(priceActions(100, null, "100")).filter((a) => a.id === "order")).toHaveLength(4);
  });

  it("keeps only level and copy when trading is unavailable", () => {
    expect(ids(priceActions(95, 100, "95", false))).toEqual([{ id: "level" }, { id: "copy" }]);
  });
});

describe("roundPrice", () => {
  it("rounds to the instrument's digits or the display default", () => {
    expect(roundPrice(123.456789, undefined)).toBe(123.46);
    expect(roundPrice(0.0000071141, undefined)).toBe(0.000007114);
    expect(roundPrice(0.123456, undefined)).toBe(0.1235);
    expect(roundPrice(1.234567, 5)).toBe(1.23457);
  });
});
