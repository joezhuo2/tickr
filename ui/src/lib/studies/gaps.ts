import { exchangeOffset, type Clock } from "../session";
import type { Candle } from "../types";

export const GAP_THRESHOLD = 1;

export interface GapSide { count: number; filled: number; extent: number; fillMins: number | null; timed: number }
export interface GapStats { threshold: number; days: number; from: number; up: GapSide; down: GapSide; intraday: boolean }

const dayKey = (t: number, clock: Clock) => Math.floor((t + exchangeOffset(t, clock)) / 86_400);

export function gapStats(daily: readonly Candle[], intraday: readonly Candle[], barSecs: number, clock: Clock, threshold = GAP_THRESHOLD): GapStats | null {
  if (daily.length < 2) return null;
  const byDay = new Map<number, Candle[]>();
  for (const c of intraday) {
    const k = dayKey(c.t, clock);
    const list = byDay.get(k);
    if (list) list.push(c);
    else byDay.set(k, [c]);
  }
  const tally = () => ({ count: 0, filled: 0, extent: 0, mins: 0, timed: 0 });
  const up = tally();
  const down = tally();
  for (let i = 1; i < daily.length; i++) {
    const prev = daily[i - 1].c;
    const bar = daily[i];
    if (!(prev > 0)) continue;
    const gap = (bar.o / prev - 1) * 100;
    if (!(Math.abs(gap) >= threshold)) continue;
    const isUp = gap > 0;
    const s = isUp ? up : down;
    s.count++;
    s.extent += Math.min(1, Math.max(0, (isUp ? bar.o - bar.l : bar.h - bar.o) / Math.abs(bar.o - prev)));
    if (!(isUp ? bar.l <= prev : bar.h >= prev)) continue;
    s.filled++;
    const bars = byDay.get(dayKey(bar.t, clock));
    const hit = bars?.find((c) => (isUp ? c.l <= prev : c.h >= prev));
    if (bars && hit) {
      s.mins += (hit.t - bars[0].t + barSecs) / 60;
      s.timed++;
    }
  }
  const side = (s: ReturnType<typeof tally>): GapSide => ({
    count: s.count,
    filled: s.filled,
    extent: s.count ? (s.extent / s.count) * 100 : 0,
    fillMins: s.timed ? s.mins / s.timed : null,
    timed: s.timed,
  });
  return { threshold, days: daily.length - 1, from: daily[0].t, up: side(up), down: side(down), intraday: byDay.size > 0 };
}
