import { releaseName } from "./market/econRelease";
import { priceDigits } from "./instrument";
import { isIntraday } from "./session";
import { isTradeInterval, type Candle, type PriceAlert, type Sentiment } from "./types";

const SYMBOLS: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", JPY: "¥" };

export function digitsFor(v: number): number {
  const a = Math.abs(v);
  return a >= 1 ? 2 : a >= 0.001 || a < 1e-12 ? 4 : 3 - Math.floor(Math.log10(a));
}

const fixed = new Map<number, Intl.NumberFormat>();

export function num(v: number, digits = digitsFor(v)): string {
  let f = fixed.get(digits);
  if (!f) fixed.set(digits, (f = new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })));
  return f.format(v);
}

export function price(v: number | null | undefined, currency = "USD", symbol?: string | null): string {
  if (v == null) return "—";
  const fx = priceDigits(symbol, v);
  if (fx != null) return num(v, fx);
  const sym = SYMBOLS[currency || "USD"];
  const d = currency === "JPY" ? 0 : digitsFor(v);
  return sym ? `${sym}${num(v, d)}` : `${num(v, d)} ${currency}`;
}

export function amount(v: number, currency = "USD"): string {
  const sym = SYMBOLS[currency || "USD"];
  const text = num(Math.abs(v), currency === "JPY" ? 0 : 2);
  const sign = v < 0 && /[1-9]/.test(text) ? "−" : "";
  return sym ? `${sign}${sym}${text}` : `${sign}${text} ${currency}`;
}

/** "+1.23" / "−1.23" (true minus sign). Values that round to zero are "+0.00". */
export function signed(v: number, digits = 2): string {
  const r = Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v;
  return `${r >= 0 ? "+" : "−"}${num(Math.abs(r), digits)}`;
}

export function change(abs: number | null, pct: number | null, digits = 2): string {
  if (abs == null || pct == null) return "—";
  return `${signed(abs, digits)} (${signed(pct)}%)`;
}

export function direction(v: number | null | undefined): "up" | "down" | "flat" {
  if (v == null || v === 0) return "flat";
  return v > 0 ? "up" : "down";
}

export function volume(v: number | null | undefined): string {
  if (v == null) return "—";
  const units: [number, string][] = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  for (const [n, u] of units) {
    if (Math.abs(v) >= n) return `${(v / n).toFixed(v / n >= 100 ? 0 : 1)}${u}`;
  }
  return String(Math.round(v));
}

export function compactMoney(v: number | null | undefined, currency: string | null | undefined): string {
  if (v == null || !currency) return volume(v);
  const sym = SYMBOLS[currency];
  return sym ? `${sym}${volume(v)}` : `${volume(v)} ${currency}`;
}

const RATINGS: Record<string, string> = {
  strong_buy: "Strong buy",
  buy: "Buy",
  hold: "Hold",
  underperform: "Underperform",
  sell: "Sell",
  strong_sell: "Strong sell",
};

/** "Strong buy" for "strong_buy"; unknown keys are title-cased. */
export function ratingLabel(key: string | null | undefined): string {
  if (!key) return "—";
  return RATINGS[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ");
}

/** Color class for a rating: buys are up, sells are down, hold is flat. */
export function ratingTone(key: string | null | undefined): "up" | "down" | "flat" {
  if (key === "strong_buy" || key === "buy") return "up";
  if (key === "underperform" || key === "sell" || key === "strong_sell") return "down";
  return "flat";
}

/** Percent move from price to target, or null when either is missing. */
export function upside(target: number | null | undefined, from: number | null | undefined): number | null {
  if (target == null || from == null || from === 0) return null;
  return ((target - from) / from) * 100;
}

export function span(lo: number | null | undefined, hi: number | null | undefined, symbol?: string | null): string {
  if (lo == null || hi == null) return "—";
  return `${num(lo, priceDigits(symbol, lo))} – ${num(hi, priceDigits(symbol, hi))}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Exchange-local time for a unix time; read it with the getUTC* methods. */
function local(t: number, gmtoffset: number): Date {
  return new Date((t + gmtoffset) * 1000);
}

export type ClockFormat = "system" | "12" | "24";
export type DateOrder = "system" | "mdy" | "dmy" | "ymd";
interface TimeFormat {
  clock: ClockFormat;
  date_order: DateOrder;
}

let timeFormat: TimeFormat = { clock: "system", date_order: "system" };

export function useTimeFormat(p: TimeFormat) {
  timeFormat = p;
}

const two = (n: number) => String(n).padStart(2, "0");

export function hm(d: Date, seconds = false): string {
  const h = d.getUTCHours();
  const rest = `${two(d.getUTCMinutes())}${seconds ? `:${two(d.getUTCSeconds())}` : ""}`;
  return timeFormat.clock === "12" ? `${h % 12 || 12}:${rest} ${h < 12 ? "AM" : "PM"}` : `${two(h)}:${rest}`;
}

export function monthDay(d: Date): string {
  const m = MONTHS[d.getUTCMonth()];
  return timeFormat.date_order === "dmy" ? `${d.getUTCDate()} ${m}` : `${m} ${d.getUTCDate()}`;
}

function fullDate(d: Date): string {
  const y = d.getUTCFullYear();
  switch (timeFormat.date_order) {
    case "dmy":
      return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${y}`;
    case "ymd":
      return `${y}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
    default:
      return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${y}`;
  }
}

