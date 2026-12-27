import { describe, expect, it } from "vitest";
import {
  DEFAULT_COSTS,
  DEFAULT_STARTING_CASH,
  LIMITS,
  applyFill,
  bookAccount,
  bookCursor,
  buyingPower,
  cancelOrder,
  cashError,
  commissionFor,
  costsError,
  equity,
  accountNameError,
  blank,
  freeMargin,
  leverageError,
  liveBlock,
  marginCall,
  marginLevel,
  setMargin,
  usedMargin,
  marketOrder,
  moveOrder,
  orderLines,
  newAccount,
  openBook,
  placeOrder,
  positionOf,
  processBar,
  processPrice,
  qtyError,
  reset,
  seekBook,
  setCosts,
  shortExposure,
  slipped,
  summary,
  triggerPrice,
  unrealized,
  updateBook,
  advanceOrder,
  trailFrom,
  type Account,
  type Bar,
  type Costs,
  type Order,
  type Outcome,
} from "./paper";

const T = 1_700_000_000;
const bar = (t: number, o: number, h: number, l: number, c: number): Bar => ({ t, o, h, l, c });
const flat = (t: number, p: number) => bar(t, p, p, p, p);

function ok(r: Outcome): Account {
  if (!r.ok) throw new Error(r.error);
  return r.account;
}

function err(r: Outcome): string {
  if (r.ok) throw new Error("expected a rejection");
  return r.error;
}

function withCosts(costs: Partial<Costs>, cash = 10_000): Account {
  return newAccount(cash, { ...DEFAULT_COSTS, ...costs });
}

function totalUnrealized(a: Account, marks: Record<string, number>): number {
  return a.positions.reduce((s, p) => s + unrealized(p, marks[p.symbol] ?? p.avg_price), 0);
}

describe("account setup", () => {
  it("starts flat with the starting cash", () => {
    const a = newAccount();
    expect(a.cash).toBe(DEFAULT_STARTING_CASH);
    expect(a.starting_cash).toBe(DEFAULT_STARTING_CASH);
    expect(a).toMatchObject({ realized: 0, positions: [], orders: [], fills: [], trades: [], next_id: 1 });
    expect(a.costs).toEqual(DEFAULT_COSTS);
    expect(a.costs).not.toBe(DEFAULT_COSTS);
  });

  it("validates starting cash, costs and quantity", () => {
    expect(cashError(100)).toBeNull();
    expect(cashError(LIMITS.maxCash)).toBeNull();
    for (const v of [99.99, 0, -1, NaN, Infinity, LIMITS.maxCash + 1]) expect(cashError(v)).not.toBeNull();
    expect(costsError({ commission: 1, commission_bps: 5, slippage_bps: 10 })).toBeNull();
    expect(costsError({ commission: -1, commission_bps: 0, slippage_bps: 0 })).toMatch(/Commission per trade/);
    expect(costsError({ commission: 0, commission_bps: 1001, slippage_bps: 0 })).toMatch(/Commission bps/);
    expect(costsError({ commission: 0, commission_bps: 0, slippage_bps: NaN })).toMatch(/Slippage/);
    expect(qtyError(1)).toBeNull();
    expect(qtyError(LIMITS.maxQty)).toBeNull();
    for (const q of [0, -1, 1.5, NaN, Infinity, LIMITS.maxQty + 1]) expect(qtyError(q)).not.toBeNull();
  });

  it("resets positions, orders and history but keeps costs", () => {
    let a = withCosts({ commission: 1 });
    a = ok(marketOrder(a, "AAPL", "buy", 10, 100, T));
    a = ok(placeOrder(a, { symbol: "AAPL", side: "sell", qty: 5, kind: "limit", price: 120 }, T));
    const fresh = ok(reset(a, 50_000));
    expect(fresh).toEqual(newAccount(50_000, a.costs));
    expect(ok(reset(a)).cash).toBe(10_000);
    expect(err(reset(a, 5))).toMatch(/Starting cash/);
  });

  it("updates costs only when valid", () => {
    const a = newAccount();
    expect(ok(setCosts(a, { commission: 2, commission_bps: 1, slippage_bps: 3 })).costs).toEqual({ commission: 2, commission_bps: 1, slippage_bps: 3 });
    expect(err(setCosts(a, { commission: 2000, commission_bps: 0, slippage_bps: 0 }))).toMatch(/Commission/);
  });
});

describe("fill model", () => {
  it("slips buys up and sells down by bps", () => {
    expect(slipped("buy", 100, 10)).toBeCloseTo(100.1, 10);
    expect(slipped("sell", 100, 10)).toBeCloseTo(99.9, 10);
    expect(slipped("buy", 100, 0)).toBe(100);
  });

  it("charges a flat commission plus bps of notional", () => {
    expect(commissionFor({ commission: 1, commission_bps: 10, slippage_bps: 0 }, 10, 100)).toBeCloseTo(2, 10);
    expect(commissionFor(DEFAULT_COSTS, 10, 100)).toBe(0);
  });

  it("fills a market buy at the reference price plus slippage and pays commission", () => {
    const a = ok(marketOrder(withCosts({ commission: 1, commission_bps: 10, slippage_bps: 10 }), "AAPL", "buy", 10, 100, T));
    const fill = a.fills[0];
    expect(fill.price).toBeCloseTo(100.1, 10);
    expect(fill.commission).toBeCloseTo(1 + 1001 * 0.001, 10);
    expect(fill).toMatchObject({ symbol: "AAPL", side: "buy", qty: 10, time: T, order_id: null });
    expect(a.cash).toBeCloseTo(10_000 - 1001 - fill.commission, 8);
    expect(positionOf(a, "AAPL")).toMatchObject({ qty: 10, opened: T });
    expect(positionOf(a, "AAPL")!.avg_price).toBeCloseTo(100.1, 10);
    expect(positionOf(a, "AAPL")!.entry_costs).toBeCloseTo(fill.commission, 10);
  });

  it("fills a market sell at the reference price minus slippage", () => {
    const a = ok(marketOrder(withCosts({ slippage_bps: 50 }), "AAPL", "sell", 1, 200, T));
    expect(a.fills[0].price).toBeCloseTo(199, 10);
    expect(positionOf(a, "AAPL")!.qty).toBe(-1);
  });

  it("rejects invalid reference prices and sizes", () => {
    const a = newAccount();
    for (const p of [0, -5, NaN, Infinity]) expect(err(marketOrder(a, "AAPL", "buy", 1, p, T))).toMatch(/Reference price/);
    for (const q of [0, -3, 2.5, NaN]) expect(err(marketOrder(a, "AAPL", "buy", q, 100, T))).toMatch(/Quantity/);
    expect(err(applyFill(a, "AAPL", "buy", 1, 0, T))).toMatch(/Fill price/);
  });
});

