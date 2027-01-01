import { aggregate, type Frame } from "../chart/aggregate";
import { pivots } from "./chartPatterns";
import { num } from "../format";
import { exchangeOffset, type Clock, type Session } from "../session";
import type { Candle } from "../types";

const DAY = 86_400;
const HOUR = 3600;
const RECENT = 1500;

export type LevelState = "untouched" | "swept" | "broken";
export interface LiquidityLevel { label: string; price: number; high: boolean; from: number; state: LevelState; at: number | null }
export interface HtfGap { tf: "1h" | "1D"; bullish: boolean; lo: number; hi: number; t: number }
export interface HtfHistory { hourly: readonly Candle[]; daily: readonly Candle[]; at: number }
export interface HtfBars { hourly: Candle[]; daily: Candle[] }
export interface Reason { text: string; vote: number }
export interface LiquidityDraw { direction: "up" | "down" | "mixed"; reasons: Reason[]; above: LiquidityLevel[]; below: LiquidityLevel[]; target: LiquidityLevel | null }

const dayOf = (t: number, clock: Clock) => Math.floor((t + exchangeOffset(t, clock)) / DAY);
const weekOf = (day: number) => Math.floor((day - 4) / 7);
const range = (cs: readonly Candle[]) => (cs.length ? cs.reduce((s, c) => s + c.h - c.l, 0) / cs.length : 0);

export function closedBars(bars: readonly Candle[], sessions: readonly Session[], seconds: number, history: HtfHistory, frame: Frame): HtfBars {
  const last = bars[bars.length - 1];
  if (!last) return { hourly: [], daily: [] };
  const today = dayOf(last.t, frame.clock);
  const closed = (c: Candle) => c.t + HOUR <= last.t;
  const hourly = history.hourly.filter((c) => closed(c) && c.t + HOUR <= history.at);
  const end = hourly[hourly.length - 1];
  if (end && seconds <= HOUR) {
    const fresh = bars.filter((c, i) => c.t >= end.t + HOUR && sessions[i] === "regular");
    hourly.push(...aggregate(fresh, "60m", { ...frame, extended: false }).filter(closed));
  }
  return { hourly, daily: history.daily.filter((c) => dayOf(c.t, frame.clock) < today) };
}

function track(scan: readonly Candle[], price: number, high: boolean): Pick<LiquidityLevel, "state" | "at"> {
  const hit = scan.find((c) => (high ? c.h > price : c.l < price));
  if (!hit) return { state: "untouched", at: null };
  return { state: scan.some((c) => (high ? c.c > price : c.c < price)) ? "broken" : "swept", at: hit.t };
}

function pair(label: string, source: readonly Candle[], scan: readonly Candle[], from: number): LiquidityLevel[] {
  if (!source.length) return [];
  return [true, false].map((high) => {
    const price = high ? Math.max(...source.map((c) => c.h)) : Math.min(...source.map((c) => c.l));
    return { label: `${label}${high ? "H" : "L"}`, price, high, from, ...track(scan, price, high) };
  });
}

function swingPools(bars: readonly Candle[], tol: number): LiquidityLevel[] {
  const out: LiquidityLevel[] = [];
  const small = pivots(bars, 3);
  for (const high of [true, false]) {
    const side = small.filter((p) => p.high === high);
    side.slice(1).forEach((p, k) => {
      const q = side[k];
      if (Math.abs(p.price - q.price) > tol) return;
      const price = high ? Math.max(p.price, q.price) : Math.min(p.price, q.price);
      if (track(bars.slice(q.i + 1, p.i), price, high).at != null) return;
      out.push({ label: high ? "Equal highs" : "Equal lows", price, high, from: q.t, ...track(bars.slice(p.i + 1), price, high) });
    });
  }
  for (const p of pivots(bars, 6)) out.push({ label: p.high ? "Swing high" : "Swing low", price: p.price, high: p.high, from: p.t, ...track(bars.slice(p.i + 1), p.price, p.high) });
  return out;
}

