import { atLeast } from "./audit";
import { STAGES, type Stage } from "./strategyLib";

export interface Facts {
  saved: boolean;
  hasReport: boolean;
  optimized: boolean;
  grade: string;
}

export const STAGE_LABEL: Record<Stage, string> = { build: "Build", backtest: "Backtest", optimize: "Optimize", audit: "Audit", ready: "Ready" };

export function nextStage(stage: Stage): Stage | null {
  return STAGES[STAGES.indexOf(stage) + 1] ?? null;
}

export function canAdvance(stage: Stage, f: Facts): boolean {
  if (stage === "build") return f.saved;
  if (stage === "backtest") return f.hasReport;
  if (stage === "optimize") return f.optimized;
  if (stage === "audit") return f.grade !== "" && f.grade !== "Fail";
  return false;
}

export function confirmReady(grade: string): boolean {
  return !atLeast(grade, "Gold");
}

export function stageHint(stage: Stage, f: Facts): string {
  if (stage === "build") return "Save the strategy to start its research workflow.";
  if (stage === "backtest") return f.hasReport ? "Backtest done." : "Run a backtest that takes at least one trade.";
  if (stage === "optimize") return "Apply a sweep result, or skip optimizing.";
  if (stage === "audit") {
    if (!f.grade) return "Run an audit to grade the strategy.";
    if (f.grade === "Fail") return "The audit failed: fix the warnings and audit again before marking it ready.";
    return confirmReady(f.grade) ? `Graded ${f.grade}, below Gold: you can still mark it ready.` : `Graded ${f.grade}: ready to mark ready.`;
  }
  return "Ready: the strategy is active.";
}