describe("position accounting", () => {
  it("averages the price when adding to a position", () => {
    let a = withCosts({}, 100_000);
    a = ok(marketOrder(a, "MSFT", "buy", 10, 100, T));
    a = ok(marketOrder(a, "MSFT", "buy", 30, 120, T + 1));
    const p = positionOf(a, "MSFT")!;
    expect(p.qty).toBe(40);
    expect(p.avg_price).toBeCloseTo(115, 10);
    expect(p.opened).toBe(T);
    expect(a.cash).toBeCloseTo(100_000 - 1000 - 3600, 8);
  });

  it("realizes P&L net of entry and exit costs when reducing, and logs the closed trade", () => {
    let a = withCosts({ commission: 2 });
    a = ok(marketOrder(a, "AAPL", "buy", 10, 100, T));
    a = ok(marketOrder(a, "AAPL", "sell", 4, 110, T + 60));
    const p = positionOf(a, "AAPL")!;
    expect(p.qty).toBe(6);
    expect(p.avg_price).toBe(100);
    expect(p.entry_costs).toBeCloseTo(1.2, 10);
    expect(a.realized).toBeCloseTo(40 - 0.8 - 2, 10);
    expect(a.trades).toHaveLength(1);
    const t = a.trades[0];
    expect(t).toMatchObject({ symbol: "AAPL", direction: "long", qty: 4, entry_price: 100, exit_price: 110, opened: T, closed: T + 60 });
    expect(t.pnl).toBeCloseTo(37.2, 10);
    expect(t.costs).toBeCloseTo(2.8, 10);
    a = ok(marketOrder(a, "AAPL", "sell", 6, 90, T + 120));
    expect(positionOf(a, "AAPL")).toBeNull();
    expect(a.trades[1].pnl).toBeCloseTo(-60 - 1.2 - 2, 10);
    expect(a.realized).toBeCloseTo(37.2 - 63.2, 10);
    expect(a.cash).toBeCloseTo(10_000 + a.realized, 8);
  });

  it("flips a long into a short, splitting the commission by shares", () => {
    let a = withCosts({ commission: 3 });
    a = ok(marketOrder(a, "TSLA", "buy", 10, 50, T));
    a = ok(marketOrder(a, "TSLA", "sell", 30, 60, T + 1));
    const p = positionOf(a, "TSLA")!;
    expect(p.qty).toBe(-20);
    expect(p.avg_price).toBe(60);
    expect(p.opened).toBe(T + 1);
    expect(p.entry_costs).toBeCloseTo(2, 10);
    expect(a.trades).toHaveLength(1);
    expect(a.trades[0]).toMatchObject({ direction: "long", qty: 10, entry_price: 50, exit_price: 60 });
    expect(a.trades[0].pnl).toBeCloseTo(100 - 3 - 1, 10);
  });

  it("flips a short into a long", () => {
    let a = withCosts({});
    a = ok(marketOrder(a, "TSLA", "sell", 5, 100, T));
    a = ok(marketOrder(a, "TSLA", "buy", 8, 90, T + 1));
    expect(positionOf(a, "TSLA")).toMatchObject({ qty: 3, avg_price: 90 });
    expect(a.trades[0]).toMatchObject({ direction: "short", qty: 5, entry_price: 100, exit_price: 90, pnl: 50 });
  });

  it("realizes profit on a short when covering lower", () => {
    let a = withCosts({});
    a = ok(marketOrder(a, "NFLX", "sell", 10, 100, T));
    expect(a.cash).toBe(11_000);
    a = ok(marketOrder(a, "NFLX", "buy", 10, 80, T + 1));
    expect(a.realized).toBe(200);
    expect(a.cash).toBe(10_200);
    expect(a.positions).toEqual([]);
  });

  it("keeps the position order stable when updating", () => {
    let a = newAccount();
    for (const s of ["A", "B", "C"]) a = ok(marketOrder(a, s, "buy", 1, 10, T));
    a = ok(marketOrder(a, "A", "buy", 1, 10, T));
    expect(a.positions.map((p) => p.symbol)).toEqual(["A", "B", "C"]);
  });

  it("marks unrealized P&L net of entry costs and equity from marks", () => {
    let a = withCosts({ commission: 1 });
    a = ok(marketOrder(a, "AAPL", "buy", 10, 100, T));
    a = ok(marketOrder(a, "MSFT", "sell", 5, 200, T));
    const marks = { AAPL: 105, MSFT: 190 };
    expect(unrealized(positionOf(a, "AAPL")!, 105)).toBeCloseTo(49, 10);
    expect(unrealized(positionOf(a, "MSFT")!, 190)).toBeCloseTo(49, 10);
    expect(equity(a, marks)).toBeCloseTo(a.cash + 10 * 105 - 5 * 190, 8);
    const s = summary(a, marks);
    expect(s.equity).toBeCloseTo(10_000 + 98, 8);
    expect(s.unrealized).toBeCloseTo(98, 8);
    expect(s.unmarked).toEqual([]);
    expect(s.return_pct).toBeCloseTo(((s.equity - 10_000) / 10_000) * 100, 10);
    const partial = summary(a, { AAPL: 105 });
    expect(partial.unmarked).toEqual(["MSFT"]);
    expect(partial.equity).toBeCloseTo(a.cash + 1050 - 1000, 8);
  });

  it("keeps equity equal to starting cash plus realized plus unrealized", () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let a = withCosts({ commission: 0.5, commission_bps: 2, slippage_bps: 3 }, 1_000_000);
    const marks: Record<string, number> = { X: 100, Y: 50 };
    for (let i = 0; i < 300; i++) {
      const sym = rand() < 0.5 ? "X" : "Y";
      marks[sym] = Math.max(1, marks[sym] * (1 + (rand() - 0.5) * 0.05));
      const r = marketOrder(a, sym, rand() < 0.5 ? "buy" : "sell", 1 + Math.floor(rand() * 40), marks[sym], T + i);
      if (r.ok) a = r.account;
      expect(equity(a, marks)).toBeCloseTo(a.starting_cash + a.realized + totalUnrealized(a, marks), 6);
    }
    expect(a.fills.length).toBeGreaterThan(100);
    expect(a.trades.reduce((s, t) => s + t.pnl, 0)).toBeCloseTo(a.realized, 6);
  });
});