export function liquidityLevels(bars: readonly Candle[], sessions: readonly Session[], htf: HtfBars, clock: Clock): LiquidityLevel[] {
  const last = bars[bars.length - 1];
  if (!last) return [];
  const today = dayOf(last.t, clock);
  const week = weekOf(today);
  const todayFrom = bars.findIndex((c) => dayOf(c.t, clock) === today);
  const now = bars.slice(todayFrom);
  const kinds = sessions.slice(todayFrom);
  const weekly = htf.daily.filter((c) => weekOf(dayOf(c.t, clock)) < week);
  const priorWeek = weekly.length ? weekOf(dayOf(weekly[weekly.length - 1].t, clock)) : 0;
  const thisWeek = [...htf.hourly.filter((c) => c.t + HOUR <= bars[0].t), ...bars].filter((c) => weekOf(dayOf(c.t, clock)) === week);
  const open = kinds.indexOf("regular");
  const pre = open > 0 ? now.slice(0, open).filter((_, i) => kinds[i] === "pre") : [];
  const recent = bars.slice(-RECENT);
  const tol = range(recent.slice(-50)) * 0.2;
  const all = [
    ...pair("PW", weekly.filter((c) => weekOf(dayOf(c.t, clock)) === priorWeek), thisWeek, thisWeek[0].t),
    ...pair("PD", htf.daily.slice(-1), now, now[0].t),
    ...(pre.length ? pair("PM", pre, now.slice(open), pre[0].t) : []),
    ...swingPools(recent, tol),
  ];
  const out: LiquidityLevel[] = [];
  for (const l of all) if (!out.some((o) => o.high === l.high && o.state === l.state && Math.abs(o.price - l.price) <= tol)) out.push(l);
  return out;
}

const isPool = (l: LiquidityLevel) => /^(Equal|Swing)/.test(l.label);

export function untouched(levels: readonly LiquidityLevel[], price: number, high: boolean): LiquidityLevel[] {
  return levels.filter((l) => l.state === "untouched" && l.high === high && (high ? l.price >= price : l.price <= price)).sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price));
}

export function shownLevels(levels: readonly LiquidityLevel[], price: number): LiquidityLevel[] {
  return [...levels.filter((l) => !isPool(l)), ...[true, false].flatMap((high) => untouched(levels.filter(isPool), price, high).slice(0, 2))];
}

export function openGaps(source: readonly Candle[], tf: HtfGap["tf"], after: readonly Candle[], price: number, each = 2): HtfGap[] {
  const cs = source.slice(-300);
  const min = range(cs) / 2;
  const found: HtfGap[] = [];
  for (let i = 2; i < cs.length; i++) {
    const bullish = cs[i].l > cs[i - 2].h;
    const [lo, hi] = bullish ? [cs[i - 2].h, cs[i].l] : [cs[i].h, cs[i - 2].l];
    if (hi <= lo || hi - lo < min) continue;
    const fills = (c: Candle) => (bullish ? c.l <= lo : c.h >= hi);
    if (cs.slice(i + 1).some(fills) || after.some(fills)) continue;
    found.push({ tf, bullish, lo, hi, t: cs[i].t });
  }
  const away = (z: HtfGap) => Math.max(z.lo - price, price - z.hi, 0);
  const near = (above: boolean) => found.filter((z) => (z.lo + z.hi) / 2 > price === above).sort((a, b) => away(a) - away(b)).slice(0, each);
  return [...near(true), ...near(false)];
}

export function htfGaps(bars: readonly Candle[], htf: HtfBars, seconds: number, clock: Clock, on: { hour: boolean; day: boolean }): HtfGap[] {
  const last = bars[bars.length - 1];
  if (!last) return [];
  const end = htf.hourly[htf.hourly.length - 1]?.t ?? 0;
  const today = dayOf(last.t, clock);
  return [
    ...(on.hour && seconds < HOUR ? openGaps(htf.hourly, "1h", bars.filter((c) => c.t >= end + HOUR), last.c) : []),
    ...(on.day ? openGaps(htf.daily, "1D", bars.filter((c) => dayOf(c.t, clock) === today), last.c) : []),
  ];
}

