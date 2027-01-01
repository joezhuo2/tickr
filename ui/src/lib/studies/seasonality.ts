import { exchangeOffset, type Clock } from "../session";
import type { Candle } from "../types";

export interface BucketStat { key: number; avg: number; positive: number; count: number }

export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function bucketStats(size: number, samples: [number, number][]): BucketStat[] | null {
  const groups: number[][] = Array.from({ length: size }, () => []);
  for (const [k, r] of samples) if (Number.isFinite(r)) groups[k].push(r);
  const stats = groups
    .map((r, key) => ({ key, avg: r.reduce((s, x) => s + x, 0) / (r.length || 1), positive: (r.filter((x) => x > 0).length / (r.length || 1)) * 100, count: r.length }))
    .filter((s) => s.count);
  return stats.length ? stats : null;
}

const localDate = (t: number, clock: Clock) => new Date((t + exchangeOffset(t, clock)) * 1000);

export function weekdaySeasonality(daily: readonly Candle[], clock: Clock): BucketStat[] | null {
  const samples: [number, number][] = [];
  for (let i = 1; i < daily.length; i++) {
    const from = daily[i - 1].c;
    if (from > 0) samples.push([localDate(daily[i].t, clock).getUTCDay(), (daily[i].c / from - 1) * 100]);
  }
  return bucketStats(7, samples);
}

export function hourSeasonality(intraday: readonly Candle[], clock: Clock): BucketStat[] | null {
  const samples: [number, number][] = intraday.filter((c) => c.o > 0).map((c) => [localDate(c.t, clock).getUTCHours(), (c.c / c.o - 1) * 100]);
  return bucketStats(24, samples);
}

export interface MonthStat { month: number; avg: number; positive: number; years: number }

export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function seasonality(monthly: readonly Candle[], clock: Clock = { gmtoffset: 0 }, now = Date.now() / 1000): MonthStat[] | null {
  const key = (t: number) => { const d = localDate(t, clock); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
  const returns: number[][] = Array.from({ length: 12 }, () => []);
  monthly.forEach((c, i) => {
    const k = key(c.t);
    if (k === key(now)) return;
    const from = i ? monthly[i - 1].c : c.o;
    if (from > 0) returns[k % 12].push((c.c / from - 1) * 100);
  });
  const stats = returns.map((r, month) => ({
    month,
    avg: r.length ? r.reduce((s, x) => s + x, 0) / r.length : 0,
    positive: r.length ? (r.filter((x) => x > 0).length / r.length) * 100 : 0,
    years: r.length,
  }));
  return stats.some((s) => s.years) ? stats : null;
}

const RETRY_MS = 15_000;
export interface SeasonFailure { symbol: string; at: number }

export function seasonRetryDue(failed: SeasonFailure | null, symbol: string, now: number, wait = RETRY_MS): boolean {
  return !failed || failed.symbol !== symbol || now - failed.at >= wait;
}

export function drawSeasonality(ctx: CanvasRenderingContext2D, stats: readonly MonthStat[], rect: { left: number; width: number; top: number; h: number }, colors: { up: string; down: string; text: string; grid: string }) {
  const extent = Math.max(1e-9, ...stats.map((s) => Math.abs(s.avg)));
  const mid = rect.top + rect.h / 2;
  const slot = rect.width / 12;
  ctx.strokeStyle = colors.grid;
  ctx.beginPath();
  ctx.moveTo(rect.left, Math.round(mid) + 0.5);
  ctx.lineTo(rect.left + rect.width, Math.round(mid) + 0.5);
  ctx.stroke();
  ctx.textAlign = "center";
  stats.forEach((s, i) => {
    const cx = rect.left + slot * (i + 0.5);
    const dy = (s.avg / extent) * rect.h * 0.28;
    ctx.fillStyle = s.avg >= 0 ? colors.up : colors.down;
    ctx.fillRect(cx - slot * 0.3, Math.min(mid, mid - dy), slot * 0.6, Math.max(1, Math.abs(dy)));
    ctx.fillStyle = colors.text;
    ctx.textBaseline = "bottom";
    ctx.fillText(MONTH_NAMES[i], cx, rect.top + rect.h - 2);
    ctx.textBaseline = "top";
    if (s.years) ctx.fillText(`${s.avg >= 0 ? "+" : ""}${s.avg.toFixed(1)}% · ${Math.round(s.positive)}%`, cx, rect.top + 14);
  });
}
