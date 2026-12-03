import type { Report, SweepRow } from "./backtest";
import { num } from "./format";
import type { MoreMetrics } from "./metrics";
import type { McResult } from "./monteCarlo";
import type { Costs } from "./paper";
import { bestRow } from "./sweepTune";
import type { Split } from "./walkForward";

export type Status = "pass" | "warn" | "fail";
export type Grade = "Fail" | "Bronze" | "Silver" | "Gold" | "Platinum";
export const GRADES: Grade[] = ["Fail", "Bronze", "Silver", "Gold", "Platinum"];

export interface Check {
  id: string;
  label: string;
  status: Status;
  detail: string;
  strong?: boolean;
}

export interface AuditInput {
  report: Report;
  more: MoreMetrics;
  split: Split | null;
  mc?: McResult | null;
  sweep?: readonly SweepRow[] | null;
  costs?: Costs | null;
}

export interface AuditResult {
  checks: Check[];
  grade: Grade;
}

export const TRADES_FAIL = 30;
export const TRADES_WARN = 100;
export const EFFICIENCY_WARN = 0.5;
export const EFFICIENCY_STRONG = 0.8;
export const FRAGILE_DROP = 0.5;
export const TOP2_SHARE_WARN = 0.5;
export const PF_FAIL = 1;
export const PF_WARN = 1.3;
export const SHARPE_WARN = 0.5;
export const DD_WARN = 25;
export const DD_FAIL = 50;
export const MC_LOSS_WARN = 20;
export const MC_LOSS_FAIL = 50;
export const MC_LOSS_STRONG = 5;
export const MC_DD_WARN = 35;
export const MC_DD_FAIL = 60;
export const MIN_BARS = 250;
export const EXPOSURE_WARN = 5;
export const SILVER_MAX_WARNINGS = 2;

export const GRADE_RULES: { grade: Grade; rule: string }[] = [
  { grade: "Fail", rule: "Any check fails." },
  { grade: "Bronze", rule: "No check fails." },
  { grade: "Silver", rule: `No check fails and at most ${SILVER_MAX_WARNINGS} warnings.` },
  { grade: "Gold", rule: "Silver, and sample size, overfitting, Sharpe, profit factor and drawdown all pass." },
  { grade: "Platinum", rule: `Gold, out-of-sample efficiency at least ${EFFICIENCY_STRONG} with an out-of-sample profit, and a Monte Carlo run with at most ${MC_LOSS_STRONG}% chance of a loss and a 95th-percentile drawdown within ${DD_WARN}%.` },
];

const GOLD_CORE = ["sample", "overfit", "sharpe", "profit_factor", "drawdown"];
const worst = (...s: Status[]): Status => (s.includes("fail") ? "fail" : s.includes("warn") ? "warn" : "pass");
const f2 = (v: number) => num(v, 2);

function sample(r: Report): Check {
  const n = r.count;
  const status = n < TRADES_FAIL ? "fail" : n < TRADES_WARN ? "warn" : "pass";
  const detail = status === "pass" ? `${num(n, 0)} trades` : `Only ${num(n, 0)} trades: too few to trust${status === "warn" ? ` fully (aim for ${TRADES_WARN} or more)` : ""}`;
  return { id: "sample", label: "Sample size", status, detail };
}

function overfit(split: Split | null): Check {
  const c = { id: "overfit", label: "Overfitting (out-of-sample)" };
  if (!split) return { ...c, status: "warn", detail: "Too few bars to split into in-sample and out-of-sample" };
  const { is, oos, efficiency } = split;
  if (is.total_return > 0 && oos.total_return < 0) return { ...c, status: "fail", detail: `Out-of-sample loses ${f2(-oos.total_return)}% while in-sample gains ${f2(is.total_return)}%: likely overfit` };
  const effs = [efficiency.sharpe, efficiency.annual].filter((v): v is number => v != null);
  const low = effs.length ? Math.min(...effs) : null;
  if (low != null && low < EFFICIENCY_WARN) {
    const detail = efficiency.sharpe != null && efficiency.sharpe < EFFICIENCY_WARN
      ? `Out-of-sample Sharpe is ${f2(oos.sharpe ?? 0)} versus ${f2(is.sharpe ?? 0)} in-sample: likely overfit`
      : `Out-of-sample annual return is ${f2(split.annual.oos ?? 0)}% versus ${f2(split.annual.is ?? 0)}% in-sample: likely overfit`;
    return { ...c, status: "warn", detail };
  }
  const strong = low != null && low >= EFFICIENCY_STRONG && oos.total_return > 0;
  return { ...c, status: "pass", strong, detail: low != null ? `Out-of-sample keeps ${num(low * 100, 0)}% of the in-sample performance` : `Out-of-sample return ${f2(oos.total_return)}% versus ${f2(is.total_return)}% in-sample` };
}

