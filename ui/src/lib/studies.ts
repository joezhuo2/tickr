import { bucketIndex, type Frame } from "./aggregate";
import { isIntraday } from "./session";
import { rsi } from "./strategy";
import type { PivotType, SettingGroup, StudyInstance } from "./studySettings";
import { intervalSpec, type Candle } from "./types";

export type Series = (number | null)[];

export const STUDIES = [
  { id: "stoch", label: "Stochastic", category: "Momentum" },
  { id: "ichimoku", label: "Ichimoku", category: "Trend" },
  { id: "supertrend", label: "Supertrend", category: "Trend" },
  { id: "obv", label: "OBV", category: "Volume" },
  { id: "pivots", label: "Pivot points", category: "Levels" },
  { id: "svp", label: "Session volume profile", category: "Volume" },
  { id: "keltner", label: "Keltner channels", category: "Volatility" },
  { id: "donchian", label: "Donchian channels", category: "Volatility" },
  { id: "psar", label: "Parabolic SAR", category: "Trend" },
  { id: "cci", label: "CCI", category: "Momentum" },
  { id: "willr", label: "Williams %R", category: "Momentum" },
  { id: "mfi", label: "MFI", category: "Volume" },
  { id: "sma", label: "SMA", category: "Trend" },
  { id: "ema", label: "EMA", category: "Trend" },
  { id: "wma", label: "WMA", category: "Trend" },
  { id: "hma", label: "Hull MA", category: "Trend" },
  { id: "vwma", label: "VWMA", category: "Trend" },
  { id: "zigzag", label: "ZigZag", category: "Patterns" },
  { id: "linreg", label: "Linear regression channel", category: "Trend" },
  { id: "stochrsi", label: "Stoch RSI", category: "Momentum" },
  { id: "aroon", label: "Aroon", category: "Trend" },
  { id: "cmf", label: "CMF", category: "Volume" },
  { id: "roc", label: "ROC", category: "Momentum" },
  { id: "rsi_study", label: "RSI", category: "Momentum" },
  { id: "macd_study", label: "MACD", category: "Momentum" },
  { id: "seasonality", label: "Seasonality", category: "Patterns" },
  { id: "atr", label: "ATR", category: "Volatility" },
  { id: "adx", label: "ADX", category: "Trend" },
  { id: "dmi", label: "DMI (+DI/-DI)", category: "Trend" },
  { id: "bbpct", label: "Bollinger %B", category: "Volatility" },
  { id: "bbw", label: "Bollinger width", category: "Volatility" },
  { id: "ao", label: "Awesome Oscillator", category: "Momentum" },
  { id: "trix", label: "TRIX", category: "Momentum" },
  { id: "tsi", label: "TSI", category: "Momentum" },
  { id: "vortex", label: "Vortex", category: "Trend" },
  { id: "chop", label: "Choppiness index", category: "Volatility" },
  { id: "hv", label: "Historical volatility", category: "Volatility" },
  { id: "ad", label: "Accumulation/Distribution", category: "Volume" },
  { id: "dema", label: "DEMA", category: "Trend" },
  { id: "tema", label: "TEMA", category: "Trend" },
  { id: "kama", label: "KAMA", category: "Trend" },
  { id: "alligator", label: "Alligator", category: "Trend" },
  { id: "fractals", label: "Williams fractals", category: "Patterns" },
  { id: "correl", label: "Correlation", category: "Momentum" },
  { id: "revenue", label: "Revenue (fundamentals)", category: "Fundamentals" },
  { id: "eps", label: "EPS (fundamentals)", category: "Fundamentals" },
  { id: "pe", label: "P/E ratio (fundamentals)", category: "Fundamentals" },
  { id: "auto_sr", label: "Auto support and resistance", category: "Levels" },
  { id: "auto_trend", label: "Auto trendlines", category: "Trend" },
  { id: "divergence", label: "RSI and MACD divergence", category: "Momentum" },
  { id: "em_cone", label: "Expected move cone", category: "Volatility" },
  { id: "insiders", label: "Insider trades", category: "Fundamentals" },
  { id: "auto_avwap", label: "Auto anchored VWAP", category: "Volume" },
] as const;

export type StudyId = (typeof STUDIES)[number]["id"];

const PRICES: ((c: Candle) => number)[] = [(c) => c.c, (c) => c.o, (c) => c.h, (c) => c.l, (c) => (c.h + c.l) / 2, (c) => (c.h + c.l + c.c) / 3, (c) => (c.o + c.h + c.l + c.c) / 4];

