import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keepSweep, keptSweep, MAX_KEPT, setupSig, SWEEP_KEY, type Sweep } from "./backtestKeep";

const data = new Map<string, string>();
beforeEach(() => {
  data.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

const sweep = (n: number): Sweep => ({
  params: [{ id: "entry:0", label: "Fast", value: 5, int: true }],
  rows: Array.from({ length: n }, (_, i) => ({ values: [i], total_return: 1.23456789 * i, profit_factor: i ? 1.5 : Infinity, sharpe: null, max_drawdown: 3.3333333, win_rate: 50, count: i })),
  skipped: 2,
});
const sig = (setup: unknown) => () => setupSig(setup);

it("gives a sweep back for the same symbol, interval and setup only", () => {
  keepSweep("AAPL|1d", setupSig({ entry: "a" }), sweep(3));
  expect(keptSweep("AAPL|1d", sig({ entry: "a" }))).toEqual(sweep(3));
  expect(keptSweep("MSFT|1d", sig({ entry: "a" }))).toBeNull();
  expect(keptSweep("AAPL|5m", sig({ entry: "a" }))).toBeNull();
  expect(keptSweep("AAPL|1d", sig({ entry: "b" }))).toBeNull();
});

it("keeps the largest allowed sweep, and drops the old one when a sweep is too large", () => {
  keepSweep("A|1d", "s", sweep(2500));
  expect(keptSweep("A|1d", () => "s")?.rows).toHaveLength(2500);
  keepSweep("A|1d", "s", { ...sweep(1), params: [{ id: "x", label: "y".repeat(MAX_KEPT), value: 1 }] });
  expect(data.has(SWEEP_KEY)).toBe(false);
});

it("ignores damaged data and full storage", () => {
  for (const bad of ["{", "7", '{"market":"A|1d"}', '{"market":"A|1d","sig":"s","params":[{"id":"x","label":"x"}],"rows":[[1,2]]}']) {
    data.set(SWEEP_KEY, bad);
    expect(keptSweep("A|1d", () => "s")).toBeNull();
  }
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("localStorage", { getItem: () => null, removeItem: () => {}, setItem: () => { throw new Error("QuotaExceededError"); } });
  expect(() => keepSweep("A|1d", "s", sweep(1))).not.toThrow();
});