const score = (r: SweepRow) => (r.sharpe != null && Number.isFinite(r.sharpe) ? r.sharpe : null);

export function fragility(rows: readonly SweepRow[]): Check | null {
  const best = bestRow(rows);
  const b = best && score(best);
  if (!best || b == null || b <= 0) return null;
  const axes = best.values.map((_, k) => [...new Set(rows.map((r) => r.values[k]))].sort((x, y) => x - y));
  const at = best.values.map((v, k) => axes[k].indexOf(v));
  const near = rows.filter((r) => r !== best && r.values.every((v, k) => Math.abs(axes[k].indexOf(v) - at[k]) <= 1));
  if (!near.length) return null;
  const avg = near.reduce((a, r) => a + (score(r) ?? 0), 0) / near.length;
  const drop = (b - avg) / b;
  const c = { id: "fragility", label: "Parameter sensitivity" };
  return drop > FRAGILE_DROP
    ? { ...c, status: "warn", detail: `Best Sharpe ${f2(b)} falls to ${f2(avg)} on average in the neighbouring cells: an isolated spike` }
    : { ...c, status: "pass", detail: `Neighbouring cells average a Sharpe of ${f2(avg)} against the best ${f2(b)}` };
}

function concentration(r: Report): Check | null {
  const gains = r.trades.every((t) => t.pnl != null) ? r.trades.map((t) => t.pnl!) : r.trades.map((t) => t.return_pct);
  const net = gains.reduce((a, b) => a + b, 0);
  if (!gains.length || net <= 0) return null;
  const top = [...gains].sort((a, b) => b - a);
  const c = { id: "concentration", label: "Profit concentration" };
  if (top[0] >= net) return { ...c, status: "fail", detail: "Without its single best trade the strategy loses money" };
  const share = (top[0] + Math.max(0, top[1] ?? 0)) / net;
  return share > TOP2_SHARE_WARN
    ? { ...c, status: "warn", detail: `The top two trades make ${num(share * 100, 0)}% of the total profit` }
    : { ...c, status: "pass", detail: `The top two trades make ${num(share * 100, 0)}% of the total profit` };
}

function profitFactor(r: Report): Check {
  const pf = r.profit_factor;
  const c = { id: "profit_factor", label: "Profit factor" };
  if (pf == null || Number.isNaN(pf)) return { ...c, status: "warn", detail: "No profit factor without closed trades" };
  const text = pf === Infinity ? "∞" : f2(pf);
  if (pf < PF_FAIL) return { ...c, status: "fail", detail: `Profit factor ${text}: losses outweigh gains` };
  return { ...c, status: pf < PF_WARN ? "warn" : "pass", detail: `Profit factor ${text}${pf < PF_WARN ? `: thin edge (under ${PF_WARN})` : ""}` };
}

function sharpe(r: Report): Check {
  const s = r.sharpe;
  const c = { id: "sharpe", label: "Sharpe" };
  if (s == null || !Number.isFinite(s)) return { ...c, status: "warn", detail: "Sharpe could not be measured" };
  if (s < 0) return { ...c, status: "fail", detail: `Sharpe ${f2(s)}: negative risk-adjusted return` };
  return { ...c, status: s < SHARPE_WARN ? "warn" : "pass", detail: `Sharpe ${f2(s)}${s < SHARPE_WARN ? `: weak (under ${SHARPE_WARN})` : ""}` };
}

function drawdown(r: Report): Check {
  const d = r.max_drawdown;
  const status = d > DD_FAIL ? "fail" : d > DD_WARN ? "warn" : "pass";
  return { id: "drawdown", label: "Max drawdown", status, detail: `Max drawdown ${f2(d)}%${status === "pass" ? "" : `: over ${status === "fail" ? DD_FAIL : DD_WARN}%`}` };
}

