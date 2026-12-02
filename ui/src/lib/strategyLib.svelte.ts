import { addStrategy, cleanStrategies, removeStrategy, updateStrategy, type SavedStrategy } from "./strategyLib";

export const STRATEGIES_KEY = "tickr.strategies";

function read(): unknown {
  try { return JSON.parse(localStorage.getItem(STRATEGIES_KEY) ?? "null"); } catch { return null; }
}

export const strategies = $state<{ list: SavedStrategy[] }>({ list: cleanStrategies(read()) });

export const pendingLoad = $state<{ strategy: SavedStrategy | null }>({ strategy: null });

addEventListener("storage", (e) => {
  if (e.key === STRATEGIES_KEY) strategies.list = cleanStrategies(read());
});

function write(list: SavedStrategy[]) {
  strategies.list = list;
  try { localStorage.setItem(STRATEGIES_KEY, JSON.stringify(list)); } catch { /* storage unavailable */ }
}

export function saveStrategy(partial: Partial<Omit<SavedStrategy, "id">>): number {
  const r = addStrategy(strategies.list, partial);
  write(r.list);
  return r.id;
}

export function patchStrategy(id: number, patch: Partial<Omit<SavedStrategy, "id" | "created">>) {
  write(updateStrategy(strategies.list, id, patch));
}

export function deleteStrategy(id: number) {
  write(removeStrategy(strategies.list, id));
}
