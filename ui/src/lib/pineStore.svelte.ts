import { setPineSource } from "./chartAlerts";
import { dropHistory } from "./pineHistory";
import { addScript, cleanScripts, duplicateScript, migrateScripts, type PineScript } from "./pineScripts";

export const SCRIPTS_KEY = "tickr.pineScripts";
const OLD_KEY = "tickr.pineIndicator";

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; }
}

export const pineScripts = $state<{ list: PineScript[] }>({ list: migrateScripts(read(SCRIPTS_KEY), read(OLD_KEY)) });
setPineSource((id) => pineScripts.list.find((s) => s.id === id && s.on) ?? null);

export const pineEditor = $state<{ open: boolean; id: number | null }>({ open: false, id: null });

addEventListener("storage", (e) => {
  if (e.key === SCRIPTS_KEY) pineScripts.list = cleanScripts(read(SCRIPTS_KEY));
});

export function setPineScripts(list: PineScript[]) {
  pineScripts.list = list;
  try { localStorage.setItem(SCRIPTS_KEY, JSON.stringify(list)); } catch { /* storage unavailable */ }
}

export function updatePineScript(id: number, patch: Partial<Omit<PineScript, "id">>) {
  setPineScripts(pineScripts.list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
}

export function addPineScript(s: Partial<Omit<PineScript, "id">> = {}): number {
  const r = addScript(pineScripts.list, s);
  setPineScripts(r.list);
  return r.id;
}

export function duplicatePineScript(id: number): number {
  const r = duplicateScript(pineScripts.list, id);
  setPineScripts(r.list);
  return r.id;
}

export function removePineScript(id: number) {
  setPineScripts(pineScripts.list.filter((s) => s.id !== id));
  try { dropHistory(localStorage, id); } catch { /* storage unavailable */ }
}

export function openPineEditor(id?: number) {
  pineEditor.id = id ?? pineEditor.id ?? pineScripts.list[0]?.id ?? null;
  pineEditor.open = true;
}
