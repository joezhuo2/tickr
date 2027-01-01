import { timeToIndex } from "../drawing/drawing";
import { runIndicator, type PineContext, type PineIndicator, type PineInputs } from "../pine/pine";
import { futureTimes, type Clock } from "../session";
import { check, evaluate, parse, type SessionClock } from "../options/strategy";
import { MAX_FUTURE } from "../chart/viewport";
import type { Candle, DrawingPoint } from "../types";

export interface LineSpec {
  a: DrawingPoint;
  b: DrawingPoint;
  direction: "above" | "below";
}

export interface ZoneSpec {
  kind: "box" | "channel";
  points: DrawingPoint[];
  on: "enter" | "exit";
}

export interface ChartAlert {
  id: number;
  symbol: string;
  interval: string;
  label: string;
  expr: string | null;
  line: LineSpec | null;
  enabled: boolean;
  fired_at: number | null;
  snooze_until?: number | null;
  expires_at?: number | null;
  pine?: PineCondition | null;
  drawing?: number | null;
  zone?: ZoneSpec | null;
}

export interface PineCondition { script: number; cond: string }
export const ALERT_CALLS = "alert()";
type PineSource = (id: number) => { source: string; inputs: PineInputs } | null;
type PineCtx = (src: string, inputs: PineInputs, base: PineContext, candles: readonly Candle[]) => PineContext;
let pineSource: PineSource = () => null;
let pineCtx: PineCtx = (_src, _inputs, base) => base;

export function setPineSource(f: PineSource) {
  pineSource = f;
}

export function setPineContext(f: PineCtx) {
  pineCtx = f;
}

export function pineFires(out: Pick<PineIndicator, "alerts" | "calls">, cond: string): boolean {
  if (cond === ALERT_CALLS) return out.calls.length > 0;
  const a = out.alerts.find((x) => x.title === cond);
  return !!a && a.last && !a.prev;
}

function pineHolds(p: PineCondition, candles: readonly Candle[], interval: string): boolean {
  const s = pineSource(p.script);
  if (!s || candles.length < 2) return false;
  try {
    const ctx = pineCtx(s.source, s.inputs, { interval }, candles);
    const out = runIndicator(candles, s.source, s.inputs, ctx);
    const hit = out.alerts.find((x) => x.title === p.cond);
    if (hit?.last && s.source.includes("request.security")) hit.prev = runIndicator(candles.slice(0, -1), s.source, s.inputs, ctx).alerts.find((x) => x.title === p.cond)?.last ?? false;
    return pineFires(out, p.cond);
  } catch { return false; }
}

export const MAX_CHART_ALERTS = 50;

export const PRESETS: { label: string; expr: string }[] = [
  { label: "RSI crosses above 70", expr: "crosses_above(rsi(14), 70)" },
  { label: "RSI crosses below 30", expr: "crosses_below(rsi(14), 30)" },
  { label: "SMA 20 crosses above SMA 50", expr: "crosses_above(sma(20), sma(50))" },
  { label: "SMA 20 crosses below SMA 50", expr: "crosses_below(sma(20), sma(50))" },
  { label: "Close crosses above SMA 50", expr: "crosses_above(close, sma(50))" },
  { label: "Close crosses below EMA 21", expr: "crosses_below(close, ema(21))" },
];

export function lineValue(line: Pick<LineSpec, "a" | "b">, times: number[], i: number): number | null {
  if (line.a.price === line.b.price) return line.a.price;
  const ia = timeToIndex(times, line.a.t);
  const ib = timeToIndex(times, line.b.t);
  if (ia === ib) return null;
  return line.a.price + ((line.b.price - line.a.price) * (i - ia)) / (ib - ia);
}

function timeline(candles: readonly Candle[], interval: string, clock: Clock): number[] {
  const past = candles.map((c) => c.t);
  return [...past, ...futureTimes(past, interval, clock, MAX_FUTURE)];
}

