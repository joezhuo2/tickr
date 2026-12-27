import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { roller } from "./roll";

beforeEach(() => void vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] }));
afterEach(() => void vi.useRealTimers());

const start = (still = false) => {
  const shown: number[] = [];
  return { shown, r: roller(10, (v) => shown.push(v), () => still) };
};

it("rolls to a new value and then stops its timer", () => {
  const { shown, r } = start();
  vi.advanceTimersByTime(5000);
  r.to(20);
  expect(shown).toEqual([]);
  vi.advanceTimersByTime(200);
  expect(shown.at(-1)).toBeGreaterThan(10);
  expect(shown.at(-1)).toBeLessThan(20);
  vi.advanceTimersByTime(400);
  expect(shown.at(-1)).toBe(20);
  expect(shown.length).toBeLessThanOrEqual(11);
  expect(vi.getTimerCount()).toBe(0);
});

it("shows streamed values at once", () => {
  const { shown, r } = start();
  vi.advanceTimersByTime(5000);
  r.to(20);
  vi.advanceTimersByTime(250);
  r.to(30);
  expect(shown.at(-1)).toBe(30);
  r.to(30);
  vi.advanceTimersByTime(250);
  r.to(31);
  expect(shown.at(-1)).toBe(31);
  vi.advanceTimersByTime(100);
  expect(vi.getTimerCount()).toBe(0);
});

it("does not roll when motion is off, for missing numbers or after it is stopped", () => {
  const off = start(true);
  off.r.to(20);
  expect(off.shown).toEqual([20]);
  const { shown, r } = start();
  r.to(NaN);
  expect(shown).toEqual([NaN]);
  vi.advanceTimersByTime(5000);
  r.to(5);
  expect(shown).toEqual([NaN, 5]);
  vi.advanceTimersByTime(5000);
  r.to(9);
  r.stop();
  vi.advanceTimersByTime(1000);
  expect(shown).toEqual([NaN, 5]);
  expect(vi.getTimerCount()).toBe(0);
});