describe("buying power", () => {
  it("rejects buys beyond cash, including commission", () => {
    const a = withCosts({ commission: 1 }, 1000);
    expect(err(marketOrder(a, "AAPL", "buy", 10, 100, T))).toBe("Insufficient buying power");
    expect(ok(marketOrder(withCosts({}, 1000), "AAPL", "buy", 10, 100, T)).cash).toBe(0);
  });

  it("reserves the short value and does not count short proceeds", () => {
    let a = withCosts({}, 1000);
    a = ok(marketOrder(a, "AAPL", "sell", 5, 100, T));
    expect(a.cash).toBe(1500);
    expect(shortExposure(a)).toBe(500);
    expect(buyingPower(a)).toBe(500);
    expect(err(marketOrder(a, "MSFT", "buy", 6, 100, T))).toBe("Insufficient buying power");
    expect(err(marketOrder(a, "AAPL", "sell", 6, 100, T))).toBe("Insufficient buying power");
    a = ok(marketOrder(a, "AAPL", "sell", 5, 100, T));
    expect(buyingPower(a)).toBe(0);
  });

  it("always allows reducing or closing, even when buying power is negative", () => {
    let a = withCosts({ commission: 5 }, 1000);
    a = ok(marketOrder(a, "AAPL", "sell", 9, 100, T));
    a = ok(marketOrder(a, "AAPL", "buy", 4, 300, T + 1));
    expect(buyingPower(a)).toBeLessThan(0);
    a = ok(marketOrder(a, "AAPL", "buy", 5, 300, T + 2));
    expect(a.positions).toEqual([]);
    expect(a.cash).toBeLessThan(0);
    expect(err(marketOrder(a, "MSFT", "buy", 1, 1, T + 3))).toBe("Insufficient buying power");
  });

  it("checks the opening side of a flip", () => {
    let a = withCosts({}, 1000);
    a = ok(marketOrder(a, "AAPL", "buy", 10, 100, T));
    expect(err(marketOrder(a, "AAPL", "sell", 21, 100, T))).toBe("Insufficient buying power");
    a = ok(marketOrder(a, "AAPL", "sell", 20, 100, T));
    expect(positionOf(a, "AAPL")!.qty).toBe(-10);
    expect(buyingPower(a)).toBe(0);
  });
});

describe("resting orders", () => {
  const order = (a: Account) => a.orders[a.orders.length - 1];

  it("validates order requests", () => {
    const a = newAccount();
    expect(err(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 1, kind: "limit" }, T))).toMatch(/Limit price/);
    expect(err(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 1, kind: "stop", price: -1 }, T))).toMatch(/Stop price/);
    expect(err(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 0, kind: "limit", price: 1 }, T))).toMatch(/Quantity/);
    expect(err(placeOrder(a, { symbol: "", side: "buy", qty: 1, kind: "limit", price: 1 }, T))).toMatch(/symbol/);
    const placed = ok(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 1, kind: "market", price: 99 }, T));
    expect(order(placed)).toMatchObject({ id: 1, kind: "market", price: null, created: T });
    expect(placed.next_id).toBe(2);
  });

  it("caps open orders", () => {
    let a = newAccount();
    for (let i = 0; i < LIMITS.maxOrders; i++) a = ok(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 1, kind: "limit", price: 1 }, T));
    expect(err(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 1, kind: "limit", price: 1 }, T))).toMatch(/open orders/);
  });

  it("pre-checks buying power at the order price and at the market estimate", () => {
    const a = withCosts({}, 1000);
    expect(err(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 11, kind: "limit", price: 100 }, T))).toBe("Insufficient buying power");
    expect(err(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 11, kind: "market" }, T, 100))).toBe("Insufficient buying power");
    expect(ok(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 11, kind: "market" }, T)).orders).toHaveLength(1);
  });

  it("cancels by id", () => {
    let a = ok(placeOrder(newAccount(), { symbol: "AAPL", side: "buy", qty: 1, kind: "limit", price: 90 }, T));
    expect(cancelOrder(a, 999)).toBe(a);
    a = cancelOrder(a, a.orders[0].id);
    expect(a.orders).toEqual([]);
  });

  it("fills a buy limit when the low reaches it, at the limit or a better open, without slippage", () => {
    const costs = { commission: 0, commission_bps: 0, slippage_bps: 100 };
    const o: Order = { id: 1, symbol: "A", side: "buy", qty: 1, kind: "limit", price: 100, created: 0 };
    expect(triggerPrice(o, bar(1, 105, 106, 101, 102), costs)).toBeNull();
    expect(triggerPrice(o, bar(1, 105, 106, 100, 102), costs)).toBe(100);
    expect(triggerPrice(o, bar(1, 95, 99, 94, 97), costs)).toBe(95);
  });

  it("fills a sell limit when the high reaches it, at the limit or a better open", () => {
    const o: Order = { id: 1, symbol: "A", side: "sell", qty: 1, kind: "limit", price: 110, created: 0 };
    expect(triggerPrice(o, bar(1, 100, 109.99, 99, 105), DEFAULT_COSTS)).toBeNull();
    expect(triggerPrice(o, bar(1, 100, 110, 99, 105), DEFAULT_COSTS)).toBe(110);
    expect(triggerPrice(o, bar(1, 115, 120, 112, 118), DEFAULT_COSTS)).toBe(115);
  });

  it("triggers a buy stop when the high reaches it, at the stop or a worse open, plus slippage", () => {
    const costs = { commission: 0, commission_bps: 0, slippage_bps: 10 };
    const o: Order = { id: 1, symbol: "A", side: "buy", qty: 1, kind: "stop", price: 110, created: 0 };
    expect(triggerPrice(o, bar(1, 100, 109, 99, 105), costs)).toBeNull();
    expect(triggerPrice(o, bar(1, 100, 111, 99, 105), costs)).toBeCloseTo(110.11, 10);
    expect(triggerPrice(o, bar(1, 120, 121, 118, 119), costs)).toBeCloseTo(120.12, 10);
  });

  it("triggers a sell stop when the low reaches it, at the stop or a worse open, minus slippage", () => {
    const costs = { commission: 0, commission_bps: 0, slippage_bps: 10 };
    const o: Order = { id: 1, symbol: "A", side: "sell", qty: 1, kind: "stop", price: 90, created: 0 };
    expect(triggerPrice(o, bar(1, 100, 101, 91, 95), costs)).toBeNull();
    expect(triggerPrice(o, bar(1, 100, 101, 89, 95), costs)).toBeCloseTo(89.91, 10);
    expect(triggerPrice(o, bar(1, 80, 85, 79, 82), costs)).toBeCloseTo(79.92, 10);
  });

  it("fills a queued market order at the next bar's open plus slippage", () => {
    const costs = { commission: 0, commission_bps: 0, slippage_bps: 20 };
    const o: Order = { id: 1, symbol: "A", side: "buy", qty: 1, kind: "market", price: null, created: 0 };
    expect(triggerPrice(o, bar(1, 50, 60, 40, 55), costs)).toBeCloseTo(50.1, 10);
  });

  it("only evaluates orders for the bar's symbol on bars after the order was placed", () => {
    let a = newAccount();
    a = ok(placeOrder(a, { symbol: "A", side: "buy", qty: 1, kind: "limit", price: 100 }, T));
    a = ok(placeOrder(a, { symbol: "B", side: "buy", qty: 1, kind: "limit", price: 100 }, T));
    expect(processBar(a, "A", bar(T, 90, 95, 85, 90)).events).toEqual([]);
    expect(processBar(a, "A", bar(T - 60, 90, 95, 85, 90)).account).toBe(a);
    const r = processBar(a, "A", bar(T + 60, 90, 95, 85, 90));
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ kind: "fill", fill: { symbol: "A", price: 90, time: T + 60, order_id: 1 } });
    expect(r.account.orders.map((o) => o.symbol)).toEqual(["B"]);
    expect(positionOf(r.account, "A")!.qty).toBe(1);
  });

  it("fills several orders on one bar in the order they were placed", () => {
    let a = newAccount();
    a = ok(placeOrder(a, { symbol: "A", side: "buy", qty: 2, kind: "market" }, T));
    a = ok(placeOrder(a, { symbol: "A", side: "sell", qty: 1, kind: "limit", price: 105 }, T));
    const r = processBar(a, "A", bar(T + 1, 100, 106, 99, 104));
    expect(r.events.map((e) => e.kind)).toEqual(["fill", "fill"]);
    expect(positionOf(r.account, "A")!.qty).toBe(1);
    expect(r.account.trades[0]).toMatchObject({ entry_price: 100, exit_price: 105, pnl: 5 });
  });

  it("drops an order that can no longer be afforded when it fills", () => {
    let a = withCosts({}, 1000);
    a = ok(placeOrder(a, { symbol: "A", side: "buy", qty: 10, kind: "market" }, T, 90));
    const r = processBar(a, "A", bar(T + 1, 120, 125, 118, 121));
    expect(r.events).toEqual([{ kind: "rejected", order: a.orders[0], error: "Insufficient buying power" }]);
    expect(r.account.orders).toEqual([]);
    expect(r.account.positions).toEqual([]);
    expect(r.account.cash).toBe(1000);
  });

  it("evaluates live prices as single-price bars", () => {
    let a = newAccount();
    a = ok(placeOrder(a, { symbol: "A", side: "sell", qty: 1, kind: "stop", price: 95 }, T));
    expect(processPrice(a, "A", 96, T + 5).events).toEqual([]);
    expect(processPrice(a, "A", NaN, T + 5).account).toBe(a);
    const r = processPrice(a, "A", 94, T + 10);
    expect(r.account.fills[0]).toMatchObject({ price: 94, time: T + 10, side: "sell" });
    expect(positionOf(r.account, "A")!.qty).toBe(-1);
  });

  it("caps the fill and trade history", () => {
    let a = newAccount(LIMITS.maxCash);
    for (let i = 0; i < LIMITS.maxHistory / 2 + 5; i++) {
      a = ok(marketOrder(a, "A", "buy", 1, 10, T + i));
      a = ok(marketOrder(a, "A", "sell", 1, 11, T + i));
    }
    expect(a.fills).toHaveLength(LIMITS.maxHistory);
    expect(a.fills[a.fills.length - 1].time).toBe(T + LIMITS.maxHistory / 2 + 4);
    expect(a.trades.length).toBeLessThanOrEqual(LIMITS.maxHistory);
    expect(a.realized).toBeCloseTo(LIMITS.maxHistory / 2 + 5, 6);
  });
});