export function structureTrend(source: readonly Candle[], span = 3): -1 | 0 | 1 {
  const cs = source.slice(-300);
  const ps = pivots(cs, span);
  let trend: -1 | 0 | 1 = 0;
  let next = 0;
  let high = Infinity;
  let low = -Infinity;
  cs.forEach((c, i) => {
    for (; next < ps.length && ps[next].i + span <= i; next++) {
      if (ps[next].high) high = ps[next].price;
      else low = ps[next].price;
    }
    if (c.c > high) [trend, high] = [1, Infinity];
    else if (c.c < low) [trend, low] = [-1, -Infinity];
  });
  return trend;
}

function dailyAtr(cs: readonly Candle[]): number | null {
  if (cs.length < 15) return null;
  const from = cs.length - 14;
  return cs.slice(from).reduce((s, c, k) => s + Math.max(c.h, cs[from + k - 1].c) - Math.min(c.l, cs[from + k - 1].c), 0) / 14;
}

function nearer(up: number | null, down: number | null): -1 | 0 | 1 {
  if (up == null) return down == null ? 0 : -1;
  if (down == null) return 1;
  return up < down * 0.67 ? 1 : down < up * 0.67 ? -1 : 0;
}

const WORD = { "1": "up", "0": "unclear", "-1": "down" } as const;

export function liquidityDraw(bars: readonly Candle[], levels: readonly LiquidityLevel[], gaps: readonly HtfGap[], htf: HtfBars, clock: Clock): LiquidityDraw | null {
  const last = bars[bars.length - 1];
  if (!last) return null;
  const price = last.c;
  const reasons: Reason[] = [];
  const [hour, day] = [structureTrend(htf.hourly), structureTrend(htf.daily)];
  reasons.push({ text: `Structure: 1h ${WORD[`${hour}`]}, daily ${WORD[`${day}`]}`, vote: (hour + day) / 2 });
  const today = dayOf(last.t, clock);
  const sweep = levels.filter((l) => l.state === "swept" && l.at != null && dayOf(l.at, clock) === today).sort((a, b) => b.at! - a.at!)[0];
  reasons.push(sweep ? { text: `Last sweep today: ${sweep.label} ${num(sweep.price)}, closed back ${sweep.high ? "below" : "above"}`, vote: sweep.high ? -1 : 1 } : { text: "No sweep today", vote: 0 });
  const above = untouched(levels, price, true);
  const below = untouched(levels, price, false);
  const atr = dailyAtr(htf.daily);
  const far = (l: LiquidityLevel | undefined) => (l ? Math.abs(l.price - price) : null);
  const [up, down] = [far(above[0]), far(below[0])];
  const show = (d: number | null) => (d == null ? "none" : atr ? `${(d / atr).toFixed(2)} ATR` : `${((d / price) * 100).toFixed(2)}%`);
  reasons.push({ text: `Nearest untouched: ${show(up)} above, ${show(down)} below`, vote: nearer(up, down) });
  const inside = gaps.find((z) => price >= z.lo && price <= z.hi);
  const gapAway = (d: number[]) => (d.length ? Math.min(...d) : null);
  const [gapUp, gapDown] = [gapAway(gaps.filter((z) => z.lo > price).map((z) => z.lo - price)), gapAway(gaps.filter((z) => z.hi < price).map((z) => price - z.hi))];
  reasons.push(
    inside
      ? { text: `Price is inside an open ${inside.tf} gap`, vote: 0 }
      : { text: gaps.length ? `Open 1h and daily gaps: ${show(gapUp)} above, ${show(gapDown)} below` : "No open 1h or daily gap", vote: nearer(gapUp, gapDown) },
  );
  const total = reasons.reduce((s, r) => s + r.vote, 0);
  const direction = total >= 1.5 ? "up" : total <= -1.5 ? "down" : "mixed";
  const target = direction === "up" ? above[0] : direction === "down" ? below[0] : null;
  return { direction, reasons, above: above.slice(0, 2), below: below.slice(0, 2), target: target ?? null };
}