export function source(candles: readonly Candle[], index = 0): number[] {
  return candles.map(PRICES[index] ?? PRICES[0]);
}

function average(values: Series, n: number): Series {
  return values.map((_, i) => {
    if (i < n - 1) return null;
    let sum = 0;
    for (let k = i - n + 1; k <= i; k++) {
      const v = values[k];
      if (v == null) return null;
      sum += v;
    }
    return sum / n;
  });
}

function extremes(candles: readonly Candle[], i: number, n: number): [number, number] | null {
  if (i < n - 1) return null;
  let hi = -Infinity;
  let lo = Infinity;
  for (let k = i - n + 1; k <= i; k++) {
    hi = Math.max(hi, candles[k].h);
    lo = Math.min(lo, candles[k].l);
  }
  return [hi, lo];
}

export function stochastic(candles: readonly Candle[], length = 14, smooth = 3, signal = 3): { k: Series; d: Series } {
  const raw: Series = candles.map((c, i) => {
    const x = extremes(candles, i, length);
    if (!x) return null;
    return x[0] === x[1] ? 50 : ((c.c - x[1]) / (x[0] - x[1])) * 100;
  });
  const k = average(raw, smooth);
  return { k, d: average(k, signal) };
}

export function ichimoku(candles: readonly Candle[], fast = 9, base = 26, slow = 52, shift = base) {
  const mid = (n: number): Series => candles.map((_, i) => {
    const x = extremes(candles, i, n);
    return x ? (x[0] + x[1]) / 2 : null;
  });
  const tenkan = mid(fast);
  const kijun = mid(base);
  const slowMid = mid(slow);
  const ahead = (f: (k: number) => number | null) => Array.from({ length: candles.length + shift }, (_, i) => (i >= shift ? f(i - shift) : null));
  return {
    tenkan,
    kijun,
    spanA: ahead((k) => (tenkan[k] != null && kijun[k] != null ? (tenkan[k]! + kijun[k]!) / 2 : null)),
    spanB: ahead((k) => slowMid[k]),
    chikou: candles.map((_, i) => candles[i + shift]?.c ?? null),
  };
}

export function supertrend(candles: readonly Candle[], length = 10, multiplier = 3): { value: Series; up: boolean[] } {
  const value: Series = [];
  const up: boolean[] = [];
  let atr = 0;
  let upper = 0;
  let lower = 0;
  candles.forEach((c, i) => {
    const pc = i ? candles[i - 1].c : c.c;
    const tr = Math.max(c.h - c.l, Math.abs(c.h - pc), Math.abs(c.l - pc));
    atr = i < length ? (atr * i + tr) / (i + 1) : (atr * (length - 1) + tr) / length;
    if (i < length - 1) { value.push(null); up.push(true); return; }
    const mid = (c.h + c.l) / 2;
    const ub = mid + multiplier * atr;
    const lb = mid - multiplier * atr;
    const first = i === length - 1;
    upper = first || ub < upper || pc > upper ? ub : upper;
    lower = first || lb > lower || pc < lower ? lb : lower;
    const rising = first ? c.c >= mid : up[i - 1] ? c.c >= lower : c.c > upper;
    up.push(rising);
    value.push(rising ? lower : upper);
  });
  return { value, up };
}

export function obv(candles: readonly Candle[]): number[] {
  let total = 0;
  return candles.map((c, i) => {
    if (i) total += c.c > candles[i - 1].c ? c.v : c.c < candles[i - 1].c ? -c.v : 0;
    return total;
  });
}

export function ema(values: Series, n: number): Series {
  const k = 2 / (n + 1);
  let prev: number | null = null;
  return values.map((x, i) => {
    if (x == null || i < n - 1) return null;
    prev = prev == null ? average(values.slice(0, i + 1), n)[i] : prev + k * (x - prev);
    return prev;
  });
}

function trueRange(candles: readonly Candle[]): number[] {
  return candles.map((c, i) => (i ? Math.max(c.h - c.l, Math.abs(c.h - candles[i - 1].c), Math.abs(c.l - candles[i - 1].c)) : c.h - c.l));
}

export function atr(candles: readonly Candle[], n = 14): Series {
  const tr = trueRange(candles);
  let prev = 0;
  return tr.map((x, i) => {
    if (i < n - 1) return null;
    prev = i === n - 1 ? tr.slice(0, n).reduce((a, b) => a + b, 0) / n : (prev * (n - 1) + x) / n;
    return prev;
  });
}