describe("live market availability", () => {
  it("explains why live market orders are disabled", () => {
    expect(liveBlock("regular", "fresh", 100)).toBeNull();
    expect(liveBlock("regular", "fresh", null)).toMatch(/No live quote/);
    expect(liveBlock(null, null, 100)).toMatch(/No live quote/);
    expect(liveBlock("closed", "closed", 100)).toBe("Market is closed");
    expect(liveBlock("pre", "fresh", 100)).toMatch(/regular session/);
    expect(liveBlock("post", "stale", 100)).toMatch(/regular session/);
    expect(liveBlock("regular", "stale", 100)).toBe("Quote is stale");
    expect(liveBlock("regular", "unknown", 100)).toMatch(/unknown/);
  });
});

describe("replay book", () => {
  const bars = [flat(T, 100), flat(T + 1, 101), bar(T + 2, 102, 103, 99, 100), bar(T + 3, 98, 99, 80, 85), bar(T + 4, 200, 300, 1, 250)];

  it("fills a market order placed at the cursor at the next revealed bar's open", () => {
    let book = openBook(withCosts({ slippage_bps: 100 }), 1);
    const placed = placeOrder(bookAccount(book), { symbol: "A", side: "buy", qty: 1, kind: "market" }, bars[1].t, bars[1].c);
    book = updateBook(book, ok(placed));
    expect(bookAccount(book).positions).toEqual([]);
    const r = seekBook(book, bars, 2, "A");
    expect(bookCursor(r.book)).toBe(2);
    expect(r.events).toHaveLength(1);
    expect(bookAccount(r.book).fills[0].price).toBeCloseTo(102 * 1.01, 10);
    expect(bookAccount(r.book).fills[0].time).toBe(bars[2].t);
  });

  it("never evaluates bars past the cursor", () => {
    let book = openBook(newAccount(), 1);
    book = updateBook(book, ok(placeOrder(bookAccount(book), { symbol: "A", side: "buy", qty: 1, kind: "limit", price: 2 }, bars[1].t)));
    const r = seekBook(book, bars, 3, "A");
    expect(r.events).toEqual([]);
    expect(bookAccount(r.book).orders).toHaveLength(1);
    expect(bookCursor(r.book)).toBe(3);
    const end = seekBook(r.book, bars, 4, "A");
    expect(end.events).toHaveLength(1);
    expect(bookAccount(end.book).fills[0].price).toBe(2);
  });

  it("evaluates every bar when jumping several bars at once", () => {
    let book = openBook(newAccount(), 0);
    book = updateBook(book, ok(placeOrder(bookAccount(book), { symbol: "A", side: "sell", qty: 1, kind: "stop", price: 90 }, bars[0].t)));
    const r = seekBook(book, bars, 4, "A");
    expect(r.book.states).toHaveLength(5);
    expect(bookAccount(r.book).fills).toHaveLength(1);
    expect(bookAccount(r.book).fills[0]).toMatchObject({ time: bars[3].t, price: 90 });
  });

  it("restores the earlier account when stepping back and clamps the cursor", () => {
    let book = openBook(newAccount(), 1);
    book = updateBook(book, ok(placeOrder(bookAccount(book), { symbol: "A", side: "buy", qty: 1, kind: "market" }, bars[1].t)));
    const before = bookAccount(book);
    const forward = seekBook(book, bars, 3, "A").book;
    expect(bookAccount(forward).positions).toHaveLength(1);
    const back = seekBook(forward, bars, 1, "A");
    expect(back.events).toEqual([]);
    expect(bookAccount(back.book)).toBe(before);
    expect(bookCursor(seekBook(forward, bars, 0, "A").book)).toBe(1);
    expect(bookCursor(seekBook(book, bars, 99, "A").book)).toBe(4);
    expect(seekBook(forward, bars, 3, "A").book).toBe(forward);
  });

  it("keeps the replay account separate from the account it was opened from", () => {
    const live = newAccount();
    let book = openBook(newAccount(live.starting_cash, live.costs), 1);
    book = updateBook(book, ok(placeOrder(bookAccount(book), { symbol: "A", side: "buy", qty: 1, kind: "market" }, bars[1].t)));
    seekBook(book, bars, 2, "A");
    expect(live).toEqual(newAccount());
  });
});

