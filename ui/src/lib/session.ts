import { localOffset } from "./freshness";
import { isEarlyClose, isMarketHoliday } from "./holidays";
import { intervalSpec, type ChartTimeZone, type Period } from "./types";

export type Session = "pre" | "regular" | "post" | "closed";

export interface Clock {
  timezone?: string | null;
  gmtoffset: number;
  futures?: boolean;
}

export interface TradingPeriods {
  pre: Period;
  regular: Period;
  post: Period;
}

export interface Schedule {
  preStart: number;
  regularStart: number;
  regularEnd: number;
  postEnd: number;
}

const DAY = 86_400;

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

const wallClocks = new Map<string, Intl.DateTimeFormat | null>();

function wallClock(zone: string): Intl.DateTimeFormat | null {
  let f = wallClocks.get(zone);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: zone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      });
    } catch {
      f = null;
    }
    wallClocks.set(zone, f);
  }
  return f;
}

function readOffset(f: Intl.DateTimeFormat, whole: number): number {
  const parts: Record<string, number> = {};
  for (const part of f.formatToParts(new Date(whole * 1000))) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute, parts.second) / 1000 - whole;
}

const WEEK = 604_800;
const QUARTER = 900;
const offsets = new Map<string, Map<number, number>>();

export function offsetAt(t: number, timezone: string | null | undefined, fallback: number): number {
  const f = timezone ? wallClock(timezone) : null;
  if (!f || !Number.isFinite(t)) return fallback;
  let known = offsets.get(timezone!);
  if (!known) offsets.set(timezone!, (known = new Map()));
  const at = (start: number) => {
    let o = known.get(start);
    if (o === undefined) known.set(start, (o = readOffset(f, start)));
    return o;
  };
  const week = Math.floor(t / WEEK) * WEEK;
  let offset = at(week);
  if (offset !== at(week + WEEK)) offset = at(Math.floor(t / QUARTER) * QUARTER);
  return Number.isFinite(offset) ? offset : fallback;
}

export function futuresBreak(symbol: string, t: number): boolean {
  const reopen = /=F$/i.test(symbol) ? 18 : /=X$/i.test(symbol) ? 17 : 0;
  if (!reopen) return false;
  const local = t + offsetAt(t, "America/New_York", -18_000);
  const day = Math.floor(local / 86_400);
  const hour = (local - day * 86_400) / 3600;
  const tradeDay = hour >= reopen ? day + 1 : day;
  const date = new Date(tradeDay * 86_400_000);
  const weekday = date.getUTCDay();
  if (weekday === 0 || weekday === 6 || (hour >= 17 && hour < reopen)) return true;
  const month = date.getUTCMonth() + 1;
  if (isMarketHoliday(tradeDay) && (month === 12 || month === 3 || month === 4 || (month === 1 && date.getUTCDate() < 4))) return true;
  return hour >= 13 && hour < reopen && (isMarketHoliday(day) || isEarlyClose(day));
}

export function shownSession(symbol: string, session: Session, now: number): Session {
  return session === "regular" && futuresBreak(symbol, now) ? "closed" : session;
}

export function exchangeOffset(t: number, clock: Clock): number {
  return offsetAt(t, clock.timezone, clock.gmtoffset);
}

export function sessionDay(t: number, clock: Clock): number {
  return Math.floor((t + (clock.futures ? offsetAt(t, "America/New_York", -18_000) + 6 * 3600 : exchangeOffset(t, clock))) / DAY);
}

export function isIntraday(interval: string): boolean {
  const unit = intervalSpec(interval)?.unit;
  return unit === "m" || unit === "h" || unit === "s" || unit === "t";
}

export type AxisZone = ChartTimeZone | (string & {});

export function isZone(zone: string): boolean {
  return zone.length > 0 && zone.length <= 64 && wallClock(zone) !== null;
}

