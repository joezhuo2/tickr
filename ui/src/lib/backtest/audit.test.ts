import { describe, expect, it } from "vitest";
import type { Report, SweepRow, Trade } from "./backtest";
import { atLeast, audit, auditPrompt, fragility, topWarnings, type AuditInput } from "./audit";
import type { MoreMetrics } from "./metrics";
import type { McResult } from "./monteCarlo";
import type { Split } from "./walkForward";
import { backtest, type Rules } from "./backtest";
import { fillCheck, lookahead, pineCheck, pineFindings, prefixCheck } from "./audit";
import type { Candle } from "../types";
import { runRules } from "./vectorBacktest";

const trade = (return_pct: number): Trade => ({ entry_time: 0, entry_price: 1, exit_time: 1, exit_price: 1, return_pct, reason: "signal" });
const report = (o: Partial<Report> & { returns?: number[] } = {}): Report => {
  const returns = o.returns ?? Array.from({ length: 150 }, (_, i) => (i % 3 === 0 ? -1 : 1));
  return {
    side: "long",
    trades: returns.map(trade),
    count: returns.length,
    win_rate: 66,
    total_return: 40,
    max_drawdown: 10,
    buy_hold: 0,
    avg_trade: 0.3,
    profit_factor: 2,
    sharpe: 1.5,
    curve: Array.from({ length: 500 }, (_, i) => ({ t: i, equity: 1, drawdown: 0 })),
    ...o,
  };
};
const split = (is: Partial<Report>, oos: Partial<Report>, eff: { sharpe: number | null; annual: number | null }): Split => ({
  at: 350,
  is: report(is),
  oos: report(oos),
  annual: { is: 20, oos: 20 * (eff.annual ?? 1) },
  efficiency: eff,
});
const more = { exposure: 40 } as MoreMetrics;
const mc = (loss_chance: number, drawdown_p95: number) => ({ loss_chance, drawdown_p95 }) as McResult;
const costs = { commission: 1, commission_bps: 0, slippage_bps: 2 };
const base = (o: Partial<AuditInput> = {}): AuditInput => ({
  report: report(),
  more,
  split: split({ sharpe: 1.5, total_return: 30 }, { sharpe: 1.4, total_return: 10 }, { sharpe: 0.93, annual: 0.9 }),
  mc: mc(2, 12),
  costs,
  ...o,
});
const status = (a: ReturnType<typeof audit>, id: string) => a.checks.find((c) => c.id === id)?.status;

describe("audit grades", () => {
  it("Platinum when everything passes strongly", () => {
    expect(audit(base()).grade).toBe("Platinum");
  });

  it("Gold without a strong Monte Carlo or out-of-sample", () => {
    expect(audit(base({ mc: null })).grade).toBe("Gold");
    expect(audit(base({ mc: mc(10, 12) })).grade).toBe("Gold");
    expect(audit(base({ split: split({ sharpe: 1.5 }, { sharpe: 1, total_return: 5 }, { sharpe: 0.66, annual: 0.7 }) })).grade).toBe("Gold");
  });

  it("Silver when a core check only warns", () => {
    const a = audit(base({ report: report({ returns: Array.from({ length: 60 }, (_, i) => (i % 3 === 0 ? -1 : 1)) }) }));
    expect(status(a, "sample")).toBe("warn");
    expect(a.grade).toBe("Silver");
    expect(audit(base({ report: report({ profit_factor: 1.2 }) })).grade).toBe("Silver");
  });

  it("Bronze with more than two warnings", () => {
    const a = audit(base({ report: report({ profit_factor: 1.2, sharpe: 0.3, max_drawdown: 30 }) }));
    expect(a.grade).toBe("Bronze");
  });

  it("Fail on any failing check", () => {
    const a = audit(base({ report: report({ returns: Array.from({ length: 18 }, () => 1) }) }));
    expect(a.grade).toBe("Fail");
    expect(topWarnings(a.checks)[0]).toBe("Only 18 trades: too few to trust");
    expect(audit(base({ report: report({ max_drawdown: 60 }) })).grade).toBe("Fail");
    expect(audit(base({ mc: mc(60, 20) })).grade).toBe("Fail");
  });
});

