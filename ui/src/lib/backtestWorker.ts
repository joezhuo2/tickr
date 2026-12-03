import { backtest, slowRun, type Report, type Rules } from "./backtest";
import { runPine, type PineContext, type PineInputs } from "./pine";
import type { SessionClock } from "./strategy";
import type { Candle } from "./types";

export type BacktestJob = { id: number; candles?: Candle[]; rules: Rules | string; inputs: PineInputs; base?: Rules | null; ctx?: PineContext; clock: SessionClock };
export type BacktestDone = { id: number; report: Report | null; unfiltered: number | null; error: string | null };

let bars: Candle[] = [];

export function runJob(job: BacktestJob, candles: Candle[]): BacktestDone {
  const { id, rules, inputs, base, ctx, clock } = job;
  try {
    const report = typeof rules === "string" ? runPine(candles, rules, inputs, ctx) : backtest(candles, rules, clock);
    let unfiltered: number | null = null;
    if (base && !slowRun(candles.length, false)) {
      try {
        unfiltered = backtest(candles, base, clock).count;
      } catch {}
    }
    return { id, report, unfiltered, error: null };
  } catch (err) {
    return { id, report: null, unfiltered: null, error: err instanceof Error ? err.message : String(err) };
  }
}

globalThis.onmessage = (e: MessageEvent<BacktestJob>) => {
  if (e.data.candles) bars = e.data.candles;
  postMessage(runJob(e.data, bars));
};
