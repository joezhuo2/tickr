import { commissionFor, DEFAULT_COSTS, DEFAULT_STARTING_CASH, slipped, type Costs } from "../paper/paper";
import { DEFAULT_CLOCK, evaluate, parse, values, type SessionClock } from "../options/strategy";
import { exchangeOffset, type Clock } from "../session";
import type { Candle } from "../types";
import { roundToTick, type Spec } from "../futures";
import type { PineLog, PineProfileLine } from "../pine/pine";

export interface Rules {
  entry: string;
  /** Optional price expression: buy when a bar trades up through it, instead of at the next open. */
  entry_stop?: string;
  exit: string;
  stop_pct: number | null;
  target_pct: number | null;
  side?: Side | "both";
  short_entry?: string;
  short_exit?: string;
  capital?: number;
  costs?: Costs;
  sizing?: PositionSizing;
  contract?: Spec;
  stop_ticks?: number | null;
  target_ticks?: number | null;
}

export type Side = "long" | "short";

export interface PositionSizing {
  mode: "percent" | "cash" | "qty" | "contracts" | "risk";
  value: number;
}

export const DEFAULT_SIZING: PositionSizing = { mode: "percent", value: 100 };

export function sizingError(s: PositionSizing): string | null {
  if (!Number.isFinite(s.value) || s.value <= 0) return "Position size must be a positive number";
  if (s.mode === "percent" && s.value > 100) return "Percent of equity must be at most 100";
  if (s.mode === "risk" && s.value > 100) return "Risk per trade must be at most 100%";
  return null;
}

export type ExitReason = "signal" | "stop" | "target" | "end";

export interface Trade {
  entry_time: number;
  entry_price: number;
  exit_time: number;
  exit_price: number;
  return_pct: number;
  reason: ExitReason;
  side?: Side;
  qty?: number;
  pnl?: number;
}

export interface Report {
  side: Side;
  trades: Trade[];
  count: number;
  win_rate: number | null;
  total_return: number;
  max_drawdown: number;
  buy_hold: number;
  avg_trade: number | null;
  profit_factor: number | null;
  sharpe: number | null;
  curve: CurvePoint[];
  intrabar?: IntrabarCover;
  logs?: PineLog[];
  profile?: PineProfileLine[];
  engine?: "vector" | "bar";
  ms?: number;
}

export interface IntrabarCover {
  covered: number;
  total: number;
}

export interface CurvePoint {
  t: number;
  equity: number;
  drawdown: number;
}

const YEAR_SECONDS = 365.25 * 86_400;

export function profitFactor(returns: readonly number[]): number | null {
  if (!returns.length) return null;
  const win = returns.filter((r) => r > 0).reduce((a, b) => a + b, 0);
  const loss = -returns.filter((r) => r < 0).reduce((a, b) => a + b, 0);
  return loss > 0 ? win / loss : win > 0 ? Infinity : null;
}

export function returnRatio(curve: readonly CurvePoint[], spread: (r: number[], mean: number) => number): number | null {
  const n = curve.length - 1;
  const span = n > 0 ? curve[n].t - curve[0].t : 0;
  if (n < 2 || span <= 0 || curve.some((p) => p.equity <= 0)) return null;
  const r = curve.slice(1).map((p, i) => p.equity / curve[i].equity - 1);
  const mean = r.reduce((a, b) => a + b, 0) / n;
  const dev = spread(r, mean);
  return dev > 1e-12 ? (mean / dev) * Math.sqrt((n / span) * YEAR_SECONDS) : null;
}

export const sharpe = (curve: readonly CurvePoint[]) => returnRatio(curve, (r, mean) => Math.sqrt(r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1)));

