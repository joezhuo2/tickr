import { describe, expect, it } from "vitest";
import { backtest, parameters, sizingError, withParam, type Rules } from "./backtest/backtest";
import { autoContract, contractFor, contractPnl, DEFAULT_SETUP, futuresOn, futuresRules, priceToTicks, readSetup, roundToTick, setupError, specFor, ticksToPrice, tickValue } from "./futures";
import { runPine } from "./pine/pine";
import type { Candle } from "./types";

const bar = (t: number, o: number, h: number, l: number, c: number): Candle => ({ t, o, h, l, c, v: 1 });
const flat = (t: number, p: number) => bar(t, p, p, p, p);
const ES = { tick: 0.25, point: 50 };
const rules = (r: Partial<Rules>): Rules => ({ entry: "close == 4000 and high == 4000", exit: "", stop_pct: null, target_pct: null, contract: ES, sizing: { mode: "contracts", value: 2 }, ...r });
const open = [flat(0, 4000), flat(1, 4000)];

describe("contract specs", () => {
  it("resolves Yahoo futures, bare roots, contract months and CSV imports", () => {
    expect(contractFor("ES=F")).toMatchObject({ root: "ES", tick: 0.25, point: 50 });
    expect(contractFor("mnq=f")?.root).toBe("MNQ");
    expect(contractFor("MES")?.root).toBe("MES");
    expect(contractFor("ESZ24")?.root).toBe("ES");
    expect(contractFor("CSV:ES_TICKS")?.root).toBe("ES");
    expect(contractFor("CSV:MES")?.root).toBe("MES");
    expect(contractFor("CSV:6EH2025")?.root).toBe("6E");
    for (const s of ["AAPL", "SPY", "ZNGA", "ESPR", "CLF", "XX=F", "", "CSV:QQQ"]) expect(contractFor(s), s).toBeNull();
  });

  it("converts ticks, prices and P&L", () => {
    expect(tickValue(ES)).toBe(12.5);
    expect(tickValue(contractFor("ZN")!)).toBe(15.625);
    expect(ticksToPrice(ES, 10)).toBe(2.5);
    expect(priceToTicks(ES, 2.6)).toBe(10);
    expect(roundToTick(ES, 4000.13)).toBe(4000.25);
    expect(roundToTick({ tick: 0.01, point: 1000 }, 70.123)).toBe(70.12);
    expect(contractPnl(ES, 4000, 4010, 2)).toBe(1000);
    expect(contractPnl(ES, 4000, 4010, 1, -1)).toBe(-500);
  });

  it("switches on for futures symbols and takes hand-entered specs", () => {
    expect(futuresOn(DEFAULT_SETUP, "ES=F") && futuresOn(DEFAULT_SETUP, "CSV:NQ_1M")).toBe(true);
    expect(futuresOn(DEFAULT_SETUP, "MET") || futuresOn(DEFAULT_SETUP, "AAPL")).toBe(false);
    expect(autoContract("es=f")?.root).toBe("ES");
    expect(autoContract("MET")).toBeNull();
    expect(specFor(DEFAULT_SETUP, "AAPL")).toBeNull();
    expect(specFor({ ...DEFAULT_SETUP, on: true, tick: 0.5, point: 10 }, "CSV:FOO")).toEqual({ tick: 0.5, point: 10 });
    expect(specFor({ ...DEFAULT_SETUP, point: 20 }, "ES=F")).toEqual({ tick: 0.25, point: 20 });
    expect(setupError({ ...DEFAULT_SETUP, on: true }, "CSV:FOO")).toContain("tick size");
    expect(setupError({ ...DEFAULT_SETUP, size: 1.5 }, "ES=F")).toContain("whole");
    expect(setupError({ ...DEFAULT_SETUP, sizing: "risk" }, "ES=F")).toContain("stop");
    expect(setupError({ ...DEFAULT_SETUP, on: false }, "ES=F")).toBeNull();
    expect(readSetup({ on: true, tick: -1, point: 50, stop_ticks: 8, sizing: "x", size: "2" })).toEqual({ ...DEFAULT_SETUP, on: true, point: 50, stop_ticks: 8 });
    expect(futuresRules(DEFAULT_SETUP, "AAPL")).toEqual({});
    expect(futuresRules({ ...DEFAULT_SETUP, stop_ticks: 8 }, "ES=F")).toEqual({ contract: ES, stop_ticks: 8, target_ticks: null, stop_pct: null, target_pct: null, sizing: { mode: "contracts", value: 1 } });
  });
});