export function displayOffset(t: number, zone: AxisZone, clock: Clock, interval: string, localZone?: string): number {
  if (zone === "exchange" || !isIntraday(interval)) return exchangeOffset(t, clock);
  if (zone === "local") return offsetAt(t, localZone, localOffset(t));
  return offsetAt(t, zone, exchangeOffset(t, clock));
}

export function fromDisplay(shown: number, zone: AxisZone, clock: Clock, interval: string): number {
  return shown - displayOffset(shown - displayOffset(shown, zone, clock, interval), zone, clock, interval);
}

export function sessionBreaks(times: readonly number[], clock: Clock, from = 0, to = times.length - 1): number[] {
  const out: number[] = [];
  for (let i = Math.max(1, from); i <= Math.min(to, times.length - 1); i++) {
    if (sessionDay(times[i], clock) !== sessionDay(times[i - 1], clock)) out.push(i);
  }
  return out;
}

const abbreviations = new Map<string, Intl.DateTimeFormat | null>();

function abbreviation(t: number, zone: string | undefined): string | null {
  const key = zone ?? "";
  let f = abbreviations.get(key);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat("en-US", { ...(zone ? { timeZone: zone } : {}), timeZoneName: "short" });
    } catch {
      f = null;
    }
    abbreviations.set(key, f);
  }
  if (!f || !Number.isFinite(t)) return null;
  return f.formatToParts(new Date(Math.floor(t) * 1000)).find((p) => p.type === "timeZoneName")?.value ?? null;
}

export function offsetLabel(offset: number): string {
  if (offset === 0) return "UTC";
  const minutes = Math.round(Math.abs(offset) / 60);
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `UTC${offset < 0 ? "-" : "+"}${hh}:${mm}`;
}

export function zoneLabel(t: number, zone: AxisZone, clock: Clock, interval: string, localZone?: string): string {
  const local = zone !== "exchange" && isIntraday(interval);
  const name = !local ? (clock.timezone ?? undefined) : zone === "local" ? localZone : zone;
  const short = local || name ? abbreviation(t, name) : null;
  return short ?? offsetLabel(displayOffset(t, zone, clock, interval, localZone));
}

export function scheduleFor(periods: TradingPeriods | null | undefined, clock: Clock): Schedule | null {
  if (!periods) return null;
  const { pre, regular, post } = periods;
  if (!(regular.end > regular.start) || regular.end - regular.start >= DAY - 1) return null;
  const at = (t: number) => mod(t + exchangeOffset(t, clock), DAY);
  const regularStart = at(regular.start);
  const regularEnd = at(regular.end);
  return {
    preStart: pre.end > pre.start ? at(pre.start) : regularStart,
    regularStart,
    regularEnd,
    postEnd: post.end > post.start ? at(post.end) : regularEnd,
  };
}

function within(s: number, from: number, to: number): boolean {
  return from <= to ? s >= from && s < to : s >= from || s < to;
}

export function classifySession(t: number, clock: Clock, schedule: Schedule | null): Session {
  if (!schedule) return "regular";
  const s = mod(t + exchangeOffset(t, clock), DAY);
  if (within(s, schedule.regularStart, schedule.regularEnd)) return "regular";
  if (within(s, schedule.preStart, schedule.regularStart)) return "pre";
  if (within(s, schedule.regularEnd, schedule.postEnd)) return "post";
  return "closed";
}

export function classifyBars(times: readonly number[], clock: Clock, periods: TradingPeriods | null | undefined, interval: string): Session[] {
  const schedule = isIntraday(interval) ? scheduleFor(periods, clock) : null;
  if (!schedule || !periods || clock.timezone !== "America/New_York") return times.map((t) => classifySession(t, clock, schedule));
  const early = (t: number) => isEarlyClose(Math.floor((t + exchangeOffset(t, clock)) / DAY));
  const shift = early(periods.regular.start) ? 3 * 3600 : 0;
  const whole = { ...schedule, regularEnd: schedule.regularEnd + shift, postEnd: Math.min(20 * 3600, schedule.postEnd + shift) };
  const short = { ...whole, regularEnd: whole.regularEnd - 3 * 3600, postEnd: whole.postEnd - 3 * 3600 };
  return times.map((t) => classifySession(t, clock, early(t) ? short : whole));
}