export function accountOf(rules: Rules) {
  const costs = rules.costs ?? DEFAULT_COSTS;
  const sizing = rules.sizing ?? DEFAULT_SIZING;
  const capital = rules.capital ?? DEFAULT_STARTING_CASH;
  const fut = rules.contract;
  const counted = sizing.mode === "contracts" || sizing.mode === "risk";
  const m = fut && counted ? fut.point : 1;
  const stopTicks = fut ? (rules.stop_ticks ?? null) : null;
  const targetTicks = fut ? (rules.target_ticks ?? null) : null;
  const fee = (qty: number, price: number) => (fut && counted ? costs.commission * qty + (qty * price * m * costs.commission_bps) / 10_000 : commissionFor(costs, qty, price));
  const size = (price: number, cash: number): { qty: number; frac: number } | null => {
    if (counted) {
      const risk = fut && stopTicks != null ? stopTicks * fut.tick : rules.stop_pct != null ? (price * rules.stop_pct) / 100 : 0;
      const n = Math.floor(sizing.mode === "contracts" ? sizing.value : (cash * sizing.value) / 100 / (risk * m));
      return n > 0 && Number.isFinite(n) ? { qty: n, frac: (n * price * m) / cash } : null;
    }
    const frac = sizing.mode === "percent" ? sizing.value / 100 : sizing.mode === "cash" ? sizing.value / cash : (sizing.value * price) / cash;
    const qty = sizing.mode === "qty" ? sizing.value : sizing.mode === "cash" ? sizing.value / price : (frac * cash) / price;
    return !(qty > 0) || !Number.isFinite(qty) || !(frac > 0) || !Number.isFinite(frac) ? null : { qty, frac };
  };
  const stopAt = (price: number, dir: 1 | -1): number | null => (fut && stopTicks != null ? roundToTick(fut, price - dir * stopTicks * fut.tick) : rules.stop_pct != null ? price * (1 - (dir * rules.stop_pct) / 100) : null);
  const targetAt = (price: number, dir: 1 | -1): number | null => (fut && targetTicks != null ? roundToTick(fut, price + dir * targetTicks * fut.tick) : rules.target_pct != null ? price * (1 + (dir * rules.target_pct) / 100) : null);
  return { costs, capital, m, fee, size, stopAt, targetAt };
}

export function barStep(candles: readonly Candle[]): number {
  let step = Infinity;
  for (let i = 1; i < candles.length; i++) {
    const d = candles[i].t - candles[i - 1].t;
    if (d > 0 && d < step) step = d;
  }
  return Number.isFinite(step) ? step : 86_400;
}

