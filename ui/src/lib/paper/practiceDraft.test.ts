import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { decide } from "./practice";
import { BARS_KEY, dropBars, keepBars, MAX_AGE, MAX_BARS, restoreRun, type Running } from "./practiceDraft";
import type { Chart } from "../types";

const data = new Map<string, string>();
beforeEach(() => {
  data.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const chart = (n: number) => ({ interval: "1d", meta: { symbol: "NVDA" }, candles: Array.from({ length: n }, (_, i) => ({ t: i, o: 1, h: 1, l: 1, c: 1, v: 1 })) }) as unknown as Chart;
const exercise = { setup: { scope: "watchlist", interval: "1d", range: "1y" }, symbol: "NVDA", name: "NVIDIA", start: 60, volatile: false, trade: null, ended: false } as Running["exercise"];
const run = (over: Partial<Running> = {}): Running => ({ at: 7, chart: "AAPL", exercise, cursor: 65, total: 100, quiz: null, drawings: [], ...over });
const back = (over: Partial<Running> = {}, symbol = "AAPL", now = 8) => restoreRun(run(over), symbol, now);

it("brings a running exercise back at the same bar, paused", () => {
  keepBars(chart(100), 7);
  expect(back()).toEqual({ run: run(), base: chart(100), state: { total: 100, start: 60, cursor: 65, playing: false, speed: 1, elapsed: 0 } });
  const traded = { ...exercise, trade: decide("long", 62) };
  expect(back({ exercise: traded })?.run.exercise.trade).toEqual(traded.trade);
});

it("drops an exercise that is finished, old, or from another symbol", () => {
  keepBars(chart(100), 7);
  expect(back({ exercise: { ...exercise, ended: true } })).toBeNull();
  expect(back({}, "MSFT")).toBeNull();
  expect(back({ exercise: { ...exercise, symbol: "TSLA" } })).toBeNull();
  expect(back({}, "AAPL", 8 + MAX_AGE)).toBeNull();
  expect(back({ at: 6 })).toBeNull();
});

it("drops missing, oversized and damaged data", () => {
  expect(back()).toBeNull();
  expect(restoreRun(null, "AAPL")).toBeNull();
  keepBars(chart(100), 7);
  expect(back({ cursor: 100 })).toBeNull();
  expect(back({ total: 101 })).toBeNull();
  expect(back({ quiz: { mode: "chart", kind: "x", start: 1, end: 200, choices: [] } as never })).toBeNull();
  dropBars();
  expect(back()).toBeNull();
  keepBars(chart(MAX_BARS / 10), 7);
  expect(data.has(BARS_KEY)).toBe(false);
  data.set(BARS_KEY, "{");
  expect(back()).toBeNull();
});
