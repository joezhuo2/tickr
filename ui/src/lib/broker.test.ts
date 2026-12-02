import { describe, expect, it } from "vitest";
import { brokerAvailable, dayChange, orderRow, positionRow, toBrokerRequest, type BrokerOrder } from "./broker";

const money = (v: number) => `$${v.toFixed(2)}`;
const order = (o: Partial<BrokerOrder>): BrokerOrder => ({
  id: "61e69015-8549-4bfd-b9c3-01e75843f47d",
  symbol: "AAPL",
  side: "buy",
  kind: "limit",
  qty: 3,
  filled_qty: 0,
  tif: "day",
  limit_price: 150,
  stop_price: null,
  trail_price: null,
  trail_percent: null,
  status: "new",
  created: 0,
  ...o,
});

describe("broker", () => {
  it("is offered only with keys and never in replay or practice", () => {
    expect(brokerAvailable(true, false, false)).toBe(true);
    expect(brokerAvailable(false, false, false)).toBe(false);
    expect(brokerAvailable(true, true, false)).toBe(false);
    expect(brokerAvailable(true, false, true)).toBe(false);
    expect(brokerAvailable(true, true, true)).toBe(false);
  });

  it("maps a ticket to a broker request per kind", () => {
    expect(toBrokerRequest({ symbol: "AAPL", side: "buy", qty: 2, kind: "market", price: null, bracket: null }, "day")).toEqual({
      symbol: "AAPL", side: "buy", qty: 2, kind: "market", tif: "day", price: null, limit: null, trail_amount: null, trail_pct: null,
    });
    expect(toBrokerRequest({ symbol: "AAPL", side: "sell", qty: 1, kind: "stop_limit", price: 140, limit: 139.5 }, "gtc")).toMatchObject({ kind: "stop_limit", tif: "gtc", price: 140, limit: 139.5 });
    expect(toBrokerRequest({ symbol: "AAPL", side: "sell", qty: 1, kind: "trailing_stop", trail_pct: 2 }, "day")).toMatchObject({ price: null, trail_amount: null, trail_pct: 2 });
    expect(toBrokerRequest({ symbol: "AAPL", side: "buy", qty: 1, kind: "limit", price: 10, bracket: { stop: null, target: null } }, "day")).toMatchObject({ price: 10 });
    expect(toBrokerRequest({ symbol: "AAPL", side: "buy", qty: 1, kind: "limit", price: 10, bracket: { stop: 9, target: null } }, "day")).toMatch(/simulated only/);
  });

  it("maps Alpaca orders into table rows", () => {
    expect(orderRow(order({}), money)).toEqual({ id: "61e69015-8549-4bfd-b9c3-01e75843f47d", symbol: "AAPL", side: "buy", qty: 3, type: "Limit · DAY", price: 150, status: "new" });
    expect(orderRow(order({ kind: "stop_limit", side: "sell", stop_price: 140, limit_price: 139.5, tif: "gtc", filled_qty: 1, status: "partially_filled" }), money)).toMatchObject({
      side: "sell", type: "Stop-limit · limit $139.50 · GTC · 1 of 3 filled", price: 140, status: "partially filled",
    });
    expect(orderRow(order({ kind: "trailing_stop", limit_price: null, stop_price: 95, trail_percent: 5 }), money)).toMatchObject({ type: "Trailing stop · trail 5% · DAY", price: 95 });
    expect(orderRow(order({ kind: "trailing_stop", limit_price: null, trail_price: 2 }), money)).toMatchObject({ type: "Trailing stop · trail $2.00 · DAY", price: null });
    expect(orderRow(order({ kind: "market", limit_price: null }), money)).toMatchObject({ type: "Market · DAY", price: null });
    expect(orderRow(order({ kind: "oddball" }), money).type).toBe("oddball · DAY");
  });

  it("maps positions and the day change", () => {
    expect(positionRow({ symbol: "AAPL", qty: -10, avg_price: 150, current_price: 149, market_value: -1490, unrealized: 10 })).toEqual({ symbol: "AAPL", direction: "short", qty: 10, avg_price: 150, mark: 149, unrealized: 10 });
    expect(positionRow({ symbol: "MSFT", qty: 2, avg_price: 100, current_price: 110, market_value: null, unrealized: null })).toMatchObject({ direction: "long", qty: 2, unrealized: 20 });
    expect(positionRow({ symbol: "MSFT", qty: 2, avg_price: 100, current_price: null, market_value: null, unrealized: null }).unrealized).toBeNull();
    const account = { equity: 100_100, cash: 1, buying_power: 2, last_equity: 100_000, currency: "USD", status: "ACTIVE", trading_blocked: false };
    expect(dayChange(account)).toBe(100);
    expect(dayChange({ ...account, last_equity: null })).toBeNull();
  });
});