export function isExtendedSession(session: Session): boolean {
  return session !== "regular";
}

function yearOf(day: number): number {
  return new Date(day * DAY * 1000).getUTCFullYear();
}

export function futureTimes(times: readonly number[], interval: string, clock: Clock, count: number): number[] {
  const n = times.length;
  const spec = intervalSpec(interval);
  if (!n || !spec || !(count > 0) || spec.unit === "t") return [];
  const size = spec.count;
  const offsets = new Map<number, number>();
  const off = (t: number) => {
    const hour = Math.floor(t / 3600);
    let o = offsets.get(hour);
    if (o === undefined) offsets.set(hour, (o = exchangeOffset(hour * 3600, clock)));
    return o;
  };
  const last = times[n - 1];
  let open = DAY;
  let close = 0;
  const weekdays = new Set<number>();
  for (let i = n - 1; i >= 0 && times[i] > last - 14 * DAY; i--) {
    const w = times[i] + off(times[i]);
    const tod = mod(w, DAY);
    open = Math.min(open, tod);
    close = Math.max(close, tod);
    weekdays.add(mod(Math.floor(w / DAY) + 4, 7));
  }
  if (open === 0) close = DAY - 1;
  // shortcut: only the NYSE calendar is known; other exchanges skip weekends only
  const nyse = clock.timezone === "America/New_York" && !weekdays.has(0) && !weekdays.has(6);
  const skip = (day: number) => {
    const dow = mod(day + 4, 7);
    return ((dow === 0 || dow === 6) && !weekdays.has(dow)) || (nyse && isMarketHoliday(day));
  };
  const closeOn = (day: number) => (nyse && isEarlyClose(day) ? close - 3 * 3600 : close);
  const lastOffset = off(last);
  let w = last + lastOffset;
  const out: number[] = [];
  while (out.length < count) {
    if (spec.unit === "m" || spec.unit === "h" || spec.unit === "s") {
      w += spec.seconds;
      let day = Math.floor(w / DAY);
      let tod = w - day * DAY;
      if (tod > closeOn(day)) { day++; tod = open; }
      else if (tod < open) tod = open;
      while (skip(day)) { day++; tod = open; }
      w = day * DAY + tod;
    } else if (spec.unit === "d") {
      let day = Math.floor(w / DAY);
      const tod = w - day * DAY;
      const year = yearOf(day);
      for (let k = 0; k < size; k++) do day++; while (skip(day));
      if (size > 1 && yearOf(day) !== year) {
        day = Date.UTC(yearOf(day), 0, 2) / 1000 / DAY;
        while (skip(day)) day++;
      }
      w = day * DAY + tod;
    } else if (spec.unit === "wk") {
      const day = Math.floor(w / DAY);
      w = size === 1 ? w + 7 * DAY : ((Math.floor(Math.floor((day - 4) / 7) / size) + 1) * size * 7 + 4 - day) * DAY + w;
    } else {
      const d = new Date(w * 1000);
      const month = Math.floor(d.getUTCMonth() / size) * size + size;
      if (month >= 12) d.setUTCFullYear(d.getUTCFullYear() + 1, 0);
      else d.setUTCMonth(month);
      w = d.getTime() / 1000;
    }
    out.push(w - off(w - lastOffset));
  }
  return out;
}

/** Time left in the candle that started at `lastBar`, as m:ss; null when that candle is not forming now. */
export function candleCountdown(interval: string, lastBar: number | undefined, now: number): string | null {
  const length = intervalSpec(interval)?.seconds;
  if (!isIntraday(interval) || lastBar == null || !length) return null;
  const left = Math.ceil(lastBar + length - now);
  if (!(left > 0 && left <= length)) return null;
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}
