const KEY = "tickr.pineIndicator";
const EXAMPLE = `//@version=6
indicator("Momentum", overlay=false)
len = input.int(10, "Length")
plot(ta.roc(close, len), "ROC", color=color.teal, style=plot.style_histogram)
plot(ta.ema(ta.roc(close, len), 9), "Signal", color=color.orange)
hline(0)
`;

function load(): { on: boolean; script: string } {
  let saved: Record<string, unknown> = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch { /* storage unavailable */ }
  return { on: saved.on === true, script: typeof saved.script === "string" ? saved.script : EXAMPLE };
}

export const pine = $state(load());

export function setPine(patch: Partial<{ on: boolean; script: string }>) {
  Object.assign(pine, patch);
  try { localStorage.setItem(KEY, JSON.stringify(pine)); } catch { /* storage unavailable */ }
}
