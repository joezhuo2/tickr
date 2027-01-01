import { slowRun, type Report, type Rules } from "./backtest";
import { runPine, type PineContext, type PineInputs } from "../pine/pine";
import type { SessionClock } from "../options/strategy";
import type { Candle } from "../types";
import { runRules } from "./vectorBacktest";

export type BacktestJob = { id: number; candles?: Candle[]; rules: Rules | string; inputs: PineInputs; base?: Rules | null; ctx?: PineContext; clock: SessionClock; intrabar?: Candle[]; useIntrabar?: boolean };
export type BacktestDone = { id: number; report: Report | null; unfiltered: number | null; error: string | null };

let bars: Candle[] = [];
let lower: Candle[] = [];

export function runJob(job: BacktestJob, candles: Candle[], intrabar?: Candle[]): BacktestDone {
  const { id, rules, inputs, base, ctx, clock } = job;
  try {
    const start = performance.now();
    const report = typeof rules === "string" ? runPine(candles, rules, inputs, intrabar ? { ...ctx, intrabar } : ctx) : runRules(candles, rules, clock, intrabar);
    report.ms = performance.now() - start;
    let unfiltered: number | null = null;
    if (base && !slowRun(candles.length, false)) {
      try {
        unfiltered = runRules(candles, base, clock, intrabar).count;
      } catch {}
    }
    return { id, report, unfiltered, error: null };
  } catch (err) {
    return { id, report: null, unfiltered: null, error: err instanceof Error ? err.message : String(err) };
  }
}

globalThis.onmessage = (e: MessageEvent<BacktestJob>) => {
  if (e.data.candles) bars = e.data.candles;
  if (e.data.intrabar) lower = e.data.intrabar;
  postMessage(runJob(e.data, bars, e.data.useIntrabar ? lower : undefined));
};