function monte(mc: McResult): Check {
  const status = worst(mc.loss_chance > MC_LOSS_FAIL ? "fail" : mc.loss_chance > MC_LOSS_WARN ? "warn" : "pass", mc.drawdown_p95 > MC_DD_FAIL ? "fail" : mc.drawdown_p95 > MC_DD_WARN ? "warn" : "pass");
  const strong = mc.loss_chance <= MC_LOSS_STRONG && mc.drawdown_p95 <= DD_WARN;
  return { id: "monte_carlo", label: "Monte Carlo", status, strong, detail: `${num(mc.loss_chance, 1)}% chance of a loss; 95th-percentile drawdown ${f2(mc.drawdown_p95)}%` };
}

function exposure(r: Report, more: MoreMetrics): Check {
  const bars = r.curve.length;
  const c = { id: "exposure", label: "Bars and exposure" };
  if (bars < MIN_BARS) return { ...c, status: "warn", detail: `Only ${num(bars, 0)} bars tested (aim for ${MIN_BARS} or more)` };
  const x = more.exposure;
  if (x != null && x < EXPOSURE_WARN) return { ...c, status: "warn", detail: `In the market only ${num(x, 1)}% of the time` };
  return { ...c, status: "pass", detail: `${num(bars, 0)} bars${x != null ? `, in the market ${num(x, 0)}% of the time` : ""}` };
}

function costs(c: Costs): Check {
  const zero = !c.commission && !c.commission_bps && !c.slippage_bps;
  return { id: "costs", label: "Trading costs", status: zero ? "warn" : "pass", detail: zero ? "Commission and slippage are zero: results ignore trading costs" : "Commission or slippage included" };
}

export function grade(checks: readonly Check[]): Grade {
  if (checks.some((c) => c.status === "fail")) return "Fail";
  if (checks.filter((c) => c.status === "warn").length > SILVER_MAX_WARNINGS) return "Bronze";
  const pass = (id: string) => checks.find((c) => c.id === id)?.status === "pass";
  if (!GOLD_CORE.every(pass)) return "Silver";
  const strong = (id: string) => checks.find((c) => c.id === id)?.strong === true;
  return strong("overfit") && strong("monte_carlo") ? "Platinum" : "Gold";
}

export function audit(input: AuditInput): AuditResult {
  const { report, more, split, mc, sweep, costs: cost } = input;
  const checks = [
    sample(report),
    overfit(split),
    sweep?.length ? fragility(sweep) : null,
    concentration(report),
    profitFactor(report),
    sharpe(report),
    drawdown(report),
    mc ? monte(mc) : null,
    exposure(report, more),
    cost ? costs(cost) : null,
  ].filter((c): c is Check => c != null);
  return { checks, grade: grade(checks) };
}

export function topWarnings(checks: readonly Check[], n = 3): string[] {
  return [...checks.filter((c) => c.status === "fail"), ...checks.filter((c) => c.status === "warn")].slice(0, n).map((c) => c.detail);
}

export function atLeast(g: string, min: Grade): boolean {
  return GRADES.indexOf(g as Grade) >= GRADES.indexOf(min);
}

export const AUDIT_SYSTEM =
  "You review the robustness audit of a trading strategy backtest. Explain in plain words what the grade and the failed or warned checks mean, which risks matter most, and two to four concrete changes or tests that could raise the grade. Be brief, under 200 words, plain text without tables. Do not invent numbers that are not given.";

export function auditPrompt(result: AuditResult, report: Report): { system: string; user: string } {
  const fmt = (v: number | null, unit = "") => (v == null ? "n/a" : v === Infinity ? "infinite" : `${num(v, 2)}${unit}`);
  const lines = [
    `Grade: ${result.grade}`,
    "",
    "Checks:",
    ...result.checks.map((c) => `- ${c.label}: ${c.status}. ${c.detail}`),
    "",
    "Report:",
    `Total return: ${fmt(report.total_return, "%")}`,
    `Buy and hold: ${fmt(report.buy_hold, "%")}`,
    `Trades: ${report.count}`,
    `Win rate: ${fmt(report.win_rate, "%")}`,
    `Average trade: ${fmt(report.avg_trade, "%")}`,
    `Max drawdown: ${fmt(report.max_drawdown, "%")}`,
    `Profit factor: ${fmt(report.profit_factor)}`,
    `Sharpe: ${fmt(report.sharpe)}`,
  ];
  return { system: AUDIT_SYSTEM, user: lines.join("\n").slice(0, 6000) };
}