describe("audit checks", () => {
  it("flags overfitting", () => {
    const warn = audit(base({ split: split({ sharpe: 1.9, total_return: 30 }, { sharpe: 0.2, total_return: 2 }, { sharpe: 0.1, annual: 0.2 }) }));
    expect(status(warn, "overfit")).toBe("warn");
    expect(topWarnings(warn.checks)).toContain("Out-of-sample Sharpe is 0.20 versus 1.90 in-sample: likely overfit");
    const fail = audit(base({ split: split({ total_return: 30 }, { total_return: -5 }, { sharpe: null, annual: null }) }));
    expect(status(fail, "overfit")).toBe("fail");
    expect(status(audit(base({ split: null })), "overfit")).toBe("warn");
  });

  it("warns on zero costs and only checks costs when known", () => {
    expect(status(audit(base({ costs: { commission: 0, commission_bps: 0, slippage_bps: 0 } })), "costs")).toBe("warn");
    expect(status(audit(base({ costs: null })), "costs")).toBeUndefined();
  });

  it("flags profit concentration", () => {
    const a = audit(base({ report: report({ returns: [50, ...Array.from({ length: 120 }, (_, i) => (i % 2 ? 0.5 : -0.5))] }) }));
    expect(status(a, "concentration")).toBe("fail");
    const b = audit(base({ report: report({ returns: [20, 15, ...Array.from({ length: 120 }, (_, i) => (i % 2 ? 0.6 : -0.5))] }) }));
    expect(status(b, "concentration")).toBe("warn");
  });

  it("warns on short tests and low exposure", () => {
    expect(status(audit(base({ report: report({ curve: [] }) })), "exposure")).toBe("warn");
    expect(status(audit(base({ more: { exposure: 2 } as MoreMetrics })), "exposure")).toBe("warn");
  });
});

describe("fragility", () => {
  const row = (a: number, b: number, sharpe: number): SweepRow => ({ values: [a, b], sharpe, total_return: 0, profit_factor: null, max_drawdown: 0, win_rate: null, count: 50 });
  const grid = (peak: number, around: number) => [1, 2, 3].flatMap((a) => [1, 2, 3].map((b) => row(a, b, a === 2 && b === 2 ? peak : around)));

  it("warns on an isolated spike and passes a plateau", () => {
    expect(fragility(grid(2, 0.3))?.status).toBe("warn");
    expect(fragility(grid(2, 1.6))?.status).toBe("pass");
    expect(fragility([row(1, 1, 2)])).toBeNull();
  });
});

describe("atLeast", () => {
  it("compares grades and treats unaudited as lowest", () => {
    expect(atLeast("Gold", "Gold")).toBe(true);
    expect(atLeast("Silver", "Gold")).toBe(false);
    expect(atLeast("", "Bronze")).toBe(false);
  });
});

describe("auditPrompt", () => {
  it("lists the grade, every check and the headline metrics within the request limits", () => {
    const result = { grade: "Silver" as const, checks: [{ id: "sample", label: "Sample size", status: "warn" as const, detail: "x".repeat(9000) }, { id: "pf", label: "Profit factor", status: "pass" as const, detail: "PF 2" }] };
    const { system, user } = auditPrompt(result, report({ profit_factor: Infinity, win_rate: null }));
    expect(system.length).toBeLessThanOrEqual(12_000);
    expect(user.length).toBeLessThanOrEqual(6000);
    expect(user.startsWith("Grade: Silver\n\nChecks:\n- Sample size: warn. xxx")).toBe(true);
    const short = auditPrompt({ ...result, checks: [result.checks[1]] }, report({ profit_factor: Infinity, win_rate: null })).user;
    expect(short).toContain("- Profit factor: pass. PF 2");
    expect(short).toContain("Total return: 40.00%");
    expect(short).toContain("Profit factor: infinite");
    expect(short).toContain("Win rate: n/a\n");
  });
});

