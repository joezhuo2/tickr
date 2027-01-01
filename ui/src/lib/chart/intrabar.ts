import { barStep, intrabarCover } from "../backtest/backtest";
import { intervalSpec, type Candle } from "../types";

export const INTRABAR_TFS = [
  { id: "1m", label: "1m", seconds: 60 },
  { id: "5m", label: "5m", seconds: 300 },
  { id: "15m", label: "15m", seconds: 900 },
  { id: "60m", label: "1h", seconds: 3600 },
] as const;

export type IntrabarTf = "auto" | (typeof INTRABAR_TFS)[number]["id"];
export interface IntrabarSetting {
  on: boolean;
  tf: IntrabarTf;
}
export interface IntrabarData {
  tf: string;
  bars: Candle[];
}

export const DEFAULT_INTRABAR: IntrabarSetting = { on: false, tf: "auto" };

export function tfLabel(tf: string): string {
  return INTRABAR_TFS.find((t) => t.id === tf)?.label ?? tf;
}

export function intrabarOptions(interval: string | undefined): (typeof INTRABAR_TFS)[number][] {
  const secs = interval ? (intervalSpec(interval)?.seconds ?? 0) : 0;
  return INTRABAR_TFS.filter((t) => t.seconds < secs);
}

export function restoreIntrabar(v: unknown): IntrabarSetting {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const tf = INTRABAR_TFS.some((t) => t.id === o.tf) ? (o.tf as IntrabarTf) : "auto";
  return { on: o.on === true, tf };
}

export function intrabarKey(setting: IntrabarSetting, symbol: string, interval: string, extended: boolean, candles: readonly Candle[]): string {
  return `${setting.tf}|${symbol}|${interval}|${extended}|${candles.length}|${candles[0]?.t}|${candles[candles.length - 1]?.t}`;
}

export async function loadIntrabar(fetch: (tf: string, start: number, end: number) => Promise<Candle[]>, candles: readonly Candle[], interval: string, setting: IntrabarSetting): Promise<IntrabarData | null> {
  if (!setting.on || !candles.length) return null;
  const options = intrabarOptions(interval).filter((t) => setting.tf === "auto" || t.id === setting.tf);
  if (!options.length) return null;
  const start = candles[0].t;
  const step = barStep(candles);
  const end = candles[candles.length - 1].t + step;
  let best: { data: IntrabarData; share: number } | null = null;
  for (const t of options) {
    let bars: Candle[] = [];
    try {
      bars = (await fetch(t.id, start, end)).slice().sort((a, b) => a.t - b.t);
    } catch {}
    const { covered, total } = intrabarCover(candles, bars, step);
    const share = total ? covered / total : 0;
    if (!best || share > best.share) best = { data: { tf: t.id, bars }, share };
    if (share >= 0.99) break;
  }
  return best?.data ?? null;
}

export const INTRABAR_HINT = "No lower-timeframe candles cover these dates, so every bar used its own open, high, low and close. Yahoo keeps 1m for about 7 days, 5m and 15m for about 60 days and 1h for about 730 days; import CSV candles for older dates.";

export function intrabarLine(cover: { covered: number; total: number } | undefined, tf: string | null): string | null {
  if (!cover) return null;
  const share = cover.total ? (cover.covered === cover.total ? 100 : Math.floor((cover.covered / cover.total) * 100)) : 0;
  return `Intrabar fills: ${tf ? `${tfLabel(tf)}, ` : ""}${share}% of bars covered`;
}
