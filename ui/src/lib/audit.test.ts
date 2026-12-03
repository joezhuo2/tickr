import { describe, expect, it } from "vitest";
import type { Report, SweepRow, Trade } from "./backtest";
import { atLeast, audit, auditPrompt, fragility, topWarnings, type AuditInput } from "./audit";
import type { MoreMetrics } from "./metrics";
import type { McResult } from "./monteCarlo";
import type { Split } from "./walkForward";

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