export function keltner(candles: readonly Candle[], emaLength = 20, atrLength = 10, multiplier = 2, values: Series = source(candles)): { upper: Series; mid: Series; lower: Series } {
  const mid = ema(values, emaLength);
  const range = atr(candles, atrLength);
  const band = (sign: number): Series => mid.map((m, i) => (m == null || range[i] == null ? null : m + sign * multiplier * range[i]!));
  return { upper: band(1), mid, lower: band(-1) };
}

export function donchian(candles: readonly Candle[], length = 20): { upper: Series; mid: Series; lower: Series } {
  const x = candles.map((_, i) => extremes(candles, i, length));
  return { upper: x.map((e) => e && e[0]), mid: x.map((e) => e && (e[0] + e[1]) / 2), lower: x.map((e) => e && e[1]) };
}

export function cci(candles: readonly Candle[], length = 20): Series {
  const tp = candles.map((c) => (c.h + c.l + c.c) / 3);
  return tp.map((x, i) => {
    if (i < length - 1) return null;
    const win = tp.slice(i - length + 1, i + 1);
    const mean = win.reduce((a, b) => a + b, 0) / length;
    const dev = win.reduce((a, b) => a + Math.abs(b - mean), 0) / length;
    return dev === 0 ? 0 : (x - mean) / (0.015 * dev);
  });
}

export function williamsR(candles: readonly Candle[], length = 14): Series {
  return candles.map((c, i) => {
    const x = extremes(candles, i, length);
    if (!x) return null;
    return x[0] === x[1] ? -50 : ((x[0] - c.c) / (x[0] - x[1])) * -100;
  });
}

export function mfi(candles: readonly Candle[], length = 14): Series {
  const tp = candles.map((c) => (c.h + c.l + c.c) / 3);
  return candles.map((_, i) => {
    if (i < length) return null;
    let pos = 0;
    let neg = 0;
    for (let k = i - length + 1; k <= i; k++) {
      const flow = tp[k] * candles[k].v;
      if (tp[k] > tp[k - 1]) pos += flow;
      else if (tp[k] < tp[k - 1]) neg += flow;
    }
    if (pos === 0 && neg === 0) return 50;
    return neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
  });
}

export function parabolicSar(candles: readonly Candle[], step = 0.02, max = 0.2): { value: Series; up: boolean[] } {
  const value: Series = [];
  const up: boolean[] = [];
  let rising = true;
  let sar = 0;
  let ep = 0;
  let af = step;
  candles.forEach((c, i) => {
    if (i === 0) { value.push(null); up.push(true); return; }
    const p = candles[i - 1];
    if (i === 1) {
      rising = c.c >= p.c;
      sar = rising ? p.l : p.h;
      ep = rising ? c.h : c.l;
    } else {
      sar += af * (ep - sar);
      if (rising) {
        sar = Math.min(sar, p.l, candles[i - 2].l);
        if (c.l < sar) { rising = false; sar = ep; ep = c.l; af = step; }
        else if (c.h > ep) { ep = c.h; af = Math.min(af + step, max); }
      } else {
        sar = Math.max(sar, p.h, candles[i - 2].h);
        if (c.h > sar) { rising = true; sar = ep; ep = c.h; af = step; }
        else if (c.l < ep) { ep = c.l; af = Math.min(af + step, max); }
      }
    }
    value.push(sar);
    up.push(rising);
  });
  return { value, up };
}

function weighted(values: Series, n: number): Series {
  const den = (n * (n + 1)) / 2;
  return values.map((_, i) => {
    if (i < n - 1) return null;
    let sum = 0;
    for (let k = 0; k < n; k++) {
      const v = values[i - k];
      if (v == null) return null;
      sum += v * (n - k);
    }
    return sum / den;
  });
}

export function wma(candles: readonly Candle[], length = 20): Series {
  return weighted(candles.map((c) => c.c), length);
}

export function hma(candles: readonly Candle[], length = 20): Series {
  return hull(source(candles), length);
}

function hull(closes: Series, length: number): Series {
  const half = weighted(closes, Math.max(1, Math.floor(length / 2)));
  const full = weighted(closes, length);
  return weighted(half.map((h, i) => (h == null || full[i] == null ? null : 2 * h - full[i]!)), Math.max(1, Math.floor(Math.sqrt(length))));
}

export function vwma(candles: readonly Candle[], length = 20, values: readonly number[] = source(candles)): Series {
  return candles.map((_, i) => {
    if (i < length - 1) return null;
    let pv = 0;
    let vol = 0;
    for (let k = i - length + 1; k <= i; k++) { pv += values[k] * candles[k].v; vol += candles[k].v; }
    return vol ? pv / vol : null;
  });
}

