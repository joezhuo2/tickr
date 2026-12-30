import { isTradingDay } from "./holidays";
import { isCrypto } from "./links";
import { exchangeOffset, scheduleFor, type Clock, type TradingPeriods } from "./session";
import { intervalSpec, isCustom, isTradeInterval, type Candle, type Chart, type IntervalSpec, type Quote } from "./types";

const DAY = 86_400;

export interface Frame {
  clock: Clock;
  periods?: TradingPeriods | null;
  extended?: boolean;
}

function localDay(t: number, clock: Clock): number {
  return Math.floor((t + exchangeOffset(t, clock)) / DAY);
}

function dateOf(day: number): Date {
  return new Date(day * DAY * 1000);
}

function sessionBuckets(candles: readonly Candle[], seconds: number, { clock, periods, extended }: Frame): number[] {
  const schedule = scheduleFor(periods, clock);
  const anchor = schedule ? (extended ? schedule.preStart : schedule.regularStart) : 0;
  return candles.map(({ t }) => {
    const since = t + exchangeOffset(t, clock) - anchor;
    const into = since - Math.floor(since / DAY) * DAY;
    return t - into + Math.floor(into / seconds) * seconds;
  });
}

// shortcut: trading days before the first loaded bar of its year are estimated as weekdays, so that year's buckets can shift by its holidays once scroll-back loads them; use an exchange holiday calendar to make them exact
function weekdaysBefore(day: number): number {
  const jan2 = Date.UTC(dateOf(day).getUTCFullYear(), 0, 2) / 1000 / DAY;
  if (day - jan2 < 6) return 0;
  let n = 0;
  for (let d = jan2; d < day; d++) {
    const weekday = (((d + 4) % 7) + 7) % 7;
    if (weekday > 0 && weekday < 6) n++;
  }
  return n;
}

function tradingDaysSince(from: number, to: number, meta: Chart["meta"]): number {
  const [a, b] = [localDay(from, meta), localDay(to, meta)];
  if (dateOf(a).getUTCFullYear() !== dateOf(b).getUTCFullYear()) return Infinity;
  const crypto = isCrypto(meta.symbol ?? "");
  const nyse = meta.timezone === "America/New_York" && !/=F$/i.test(meta.symbol ?? "");
  let n = 0;
  for (let d = a + 1; d <= b; d++) {
    const weekday = (((d + 4) % 7) + 7) % 7;
    if (crypto || (nyse ? isTradingDay(d) : weekday > 0 && weekday < 6)) n++;
  }
  return n;
}

function yearBuckets(candles: readonly Candle[], count: number, clock: Clock): number[] {
  let year = NaN;
  let last = NaN;
  let n = 0;
  return candles.map(({ t }, i) => {
    const day = localDay(t, clock);
    const y = dateOf(day).getUTCFullYear();
    if (y !== year) {
      year = y;
      n = i === 0 ? weekdaysBefore(day) : 0;
    } else if (day !== last) n++;
    last = day;
    return y * 1000 + Math.floor(n / count);
  });
}

function weekBuckets(candles: readonly Candle[], count: number, clock: Clock): number[] {
  return candles.map(({ t }) => Math.floor(Math.floor((localDay(t, clock) - 4) / 7) / count));
}

function monthBuckets(candles: readonly Candle[], count: number, clock: Clock): number[] {
  return candles.map(({ t }) => {
    const d = dateOf(localDay(t, clock));
    return d.getUTCFullYear() * 1000 + Math.floor(d.getUTCMonth() / count);
  });
}

function bucketsFor(candles: readonly Candle[], { count, unit, seconds }: IntervalSpec, frame: Frame): number[] {
  if (unit === "d") return yearBuckets(candles, count, frame.clock);
  if (unit === "wk") return weekBuckets(candles, count, frame.clock);
  if (unit === "mo") return monthBuckets(candles, count, frame.clock);
  return sessionBuckets(candles, seconds, frame);
}

export function aggregate(candles: readonly Candle[], interval: string, frame: Frame): Candle[] {
  const spec = intervalSpec(interval);
  if (!spec) return candles.slice();
  const intraday = spec.unit === "m" || spec.unit === "h";
  const keys = bucketsFor(candles, spec, frame);
  const out: Candle[] = [];
  candles.forEach((c, i) => {
    const bar = out[out.length - 1];
    if (bar && i > 0 && keys[i] === keys[i - 1]) {
      bar.h = Math.max(bar.h, c.h);
      bar.l = Math.min(bar.l, c.l);
      bar.c = c.c;
      bar.v += c.v;
    } else out.push({ t: intraday ? keys[i] : c.t, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v });
  });
  return out;
}

export function bucketIndex(candles: readonly Candle[], interval: string, frame: Frame): number[] {
  const spec = intervalSpec(interval);
  if (!spec) return candles.map((_, i) => i);
  const keys = bucketsFor(candles, spec, frame);
  let b = -1;
  return keys.map((k, i) => (i > 0 && k === keys[i - 1] ? b : ++b));
}

function frameOf(chart: Chart): Frame {
  return { clock: { timezone: chart.meta.timezone, gmtoffset: chart.meta.gmtoffset }, periods: chart.meta.periods, extended: chart.extended };
}

export function aggregateChart(chart: Chart, interval: string): Chart {
  if (!isCustom(interval) || !intervalSpec(interval)?.bases.includes(chart.interval)) return chart;
  return { ...chart, interval, candles: aggregate(chart.candles, interval, frameOf(chart)) };
}

// shortcut: a new intraday bar continues the last bar's time grid and has no volume, so it can sit off the session grid after a gap until the next refetch replaces it; bucket by session to make it exact
export function withTick(chart: Chart, price: number, t: number, grew = 0): Chart {
  const spec = intervalSpec(chart.interval);
  const last = chart.candles[chart.candles.length - 1];
  if (!spec || !last || !(price > 0) || !(t >= last.t) || isTradeInterval(chart.interval)) return chart;
  let start = last.t;
  if (spec.unit === "m" || spec.unit === "h") start += Math.floor((t - last.t) / spec.seconds) * spec.seconds;
  else if (spec.unit === "d" && spec.count > 1) {
    if (tradingDaysSince(last.t, t, chart.meta) >= spec.count) start = t;
  } else {
    const [a, b] = bucketsFor([last, { ...last, t }], spec, frameOf(chart));
    if (a !== b) start = t;
  }
  if (start !== last.t) return { ...chart, candles: [...chart.candles, { t: start, o: price, h: price, l: price, c: price, v: grew }] };
  if (price === last.c && !grew) return chart;
  return { ...chart, candles: [...chart.candles.slice(0, -1), { ...last, h: Math.max(last.h, price), l: Math.min(last.l, price), c: price, v: last.v + grew }] };
}

export function withQuote(chart: Chart, quote: Quote, grew = 0): Chart {
  if (chart.meta.symbol.toUpperCase() !== quote.symbol.toUpperCase()) return chart;
  if (quote.session === "regular" && !quote.extended) return withTick(chart, quote.price, quote.market_time, grew);
  return chart.extended && quote.extended && quote.session !== "regular" ? withTick(chart, quote.extended.price, quote.extended.t) : chart;
}

export function volumeGrowth(): (quote: Quote) => number {
  let seen: { symbol: string; volume: number } | null = null;
  return (quote) => {
    if (quote.volume == null || isCrypto(quote.symbol)) return 0;
    const grew = seen?.symbol === quote.symbol ? quote.volume - seen.volume : 0;
    seen = { symbol: quote.symbol, volume: quote.volume };
    return grew > 0 ? grew : 0;
  };
}
