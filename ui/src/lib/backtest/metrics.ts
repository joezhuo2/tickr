import { num, signed } from "../format";
import { returnRatio, type CurvePoint, type Report } from "./backtest";

const YEAR_SECONDS = 365.25 * 86_400;
const MIN_CAGR_SECONDS = 90 * 86_400;

export interface MoreMetrics {
  sortino: number | null;
  expectancy: number | null;
  expectancy_cash: number | null;
  avg_win: number | null;
  avg_loss: number | null;
  payoff: number | null;
  win_streak: number;
  loss_streak: number;
  largest_win: number | null;
  largest_loss: number | null;
  avg_bars: number | null;
  avg_seconds: number | null;
  cagr: number | null;
  calmar: number | null;
  exposure: number | null;
  recovery: number | null;
}

export const mean = (xs: readonly number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export const sortino = (curve: readonly CurvePoint[]) => returnRatio(curve, (r) => Math.sqrt(r.reduce((a, b) => a + Math.min(b, 0) ** 2, 0) / r.length));

function bar(curve: readonly CurvePoint[], t: number): number {
  let lo = 0;
  let hi = curve.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (curve[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function equityReturns(report: Report): number[] {
  const { trades } = report;
  const gain = report.total_return / 100;
  const total = trades.reduce((a, t) => a + (t.pnl ?? NaN), 0);
  const capital = total / gain;
  if (!trades.length || !Number.isFinite(capital) || capital <= 0) return trades.map((t) => t.return_pct / 100);
  let equity = 1;
  return trades.map((t) => {
    const r = t.pnl! / capital / equity;
    equity *= 1 + r;
    return r;
  });
}

export function moreMetrics(report: Report): MoreMetrics {
  const { trades, curve } = report;
  const returns = trades.map((t) => t.return_pct);
  const wins = returns.filter((r) => r > 0);
  const losses = returns.filter((r) => r < 0);
  const avg_win = mean(wins);
  const avg_loss = mean(losses);
  let win_streak = 0;
  let loss_streak = 0;
  let run = 0;
  for (const r of returns) {
    run = r > 0 ? Math.max(run, 0) + 1 : r < 0 ? Math.min(run, 0) - 1 : 0;
    win_streak = Math.max(win_streak, run);
    loss_streak = Math.max(loss_streak, -run);
  }
  const held = new Uint8Array(curve.length);
  const bars = curve.length
    ? trades.map((t) => {
        const a = bar(curve, t.entry_time);
        const b = bar(curve, t.exit_time);
        held.fill(1, a, b);
        return b - a;
      })
    : [];
  const span = curve.length > 1 ? curve[curve.length - 1].t - curve[0].t : 0;
  const final = 1 + report.total_return / 100;
  const cagr = span >= MIN_CAGR_SECONDS && final > 0 ? (final ** (YEAR_SECONDS / span) - 1) * 100 : null;
  const dd = report.max_drawdown;
  const pnls = trades.every((t) => t.pnl != null) ? trades.map((t) => t.pnl!) : [];
  return {
    sortino: sortino(curve),
    expectancy: mean(returns),
    expectancy_cash: mean(pnls),
    avg_win,
    avg_loss,
    payoff: avg_win != null && avg_loss != null ? avg_win / -avg_loss : null,
    win_streak,
    loss_streak,
    largest_win: wins.length ? wins.reduce((a, b) => Math.max(a, b)) : null,
    largest_loss: losses.length ? losses.reduce((a, b) => Math.min(a, b)) : null,
    avg_bars: mean(bars),
    avg_seconds: mean(trades.map((t) => t.exit_time - t.entry_time)),
    cagr,
    calmar: cagr != null && dd > 0 ? cagr / dd : null,
    exposure: curve.length > 1 ? (held.reduce((a, b) => a + b, 0) / curve.length) * 100 : null,
    recovery: trades.length && dd > 0 ? report.total_return / dd : null,
  };
}

export const METRICS = [
  { key: "total_return", label: "Total return" },
  { key: "profit_factor", label: "Profit factor" },
  { key: "sharpe", label: "Sharpe" },
  { key: "max_drawdown", label: "Drawdown" },
  { key: "win_rate", label: "Win rate" },
  { key: "count", label: "Trades" },
] as const;
export type Metric = (typeof METRICS)[number]["key"];

export function show(key: Metric, v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return "–";
  if (v === Infinity) return "∞";
  if (key === "total_return") return `${signed(v)}%`;
  if (key === "max_drawdown") return `${v > 0 ? "−" : ""}${num(v, 2)}%`;
  if (key === "win_rate") return `${num(v, 1)}%`;
  return num(v, key === "count" ? 0 : 2);
}

export const tone = (v: number | null | undefined) => (v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "");