export function zigzag(candles: readonly Candle[], percent = 5): Series {
  const out: Series = candles.map(() => null);
  if (!candles.length) return out;
  const r = percent / 100;
  let dir = 0;
  let hi = 0;
  let lo = 0;
  let ext = 0;
  candles.forEach((c, i) => {
    if (dir === 0) {
      if (c.h > candles[hi].h) hi = i;
      if (c.l < candles[lo].l) lo = i;
      if (candles[hi].h >= candles[lo].l * (1 + r) && lo < hi) { out[lo] = candles[lo].l; dir = 1; ext = hi; }
      else if (candles[lo].l <= candles[hi].h * (1 - r) && hi < lo) { out[hi] = candles[hi].h; dir = -1; ext = lo; }
    } else if (dir === 1) {
      if (c.h > candles[ext].h) ext = i;
      else if (c.l <= candles[ext].h * (1 - r)) { out[ext] = candles[ext].h; dir = -1; ext = i; }
    } else {
      if (c.l < candles[ext].l) ext = i;
      else if (c.h >= candles[ext].l * (1 + r)) { out[ext] = candles[ext].l; dir = 1; ext = i; }
    }
  });
  if (dir) out[ext] = dir === 1 ? candles[ext].h : candles[ext].l;
  return out;
}

export function linearRegression(candles: readonly Candle[], length = 100, deviations = 2, values: readonly number[] = source(candles)): { upper: Series; mid: Series; lower: Series } {
  const n = candles.length;
  const mid: Series = candles.map(() => null);
  const upper: Series = candles.map(() => null);
  const lower: Series = candles.map(() => null);
  if (length < 2 || n < length) return { upper, mid, lower };
  const ys = values.slice(n - length);
  const sx = ((length - 1) * length) / 2;
  const sxx = ((length - 1) * length * (2 * length - 1)) / 6;
  const sy = ys.reduce((a, b) => a + b, 0);
  const sxy = ys.reduce((a, y, x) => a + x * y, 0);
  const slope = (length * sxy - sx * sy) / (length * sxx - sx * sx);
  const base = (sy - slope * sx) / length;
  const dev = Math.sqrt(ys.reduce((a, y, x) => a + (y - base - slope * x) ** 2, 0) / length);
  ys.forEach((_, x) => {
    const line = base + slope * x;
    mid[n - length + x] = line;
    upper[n - length + x] = line + deviations * dev;
    lower[n - length + x] = line - deviations * dev;
  });
  return { upper, mid, lower };
}

export function adx(candles: readonly Candle[], length = 14): Series {
  return dmi(candles, length).adx;
}

export function dmi(candles: readonly Candle[], length = 14): { plus: Series; minus: Series; adx: Series } {
  const out: Series = candles.map(() => null);
  const plusDi: Series = candles.map(() => null);
  const minusDi: Series = candles.map(() => null);
  let tr = 0;
  let plus = 0;
  let minus = 0;
  let avg: number | null = null;
  let dxSum = 0;
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const p = candles[i - 1];
    const up = c.h - p.h;
    const down = p.l - c.l;
    const t = Math.max(c.h - c.l, Math.abs(c.h - p.c), Math.abs(c.l - p.c));
    const pdm = up > down && up > 0 ? up : 0;
    const mdm = down > up && down > 0 ? down : 0;
    if (i <= length) { tr += t; plus += pdm; minus += mdm; } else { tr += t - tr / length; plus += pdm - plus / length; minus += mdm - minus / length; }
    if (i < length) continue;
    plusDi[i] = tr ? (100 * plus) / tr : 0;
    minusDi[i] = tr ? (100 * minus) / tr : 0;
    const sum = plus + minus;
    const dx = tr && sum ? (100 * Math.abs(plus - minus)) / sum : 0;
    if (i < 2 * length - 1) { dxSum += dx; continue; }
    avg = avg == null ? (dxSum + dx) / length : (avg * (length - 1) + dx) / length;
    out[i] = avg;
  }
  return { plus: plusDi, minus: minusDi, adx: out };
}

export function rsiSeries(candles: readonly Candle[], length = 14, values: number[] = source(candles)): Series {
  return rsi(values, length).map((x) => (Number.isNaN(x) ? null : x));
}