describe("positionSize", () => {
  it("sizes a long and a short from account risk and gives the 2R target", async () => {
    const { positionSize } = await import("./paper");
    expect(positionSize(25_000, 1, 50, 49.5)).toEqual({ side: "buy", shares: 500, per_share: 0.5, risk: 250, cost: 25_000, target: 51 });
    expect(positionSize(10_000, 2, 20, 20.75)).toMatchObject({ side: "sell", shares: 266, target: 18.5 });
    expect(positionSize(10_000, 1, 100, 97, 3)?.target).toBe(109);
    expect(positionSize(100, 1, 500, 400)?.shares).toBe(0);
  });

  it("rejects inputs that cannot be sized", async () => {
    const { positionSize } = await import("./paper");
    for (const args of [[0, 1, 10, 9], [1000, 0, 10, 9], [1000, 101, 10, 9], [1000, 1, 10, 10], [1000, 1, -1, 9], [1000, 1, 10, 0], [1000, 1, NaN, 9]] as const) {
      expect(positionSize(...(args as unknown as [number, number, number, number]))).toBeNull();
    }
  });
});

describe("bracket orders", () => {
  it("drops the exits when the position is closed by hand, and never exits more than is held", async () => {
    const P = await import("./paper");
    const buy = P.marketOrder(P.newAccount(), "AAPL", "buy", 10, 100, 0, { stop: 95, target: 110 });
    if (!buy.ok) throw new Error(buy.error);
    const shut = P.marketOrder(buy.account, "AAPL", "sell", 10, 101, 1);
    expect(shut.ok && [shut.account.positions, shut.account.orders]).toEqual([[], []]);
    const half = P.marketOrder(buy.account, "AAPL", "sell", 6, 101, 1);
    if (!half.ok) throw new Error(half.error);
    expect(half.account.orders).toHaveLength(2);
    const out = P.processPrice(half.account, "AAPL", 94, 2);
    expect([out.account.positions, out.account.orders]).toEqual([[], []]);
    expect(out.account.fills.at(-1)).toMatchObject({ side: "sell", qty: 4, price: 94 });
  });

  const bar = (t: number, o: number, h: number, l: number, c: number) => ({ t, o, h, l, c });

  it("places a stop and a target when the entry fills, and one cancels the other", async () => {
    const P = await import("./paper");
    const placed = P.placeOrder(P.newAccount(), { symbol: "AAPL", side: "buy", qty: 10, kind: "stop", price: 104, bracket: { stop: 101, target: 110 } }, 0);
    if (!placed.ok) throw new Error(placed.error);
    expect(placed.account.orders).toHaveLength(1);
    const entered = P.processBar(placed.account, "AAPL", bar(1, 103, 105, 102, 104.5)).account;
    expect(entered.orders.map((o) => [o.side, o.kind, o.price, o.oco === entered.orders[0].oco])).toEqual([["sell", "stop", 101, true], ["sell", "limit", 110, true]]);
    expect(P.positionOf(entered, "AAPL")?.qty).toBe(10);
    expect(P.processBar(entered, "AAPL", bar(1, 100, 120, 90, 100)).account.orders).toHaveLength(2);
    const won = P.processBar(entered, "AAPL", bar(2, 105, 111, 104, 110)).account;
    expect([won.orders.length, P.positionOf(won, "AAPL"), won.trades.length]).toEqual([0, null, 1]);
    expect(won.fills[won.fills.length - 1].price).toBe(110);
    const both = P.processBar(entered, "AAPL", bar(2, 105, 111, 100, 110)).account;
    expect([both.orders.length, P.positionOf(both, "AAPL"), both.fills[both.fills.length - 1].price]).toEqual([0, null, 101]);
  });

  it("brackets a short market fill and leaves an unrelated order alone", async () => {
    const P = await import("./paper");
    const resting = P.placeOrder(P.newAccount(), { symbol: "AAPL", side: "buy", qty: 1, kind: "limit", price: 50 }, 0);
    if (!resting.ok) throw new Error(resting.error);
    const r = P.marketOrder(resting.account, "AAPL", "sell", 5, 100, 1, { stop: 102, target: null });
    if (!r.ok) throw new Error(r.error);
    expect(r.account.orders.map((o) => [o.side, o.kind, o.price])).toEqual([["buy", "limit", 50], ["buy", "stop", 102]]);
    const stopped = P.processPrice(r.account, "AAPL", 103, 2).account;
    expect([stopped.orders.length, P.positionOf(stopped, "AAPL")]).toEqual([1, null]);
  });

  it("rejects brackets on the wrong side of the entry", async () => {
    const P = await import("./paper");
    expect(P.bracketError("buy", { stop: 105, target: 110 }, 104)).toMatch(/below the entry/);
    expect(P.bracketError("buy", { stop: 100, target: 103 }, 104)).toMatch(/above the entry/);
    expect(P.bracketError("sell", { stop: 100, target: 90 }, 104)).toMatch(/above the entry/);
    expect(P.bracketError("buy", { stop: 111, target: 110 })).toMatch(/below take-profit/);
    expect(P.bracketError("buy", { stop: -1, target: null })).not.toBeNull();
    expect(P.bracketError("sell", { stop: 106, target: 100 }, 104)).toBeNull();
    expect(P.bracketError("buy", null)).toBeNull();
    expect(P.marketOrder(P.newAccount(), "AAPL", "buy", 1, 100, 1, { stop: 101, target: null }).ok).toBe(false);
    expect(P.placeOrder(P.newAccount(), { symbol: "AAPL", side: "buy", qty: 1, kind: "limit", price: 100, bracket: { stop: 101, target: null } }, 0).ok).toBe(false);
  });
});

