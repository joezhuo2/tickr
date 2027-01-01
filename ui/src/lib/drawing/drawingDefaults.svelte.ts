import { clampReward, cleanDrawingStyles, type DrawingStyles } from "./drawing";

const STYLES_KEY = "tickr.drawingStyles";

function loadStyles(): DrawingStyles {
  try { return cleanDrawingStyles(JSON.parse(localStorage.getItem(STYLES_KEY) ?? "null")); } catch { return cleanDrawingStyles(null); }
}

export const drawingStyles = $state(loadStyles());

export function setDrawingStyles(next: DrawingStyles) {
  Object.assign(drawingStyles, next);
  try { localStorage.setItem(STYLES_KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
}

addEventListener("storage", (e) => {
  if (e.key === STYLES_KEY) Object.assign(drawingStyles, loadStyles());
});

const REWARD_KEY = "tickr.rr";

function loadReward(): number {
  try { return clampReward(Number(localStorage.getItem(REWARD_KEY) ?? 2)); } catch { return 2; }
}

export const rr = $state({ reward: loadReward() });

export function setReward(v: number) {
  rr.reward = clampReward(v);
  try { localStorage.setItem(REWARD_KEY, String(rr.reward)); } catch { /* storage unavailable */ }
}

addEventListener("storage", (e) => {
  if (e.key === REWARD_KEY) rr.reward = loadReward();
});