export function macd(candles: readonly Candle[], fast = 12, slow = 26, signal = 9, closes: Series = source(candles)): { line: Series; signal: Series; hist: Series } {
  const f = ema(closes, fast);
  const s = ema(closes, slow);
  const line = f.map((x, i) => (x == null || s[i] == null ? null : x - s[i]!));
  const sig = ema(line, signal);
  return { line, signal: sig, hist: line.map((x, i) => (x == null || sig[i] == null ? null : x - sig[i]!)) };
}

export function stochRsi(candles: readonly Candle[], rsiLength = 14, stochLength = 14, smoothK = 3, smoothD = 3, values: number[] = source(candles)): { k: Series; d: Series } {
  const strength = rsiSeries(candles, rsiLength, values);
  const raw: Series = strength.map((x, i) => {
    if (x == null || i < stochLength - 1) return null;
    const win = strength.slice(i - stochLength + 1, i + 1);
    if (win.some((v) => v == null)) return null;
    const hi = Math.max(...(win as number[]));
    const lo = Math.min(...(win as number[]));
    return hi === lo ? 50 : ((x - lo) / (hi - lo)) * 100;
  });
  const k = average(raw, smoothK);
  return { k, d: average(k, smoothD) };
}

export function aroon(candles: readonly Candle[], length = 25): { up: Series; down: Series } {
  const up: Series = [];
  const down: Series = [];
  candles.forEach((_, i) => {
    if (i < length) { up.push(null); down.push(null); return; }
    let hi = i - length;
    let lo = i - length;
    for (let k = i - length; k <= i; k++) {
      if (candles[k].h >= candles[hi].h) hi = k;
      if (candles[k].l <= candles[lo].l) lo = k;
    }
    up.push((100 * (length - (i - hi))) / length);
    down.push((100 * (length - (i - lo))) / length);
  });
  return { up, down };
}

export function cmf(candles: readonly Candle[], length = 20): Series {
  const flow = candles.map((c) => (c.h === c.l ? 0 : ((c.c - c.l - (c.h - c.c)) / (c.h - c.l)) * c.v));
  return candles.map((_, i) => {
    if (i < length - 1) return null;
    let mf = 0;
    let vol = 0;
    for (let k = i - length + 1; k <= i; k++) { mf += flow[k]; vol += candles[k].v; }
    return vol ? mf / vol : 0;
  });
}

export function roc(candles: readonly Candle[], length = 9, values: readonly number[] = source(candles)): Series {
  return values.map((x, i) => {
    const prev = i >= length ? values[i - length] : 0;
    return prev ? ((x - prev) / prev) * 100 : null;
  });
}

type Band = { upper: number; lower: number; mid: number } | null;

function bands(values: Series, length: number, multiplier: number): Band[] {
  return average(values, length).map((m, i) => {
    if (m == null) return null;
    let sq = 0;
    for (let k = i - length + 1; k <= i; k++) sq += (values[k]! - m) ** 2;
    const dev = multiplier * Math.sqrt(sq / length);
    return { upper: m + dev, lower: m - dev, mid: m };
  });
}

export function bollingerPercent(values: Series, length = 20, multiplier = 2): Series {
  return bands(values, length, multiplier).map((b, i) => (b && b.upper > b.lower ? (values[i]! - b.lower) / (b.upper - b.lower) : null));
}

export function bollingerWidth(values: Series, length = 20, multiplier = 2): Series {
  return bands(values, length, multiplier).map((b) => (b && b.mid ? ((b.upper - b.lower) / b.mid) * 100 : null));
}

const minus = (a: Series, b: Series, scale = 1): Series => a.map((x, i) => (x == null || b[i] == null ? null : x - scale * b[i]!));

export function awesome(candles: readonly Candle[], fast = 5, slow = 34): Series {
  const mid = source(candles, 4);
  return minus(average(mid, fast), average(mid, slow));
}

export function trix(values: Series, length = 18): Series {
  const e3 = ema(ema(ema(values, length), length), length);
  return e3.map((x, i) => (x == null || !e3[i - 1] ? null : ((x - e3[i - 1]!) / e3[i - 1]!) * 100));
}

export function tsi(values: Series, long = 25, short = 13, signal = 13): { value: Series; signal: Series } {
  const m = values.map((x, i) => (x == null || i === 0 || values[i - 1] == null ? null : x - values[i - 1]!));
  const num = ema(ema(m, long), short);
  const den = ema(ema(m.map((x) => (x == null ? null : Math.abs(x))), long), short);
  const value = num.map((x, i) => (x == null || !den[i] ? null : (100 * x) / den[i]!));
  return { value, signal: ema(value, signal) };
}

