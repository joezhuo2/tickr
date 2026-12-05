import { MAX_SAVED, cleanHeatDefs, type HeatDef, type SavedHeatmap } from "./customHeatmap";

export const HEATMAPS_KEY = "tickr.heatmaps";

function read(): unknown {
  try { return JSON.parse(localStorage.getItem(HEATMAPS_KEY) ?? "null"); } catch { return null; }
}

export const heatmaps = $state<{ list: SavedHeatmap[] }>({ list: cleanHeatDefs(read()) });

addEventListener("storage", (e) => {
  if (e.key === HEATMAPS_KEY) heatmaps.list = cleanHeatDefs(read());
});

function write(list: SavedHeatmap[]) {
  heatmaps.list = list;
  try { localStorage.setItem(HEATMAPS_KEY, JSON.stringify(list)); } catch { /* storage unavailable */ }
}

export function saveHeatmap(def: HeatDef, id?: string): string | null {
  if (id && heatmaps.list.some((h) => h.id === id)) {
    write(heatmaps.list.map((h) => (h.id === id ? { ...def, id } : h)));
    return id;
  }
  if (heatmaps.list.length >= MAX_SAVED) return null;
  let next = Date.now().toString(36);
  while (heatmaps.list.some((h) => h.id === next)) next += "0";
  write([...heatmaps.list, { ...def, id: next }]);
  return next;
}

export function deleteHeatmap(id: string) {
  write(heatmaps.list.filter((h) => h.id !== id));
}
