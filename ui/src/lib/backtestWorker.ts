import { backtest, type Report, type Rules } from "./backtest";
import { runPine, type PineContext, type PineInputs } from "./pine";
import type { SessionClock } from "./strategy";
import type { Candle } from "./types";

export type BacktestJob = { id: number; candles: Candle[]; rules: Rules | string; inputs: PineInputs; ctx?: PineContext; clock: SessionClock };
export type BacktestDone = { id: number; report: Report | null; error: string | null };

self.onmessage = (e: MessageEvent<BacktestJob>) => {
  const { id, candles, rules, inputs, ctx, clock } = e.data;
  let done: BacktestDone;
  try {
    done = { id, report: typeof rules === "string" ? runPine(candles, rules, inputs, ctx) : backtest(candles, rules, clock), error: null };
  } catch (err) {
    done = { id, report: null, error: err instanceof Error ? err.message : String(err) };
  }
  postMessage(done);
};