export function vortex(candles: readonly Candle[], length = 14): { plus: Series; minus: Series } {
  const tr = trueRange(candles);
  const plus: Series = [];
  const neg: Series = [];
  candles.forEach((_, i) => {
    if (i < length) { plus.push(null); neg.push(null); return; }
    let up = 0, down = 0, range = 0;
    for (let k = i - length + 1; k <= i; k++) {
      up += Math.abs(candles[k].h - candles[k - 1].l);
      down += Math.abs(candles[k].l - candles[k - 1].h);
      range += tr[k];
    }
    plus.push(range ? up / range : null);
    neg.push(range ? down / range : null);
  });
  return { plus, minus: neg };
}

export function choppiness(candles: readonly Candle[], length = 14): Series {
  const tr = trueRange(candles);
  return candles.map((_, i) => {
    const x = extremes(candles, i, length);
    if (!x || x[0] === x[1] || length < 2) return null;
    let sum = 0;
    for (let k = i - length + 1; k <= i; k++) sum += tr[k];
    return (100 * Math.log10(sum / (x[0] - x[1]))) / Math.log10(length);
  });
}

export function historicalVolatility(values: Series, length = 10, periods = 252): Series {
  const r = values.map((x, i) => (x && i && values[i - 1] ? Math.log(x / values[i - 1]!) : null));
  const mean = average(r, length);
  return mean.map((m, i) => {
    if (m == null) return null;
    let sq = 0;
    for (let k = i - length + 1; k <= i; k++) sq += (r[k]! - m) ** 2;
    return 100 * Math.sqrt(sq / length) * Math.sqrt(periods);
  });
}

export function accumulationDistribution(candles: readonly Candle[]): number[] {
  let total = 0;
  return candles.map((c) => (total += c.h === c.l ? 0 : ((c.c - c.l - (c.h - c.c)) / (c.h - c.l)) * c.v));
}

export function dema(values: Series, length = 20): Series {
  const e1 = ema(values, length);
  return minus(e1.map((x) => (x == null ? null : 2 * x)), ema(e1, length));
}

export function tema(values: Series, length = 20): Series {
  const e1 = ema(values, length);
  const e2 = ema(e1, length);
  const e3 = ema(e2, length);
  return e1.map((x, i) => (x == null || e2[i] == null || e3[i] == null ? null : 3 * x - 3 * e2[i]! + e3[i]!));
}

export function kama(values: Series, length = 10, fast = 2, slow = 30): Series {
  const f = 2 / (fast + 1);
  const sl = 2 / (slow + 1);
  let prev: number | null = null;
  return values.map((x, i) => {
    if (x == null || i < length) return (prev = null);
    let noise = 0;
    for (let k = i - length + 1; k <= i; k++) {
      if (values[k] == null || values[k - 1] == null) return (prev = null);
      noise += Math.abs(values[k]! - values[k - 1]!);
    }
    if (prev == null) return (prev = x);
    const er = noise ? Math.abs(x - values[i - length]!) / noise : 0;
    return (prev += (er * (f - sl) + sl) ** 2 * (x - prev));
  });
}

function smma(values: Series, n: number): Series {
  let prev: number | null = null;
  return average(values, n).map((seed, i) => (prev = prev == null ? seed : (prev * (n - 1) + values[i]!) / n));
}

export function alligator(candles: readonly Candle[], jaw = 13, teeth = 8, lips = 5, jawShift = 8, teethShift = 5, lipsShift = 3): { jaw: Series; teeth: Series; lips: Series } {
  const mid = source(candles, 4);
  const ahead = (s: Series, shift: number): Series => [...Array.from({ length: shift }, () => null), ...s];
  return { jaw: ahead(smma(mid, jaw), jawShift), teeth: ahead(smma(mid, teeth), teethShift), lips: ahead(smma(mid, lips), lipsShift) };
}

export function fractals(candles: readonly Candle[], periods = 2): { up: Series; down: Series } {
  const peak = (i: number, f: (c: Candle) => number, sign: number) => {
    if (i < periods || i + periods >= candles.length) return null;
    for (let k = i - periods; k <= i + periods; k++) if (k !== i && sign * (f(candles[k]) - f(candles[i])) >= 0) return null;
    return f(candles[i]);
  };
  return { up: candles.map((_, i) => peak(i, (c) => c.h, 1)), down: candles.map((_, i) => peak(i, (c) => c.l, -1)) };
}