describe("order lines", () => {
  const placed = () => {
    const r = placeOrder(newAccount(), { symbol: "AAPL", side: "buy", qty: 10, kind: "limit", price: 100, bracket: { stop: 95, target: 110 } }, 1);
    if (!r.ok) throw new Error(r.error);
    return r.account;
  };

  it("lists the entry and its bracket for the symbol only", () => {
    const a = placed();
    expect(orderLines(a, "AAPL").map((l) => [l.id, l.price, l.side])).toEqual([["price:1", 100, "buy"], ["stop:1", 95, "sell"], ["target:1", 110, "sell"]]);
    expect(orderLines(a, "MSFT")).toEqual([]);
    expect(orderLines(null, "AAPL")).toEqual([]);
  });

  it("moves a price, rounds it and keeps the bracket valid", () => {
    const a = placed();
    const moved = moveOrder(a, "price:1", 101.237);
    expect(moved.ok && moved.account.orders[0].price).toBe(101.24);
    const stop = moveOrder(a, "stop:1", 97);
    expect(stop.ok && stop.account.orders[0].bracket).toEqual({ stop: 97, target: 110 });
    expect(moveOrder(a, "stop:1", 105).ok).toBe(false);
    expect(moveOrder(a, "price:1", 120).ok).toBe(false);
    expect(moveOrder(a, "price:9", 100).ok).toBe(false);
    expect(moveOrder(a, "price:1", -1).ok).toBe(false);
    expect(a.orders[0].price).toBe(100);
  });
});

describe("stop-limit orders", () => {
  const place = (a: Account, side: "buy" | "sell", stop: number, limit: number) => ok(placeOrder(a, { symbol: "AAPL", side, qty: 10, kind: "stop_limit", price: stop, limit }, T));

  it("validates both prices", () => {
    const a = newAccount(10_000);
    expect(err(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 1, kind: "stop_limit", price: 100 }, T))).toMatch(/Limit price/);
    expect(err(placeOrder(a, { symbol: "AAPL", side: "buy", qty: 1, kind: "stop_limit", price: 0, limit: 101 }, T))).toMatch(/Stop price/);
    expect(place(a, "buy", 100, 101).orders[0]).toMatchObject({ kind: "stop_limit", price: 100, limit: 101 });
  });

  it("buy fills at the stop when the bar reaches it under the limit", () => {
    const r = processBar(place(newAccount(10_000), "buy", 100, 101), "AAPL", bar(T + 60, 99, 102, 98, 101));
    expect(r.events[0].kind).toBe("fill");
    expect(r.account.fills[0].price).toBe(100);
  });

  it("buy gapping over the limit triggers but waits for the limit", () => {
    const a = place(newAccount(10_000), "buy", 100, 101);
    const gap = processBar(a, "AAPL", bar(T + 60, 103, 104, 102, 103));
    expect(gap.events).toEqual([]);
    expect(gap.account.orders[0].triggered).toBe(true);
    const back = processBar(gap.account, "AAPL", bar(T + 120, 102.5, 103, 100.5, 101));
    expect(back.account.fills[0].price).toBe(101);
    expect(back.account.orders).toEqual([]);
  });

  it("sell triggers below the stop and fills no lower than the limit", () => {
    const a = ok(applyFill(newAccount(10_000), "AAPL", "buy", 10, 100, T));
    const s = place(a, "sell", 95, 94);
    expect(processBar(s, "AAPL", bar(T + 60, 99, 100, 96, 97)).events).toEqual([]);
    const r = processBar(s, "AAPL", bar(T + 60, 97, 97, 93, 94));
    expect(r.account.fills.at(-1)!.price).toBe(95);
    const g = processBar(s, "AAPL", bar(T + 60, 93, 94.5, 92, 94));
    expect(g.account.fills.at(-1)!.price).toBe(94);
  });

  it("can move the limit line", () => {
    const a = place(newAccount(10_000), "buy", 100, 101);
    expect(orderLines(a, "AAPL").map((l) => l.id)).toEqual([`price:${a.orders[0].id}`, `limit:${a.orders[0].id}`]);
    expect(ok(moveOrder(a, `limit:${a.orders[0].id}`, 102)).orders[0].limit).toBe(102);
  });
});

describe("trailing-stop orders", () => {
  const long = () => ok(applyFill(newAccount(10_000), "AAPL", "buy", 10, 100, T));

  it("needs one trail and a current price", () => {
    const a = long();
    expect(err(placeOrder(a, { symbol: "AAPL", side: "sell", qty: 10, kind: "trailing_stop" }, T, 100))).toMatch(/trail amount or a trail percent/);
    expect(err(placeOrder(a, { symbol: "AAPL", side: "sell", qty: 10, kind: "trailing_stop", trail_amount: 1, trail_pct: 1 }, T, 100))).toMatch(/trail amount or/);
    expect(err(placeOrder(a, { symbol: "AAPL", side: "sell", qty: 10, kind: "trailing_stop", trail_pct: 100 }, T, 100))).toMatch(/between 0 and 100/);
    expect(err(placeOrder(a, { symbol: "AAPL", side: "sell", qty: 10, kind: "trailing_stop", trail_amount: 2 }, T))).toMatch(/current price/);
    expect(err(placeOrder(a, { symbol: "AAPL", side: "sell", qty: 10, kind: "trailing_stop", trail_amount: 200 }, T, 100))).toMatch(/smaller/);
  });

  it("trails by amount: ratchets up with highs and never down, then stops out", () => {
    let a = ok(placeOrder(long(), { symbol: "AAPL", side: "sell", qty: 10, kind: "trailing_stop", trail_amount: 2 }, T, 100));
    expect(a.orders[0].price).toBe(98);
    a = processBar(a, "AAPL", bar(T + 60, 100, 105, 99, 104)).account;
    expect(a.orders[0].price).toBe(103);
    a = processBar(a, "AAPL", bar(T + 120, 104, 104.5, 103.5, 104)).account;
    expect(a.orders[0].price).toBe(103);
    const r = processBar(a, "AAPL", bar(T + 180, 104, 104, 101, 102));
    expect(r.events[0].kind).toBe("fill");
    expect(r.account.fills.at(-1)!.price).toBe(103);
    expect(r.account.positions).toEqual([]);
  });

  it("trails by percent for a short cover and gaps fill at the open", () => {
    const short = ok(applyFill(newAccount(10_000), "AAPL", "sell", 10, 100, T));
    let a = ok(placeOrder(short, { symbol: "AAPL", side: "buy", qty: 10, kind: "trailing_stop", trail_pct: 10 }, T, 100));
    expect(a.orders[0].price).toBeCloseTo(110);
    a = processBar(a, "AAPL", bar(T + 60, 95, 96, 80, 82)).account;
    expect(a.orders[0].price).toBeCloseTo(88);
    const r = processBar(a, "AAPL", bar(T + 120, 90, 91, 89, 90));
    expect(r.account.fills.at(-1)!.price).toBe(90);
  });

  it("applies slippage like a stop and persists the trail from live prices", () => {
    let a = withCosts({ slippage_bps: 100 });
    a = ok(applyFill(a, "AAPL", "buy", 10, 100, T));
    a = ok(placeOrder(a, { symbol: "AAPL", side: "sell", qty: 10, kind: "trailing_stop", trail_amount: 5 }, T, 100));
    const up = processPrice(a, "AAPL", 110, T + 1);
    expect(up.events).toEqual([]);
    expect(up.account).not.toBe(a);
    expect(up.account.orders[0].price).toBe(105);
    expect(processPrice(up.account, "AAPL", 108, T + 2).account).toBe(up.account);
    const hit = processPrice(up.account, "AAPL", 104, T + 3);
    expect(hit.account.fills.at(-1)!.price).toBeCloseTo(104 * 0.99);
  });

  it("trailFrom and advanceOrder", () => {
    expect(trailFrom({ side: "sell", trail_pct: 5 }, 200)).toBe(190);
    expect(trailFrom({ side: "buy", trail_amount: 3 }, 50)).toBe(53);
    const o: Order = { id: 1, symbol: "A", side: "buy", qty: 1, kind: "limit", price: 1, created: 0 };
    expect(advanceOrder(o, bar(1, 1, 2, 0.5, 1))).toBe(o);
  });
});

