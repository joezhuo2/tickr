import { evaluate, type Exercise, type Setup } from "./practice";
import type { PracticeMode, Question, Score } from "./quiz";
import type { ReplayState } from "./replay";
import type { Chart, Drawing } from "../types";

export const PRACTICE_KEY = "tickr.practiceSession";
export const BARS_KEY = "tickr.practiceBars";
export const MAX_BARS = 200_000;
export const MAX_AGE = 86_400_000;

export interface Running {
  at: number;
  chart: string;
  exercise: Exercise;
  cursor: number;
  total: number;
  quiz: Question | null;
  drawings: Drawing[];
}

export interface Session {
  setup: Setup;
  mode: PracticeMode;
  score: Score;
  run: Running | null;
}

export function dropBars() {
  try {
    localStorage.removeItem(BARS_KEY);
  } catch {}
}

export function keepBars(base: Chart, at = Date.now()): number {
  dropBars();
  try {
    const text = JSON.stringify({ at, base });
    if (text.length <= MAX_BARS) localStorage.setItem(BARS_KEY, text);
  } catch (e) {
    console.warn("practice bars not kept", e);
  }
  return at;
}

export function restoreRun(run: Running | null | undefined, chart: string, now = Date.now()): { run: Running; base: Chart; state: ReplayState } | null {
  try {
    if (!run || run.chart !== chart || run.exercise.ended || now - run.at > MAX_AGE) return null;
    const { at, base } = JSON.parse(localStorage.getItem(BARS_KEY) ?? "null") as { at: number; base: Chart };
    const { cursor, total, exercise, quiz } = run;
    const bars = base.candles;
    const inside = (i: number) => Number.isInteger(i) && i >= 0 && i < bars.length;
    if (at !== run.at || base.meta.symbol !== exercise.symbol || !bars.every((c) => [c.t, c.o, c.h, c.l, c.c].every(Number.isFinite))) return null;
    if (![exercise.start, cursor, total - 1].every(inside) || cursor >= total || !Array.isArray(run.drawings)) return null;
    if (quiz && !(inside(quiz.start) && inside(quiz.end) && Array.isArray(quiz.choices))) return null;
    if (exercise.trade) evaluate(exercise.trade, bars, cursor);
    return { run, base, state: { total, start: exercise.start, cursor, playing: false, speed: 1, elapsed: 0 } };
  } catch {
    return null;
  }
}