function lowerBound(bars: readonly Candle[], t: number): number {
  let lo = 0;
  let hi = bars.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function subRange(lower: readonly Candle[], candles: readonly Candle[], i: number, step: number): [number, number] {
  const t = candles[i].t;
  return [lowerBound(lower, t), lowerBound(lower, i + 1 < candles.length ? candles[i + 1].t : t + step)];
}

export function subBars(lower: readonly Candle[], candles: readonly Candle[], i: number, step: number): readonly Candle[] {
  const [lo, hi] = subRange(lower, candles, i, step);
  return lower.slice(lo, hi);
}

export function intrabarCover(candles: readonly Candle[], lower: readonly Candle[], step: number = barStep(candles)): IntrabarCover {
  let covered = 0;
  for (let i = 0; i < candles.length; i++) {
    const [lo, hi] = subRange(lower, candles, i, step);
    if (hi > lo) covered++;
  }
  return { covered, total: candles.length };
}

export function backtest(candles: readonly Candle[], rules: Rules, clock: SessionClock = DEFAULT_CLOCK, intrabar?: readonly Candle[]): Report {
  const lower = intrabar ?? null;
  const step = lower ? barStep(candles) : 0;
  const signals = (text: string | undefined) => (text?.trim() ? evaluate(parse(text), candles, clock) : candles.map(() => false));
  const both = rules.side === "both";
  const short = rules.side === "short";
  const entry = signals(rules.entry);
  const exit = signals(rules.exit);
  const none = candles.map(() => false);
  const enter = { 1: short ? none : entry, [-1]: short ? entry : both ? signals(rules.short_entry) : none } as Record<number, boolean[]>;
  const leave = { 1: short ? none : exit, [-1]: short ? exit : both ? signals(rules.short_exit) : none } as Record<number, boolean[]>;
  const level = rules.entry_stop?.trim() ? values(parse(rules.entry_stop, "num"), candles, clock) : null;
  const leveled = short ? -1 : 1;
  const { costs, capital, m, fee, size, stopAt, targetAt } = accountOf(rules);
  const trades: Trade[] = [];
  let pos = null as { dir: 1 | -1; t: number; price: number; qty: number; frac: number; comm: number } | null;
  let pending = null as { close: boolean; open: 1 | -1 | 0 } | null;
  let equity = 1;
  let peak = 1;
  const curve: CurvePoint[] = [];
  const side = (dir: number, opening: boolean) => ((dir > 0) === opening ? "buy" : "sell");

  const open = (t: number, raw: number, dir: 1 | -1) => {
    const price = slipped(side(dir, true), raw, costs.slippage_bps);
    const cash = equity * capital;
    const sized = size(price, cash);
    if (sized) pos = { dir, t, price, ...sized, comm: fee(sized.qty, price) };
  };
  const close = (t: number, price: number, reason: ExitReason) => {
    const p = pos!;
    const comm = p.comm + fee(p.qty, price);
    const base = p.dir > 0 ? price / p.price - 1 : 1 - price / p.price;
    const r = p.frac * base - comm / capital / equity;
    const pnl = r * equity * capital;
    equity *= 1 + r;
    trades.push({ entry_time: p.t, entry_price: p.price, exit_time: t, exit_price: price, return_pct: (base - comm / (p.qty * p.price * m)) * 100, reason, qty: p.qty, pnl, ...(both ? { side: p.dir > 0 ? ("long" as const) : ("short" as const) } : {}) });
    pos = null;
  };

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const sub = lower && (pending || pos) ? subBars(lower, candles, i, step) : [];
    let from = 0;
    let filled: number | null = null;
    if (pending) {
      if (pending.close && pos) close(c.t, slipped(side(pos.dir, false), c.o, costs.slippage_bps), "signal");
      const dir = pending.open;
      if (dir && !pos) {
        if (!level || dir !== leveled) open(c.t, c.o, dir);
        else if (sub.length) {
          const lv = level[i - 1];
          const j = sub.findIndex((b) => (dir < 0 ? b.l <= lv : b.h >= lv));
          if (j >= 0) {
            open(c.t, (filled = dir < 0 ? Math.min(sub[j].o, lv) : Math.max(sub[j].o, lv)), dir);
            from = j;
          }
        } else if (dir < 0 ? c.l <= level[i - 1] : c.h >= level[i - 1]) open(c.t, (filled = dir < 0 ? Math.min(c.o, level[i - 1]) : Math.max(c.o, level[i - 1])), dir);
      }
      pending = null;
    }
    if (pos) {
      const { dir, price } = pos;
      const stop = stopAt(price, dir);
      const target = targetAt(price, dir);
      const hit = (k: Candle, n = 0): boolean => {
        const first = n === 0 && filled != null ? filled : k.o;
        if (stop != null && (dir < 0 ? k.h >= stop : k.l <= stop)) close(c.t, slipped(side(dir, false), dir < 0 ? Math.max(first, stop) : Math.min(first, stop), costs.slippage_bps), "stop");
        else if (target != null && (dir < 0 ? k.l <= target : k.h >= target)) close(c.t, dir < 0 ? Math.min(first, target) : Math.max(first, target), "target");
        else return false;
        return true;
      };
      if (sub.length) sub.slice(from).some(hit);
      else hit(c);
    }
    if (i < candles.length - 1) {
      if (pos && enter[-pos.dir][i]) pending = { close: true, open: pos.dir > 0 ? -1 : 1 };
      else if (pos) pending = leave[pos.dir][i] ? { close: true, open: 0 } : null;
      else pending = enter[1][i] ? { close: false, open: 1 } : enter[-1][i] ? { close: false, open: -1 } : null;
    }
    const g = pos ? (pos.dir > 0 ? c.c / pos.price : 2 - c.c / pos.price) : 1;
    const marked = pos ? equity * (pos.frac === 1 ? g : 1 + pos.frac * (g - 1)) - pos.comm / capital : equity;
    peak = Math.max(peak, marked);
    curve.push({ t: c.t, equity: marked, drawdown: 1 - marked / peak });
  }

  const last = candles[candles.length - 1];
  if (pos) close(last.t, slipped(side(pos.dir, false), last.c, costs.slippage_bps), "end");
  const report = summarize(short ? "short" : "long", trades, curve, candles, equity);
  if (lower) report.intrabar = intrabarCover(candles, lower, step);
  return report;
}