export function lineBroken(line: LineSpec, candles: readonly Candle[], interval = "", clock: Clock = { gmtoffset: 0 }): boolean {
  const n = candles.length;
  if (n < 2) return false;
  const times = timeline(candles, interval, clock);
  const prev = lineValue(line, times, n - 2);
  const now = lineValue(line, times, n - 1);
  if (prev == null || now == null) return false;
  const [before, after] = [candles[n - 2].c, candles[n - 1].c];
  return line.direction === "above" ? before <= prev && after > now : before >= prev && after < now;
}

export function zoneBounds(zone: Pick<ZoneSpec, "kind" | "points">, times: number[], i: number): [number, number] | null {
  const [a, b, c] = zone.points;
  if (!a || !b) return null;
  if (zone.kind === "box") return [Math.min(a.price, b.price), Math.max(a.price, b.price)];
  if (!c) return null;
  const base = lineValue({ a, b }, times, i);
  const atC = lineValue({ a, b }, times, timeToIndex(times, c.t));
  if (base == null || atC == null) return null;
  const other = base + c.price - atC;
  return [Math.min(base, other), Math.max(base, other)];
}

export function zoneCrossed(zone: ZoneSpec, candles: readonly Candle[], interval = "", clock: Clock = { gmtoffset: 0 }): boolean {
  const n = candles.length;
  if (n < 2) return false;
  const times = timeline(candles, interval, clock);
  const prev = zoneBounds(zone, times, n - 2);
  const now = zoneBounds(zone, times, n - 1);
  if (!prev || !now) return false;
  const inside = (p: number, [lo, hi]: [number, number]) => p >= lo && p <= hi;
  const [before, after] = [inside(candles[n - 2].c, prev), inside(candles[n - 1].c, now)];
  return zone.on === "enter" ? !before && after : before && !after;
}

export function holds(alert: Pick<ChartAlert, "expr" | "line" | "pine" | "zone">, candles: readonly Candle[], clock?: SessionClock, interval = ""): boolean {
  if (alert.pine) return pineHolds(alert.pine, candles, interval);
  if (alert.zone) return zoneCrossed(alert.zone, candles, interval, clock);
  if (alert.line) return lineBroken(alert.line, candles, interval, clock);
  if (!alert.expr || candles.length < 2 || check(alert.expr)) return false;
  const hits = evaluate(parse(alert.expr), candles, clock);
  return hits[hits.length - 1] === true;
}

export function live(a: Pick<ChartAlert, "snooze_until" | "expires_at">, now = Date.now() / 1000): boolean {
  return !(a.expires_at != null && a.expires_at <= now) && !(a.snooze_until != null && a.snooze_until > now);
}

export function combine(parts: readonly string[], op: "and" | "or"): string {
  return parts.length > 1 ? parts.map((p) => `(${p})`).join(` ${op} `) : (parts[0] ?? "");
}

export function due(alerts: readonly ChartAlert[], symbol: string, interval: string, candles: readonly Candle[], clock?: SessionClock): ChartAlert[] {
  const s = symbol.toUpperCase();
  return alerts.filter((a) => a.enabled && live(a) && a.symbol === s && a.interval === interval && holds(a, candles, clock, interval));
}

export function claim(stored: readonly ChartAlert[], ids: ReadonlySet<number>, now: number): { list: ChartAlert[]; claimed: ChartAlert[] } {
  const claimed = stored.filter((a) => a.enabled && ids.has(a.id));
  const won = new Set(claimed.map((a) => a.id));
  return { list: stored.map((a) => (won.has(a.id) ? { ...a, enabled: false, fired_at: now } : a)), claimed };
}

export function addError(alerts: readonly ChartAlert[], expr: string | null): string | null {
  if (alerts.length >= MAX_CHART_ALERTS) return `At most ${MAX_CHART_ALERTS} chart alerts are allowed`;
  if (expr == null) return null;
  if (!expr.trim()) return "Enter a condition";
  if (expr.length > 200) return "Conditions are limited to 200 characters";
  return check(expr);
}
