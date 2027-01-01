import { profitFactor, sharpe, type CurvePoint } from "../backtest/backtest";
import type { Account } from "./paper";

export interface AccountStats {
  curve: CurvePoint[];
  trades: number;
  win_rate: number | null;
  profit_factor: number | null;
  max_drawdown: number;
  avg_win: number | null;
  avg_loss: number | null;
  sharpe: number | null;
}

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export function accountStats(a: Account): AccountStats {
  const pnl = a.trades.map((t) => t.pnl);
  // shortcut: history is capped, so the curve starts from the equity before the oldest kept trade
  let value = a.starting_cash + a.realized - pnl.reduce((s, p) => s + p, 0);
  let peak = Math.max(value, a.starting_cash);
  const curve: CurvePoint[] = [];
  if (a.trades.length) curve.push({ t: a.trades[0].opened, equity: value / a.starting_cash, drawdown: 1 - value / peak });
  for (const t of a.trades) {
    value += t.pnl;
    peak = Math.max(peak, value);
    curve.push({ t: t.closed, equity: value / a.starting_cash, drawdown: peak > 0 ? 1 - value / peak : 0 });
  }
  const wins = pnl.filter((p) => p > 0);
  const losses = pnl.filter((p) => p < 0);
  return {
    curve,
    trades: pnl.length,
    win_rate: pnl.length ? (wins.length / pnl.length) * 100 : null,
    profit_factor: profitFactor(pnl),
    max_drawdown: curve.reduce((m, p) => Math.max(m, p.drawdown), 0) * 100,
    avg_win: mean(wins),
    avg_loss: mean(losses),
    sharpe: sharpe(curve),
  };
}
