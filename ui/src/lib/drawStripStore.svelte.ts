import { cleanFavorites, cleanLastUsed, groupOf } from "./drawGroups";
import type { Tool } from "./drawTools";

export const DRAW_FAVORITES_KEY = "tickr.drawFavorites";
const LAST_KEY = "tickr.drawLastUsed";

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? "null"); } catch { return null; }
}

function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

export const drawStrip = $state({ favorites: cleanFavorites(read(DRAW_FAVORITES_KEY)), last: cleanLastUsed(read(LAST_KEY)) });

export function toggleDrawFavorite(tool: Tool) {
  drawStrip.favorites = drawStrip.favorites.includes(tool) ? drawStrip.favorites.filter((t) => t !== tool) : [...drawStrip.favorites, tool];
  write(DRAW_FAVORITES_KEY, drawStrip.favorites);
}

export function rememberTool(tool: Tool) {
  const g = groupOf(tool);
  if (!g || drawStrip.last[g.id] === tool) return;
  drawStrip.last = { ...drawStrip.last, [g.id]: tool };
  write(LAST_KEY, drawStrip.last);
}