export function summarize(side: Side, trades: Trade[], curve: CurvePoint[], candles: readonly Candle[], equity: number): Report {
  const returns = trades.map((t) => t.return_pct);
  return {
    side,
    trades,
    count: trades.length,
    win_rate: trades.length ? (returns.filter((r) => r > 0).length / trades.length) * 100 : null,
    total_return: (equity - 1) * 100,
    max_drawdown: curve.reduce((m, p) => Math.max(m, p.drawdown), 0) * 100,
    buy_hold: candles.length ? (candles[candles.length - 1].c / candles[0].c - 1) * 100 : 0,
    avg_trade: trades.length ? returns.reduce((a, b) => a + b, 0) / trades.length : null,
    profit_factor: profitFactor(returns),
    sharpe: sharpe(curve),
    curve,
  };
}

export function markers(report: Report | null): { t: number; side: "buy" | "sell"; price: number }[] {
  return (report?.trades ?? []).flatMap((t) => {
    const [open, shut] = (t.side ?? report!.side) === "short" ? (["sell", "buy"] as const) : (["buy", "sell"] as const);
    return [
      { t: t.entry_time, side: open, price: t.entry_price },
      { t: t.exit_time, side: shut, price: t.exit_price },
    ];
  });
}

export const MAX_RUNS = 400;

export const slowRun = (bars: number, pine: boolean): boolean => bars >= (pine ? 4_000 : 20_000);

export interface Param {
  id: string;
  label: string;
  value: number;
}

export interface Range {
  from: number;
  to: number;
  step: number;
}

export interface SweepRow {
  values: number[];
  total_return: number;
  profit_factor: number | null;
  sharpe: number | null;
  max_drawdown: number;
  win_rate: number | null;
  count: number;
}

const FIELDS = ["entry", "entry_stop", "exit"] as const;
const FIELD_LABEL = { entry: "Entry", entry_stop: "Entry stop", exit: "Exit" };
const NUMBER = /\d+(?:\.\d+)?/g;

