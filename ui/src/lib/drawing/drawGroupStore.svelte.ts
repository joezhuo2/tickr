import { cleanGroupTree, effectiveFlag, type GroupTree } from "./drawGroups";
import type { Drawing } from "../types";

const KEY = "tickr.drawingGroups";
const EMPTY: GroupTree = { groups: [], of: {} };

function load(): Record<string, GroupTree> {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {}).map(([s, t]) => [s, cleanGroupTree(t)]));
  } catch { return {}; }
}

const trees = $state(load());

export const groupTree = (symbol: string): GroupTree => trees[symbol] ?? EMPTY;

export const drawingFlag = (symbol: string, d: Drawing, flag: "hidden" | "locked") => effectiveFlag(groupTree(symbol), d, flag);

export function setGroupTree(symbol: string, next: GroupTree) {
  trees[symbol] = next;
  try { localStorage.setItem(KEY, JSON.stringify(trees)); } catch { /* storage unavailable */ }
}

export function pruneGroupTree(symbol: string, list: readonly Drawing[]) {
  const t = trees[symbol];
  if (!t) return;
  const ids = new Set(list.map((d) => d.id));
  const of = Object.fromEntries(Object.entries(t.of).filter(([id]) => ids.has(Number(id))));
  if (Object.keys(of).length !== Object.keys(t.of).length) setGroupTree(symbol, { ...t, of });
}

addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  const next = load();
  for (const s of Object.keys(trees)) if (!(s in next)) delete trees[s];
  Object.assign(trees, next);
});
