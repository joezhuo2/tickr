import { patchStrategy, strategies } from "./strategyLib.svelte";

export const research = $state<{ id: number | null }>({ id: null });

export function trackStrategy(id: number | null) {
  research.id = id;
}

export function tracked() {
  return strategies.list.find((s) => s.id === research.id) ?? null;
}

export function markOptimized() {
  const s = tracked();
  if (s?.stage === "optimize") patchStrategy(s.id, { stage: "audit" });
}

export function recordGrade(grade: string) {
  const s = tracked();
  if (s) patchStrategy(s.id, { grade, ...(s.stage === "optimize" ? { stage: "audit" as const } : {}) });
}
