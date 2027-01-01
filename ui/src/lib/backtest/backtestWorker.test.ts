import { describe, expect, it } from "vitest";
import { DEFAULT_CLOCK } from "../options/strategy";
import { runJob } from "./backtestWorker";
import type { Candle } from "../types";

const candles: Candle[] = Array.from({ length: 60 }, (_, i) => {
  const c = 100 + 10 * Math.sin(i / 4);
  return { t: 1_700_000_000 + i * 86_400, o: c, h: c + 1, l: c - 1, c, v: 1 };
});
const rules = { entry: "close > sma(5)", exit: "close < sma(5)", stop_pct: null, target_pct: null };

describe("runJob", () => {
  it("counts the unfiltered entries next to the report only when filters were on", () => {
    const plain = runJob({ id: 1, rules, inputs: {}, clock: DEFAULT_CLOCK }, candles);
    expect(plain.report?.count).toBeGreaterThan(0);
    expect(plain.unfiltered).toBeNull();
    const gated = runJob({ id: 2, rules: { ...rules, entry: "close > sma(5) and close > 1000" }, inputs: {}, base: rules, clock: DEFAULT_CLOCK }, candles);
    expect(gated.report?.count).toBe(0);
    expect(gated.unfiltered).toBe(plain.report?.count);
  });

  it("returns the error instead of throwing", () => {
    const out = runJob({ id: 3, rules: { ...rules, entry: "close >" }, inputs: {}, clock: DEFAULT_CLOCK }, candles);
    expect(out.report).toBeNull();
    expect(out.error).toBeTruthy();
  });
});