describe("leverage and margin", () => {
  const levered = (leverage: number, cash = 10_000): Account => ({ ...newAccount(cash), leverage });

  it("keeps 1x numbers identical to an account without margin settings", () => {
    const plain = ok(marketOrder(newAccount(10_000), "AAPL", "buy", 50, 100, T));
    const one = ok(marketOrder({ ...newAccount(10_000), leverage: 1, maintenance_pct: 50, currency: "USD", id: 1, name: "Main" }, "AAPL", "buy", 50, 100, T));
    expect({ ...one, leverage: undefined, maintenance_pct: undefined, currency: undefined, id: undefined, name: undefined }).toEqual({ ...plain, leverage: undefined, maintenance_pct: undefined, currency: undefined, id: undefined, name: undefined });
    expect(buyingPower(one)).toBe(buyingPower(plain));
    expect(err(marketOrder(newAccount(10_000), "AAPL", "buy", 101, 100, T))).toBe("Insufficient buying power");
    expect(err(marketOrder(levered(1), "AAPL", "buy", 101, 100, T))).toBe("Insufficient buying power");
  });

  it("never margin-calls an unleveraged long account", () => {
    const a = ok(marketOrder(newAccount(10_000), "AAPL", "buy", 100, 100, T));
    const r = processPrice(a, "AAPL", 0.01, T + 1);
    expect(r.events).toEqual([]);
    expect(r.account).toBe(a);
  });

  it("sizes buying power as free margin times leverage", () => {
    const a = levered(5);
    expect(buyingPower(a)).toBe(50_000);
    expect(err(marketOrder(a, "AAPL", "buy", 126, 400, T))).toMatch(/^Insufficient margin: this order needs 10,080.00 USD of margin but only 10,000.00 USD is free$/);
    const b = ok(marketOrder(a, "AAPL", "buy", 100, 400, T));
    expect(b.cash).toBe(-30_000);
    expect(usedMargin(b)).toBe(8_000);
    expect(freeMargin(b)).toBe(2_000);
    expect(buyingPower(b)).toBe(10_000);
    expect(marginLevel(b)).toBe(1.25);
    expect(ok(marketOrder(b, "AAPL", "buy", 25, 400, T)).cash).toBe(-40_000);
    expect(err(marketOrder(b, "AAPL", "buy", 26, 400, T))).toContain("Insufficient margin");
  });

  it("charges margin on shorts and uses marks for equity", () => {
    const b = ok(marketOrder(levered(2), "AAPL", "sell", 10, 100, T));
    expect(usedMargin(b)).toBe(500);
    expect(freeMargin(b, { AAPL: 120 })).toBe(10_000 - 200 - 600);
    expect(marginLevel(b, { AAPL: 120 })).toBeCloseTo(9_800 / 600, 9);
    expect(marginLevel(newAccount())).toBeNull();
  });

  it("allows closing even when margin is exhausted", () => {
    const b = ok(marketOrder(levered(5), "AAPL", "buy", 125, 400, T));
    expect(freeMargin(b)).toBe(0);
    expect(ok(marketOrder(b, "AAPL", "sell", 125, 300, T)).positions).toEqual([]);
  });

  it("validates leverage, maintenance and account names", () => {
    expect(leverageError(0.5)).not.toBeNull();
    expect(leverageError(101)).not.toBeNull();
    expect(leverageError(20)).toBeNull();
    expect(err(setMargin(newAccount(), 5, 0))).toContain("Maintenance");
    expect(err(setMargin(newAccount(), 500, 50))).toContain("Leverage");
    expect(ok(setMargin(newAccount(), 10, 25))).toMatchObject({ leverage: 10, maintenance_pct: 25 });
    expect(accountNameError("  ", [])).not.toBeNull();
    expect(accountNameError("Swing", ["swing "])).toContain("already");
    expect(accountNameError("Swing", ["Main"])).toBeNull();
  });

  it("keeps account settings through blank and reset", () => {
    const a = { ...newAccount(5_000), id: 3, name: "Swing", currency: "CAD", leverage: 5, maintenance_pct: 30 };
    expect(blank(a, 7_000)).toMatchObject({ id: 3, name: "Swing", currency: "CAD", leverage: 5, maintenance_pct: 30, cash: 7_000, starting_cash: 7_000 });
    expect(ok(reset(a, 8_000))).toMatchObject({ id: 3, leverage: 5, cash: 8_000 });
    expect(blank(newAccount())).toEqual(newAccount());
  });
});

