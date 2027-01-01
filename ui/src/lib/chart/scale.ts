import { niceTicks, num } from "../format";
import type { ChartScale } from "../types";

export function placeable(price: number, scale: ChartScale): boolean {
  return Number.isFinite(price) && (scale !== "log" || price > 0);
}

export function forward(price: number, lo: number, hi: number, scale: ChartScale): number {
  if (hi === lo) return 0.5;
  if (scale === "log" && price <= 0) return -1;
  return scale === "log"
    ? (Math.log10(price) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))
    : (price - lo) / (hi - lo);
}

export function inverse(position: number, lo: number, hi: number, scale: ChartScale): number {
  return scale === "log"
    ? 10 ** (Math.log10(lo) + position * (Math.log10(hi) - Math.log10(lo)))
    : lo + position * (hi - lo);
}

export function toY(price: number, lo: number, hi: number, scale: ChartScale, invert = false): number {
  const f = forward(price, lo, hi, scale);
  return invert ? f : 1 - f;
}

export function fromY(fraction: number, lo: number, hi: number, scale: ChartScale, invert = false): number {
  return inverse(invert ? fraction : 1 - fraction, lo, hi, scale);
}

export function percent(price: number, base: number): number {
  return (price - base) / Math.abs(base) * 100;
}

export function indexed(price: number, base: number): number {
  return price / base * 100;
}

export function scaleLabel(price: number, scale: ChartScale, base: number, digits?: number): string {
  if (scale === "indexed") return indexed(price, base).toFixed(1);
  if (scale !== "percent") return num(price, digits);
  const value = percent(price, base);
  return Math.abs(value) < 0.05 ? "0%" : `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
}

export function scaleTicks(lo: number, hi: number, scale: ChartScale, base: number, count = 4): number[] {
  if (scale === "percent") {
    return niceTicks(percent(lo, base), percent(hi, base), count).map((v) => base + v / 100 * Math.abs(base));
  }
  if (scale === "indexed") return niceTicks(indexed(lo, base), indexed(hi, base), count).map((v) => v / 100 * base);
  if (scale !== "log") return niceTicks(lo, hi, count);
  const span = Math.log10(hi) - Math.log10(lo);
  if (span < 0.3) return niceTicks(lo, hi, count);
  const stride = Math.max(1, Math.ceil(span / count));
  const multiples = span > count ? [1] : span > count / 2 ? [1, 5] : [1, 2, 5];
  const ticks: number[] = [];
  for (let exponent = Math.floor(Math.log10(lo)); exponent <= Math.ceil(Math.log10(hi)); exponent += stride) {
    for (const multiple of multiples) {
      const value = multiple * 10 ** exponent;
      if (value >= lo && value <= hi) ticks.push(value);
    }
  }
  return ticks;
}

export function fitScale(candles: number[], values: number[], requested: ChartScale, base: number) {
  const scale = requested === "log" && !candles.some((v) => v > 0 && Number.isFinite(v))
    || requested === "percent" && (!Number.isFinite(base) || base === 0)
    || requested === "indexed" && !(base > 0 && Number.isFinite(base)) ? "linear" : requested;
  let lo = Infinity;
  let hi = -Infinity;
  for (const list of [candles, values]) for (const value of list) {
    if (!Number.isFinite(value) || (scale === "log" && value <= 0)) continue;
    if (value < lo) lo = value;
    if (value > hi) hi = value;
  }
  if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
  if (scale === "log") {
    if (!(hi > lo)) { hi *= 1.01; lo /= 1.01; }
    const lower = inverse(-0.06, lo, hi, scale);
    hi = inverse(1.06, lo, hi, scale);
    lo = lower;
  } else {
    if (!(hi > lo)) { hi = lo + 1; lo -= 1; }
    const pad = (hi - lo) * 0.06;
    lo -= pad;
    hi += pad;
  }
  return { lo, hi, scale };
}

export function stretchRange(lo: number, hi: number, scale: ChartScale, factor: number) {
  const f = Math.min(50, Math.max(0.02, factor));
  const next = { lo: inverse(0.5 - f / 2, lo, hi, scale), hi: inverse(0.5 + f / 2, lo, hi, scale) };
  const size = Math.max(Math.abs(next.lo), Math.abs(next.hi));
  return size < 1e15 && next.hi - next.lo > size * 1e-7 && (scale !== "log" || next.lo > 0) ? next : { lo, hi };
}

export function shiftRange(lo: number, hi: number, scale: ChartScale, fraction: number) {
  return { lo: inverse(fraction, lo, hi, scale), hi: inverse(1 + fraction, lo, hi, scale) };
}

export interface Extreme { i: number; price: number }

export function visibleExtremes(candles: readonly { h: number; l: number; c: number }[], i0: number, i1: number, ohlc: boolean): { hi: Extreme; lo: Extreme } | null {
  let hi: Extreme | null = null;
  let lo: Extreme | null = null;
  for (let i = Math.max(0, i0); i <= Math.min(candles.length - 1, i1); i++) {
    const top = ohlc ? candles[i].h : candles[i].c;
    const bottom = ohlc ? candles[i].l : candles[i].c;
    if (Number.isFinite(top) && (!hi || top > hi.price)) hi = { i, price: top };
    if (Number.isFinite(bottom) && (!lo || bottom < lo.price)) lo = { i, price: bottom };
  }
  return hi && lo ? { hi, lo } : null;
}