export function correlation(a: Series, b: Series, length = 20): Series {
  return a.map((_, i) => {
    if (i < length - 1) return null;
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let k = i - length + 1; k <= i; k++) {
      const x = a[k], y = b[k];
      if (x == null || y == null) return null;
      sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y;
    }
    const den = Math.sqrt((length * saa - sa * sa) * (length * sbb - sb * sb));
    return den ? (length * sab - sa * sb) / den : null;
  });
}

export interface Pivot { p: number; r1: number; r2: number; s1: number; s2: number }

function pivotLevels(type: PivotType, h: number, l: number, close: number): Pivot {
  const range = h - l;
  if (type === "fibonacci") {
    const p = (h + l + close) / 3;
    return { p, r1: p + 0.382 * range, r2: p + 0.618 * range, s1: p - 0.382 * range, s2: p - 0.618 * range };
  }
  if (type === "camarilla") {
    return { p: (h + l + close) / 3, r1: close + (range * 1.1) / 12, r2: close + (range * 1.1) / 6, s1: close - (range * 1.1) / 12, s2: close - (range * 1.1) / 6 };
  }
  if (type === "woodie") {
    const p = (h + l + 2 * close) / 4;
    return { p, r1: 2 * p - l, s1: 2 * p - h, r2: p + range, s2: p - range };
  }
  const p = (h + l + close) / 3;
  return { p, r1: 2 * p - l, s1: 2 * p - h, r2: p + range, s2: p - range };
}

export function pivots(candles: readonly Candle[], period: (t: number) => number, type: PivotType = "classic"): (Pivot | null)[] {
  let current: Pivot | null = null;
  let key: number | null = null;
  let h = -Infinity;
  let l = Infinity;
  let close = 0;
  return candles.map((c) => {
    const k = period(c.t);
    if (key != null && k !== key) {
      current = pivotLevels(type, h, l, close);
      h = -Infinity;
      l = Infinity;
    }
    key = k;
    h = Math.max(h, c.h);
    l = Math.min(l, c.l);
    close = c.c;
    return current;
  });
}

export function pivotPeriod(interval: string, gmtoffset: number): (t: number) => number {
  if (isIntraday(interval)) return (t) => Math.floor((t + gmtoffset) / 86400);
  const date = (t: number) => new Date((t + gmtoffset) * 1000);
  if (intervalSpec(interval)?.unit === "d") return (t) => date(t).getUTCFullYear() * 12 + date(t).getUTCMonth();
  return (t) => date(t).getUTCFullYear();
}

export const PANE_STUDIES: readonly SettingGroup[] = ["stoch", "cci", "willr", "mfi", "stochrsi", "aroon", "cmf", "roc", "rsi_study", "macd_study", "atr", "adx", "dmi", "bbpct", "bbw", "ao", "trix", "tsi", "vortex", "chop", "hv", "ad", "correl"];
export const CENTERED_STUDIES: readonly SettingGroup[] = ["roc", "cmf", "macd_study", "ao", "trix", "tsi"];
export const AUTOSCALE_STUDIES: readonly SettingGroup[] = ["atr", "bbpct", "bbw", "vortex", "hv", "ad"];

const sides = (r: { value: Series; up: boolean[] }) => ({ value: r.value, up: r.value.map((x, i) => (r.up[i] ? x : null)), down: r.value.map((x, i) => (r.up[i] ? null : x)) });

