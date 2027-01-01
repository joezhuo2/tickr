import { isCombo } from "./combo";
import type { Candle } from "../types";

export interface Dividend { t: number; amount: number }

export const canAdjust = (source: string | undefined, symbol: string | undefined) => source === "yahoo" && !!symbol && !isCombo(symbol);

export function cleanDividends(v: unknown): Dividend[] {
  return (Array.isArray(v) ? v : []).flatMap((d): Dividend[] => d && typeof d === "object" && Number.isFinite(d.t) && Number.isFinite(d.amount) && d.amount > 0 ? [{ t: d.t, amount: d.amount }] : []);
}

export function adjustCandles(candles: Candle[], dividends: readonly Dividend[]): Candle[] {
  const last = candles[candles.length - 1]?.t;
  if (last == null) return candles;
  const divs = [...new Map(dividends.filter((d) => d.t <= last && d.t > candles[0].t).map((d) => [d.t, d.amount])).entries()].sort((a, b) => b[0] - a[0]);
  if (!divs.length) return candles;
  const out = candles.slice();
  let factor = 1;
  let k = 0;
  for (let i = candles.length - 1; i >= 0; i--) {
    const c = candles[i];
    while (k < divs.length && c.t < divs[k][0]) {
      const r = 1 - divs[k][1] / c.c;
      if (r > 0 && r < 1) factor *= r;
      k++;
    }
    if (factor !== 1) out[i] = { ...c, o: c.o * factor, h: c.h * factor, l: c.l * factor, c: c.c * factor };
  }
  return out;
}
