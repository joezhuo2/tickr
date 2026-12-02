import { describe, expect, it } from "vitest";
import { applyFill, newAccount, type Account } from "./paper";
import { accountStats } from "./paperStats";

const T = 1_700_000_000;
const DAY = 86_400;

function trade(a: Account, i: number, entry: number, exit: number): Account {
  const r1 = applyFill(a, "AAPL", "buy", 10, entry, T + i * DAY);
  if (!r1.ok) throw new Error(r1.error);
  const r2 = applyFill(r1.account, "AAPL", "sell", 10, exit, T + i * DAY + 3600);
  if (!r2.ok) throw new Error(r2.error);
  return r2.account;
}

describe("accountStats", () => {
  it("is empty for a fresh account", () => {
    const s = accountStats(newAccount(10_000));
    expect(s).toMatchObject({ curve: [], trades: 0, win_rate: null, profit_factor: null, max_drawdown: 0, avg_win: null, avg_loss: null, sharpe: null });
  });

  it("builds the realized equity curve and trade stats", () => {
    let a = newAccount(10_000);
    a = trade(a, 0, 100, 110);
    a = trade(a, 1, 100, 95);
    a = trade(a, 2, 100, 130);
    const s = accountStats(a);
    expect(s.curve.map((p) => p.equity)).toEqual([1, 1.01, 1.005, 1.035]);
    expect(s.curve[0].t).toBe(T);
    expect(s.curve[2].drawdown).toBeCloseTo(1 - 1.005 / 1.01);
    expect(s.max_drawdown).toBeCloseTo((1 - 1.005 / 1.01) * 100);
    expect(s.trades).toBe(3);
    expect(s.win_rate).toBeCloseTo(200 / 3);
    expect(s.profit_factor).toBeCloseTo(400 / 50);
    expect(s.avg_win).toBe(200);
    expect(s.avg_loss).toBe(-50);
    expect(s.sharpe).not.toBeNull();
  });

  it("starts from the equity before the oldest kept trade when history is capped", () => {
    let a = trade(newAccount(10_000), 0, 100, 110);
    a = trade(a, 1, 100, 120);
    const capped = { ...a, trades: a.trades.slice(1) };
    expect(accountStats(capped).curve.map((p) => p.equity)).toEqual([1.01, 1.03]);
  });
});
