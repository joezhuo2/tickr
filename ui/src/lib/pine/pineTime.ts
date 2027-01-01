import { isFutures } from "../futures";
import { isCrypto } from "../links";

export type Tf = { kind: "s" | "m" | "D" | "W" | "M"; n: number; secs: number };
export type Parts = { y: number; mo: number; d: number; h: number; mi: number; s: number; dow: number; off: number };

export const DAY = 86_400_000;
const HOUR = 3_600_000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const minutes = (n: number): Tf => (n % 1440 === 0 ? { kind: "D", n: n / 1440, secs: n * 60 } : { kind: "m", n, secs: n * 60 });
const unit = (kind: Tf["kind"], n: number): Tf => (kind === "m" ? minutes(n) : { kind, n, secs: n * (kind === "s" ? 1 : kind === "D" ? 86_400 : kind === "W" ? 604_800 : 2_629_800) });

export function tfFromInterval(iv: string): Tf {
  const m = /^(\d+)(m|h|d|wk|mo)$/.exec(iv);
  if (!m) return unit("D", 1);
  const n = +m[1];
  return m[2] === "m" ? minutes(n) : m[2] === "h" ? minutes(n * 60) : unit(m[2] === "d" ? "D" : m[2] === "wk" ? "W" : "M", n);
}

export function parseTf(s: string): Tf | null {
  const m = /^(\d*)([SDWMH]?)$/.exec(s.trim().toUpperCase());
  if (!m || (!m[1] && !m[2])) return null;
  const n = m[1] ? +m[1] : 1;
  if (!(n >= 1)) return null;
  return m[2] === "" ? minutes(n) : m[2] === "H" ? minutes(n * 60) : unit(m[2] as Tf["kind"], n);
}

export const period = (tf: Tf, v6: boolean): string => (tf.kind === "m" ? String(tf.n) : tf.kind === "s" ? `${tf.n}S` : !v6 && tf.n === 1 ? tf.kind : `${tf.n}${tf.kind}`);
export const isIntradayTf = (tf: Tf): boolean => tf.kind === "m" || tf.kind === "s";
export const sameTf = (a: Tf, b: Tf): boolean => a.kind === b.kind && a.n === b.n;

type Zone = { off: number | null; fmt: Intl.DateTimeFormat | null; cache: Map<number, number>; lk: number; lo: number };
const zones = new Map<string, Zone>();

function zone(tz: string): Zone {
  let z = zones.get(tz);
  if (z) return z;
  const m = /^(?:UTC|GMT)(?:([+-])(\d{1,2})(?::?(\d{2}))?)?$/i.exec(tz.trim());
  if (m) z = { off: m[1] ? (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +(m[3] ?? 0)) * 60_000 : 0, fmt: null, cache: new Map(), lk: NaN, lo: 0 };
  else {
    let fmt: Intl.DateTimeFormat;
    try {
      fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    } catch {
      throw new Error(`unknown time zone '${tz}'`);
    }
    z = { off: null, fmt, cache: new Map(), lk: NaN, lo: 0 };
  }
  zones.set(tz, z);
  return z;
}

export function offset(tz: string, ms: number): number {
  const z = zone(tz);
  if (z.off !== null) return z.off;
  const key = Math.floor(ms / 3_600_000);
  if (key === z.lk) return z.lo;
  let o = z.cache.get(key);
  if (o === undefined) {
    const at = key * 3_600_000;
    const p: Record<string, number> = {};
    for (const x of z.fmt!.formatToParts(at)) if (x.type !== "literal") p[x.type] = +x.value;
    o = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - at;
    z.cache.set(key, o);
  }
  z.lk = key;
  z.lo = o;
  return o;
}

export function parts(ms: number, tz: string): Parts {
  const off = offset(tz, ms);
  const d = new Date(ms + off);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), dow: d.getUTCDay() + 1, off };
}

export function isoWeek(p: Parts): number {
  const thu = Date.UTC(p.y, p.mo - 1, p.d) + (3 - ((p.dow + 5) % 7)) * DAY;
  return 1 + Math.floor((thu - Date.UTC(new Date(thu).getUTCFullYear(), 0, 1)) / (7 * DAY));
}

export function toUtc(tz: string, y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  return guess - offset(tz, guess - offset(tz, guess));
}

const zoneMs = (z?: string) => (!z || z.toUpperCase() === "Z" ? 0 : (z[0] === "-" ? -1 : 1) * (+z.slice(1, 3) * 60 + +z.slice(-2)) * 60_000);

export function parseDate(s: string): number {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(s.trim());
  if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] ?? 0), +(iso[5] ?? 0), +(iso[6] ?? 0)) - zoneMs(iso[7]);
  const rfc = /^(?:[A-Za-z]{3},\s*)?(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?(?:\s*(?:GMT|UTC)?\s*([+-]\d{2}:?\d{2}|Z))?$/i.exec(s.trim());
  if (!rfc) return NaN;
  const mo = MONTHS.findIndex((m) => m.slice(0, 3).toLowerCase() === rfc[2].toLowerCase());
  return mo < 0 ? NaN : Date.UTC(+rfc[3], mo, +rfc[1], +(rfc[4] ?? 0), +(rfc[5] ?? 0), +(rfc[6] ?? 0)) - zoneMs(rfc[7]);
}

export type Session = "all" | { r: [number, number][]; days: number[] | null };
const sessions = new Map<string, Session | null>();

