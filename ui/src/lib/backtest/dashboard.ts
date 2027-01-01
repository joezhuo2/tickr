import { thin, type CurvePoint, type Report } from "./backtest";
import { DEFAULT_STARTING_CASH } from "../paper/paper";
import type { SavedStrategy } from "./strategyLib";

export interface StrategyPnl {
  total_return: number;
  pnl: number;
  day: number | null;
  week: number | null;
  month: number | null;
  max_drawdown: number;
  trades: number;
  open: boolean;
  curve: CurvePoint[];
}

export interface Portfolio {
  curve: CurvePoint[];
  capital: number;
  pnl: number;
  total_return: number;
  max_drawdown: number;
  shares: (number | null)[];
}

const DAY = 86_400;

export const capitalOf = (s: SavedStrategy): number => (s.mode === "rules" ? s.rules?.capital : undefined) ?? DEFAULT_STARTING_CASH;

function change(curve: readonly CurvePoint[], span: number, capital: number): number | null {
  const last = curve[curve.length - 1];
  if (!last) return null;
  let i = curve.length - 1;
  while (i >= 0 && curve[i].t > last.t - span) i--;
  return i < 0 ? null : (last.equity - curve[i].equity) * capital;
}

export function strategyPnl(report: Report, capital: number): StrategyPnl {
  const last = report.curve[report.curve.length - 1];
  return {
    total_return: report.total_return,
    pnl: ((last?.equity ?? 1) - 1) * capital,
    day: change(report.curve, DAY, capital),
    week: change(report.curve, 7 * DAY, capital),
    month: change(report.curve, 30 * DAY, capital),
    max_drawdown: report.max_drawdown,
    trades: report.count,
    open: report.trades[report.trades.length - 1]?.reason === "end",
    curve: thin(report.curve, 60).points,
  };
}

export function portfolio(runs: readonly { capital: number; curve: readonly CurvePoint[] }[]): Portfolio {
  const capital = runs.reduce((a, r) => a + r.capital, 0);
  const times = [...new Set(runs.flatMap((r) => r.curve.map((p) => p.t)))].sort((a, b) => a - b);
  const at = runs.map(() => -1);
  const money = runs.map((r) => r.capital);
  let peak = 0;
  const curve = times.map((t) => {
    runs.forEach((r, k) => {
      while (at[k] + 1 < r.curve.length && r.curve[at[k] + 1].t <= t) at[k]++;
      if (at[k] >= 0) money[k] = r.curve[at[k]].equity * r.capital;
    });
    const total = money.reduce((a, b) => a + b, 0);
    peak = Math.max(peak, total);
    return { t, equity: capital ? total / capital : 1, drawdown: peak ? 1 - total / peak : 0 };
  });
  const pnls = money.map((m, k) => m - runs[k].capital);
  const pnl = pnls.reduce((a, b) => a + b, 0);
  return {
    curve,
    capital,
    pnl,
    total_return: capital ? (pnl / capital) * 100 : 0,
    max_drawdown: curve.reduce((m, p) => Math.max(m, p.drawdown), 0) * 100,
    shares: pnls.map((p) => (pnl ? p / pnl : null)),
  };
}