export function parameters(rules: Rules): Param[] {
  const out: Param[] = [];
  for (const f of FIELDS) {
    const text = rules[f] ?? "";
    [...text.matchAll(NUMBER)].forEach((m, i) => {
      const at = m.index!;
      const call = /([a-z_]+)\(([^()]*,\s*)?$/i.exec(text.slice(0, at));
      const fn = call ? `${call[1]}(${call[2] ? "…, " : ""}${m[0]})` : m[0];
      out.push({ id: `${f}:${i}`, label: `${FIELD_LABEL[f]}: ${fn}`, value: Number(m[0]) });
    });
  }
  if (rules.stop_pct != null) out.push({ id: "stop_pct", label: "Stop-loss %", value: rules.stop_pct });
  if (rules.target_pct != null) out.push({ id: "target_pct", label: "Take-profit %", value: rules.target_pct });
  if (rules.contract && rules.stop_ticks != null) out.push({ id: "stop_ticks", label: "Stop-loss ticks", value: rules.stop_ticks });
  if (rules.contract && rules.target_ticks != null) out.push({ id: "target_ticks", label: "Take-profit ticks", value: rules.target_ticks });
  return out;
}

export function withParam(rules: Rules, id: string, value: number): Rules {
  if (id === "stop_pct" || id === "target_pct" || id === "stop_ticks" || id === "target_ticks") return { ...rules, [id]: value };
  const [field, index] = id.split(":") as [(typeof FIELDS)[number], string];
  let k = 0;
  return { ...rules, [field]: (rules[field] ?? "").replace(NUMBER, (m) => (k++ === Number(index) ? String(value) : m)) };
}

export function steps({ from, to, step }: Range): number[] {
  if (![from, to, step].every(Number.isFinite) || step <= 0 || to < from) return [];
  const n = Math.floor((to - from) / step + 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => Number((from + i * step).toFixed(10)));
}

export function grid(ranges: readonly Range[], max = MAX_RUNS): { points: number[][]; total: number; capped: boolean } {
  const axes = ranges.map(steps);
  const total = axes.length && axes.every((a) => a.length) ? axes.reduce((n, a) => n * a.length, 1) : 0;
  if (total > max) return { points: [], total, capped: true };
  const points = total ? axes.reduce<number[][]>((acc, a) => acc.flatMap((p) => a.map((v) => [...p, v])), [[]]) : [];
  return { points, total, capped: false };
}

export function sweepRow(candles: readonly Candle[], rules: Rules, ids: readonly string[], values: number[], clock: SessionClock = DEFAULT_CLOCK, intrabar?: readonly Candle[]): SweepRow {
  return toRow(backtest(candles, ids.reduce((acc, id, i) => withParam(acc, id, values[i]), rules), clock, intrabar), values);
}

export function toRow(r: Report, values: number[]): SweepRow {
  return { values, total_return: r.total_return, profit_factor: r.profit_factor, sharpe: r.sharpe, max_drawdown: r.max_drawdown, win_rate: r.win_rate, count: r.count };
}

const EARLIEST = -2_208_988_800;

export function dateWindow(from: string, to: string, gmtoffset: number): { start: number; end: number } {
  const day = (s: string) => Date.parse(`${s}T00:00:00Z`) / 1000 - gmtoffset;
  const start = from ? day(from) : EARLIEST;
  const end = to ? day(to) + 86_400 : 4_102_444_800;
  return { start: Number.isFinite(start) ? start : EARLIEST, end: Number.isFinite(end) ? end : 4_102_444_800 };
}

export function partialHistory(bars: readonly Candle[], start: number, end: number, failed: string | null): string | null {
  const slack = 4 * 86_400;
  if (!failed || (bars.length > 0 && bars[0].t <= start + slack && bars[bars.length - 1].t >= end - slack)) return null;
  return `Only part of this period could be loaded: ${failed}`;
}

export function mergeBars(fetched: readonly Candle[], chart: readonly Candle[], start: number, end: number): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const c of fetched) if (c.t >= start && c.t < end) byTime.set(c.t, c);
  for (const c of chart) if (c.t >= start && c.t < end) byTime.set(c.t, c);
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

export function thin<T>(points: readonly T[], max: number): { points: T[]; stride: number } {
  const stride = Math.max(1, Math.ceil((points.length - 1) / Math.max(1, max - 1)));
  if (stride === 1) return { points: points.slice(), stride };
  const out = points.filter((_, i) => i % stride === 0);
  if ((points.length - 1) % stride) out.push(points[points.length - 1]);
  return { points: out, stride };
}

export interface MonthRow {
  year: number;
  months: (number | null)[];
  total: number;
}