export function session(s: string): Session | null {
  const hit = sessions.get(s);
  if (hit !== undefined) return hit;
  const str = s === "regular" ? "0930-1600" : s === "extended" ? "0400-2000" : s;
  const [ranges, days = ""] = str.split(":");
  let v: Session | null = null;
  if (/^\s*24x7\s*$/i.test(ranges)) v = "all";
  else if (/^[1-7]*$/.test(days)) {
    const r: [number, number][] = [];
    for (const part of ranges.split(",")) {
      const m = /^\s*(\d{2})(\d{2})-(\d{2})(\d{2})\s*$/.exec(part);
      if (!m) {
        r.length = 0;
        break;
      }
      r.push([+m[1] * 60 + +m[2], +m[3] * 60 + +m[4]]);
    }
    if (r.length) v = { r, days: days ? [...days].map(Number) : null };
  }
  sessions.set(s, v);
  return v;
}

export function inSession(sess: Session, mins: number, dow: number): boolean {
  if (sess === "all") return true;
  for (const [a, b] of sess.r) {
    let day = dow;
    let hit = a < b ? mins >= a && mins < b : a === b;
    if (a > b) {
      hit = mins >= a || mins < b;
      if (mins < b) day = dow === 1 ? 7 : dow - 1;
    }
    if (hit && (!sess.days || sess.days.includes(day))) return true;
  }
  return false;
}

export type Market = { tz: string; shift: number; anchor: number; end: number; weekends: boolean };

export function marketOf(symbol: string, tz: string): Market {
  if (isCrypto(symbol)) return { tz: "UTC", shift: 0, anchor: 0, end: DAY, weekends: true };
  const [shift, end] = isFutures(symbol) ? [6, 23] : /=X\s*$/i.test(symbol) ? [7, 24] : [0, 0];
  if (shift) return { tz: "America/New_York", shift: shift * HOUR, anchor: 0, end: end * HOUR, weekends: false };
  return { tz, shift: 0, anchor: 9.5 * HOUR, end: 16 * HOUR, weekends: false };
}

const localMs = (ms: number, m: Market): number => ms + offset(m.tz, ms) + m.shift;
export const tradeDay = (ms: number, m: Market): number => Math.floor(localMs(ms, m) / DAY);

export const bucketKey = (tf: Tf, ms: number, m: Market): number => bucketStart(tf, localMs(ms, m), m.anchor);

export function bucket(tf: Tf, ms: number, m: Market): number {
  const wall = bucketKey(tf, ms, m) - m.shift;
  return wall - offset(m.tz, wall - offset(m.tz, ms));
}

export function closesBucket(tf: Tf, chart: Tf, ms: number, m: Market): boolean {
  const local = localMs(ms, m);
  let end = local + chart.secs * 1000;
  if (tf.kind === "D" || tf.kind === "W" || tf.kind === "M") {
    let day = Math.floor(end / DAY);
    if (isIntradayTf(chart)) {
      if (end - day * DAY >= m.end) day++;
    } else day = Math.floor(local / DAY) + (chart.kind === "M" ? 31 * chart.n : chart.secs / 86_400);
    while (!m.weekends && (day + 3) % 7 > 4) day++;
    end = day * DAY;
  }
  return bucketStart(tf, end, m.anchor) !== bucketKey(tf, ms, m);
}

function bucketStart(tf: Tf, local: number, anchor: number): number {
  const day = Math.floor(local / DAY) * DAY;
  const dn = day / DAY;
  switch (tf.kind) {
    case "s":
      return Math.floor(local / (tf.n * 1000)) * tf.n * 1000;
    case "m": {
      const p = tf.n * 60_000;
      return day + anchor + Math.floor((local - day - anchor) / p) * p;
    }
    case "D":
      return Math.floor(dn / tf.n) * tf.n * DAY;
    case "W": {
      const mon = dn - (((dn + 3) % 7) + 7) % 7;
      return (Math.floor((mon - 4) / (7 * tf.n)) * 7 * tf.n + 4) * DAY;
    }
    default: {
      const d = new Date(day);
      const g = Math.floor((d.getUTCFullYear() * 12 + d.getUTCMonth()) / tf.n) * tf.n;
      return Date.UTC(Math.floor(g / 12), g % 12, 1);
    }
  }
}

export function formatTime(ms: number, fmt: string, tz: string): string {
  const p = parts(ms, tz);
  const pad = (v: number, n: number) => String(v).padStart(n, "0");
  return fmt.replace(/'([^']*)'|y+|M+|d+|H+|h+|m+|s+|S+|a|E+|Z+|z+/g, (t: string, q: string | undefined) => {
    if (q !== undefined) return q === "" ? "'" : q;
    const n = t.length;
    switch (t[0]) {
      case "y":
        return n === 2 ? pad(p.y % 100, 2) : pad(p.y, n);
      case "M":
        return n >= 4 ? MONTHS[p.mo - 1] : n === 3 ? MONTHS[p.mo - 1].slice(0, 3) : pad(p.mo, n);
      case "d":
        return pad(p.d, n);
      case "H":
        return pad(p.h, n);
      case "h":
        return pad(p.h % 12 || 12, n);
      case "m":
        return pad(p.mi, n);
      case "s":
        return pad(p.s, n);
      case "S":
        return pad(((ms % 1000) + 1000) % 1000, n);
      case "a":
        return p.h < 12 ? "AM" : "PM";
      case "E":
        return n >= 4 ? DAYS[p.dow - 1] : DAYS[p.dow - 1].slice(0, 3);
      case "Z": {
        const o = p.off / 60_000;
        return (o < 0 ? "-" : "+") + pad(Math.floor(Math.abs(o) / 60), 2) + pad(Math.abs(o) % 60, 2);
      }
      default:
        return tz;
    }
  });
}