describe("lookahead guards", () => {
  let seed = 3;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let p = 100;
  const bars: Candle[] = Array.from({ length: 1500 }, (_, i) => {
    const o = p;
    p = Math.max(1, o * (1 + (rand() - 0.5) * 0.03));
    return { t: 1_600_000_000 + i * 86_400, o, h: Math.max(o, p) * 1.004, l: Math.min(o, p) * 0.996, c: p, v: 1000 };
  });
  const rules = (entry: string, exit: string): Rules => ({ entry, exit, stop_pct: null, target_pct: null });
  const mean = (c: readonly Candle[]) => c.reduce((a, k) => a + k.c, 0) / c.length;
  const cheat = (c: readonly Candle[]) => backtest(c, rules(`crosses_above(close, ${mean(c)})`, `crosses_below(close, ${mean(c)})`));
  const honest = (c: readonly Candle[]) => runRules(c, rules("crosses_above(ema(10), sma(30))", "crosses_below(ema(10), sma(30))"));

  it("fails a strategy that normalises with the full-sample mean", () => {
    const c = prefixCheck(bars, cheat);
    expect(c.status).toBe("fail");
    expect(c.detail).toMatch(/first at bar \d+/);
  });

  it("passes an honest strategy", () => {
    expect(prefixCheck(bars, honest).status).toBe("pass");
    expect(fillCheck(honest(bars), bars, { commission: 0, commission_bps: 0, slippage_bps: 0 }).status).toBe("pass");
  });

  it("flags fills outside the bar's range", () => {
    const r = honest(bars);
    const bad = { ...r, trades: r.trades.map((t, i) => (i === 1 ? { ...t, entry_price: t.entry_price * 1.5 } : t)) };
    expect(fillCheck(bad, bars, { commission: 0, commission_bps: 0, slippage_bps: 5 })).toMatchObject({ status: "fail", detail: expect.stringMatching(/^1 fill outside/) });
  });

  it("finds lookahead and repaint sources in Pine scripts", () => {
    const head = '//@version=5\nstrategy("x")\n';
    const of = (body: string, top = head) => pineFindings(top + body).map((f) => [f.line, f.status]);
    expect(of('d = request.security(syminfo.tickerid, "D", close, lookahead = barmerge.lookahead_on)')).toEqual([[3, "fail"]]);
    expect(of('d = request.security(syminfo.tickerid, "D", close[1], lookahead = barmerge.lookahead_on)')).toEqual([]);
    expect(of('d = request.security(syminfo.tickerid, "D", close)')).toEqual([[3, "warn"]]);
    expect(of("d = request.security(syminfo.tickerid, timeframe.period, close)")).toEqual([]);
    expect(of("x = close[-1]")).toEqual([[3, "fail"]]);
    expect(of('// d = request.security(syminfo.tickerid, "D", close, lookahead = barmerge.lookahead_on)\nplot(close) // close[-1]')).toEqual([]);
    expect(of('if barstate.isrealtime\n    strategy.entry("L", strategy.long)')).toEqual([[3, "warn"]]);
    expect(of('if close > open\n    strategy.entry("L", strategy.long)', '//@version=5\nstrategy("x", process_orders_on_close=true)\n')).toEqual([[2, "warn"]]);
    expect(of('if close > open\n    strategy.entry("L", strategy.long)')).toEqual([]);
    expect(pineCheck(head + 'x = close[-2]\ny = request.security(syminfo.tickerid, "W", close)').detail).toBe("Line 3: a negative history offset x[-n] reads future bars (and 1 more)");
  });

  it("feeds the grade: a failing guard fails the audit", () => {
    const guards = lookahead(bars, cheat, cheat(bars), null, costs);
    expect(guards.map((g) => g.id)).toEqual(["prefix", "fills"]);
    expect(audit(base({ guards })).grade).toBe("Fail");
    expect(audit(base({ guards: lookahead(bars, honest, honest(bars), '//@version=5\nstrategy("x")') })).grade).toBe("Platinum");
  });
});