export function monthlyReturns(curve: readonly CurvePoint[], clock: Clock = { gmtoffset: 0 }): MonthRow[] {
  const rows = new Map<number, MonthRow>();
  const put = (key: number, r: number) => {
    const year = Math.floor(key / 12);
    const row = rows.get(year) ?? { year, months: Array<number | null>(12).fill(null), total: 0 };
    row.months[key % 12] = r * 100;
    row.total = ((1 + row.total / 100) * (1 + r) - 1) * 100;
    rows.set(year, row);
  };
  let key: number | null = null;
  let base = 1;
  let last = 1;
  for (const p of curve) {
    const d = new Date((p.t + exchangeOffset(p.t, clock)) * 1000);
    const k = d.getUTCFullYear() * 12 + d.getUTCMonth();
    if (key != null && k !== key) {
      put(key, last / base - 1);
      base = last;
    }
    key = k;
    last = p.equity;
  }
  if (key != null) put(key, last / base - 1);
  return [...rows.values()].sort((a, b) => a.year - b.year);
}

export function monthScale(rows: readonly MonthRow[]): number {
  const mags = rows.flatMap((r) => r.months.flatMap((v) => (v != null && v !== 0 && Number.isFinite(v) ? [Math.abs(v)] : []))).sort((a, b) => a - b);
  return mags.length ? mags[Math.min(mags.length - 1, Math.floor(mags.length * 0.9))] : 0;
}

export function monthShade(v: number | null, scale: number): string {
  if (v == null || v === 0 || !Number.isFinite(v) || !(scale > 0)) return "";
  return `background: color-mix(in srgb, var(${v > 0 ? "--up" : "--down"}) ${Math.round(Math.min(1, Math.abs(v) / scale) * 55)}%, transparent)`;
}

export function tradesCsv(runs: readonly { symbol: string; report: Report }[]): string {
  const iso = (t: number) => new Date(t * 1000).toISOString();
  const rows = runs.flatMap(({ symbol, report }) =>
    report.trades.map((t) => [symbol, t.side ?? report.side, iso(t.entry_time), t.entry_price, iso(t.exit_time), t.exit_price, t.qty ?? "", t.pnl ?? "", t.return_pct, t.reason].join(",")),
  );
  return ["symbol,side,entry_time,entry_price,exit_time,exit_price,qty,pnl,return_pct,reason", ...rows].join("\n");
}

export const MAX_SYMBOLS = 50;

export function parseSymbols(text: string): string[] {
  return [...new Set(text.toUpperCase().split(/[\s,;]+/).filter((s) => /^[A-Z0-9.\-^=_]{1,32}$/.test(s)))].slice(0, MAX_SYMBOLS);
}

export type SymbolRow = Omit<SweepRow, "values"> & { symbol: string; error: string | null };

export function symbolRows(runs: readonly { symbol: string; report: Report | null; error?: string | null }[]): { rows: SymbolRow[]; total: SymbolRow } {
  const rows = runs.map(({ symbol, report, error }): SymbolRow => {
    if (!report) return { symbol, error: error ?? "No candles", total_return: 0, profit_factor: null, sharpe: null, max_drawdown: 0, win_rate: null, count: 0 };
    const { values: _, ...row } = toRow(report, []);
    return { symbol, error: null, ...row };
  });
  const done = runs.flatMap((r) => (r.report ? [r.report] : []));
  const returns = done.flatMap((r) => r.trades.map((t) => t.return_pct));
  const total: SymbolRow = {
    symbol: "Total",
    error: null,
    total_return: done.length ? done.reduce((s, r) => s + r.total_return, 0) / done.length : 0,
    profit_factor: profitFactor(returns),
    sharpe: null,
    max_drawdown: done.reduce((m, r) => Math.max(m, r.max_drawdown), 0),
    win_rate: returns.length ? (returns.filter((r) => r > 0).length / returns.length) * 100 : null,
    count: returns.length,
  };
  return { rows, total };
}