describe("margin call", () => {
  const two = (): Account => {
    let a: Account = { ...newAccount(10_000), leverage: 10 };
    a = ok(marketOrder(a, "A", "buy", 500, 100, T));
    a = ok(marketOrder(a, "B", "buy", 400, 100, T));
    a = ok(placeOrder(a, { symbol: "A", side: "sell", qty: 10, kind: "limit", price: 200 }, T));
    return ok(placeOrder(a, { symbol: "B", side: "sell", qty: 10, kind: "limit", price: 200 }, T));
  };

  it("does nothing while equity is above maintenance", () => {
    const r = marginCall(two(), { A: 90, B: 99 }, {}, T + 1);
    expect(r.fills).toEqual([]);
  });

  it("closes the biggest unrealized loser first and stops once equity recovers", () => {
    const a = two();
    const r = marginCall(a, { A: 88, B: 99 }, {}, T + 1);
    expect(r.fills).toHaveLength(1);
    expect(r.fills[0]).toMatchObject({ symbol: "A", side: "sell", qty: 500, price: 88, reason: "margin call" });
    expect(r.account.positions.map((p) => p.symbol)).toEqual(["B"]);
    expect(r.account.orders.map((o) => o.symbol)).toEqual(["B"]);
    expect(r.account.trades[0]).toMatchObject({ symbol: "A", pnl: -6_000, reason: "margin call" });
    expect(r.account.fills[r.account.fills.length - 1].reason).toBe("margin call");
    expect(r.account.cash).toBe(-36_000);
  });

  it("keeps liquidating until equity clears maintenance", () => {
    const r = marginCall(two(), { A: 70, B: 60 }, {}, T + 1);
    expect(r.fills.map((f) => f.symbol)).toEqual(["B", "A"]);
    expect(r.account.positions).toEqual([]);
    expect(r.account.orders).toEqual([]);
  });

  it("runs from processPrice and reports an event", () => {
    const a = ok(marketOrder({ ...newAccount(10_000), leverage: 10 }, "A", "buy", 500, 100, T));
    const r = processPrice(a, "A", 60, T + 1);
    expect(r.events).toHaveLength(1);
    expect(r.events[0]).toMatchObject({ kind: "margin_call" });
    expect(r.account.positions).toEqual([]);
    expect(processPrice(a, "A", 99, T + 1).events).toEqual([]);
  });

  it("honors a custom maintenance percentage", () => {
    const a = { ...two(), maintenance_pct: 100 };
    expect(marginCall(a, { A: 95, B: 100 }, {}, T + 1).fills.length).toBeGreaterThan(0);
    expect(marginCall(two(), { A: 95, B: 100 }, {}, T + 1).fills).toEqual([]);
  });
});

describe("account currency", () => {
  const cad = { currency: "CAD", fx: 0.75 };

  it("converts cash, cost basis and realized P&L, including the FX move", () => {
    const bought = ok(marketOrder(newAccount(10_000), "X.TO", "buy", 100, 20, T, null, cad));
    expect(bought.cash).toBe(8_500);
    expect(bought.positions[0]).toMatchObject({ qty: 100, avg_price: 20, fx: 0.75, currency: "CAD" });
    expect(bought.fills[0]).toMatchObject({ price: 20, fx: 0.75, currency: "CAD" });
    const sold = ok(marketOrder(bought, "X.TO", "sell", 100, 20, T + 1, null, { currency: "CAD", fx: 0.8 }));
    expect(sold.cash).toBeCloseTo(10_100, 9);
    expect(sold.realized).toBeCloseTo(100, 9);
    expect(sold.trades[0]).toMatchObject({ entry_price: 20, exit_price: 20, currency: "CAD" });
    expect(sold.trades[0].pnl).toBeCloseTo(100, 9);
    expect(sold.positions).toEqual([]);
  });

  it("rejects instead of assuming 1.0 when no rate is available", () => {
    expect(err(marketOrder(newAccount(), "X.TO", "buy", 1, 20, T, null, { currency: "CAD" }))).toBe("No CAD to USD exchange rate is available, so the order was rejected");
    expect(err(marketOrder({ ...newAccount(), currency: "EUR" }, "AAPL", "buy", 1, 20, T, null, { currency: "USD", fx: Number.NaN }))).toContain("No USD to EUR");
    expect(err(placeOrder(newAccount(), { symbol: "X.TO", side: "buy", qty: 1, kind: "limit", price: 20 }, T, null, { currency: "CAD" }))).toContain("No CAD to USD");
  });

  it("treats same-currency trades exactly as before", () => {
    const plain = ok(marketOrder(newAccount(10_000), "AAPL", "buy", 10, 100, T));
    const tagged = ok(marketOrder(newAccount(10_000), "AAPL", "buy", 10, 100, T, null, { currency: "USD", fx: 0.5 }));
    expect(tagged).toEqual(plain);
    expect(plain.positions[0].fx).toBeUndefined();
  });

  it("converts the commission and marks positions at the current rate", () => {
    const a = newAccount(10_000, { commission: 1, commission_bps: 100, slippage_bps: 0 });
    const b = ok(marketOrder(a, "X.TO", "buy", 100, 20, T, null, cad));
    expect(b.fills[0].commission).toBeCloseTo(1 + 15, 9);
    expect(equity(b, { "X.TO": 22 }, { "X.TO": 0.8 })).toBeCloseTo(b.cash + 100 * 22 * 0.8, 9);
    expect(summary(b, { "X.TO": 22 }, { "X.TO": 0.8 }).unrealized).toBeCloseTo(100 * (22 * 0.8 - 20 * 0.75) - 16, 9);
    expect(equity(b)).toBeCloseTo(b.cash + 100 * 20 * 0.75, 9);
  });

  it("applies margin to the converted value", () => {
    const a = { ...newAccount(10_000), leverage: 2 };
    expect(err(marketOrder(a, "X.TO", "buy", 1_500, 20, T, null, cad))).toContain("Insufficient margin");
    const b = ok(marketOrder(a, "X.TO", "buy", 1_000, 20, T, null, { currency: "CAD", fx: 1 }));
    expect(usedMargin(b)).toBe(10_000);
    const c = ok(marketOrder(a, "X.TO", "buy", 1_000, 20, T, null, { currency: "CAD", fx: 0.5 }));
    expect(usedMargin(c)).toBe(5_000);
    expect(usedMargin(c, {}, { "X.TO": 1 })).toBe(10_000);
  });

  it("fills resting orders through processBar with the instrument rate", () => {
    const placed = ok(placeOrder(newAccount(10_000), { symbol: "X.TO", side: "buy", qty: 100, kind: "limit", price: 20 }, T, null, cad));
    const r = processBar(placed, "X.TO", bar(T + 1, 20, 21, 19, 20), cad);
    expect(r.events[0]).toMatchObject({ kind: "fill" });
    expect(r.account.cash).toBe(8_500);
    const none = processBar(placed, "X.TO", bar(T + 1, 20, 21, 19, 20), { currency: "CAD" });
    expect(none.events[0]).toMatchObject({ kind: "rejected" });
  });
});