export function computeStudy(study: SettingGroup, candles: readonly Candle[], p: Record<string, number>, input?: Series, other?: Series | null): Record<string, Series> {
  const price = source(candles, p.source);
  const series = input ?? price;
  switch (study) {
    case "stoch": return stochastic(candles, p.k, p.smooth, p.d);
    case "ichimoku": return ichimoku(candles, p.conversion, p.base, p.spanB, p.displacement);
    case "supertrend": return sides(supertrend(candles, p.length, p.multiplier));
    case "keltner": return keltner(candles, p.ema, p.atr, p.multiplier, price);
    case "donchian": return donchian(candles, p.length);
    case "psar": return sides(parabolicSar(candles, p.step, p.max));
    case "linreg": return linearRegression(candles, p.length, p.deviations, price);
    case "stochrsi": return stochRsi(candles, p.rsi, p.stoch, p.k, p.d, price);
    case "aroon": return aroon(candles, p.length);
    case "macd_study": return macd(candles, p.fast, p.slow, p.signal, price);
    case "cci": return { value: cci(candles, p.length) };
    case "willr": return { value: williamsR(candles, p.length) };
    case "mfi": return { value: mfi(candles, p.length) };
    case "sma": return { value: average(series, p.length) };
    case "ema": return { value: ema(series, p.length) };
    case "wma": return { value: weighted(series, p.length) };
    case "hma": return { value: hull(series, p.length) };
    case "vwma": return { value: vwma(candles, p.length, price) };
    case "zigzag": return { value: zigzag(candles, p.percent) };
    case "cmf": return { value: cmf(candles, p.length) };
    case "roc": return { value: roc(candles, p.length, price) };
    case "rsi_study": return { value: rsiSeries(candles, p.length, price) };
    case "atr": return { value: atr(candles, p.length) };
    case "adx": return { value: adx(candles, p.length) };
    case "dmi": { const d = dmi(candles, p.length); return { plus: d.plus, minus: d.minus }; }
    case "bbpct": return { value: bollingerPercent(price, p.length, p.multiplier) };
    case "bbw": return { value: bollingerWidth(price, p.length, p.multiplier) };
    case "ao": return { value: awesome(candles, p.fast, p.slow) };
    case "trix": return { value: trix(price, p.length) };
    case "tsi": return tsi(price, p.long, p.short, p.signal);
    case "vortex": return vortex(candles, p.length);
    case "chop": return { value: choppiness(candles, p.length) };
    case "hv": return { value: historicalVolatility(price, p.length, p.periods) };
    case "ad": return { value: accumulationDistribution(candles) };
    case "dema": return { value: dema(series, p.length) };
    case "tema": return { value: tema(series, p.length) };
    case "kama": return { value: kama(series, p.length, p.fast, p.slow) };
    case "alligator": return alligator(candles, p.jaw, p.teeth, p.lips, p.jawShift, p.teethShift, p.lipsShift);
    case "fractals": return fractals(candles, p.periods);
    case "correl": return { value: correlation(price, other ?? [], p.length) };
  }
}

export function onHigherTimeframe(candles: readonly Candle[], index: readonly number[], compute: (c: Candle[]) => Record<string, Series>, window = 300): Record<string, Series> {
  const out: Record<string, Series> = {};
  const done: Candle[] = [];
  let bar: Candle | null = null;
  candles.forEach((c, i) => {
    if (bar && index[i] !== index[i - 1]) { done.push(bar); bar = null; }
    bar = bar ? { ...bar, h: Math.max(bar.h, c.h), l: Math.min(bar.l, c.l), c: c.c, v: bar.v + c.v } : { ...c };
    const tail = done.slice(Math.max(0, done.length - window));
    for (const [key, s] of Object.entries(compute([...tail, bar]))) (out[key] ??= candles.map(() => null))[i] = s[tail.length] ?? null;
  });
  return out;
}

export function studyTimeframe(tf: string, chartInterval: string | undefined): string | null {
  const a = intervalSpec(tf);
  const b = chartInterval ? intervalSpec(chartInterval) : null;
  return a && b && a.seconds > b.seconds ? tf : null;
}

export function instanceOutput(inst: StudyInstance, candles: readonly Candle[], interval?: string, frame?: Frame, other?: Series | null): Record<string, Series> {
  const tf = frame ? studyTimeframe(inst.tf, interval) : null;
  const run = (c: readonly Candle[]) => computeStudy(inst.study, c, inst.params, undefined, other);
  return tf && frame ? onHigherTimeframe(candles, bucketIndex(candles, tf, frame), run) : run(candles);
}

const mainSeries = (r: Record<string, Series>): Series => r.value ?? r.mid ?? r.line ?? r.k ?? Object.values(r)[0] ?? [];

export function instanceOutputs(insts: readonly StudyInstance[], candles: readonly Candle[], interval?: string, frame?: Frame, others: readonly (Series | null)[] = []) {
  const base = new Map<string, { inst: StudyInstance; r: Record<string, Series> }>();
  for (const inst of insts) if (!inst.input) base.set(inst.key, { inst, r: instanceOutput(inst, candles, interval, frame, inst.study === "correl" ? others[inst.params.symbol - 1] : null) });
  return insts.map((inst): { inst: StudyInstance; r: Record<string, Series>; parent?: StudyInstance } => {
    const done = base.get(inst.key);
    if (done) return done;
    const parent = base.get(inst.input!);
    if (!parent) {
      const { input: _, ...plain } = inst;
      return { inst: plain, r: instanceOutput(plain, candles, interval, frame) };
    }
    return { inst, r: computeStudy(inst.study, candles, inst.params, mainSeries(parent.r)), parent: parent.inst };
  });
}
