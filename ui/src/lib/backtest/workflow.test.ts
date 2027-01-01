import { describe, expect, it } from "vitest";
import { canAdvance, confirmReady, nextStage, stageHint, type Facts } from "./workflow";

const facts = (o: Partial<Facts> = {}): Facts => ({ saved: true, hasReport: false, optimized: false, grade: "", ...o });

describe("workflow", () => {
  it("walks the stages in order", () => {
    expect(nextStage("build")).toBe("backtest");
    expect(nextStage("audit")).toBe("ready");
    expect(nextStage("ready")).toBeNull();
  });

  it("unlocks each stage on its condition", () => {
    expect(canAdvance("build", facts({ saved: false }))).toBe(false);
    expect(canAdvance("build", facts())).toBe(true);
    expect(canAdvance("backtest", facts())).toBe(false);
    expect(canAdvance("backtest", facts({ hasReport: true }))).toBe(true);
    expect(canAdvance("optimize", facts())).toBe(false);
    expect(canAdvance("optimize", facts({ optimized: true }))).toBe(true);
    expect(canAdvance("audit", facts())).toBe(false);
    expect(canAdvance("audit", facts({ grade: "Fail" }))).toBe(false);
    expect(canAdvance("audit", facts({ grade: "Bronze" }))).toBe(true);
    expect(canAdvance("ready", facts({ grade: "Platinum" }))).toBe(false);
  });

  it("asks for confirmation below Gold", () => {
    expect(confirmReady("Silver")).toBe(true);
    expect(confirmReady("Gold")).toBe(false);
    expect(confirmReady("Platinum")).toBe(false);
  });

  it("hints what unlocks the next stage", () => {
    expect(stageHint("audit", facts())).toMatch(/Run an audit/);
    expect(stageHint("audit", facts({ grade: "Fail" }))).toMatch(/failed/);
    expect(stageHint("audit", facts({ grade: "Silver" }))).toMatch(/below Gold/);
  });
});