function monthYear(d: Date): string {
  return timeFormat.date_order === "ymd" ? `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}` : `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function isoDay(t: number): string {
  const d = new Date(t * 1000);
  return timeFormat.date_order === "system" ? d.toISOString().slice(0, 10) : fullDate(d);
}

function zoned(ms: number, timeZone?: string): Date {
  if (!timeZone) return new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(ms)) p[x.type] = x.value;
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second));
}

export function stamp(ms: number, opts: Intl.DateTimeFormatOptions, locale?: Intl.LocalesArgument): string {
  const time = !!(opts.hour || opts.timeStyle);
  const clock: Intl.DateTimeFormatOptions = time && timeFormat.clock !== "system" ? { hour12: timeFormat.clock === "12" } : {};
  if (timeFormat.date_order === "system" || !(opts.day || opts.dateStyle)) return new Date(ms).toLocaleString(locale, { ...opts, ...clock });
  const d = zoned(ms, opts.timeZone);
  const day = `${opts.weekday ? `${DAYS[d.getUTCDay()]} ` : ""}${opts.year || opts.dateStyle ? fullDate(d) : monthDay(d)}`;
  if (!time) return day;
  const t = timeFormat.clock === "system" ? new Date(ms).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", timeZone: opts.timeZone }) : hm(d);
  return `${day} ${t}`;
}

/** Short axis label for a candle time. */
export function axisTime(t: number, gmtoffset: number, range: string, interval = "auto"): string {
  const d = local(t, gmtoffset);
  if (isIntraday(interval) && ["6mo", "ytd", "1y"].includes(range)) {
    return `${monthDay(d)} ${hm(d)}`;
  }
  switch (range) {
    case "1d":
      return hm(d, isTradeInterval(interval));
    case "5d":
      return `${DAYS[d.getUTCDay()]} ${hm(d)}`;
    case "1mo":
    case "6mo":
    case "ytd":
      return monthDay(d);
    default:
      return monthYear(d);
  }
}

/** Full label for the hover tooltip; intraday intervals include the time. */
export function fullTime(t: number, gmtoffset: number, interval: string): string {
  const d = local(t, gmtoffset);
  const date = `${DAYS[d.getUTCDay()]} ${fullDate(d)}`;
  return isIntraday(interval) ? `${date} ${hm(d, isTradeInterval(interval))}` : date;
}

/** How long ago a Unix time was: "now", "5m ago", "3h ago", "2d ago". */
export function ago(t: number, now: number): string {
  const s = Math.max(0, now - t);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** Headline date, e.g. "Oct 2, 2026 14:05", in the given UTC offset (seconds). */
export function newsDate(t: number, gmtoffset: number): string {
  const d = local(t, gmtoffset);
  return `${fullDate(d)} ${hm(d)}`;
}

/** "Positive", "Negative" or "Neutral" for a headline's tone. */
export function sentimentLabel(s: Sentiment): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Color class for a headline's tone: positive is up, negative down. */
export function sentimentTone(s: Sentiment): "up" | "down" | "flat" {
  if (s === "positive") return "up";
  if (s === "negative") return "down";
  return "flat";
}

/** Net tone of several headlines: more positive than negative is positive, and the reverse; a tie is neutral. */
export function netSentiment(tones: Sentiment[]): Sentiment {
  const net = tones.filter((t) => t === "positive").length - tones.filter((t) => t === "negative").length;
  return net > 0 ? "positive" : net < 0 ? "negative" : "neutral";
}

/** Evenly spaced "nice" tick values inside [lo, hi]. */
export function niceTicks(lo: number, hi: number, count = 4): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

/** The latest price and its move for the session now trading: pre-market or
 *  after hours when there is an extended quote, otherwise the regular day. */
export function sessionMove(q: {
  price: number;
  change_pct: number | null;
  extended: { price: number; change_pct: number } | null;
}): { price: number; pct: number | null } {
  return q.extended ? { price: q.extended.price, pct: q.extended.change_pct } : { price: q.price, pct: q.change_pct };
}

/** Symbols ordered by percent move, biggest gain first; unknown moves last,
 *  in their original order. */
export function byGain(symbols: string[], pct: (s: string) => number | null | undefined): string[] {
  const rank = (s: string) => pct(s) ?? -Infinity;
  return symbols
    .map((s, i) => ({ s, i, r: rank(s) }))
    .sort((a, b) => b.r - a.r || a.i - b.i)
    .map((x) => x.s);
}

const BIASES: Record<string, string> = {
  strong_bearish: "Strong bearish",
  bearish: "Bearish",
  neutral: "Neutral",
  bullish: "Bullish",
  strong_bullish: "Strong bullish",
};

/** "Strong bullish" for "strong_bullish". */
export function biasLabel(key: string): string {
  return BIASES[key] ?? key;
}

/** Color class for a bias or signal direction. */
export function confidenceLabel(percent: number): "low" | "medium" | "high" {
  return percent >= 60 ? "high" : percent >= 35 ? "medium" : "low";
}

export function biasTone(key: string): "up" | "down" | "flat" {
  if (key.endsWith("bullish")) return "up";
  if (key.endsWith("bearish")) return "down";
  return "flat";
}

/** Maps candle times to indexes of `series`, for overlays on a refreshed
 *  chart: entry i is the series index for candle i, or -1. */
export function alignTimes(chartTimes: number[], seriesTimes: number[]): number[] {
  const at = new Map<number, number>();
  seriesTimes.forEach((t, i) => at.set(t, i));
  return chartTimes.map((t) => at.get(t) ?? -1);
}

export function quarterLabel(q: string): string {
  const m = /^(\d)Q(\d{4})$/.exec(q);
  return m ? `Q${m[1]} FY${m[2]}` : q;
}

export function candleAt(times: number[], t: number): number {
  const n = times.length;
  if (n === 0 || t < times[0]) return -1;
  const gap = n > 1 ? times[n - 1] - times[n - 2] : 0;
  if (t >= times[n - 1] + gap) return -1;
  let i = n - 1;
  while (times[i] > t) i--;
  return i;
}

export function statTone(label: string, value: string): "up" | "down" | "flat" {
  if (!/change|growth|return/i.test(label)) return "flat";
  const v = parseFloat(value);
  return Number.isFinite(v) ? direction(v) : "flat";
}

export function candlesCsv(candles: Candle[]): string {
  const rows = candles.map((c) => [new Date(c.t * 1000).toISOString(), c.o, c.h, c.l, c.c, c.v].join(","));
  return ["time,open,high,low,close,volume", ...rows].join("\n");
}

export function alertSummary(a: Pick<PriceAlert, "kind" | "direction" | "level" | "reference"> & { symbol?: string }): string {
  const up = a.direction === "above";
  const n = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 12 });
  const ref = a.reference == null ? "" : ` ${n(a.reference)}`;
  switch (a.kind) {
    case "day_percent":
      return `${up ? "Up" : "Down"} ${n(a.level)}% today`;
    case "armed_percent":
      return `${up ? "Up" : "Down"} ${n(a.level)}% since armed${ref ? ` at${ref}` : ""}`;
    case "trail_percent":
      return `${up ? "Rises" : "Falls"} ${n(a.level)}% from ${up ? "low" : "high"}${ref}`;
    case "trail_amount":
      return `${up ? "Rises" : "Falls"} ${n(a.level)} from ${up ? "low" : "high"}${ref}`;
    case "earnings_days":
      return `Earnings within ${n(a.level)} ${a.level === 1 ? "day" : "days"}`;
    case "dividend_days":
      return `Ex-dividend within ${n(a.level)} ${a.level === 1 ? "day" : "days"}`;
    case "market_open":
      return "Market opens";
    case "market_close":
      return "Market closes";
    case "rel_volume":
      return `Relative volume at or above ${n(a.level)}x`;
    case "news":
      return "New headline";
    case "econ_release":
      return `${n(a.level)} min before ${releaseName(a.symbol ?? "")}`;
    default:
      return `${up ? "At or above" : "At or below"} ${n(a.level)}`;
  }
}
