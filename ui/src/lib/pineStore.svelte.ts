import type { PineInputs } from "./pine";
import { record, type PineStyles } from "./pineStyle";

const KEY = "tickr.pineIndicator";
const EXAMPLE = `//@version=6
indicator("Momentum", overlay=false)
len = input.int(10, "Length")
plot(ta.roc(close, len), "ROC", color=color.teal, style=plot.style_histogram)
plot(ta.ema(ta.roc(close, len), 9), "Signal", color=color.orange)
hline(0)
`;

type Saved = { on: boolean; script: string; inputs: PineInputs; styles: PineStyles };

function load(): Saved {
  let saved: Record<string, unknown> = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch { /* storage unavailable */ }
  return { on: saved.on === true, script: typeof saved.script === "string" ? saved.script : EXAMPLE, inputs: record(saved.inputs) as PineInputs, styles: record(saved.styles) as PineStyles };
}

export const pine = $state(load());

export function setPine(patch: Partial<Saved>) {
  Object.assign(pine, patch);
  try { localStorage.setItem(KEY, JSON.stringify(pine)); } catch { /* storage unavailable */ }
}