describe("futures backtests", () => {
  it("stops and targets in ticks with P&L from the point value", () => {
    const stop = backtest([...open, bar(2, 4000, 4001, 3990, 3995), flat(3, 3995)], rules({ stop_ticks: 10, target_ticks: 20 }));
    expect(stop.trades[0]).toMatchObject({ exit_price: 3997.5, reason: "stop", qty: 2 });
    expect(stop.trades[0].pnl).toBeCloseTo(-250);
    expect(stop.total_return).toBeCloseTo(-0.25);
    const target = backtest([...open, bar(2, 4000, 4010, 3999, 4008)], rules({ stop_ticks: 10, target_ticks: 20 }));
    expect(target.trades[0]).toMatchObject({ exit_price: 4005, reason: "target" });
    expect(target.trades[0].pnl).toBeCloseTo(500);
  });

  it("ignores the tick fields without a contract and the percent fields with one", () => {
    const candles = [...open, bar(2, 4000, 4001, 3990, 3995)];
    expect(backtest(candles, rules({ contract: undefined, sizing: undefined, stop_ticks: 10 })).trades[0].reason).toBe("end");
    expect(backtest(candles, rules({ stop_ticks: 10, stop_pct: 50 })).trades[0].exit_price).toBe(3997.5);
  });

  it("charges commission per contract per side and sizes by risk", () => {
    const costs = { commission: 2, commission_bps: 0, slippage_bps: 0 };
    const r = backtest([...open, bar(2, 4000, 4001, 3990, 3995)], rules({ stop_ticks: 10, costs }));
    expect(r.trades[0].pnl).toBeCloseTo(-258);
    const risk = backtest([...open, bar(2, 4000, 4001, 3990, 3995)], rules({ stop_ticks: 10, sizing: { mode: "risk", value: 1 } }));
    expect(risk.trades[0].qty).toBe(8);
    expect(risk.trades[0].pnl).toBeCloseTo(-1000);
    expect(backtest([...open, flat(2, 4000)], rules({ sizing: { mode: "risk", value: 1 } })).count).toBe(0);
    expect(sizingError({ mode: "risk", value: 150 })).toContain("100");
  });

  it("sweeps tick stops and targets", () => {
    const r = rules({ stop_ticks: 10, target_ticks: 20 });
    expect(parameters(r).slice(-2)).toEqual([
      { id: "stop_ticks", label: "Stop-loss ticks", value: 10 },
      { id: "target_ticks", label: "Take-profit ticks", value: 20 },
    ]);
    expect(withParam(r, "stop_ticks", 4).stop_ticks).toBe(4);
    expect(parameters(rules({ contract: undefined, stop_ticks: 10 })).some((p) => p.id === "stop_ticks")).toBe(false);
  });
});

describe("Pine symbol info", () => {
  it("takes syminfo.pointvalue and mintick from Yahoo futures and CSV imports only", () => {
    const has = (symbol: string, point: number, tick: number) => {
      const src = `//@version=5\nstrategy("t")\nif bar_index == 0 and syminfo.pointvalue == ${point} and syminfo.mintick == ${tick}\n    strategy.entry("L", strategy.long)`;
      return runPine([flat(0, 10), flat(1, 10), flat(2, 10)], src, {}, { symbol }).count === 1;
    };
    expect(has("ES=F", 50, 0.25)).toBe(true);
    expect(has("CSV:MES_1M", 5, 0.25)).toBe(true);
    expect(has("MET", 1, 0.01)).toBe(true);
  });
});
