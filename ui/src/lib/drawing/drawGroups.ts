import { MORE_TOOLS, TOOLS, type MoreTool, type Tool } from "./drawTools";
import { keyLabel } from "../ui/keybinds";
import type { Drawing, Keybinds } from "../types";

export type GroupId = "lines" | "fib" | "patterns" | "measure" | "shapes" | "notes";

export const DRAW_GROUPS: { id: GroupId; label: string; tools: Tool[] }[] = [
  { id: "lines", label: "Lines", tools: ["trend", "hline", "ray", "hray", "vline", "channel", "arrow", "trendangle", "infoline"] },
  { id: "fib", label: "Fibonacci and Gann", tools: ["fib", "fibext", "fibchannel", "fibtime", "fibfan", "fibcircle", "fibarc", "pitchfork", "schiff", "modschiff", "gannfan", "gannbox"] },
  { id: "patterns", label: "Patterns", tools: ["xabcd", "abcd", "headshoulders", "threedrives", "impulse", "corrective", "barspattern"] },
  { id: "measure", label: "Measure", tools: ["position", "ruler", "prange", "drange", "measuredmove", "vprofile", "avwap"] },
  { id: "shapes", label: "Shapes and brushes", tools: ["rect", "ellipse", "triangle", "arc", "curve", "polyline", "pen", "brush", "arrowup", "arrowdown", "icon"] },
  { id: "notes", label: "Text and notes", tools: ["text", "note", "callout", "pricelabel"] },
];

export const LONE_TOOLS: Tool[] = ["cursor", "eraser"];

const MORE_ICONS: Record<MoreTool, string> = {
  channel: "M3 15L17 4M7 20L21 9",
  vline: "M12 3v18",
  hray: "M5 12h15M16 8l4 4-4 4M5 12h.01",
  arrow: "M4 20L19 5M11 5h8v8",
  prange: "M4 5h16M4 19h16M12 5v14M9 8l3-3 3 3M9 16l3 3 3-3",
  drange: "M5 4v16M19 4v16M5 12h14M8 9l-3 3 3 3M16 9l3 3-3 3",
  fibext: "M3 5h18M3 12h18M3 19h18M5 19l5-10 5 6",
  pitchfork: "M3 12h6l11-7M9 12l11 7M9 12h11",
  measuredmove: "M4 18l5-8 4 4 7-10",
  vprofile: "M4 4v16M4 6h8M4 10h14M4 14h10M4 18h5",
  arrowup: "M12 4l6 7h-4v9h-4v-9H6z",
  arrowdown: "M12 20l6-7h-4V4h-4v9H6z",
  callout: "M3 5h18v10H9l-4 4v-4H3zM7 9h10",
  impulse: "M3 18l4-8 3 4 5-10 3 6 3-4",
  corrective: "M4 6l6 10 4-6 6 10",
  xabcd: "M3 18L8 6l4 9 4-7 5 10M3 18l9-3",
  headshoulders: "M2 18l4-7 3 4 3-11 3 11 3-4 4 7M5 15h14",
  gannfan: "M4 20L20 4M4 20l16-8M4 20l8-16M4 20h16",
  fibfan: "M4 20L20 6M4 20l16-6M4 20l16-2M4 20V4",
  fibtime: "M4 4v16M7 4v16M11 4v16M17 4v16",
  ellipse: "M12 6c5 0 9 2.7 9 6s-4 6-9 6-9-2.7-9-6 4-6 9-6z",
  polyline: "M3 18l5-9 5 5 8-9",
  brush: "M18 3l3 3-9 9-3-3zM9 12c-3 0-5 2-5 5 0 1-1 3-2 3 4 1 9 0 9-5",
  icon: "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z",
  fibcircle: "M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M5 12a7 7 0 1 0 14 0 7 7 0 1 0-14 0",
  fibarc: "M4 18a8 8 0 0 1 16 0M8 18a4 4 0 0 1 8 0M3 18h18",
  fibchannel: "M3 13L13 4M3 17L17 6M7 21L21 9",
  gannbox: "M4 4h16v16H4zM4 4l16 16M4 20L20 4",
  schiff: "M3 18l6-6 11-7M9 12l11 7M9 12h11",
  modschiff: "M3 20l6-8 11-7M9 12l11 7M9 12h11",
  trendangle: "M4 19L20 7M4 19h10M11 19a7 7 0 0 0-1.5-4",
  infoline: "M4 19L20 5M12 16h8v4h-8z",
  triangle: "M12 4l9 16H3z",
  arc: "M3 18C6 6 18 6 21 18",
  curve: "M3 18C8 2 16 22 21 6",
  abcd: "M3 18l5-12 6 8 7-10",
  threedrives: "M2 20l3-6 2 2 4-7 2 2 4-7 2 2 3-4",
  barspattern: "M6 5v8M5 7h1M6 11h1M12 9v10M11 12h1M12 16h1M18 4v9M17 6h1M18 10h1",
  pricelabel: "M3 12l5-6h13v12H8zM12 12h6",
};

const BASE_ACTIONS: Partial<Record<Tool, keyof Keybinds>> = {
  hline: "draw_level", trend: "draw_trend", text: "draw_text", ruler: "draw_ruler", pen: "draw_pen", rect: "draw_rect",
  ray: "draw_ray", fib: "draw_fib", position: "draw_position", avwap: "draw_avwap", note: "draw_note", eraser: "draw_eraser",
};

const ALL: { tool: Tool; label: string }[] = [...TOOLS, ...MORE_TOOLS];

export const toolIcon = (t: Tool): string => TOOLS.find((x) => x.tool === t)?.icon ?? MORE_ICONS[t as MoreTool] ?? "";
export const toolLabel = (t: Tool): string => ALL.find((x) => x.tool === t)?.label ?? t;
export const groupOf = (t: Tool) => DRAW_GROUPS.find((g) => g.tools.includes(t)) ?? null;

export function toolAction(t: Tool): keyof Keybinds | null {
  return t === "cursor" ? null : (BASE_ACTIONS[t] ?? (`draw_${t}` as keyof Keybinds));
}

export function toolTitle(t: Tool, binds?: Keybinds): string {
  const action = toolAction(t);
  const key = action ? binds?.[action] : "";
  return key ? `${toolLabel(t)} (${keyLabel(key)})` : toolLabel(t);
}

export function cleanFavorites(v: unknown): Tool[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((t): t is Tool => typeof t === "string" && t !== "cursor" && ALL.some((x) => x.tool === t)))];
}

export function cleanLastUsed(v: unknown): Partial<Record<GroupId, Tool>> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(DRAW_GROUPS.flatMap((g) => (g.tools.includes(o[g.id] as Tool) ? [[g.id, o[g.id] as Tool]] : [])));
}

export const MAX_GROUP_DEPTH = 8;

interface DrawGroup { id: number; name: string; parent: number | null; hidden?: boolean; locked?: boolean; collapsed?: boolean }
export interface GroupTree { groups: DrawGroup[]; of: Record<number, number> }
export interface TreeItem { kind: "group" | "drawing"; id: number }
type TreeRow = { kind: "group"; g: DrawGroup; depth: number; count: number } | { kind: "drawing"; d: Drawing; depth: number };
type Flag = "hidden" | "locked";

const byId = (t: GroupTree, id: number | null | undefined) => (id == null ? undefined : t.groups.find((g) => g.id === id));

export function ancestors(t: GroupTree, gid: number | null): DrawGroup[] {
  const out: DrawGroup[] = [];
  for (let g = byId(t, gid); g && out.length <= MAX_GROUP_DEPTH && !out.includes(g); g = byId(t, g.parent)) out.push(g);
  return out;
}

const containerOf = (t: GroupTree, item: TreeItem): number | null =>
  (item.kind === "group" ? byId(t, item.id)?.parent : byId(t, t.of[item.id])?.id) ?? null;

export const groupFlag = (t: GroupTree, gid: number | null, flag: Flag) => ancestors(t, gid).some((g) => g[flag]);

export const effectiveFlag = (t: GroupTree, d: Drawing, flag: Flag): boolean => !!d[flag] || groupFlag(t, containerOf(t, { kind: "drawing", id: d.id }), flag);

function subGroups(t: GroupTree, gid: number): number[] {
  const out: number[] = [];
  const walk = (p: number) => {
    for (const g of t.groups) if (g.parent === p && g.id !== gid && !out.includes(g.id)) { out.push(g.id); walk(g.id); }
  };
  walk(gid);
  return out;
}

export function descendantDrawings(t: GroupTree, gid: number, list: readonly Drawing[]): number[] {
  const inside = new Set([gid, ...subGroups(t, gid)]);
  return list.filter((d) => inside.has(t.of[d.id])).map((d) => d.id);
}

const height = (t: GroupTree, gid: number): number => 1 + Math.max(0, ...t.groups.filter((g) => g.parent === gid && g.id !== gid).map((g) => height(t, g.id)));

export function canMove(t: GroupTree, item: TreeItem, parent: number | null): boolean {
  if (parent != null && !byId(t, parent)) return false;
  if (item.kind === "drawing") return true;
  if (!byId(t, item.id) || parent === item.id || (parent != null && subGroups(t, item.id).includes(parent))) return false;
  return ancestors(t, parent).length + height(t, item.id) <= MAX_GROUP_DEPTH;
}

export function moveItem(t: GroupTree, item: TreeItem, parent: number | null): GroupTree | null {
  if (!canMove(t, item, parent)) return null;
  if (item.kind === "group") return { ...t, groups: t.groups.map((g) => (g.id === item.id ? { ...g, parent } : g)) };
  const of = { ...t.of };
  if (parent == null) delete of[item.id];
  else of[item.id] = parent;
  return { ...t, of };
}

export function addGroup(t: GroupTree, parent: number | null, name = "Group"): { tree: GroupTree; id: number } | null {
  if ((parent != null && !byId(t, parent)) || ancestors(t, parent).length >= MAX_GROUP_DEPTH) return null;
  const id = Math.max(0, ...t.groups.map((g) => g.id)) + 1;
  return { tree: { ...t, groups: [...t.groups, { id, name, parent }] }, id };
}

export function commonParent(t: GroupTree, items: readonly TreeItem[]): number | null {
  const chains = items.map((i) => ancestors(t, containerOf(t, i)).map((g) => g.id).reverse());
  let n = 0;
  while (chains.length && n < chains[0].length && chains.every((c) => c[n] === chains[0][n])) n++;
  return n ? chains[0][n - 1] : null;
}

export function groupItems(t: GroupTree, items: readonly TreeItem[], name = "Group"): { tree: GroupTree; id: number } | null {
  if (!items.length) return null;
  const made = addGroup(t, commonParent(t, items), name);
  if (!made) return null;
  let tree: GroupTree | null = made.tree;
  for (const i of items) if (!(tree = tree && moveItem(tree, i, made.id))) return null;
  return { tree, id: made.id };
}

export function ungroup(t: GroupTree, gid: number): GroupTree {
  const g = byId(t, gid);
  if (!g) return t;
  const of = Object.fromEntries(Object.entries(t.of).flatMap(([id, p]) => (p !== gid ? [[id, p]] : g.parent == null ? [] : [[id, g.parent]])));
  return { groups: t.groups.filter((x) => x.id !== gid).map((x) => (x.parent === gid ? { ...x, parent: g.parent } : x)), of };
}

export function deleteGroup(t: GroupTree, gid: number, list: readonly Drawing[]): { tree: GroupTree; remove: number[] } {
  const gone = new Set([gid, ...subGroups(t, gid)]);
  const of = Object.fromEntries(Object.entries(t.of).filter(([, p]) => !gone.has(p)));
  return { tree: { groups: t.groups.filter((g) => !gone.has(g.id)), of }, remove: descendantDrawings(t, gid, list) };
}

export function treeRows(t: GroupTree, list: readonly Drawing[]): TreeRow[] {
  const rows: TreeRow[] = [];
  const top = [...list].reverse();
  const walk = (parent: number | null, depth: number) => {
    for (const g of t.groups) {
      if (g.parent !== parent) continue;
      rows.push({ kind: "group", g, depth, count: subGroups(t, g.id).length + descendantDrawings(t, g.id, list).length });
      if (!g.collapsed) walk(g.id, depth + 1);
    }
    for (const d of top) if (containerOf(t, { kind: "drawing", id: d.id }) === parent) rows.push({ kind: "drawing", d, depth });
  };
  walk(null, 0);
  return rows;
}

export const GROUPS_KEY = "tickr.drawingGroups";

export const cleanGroupTrees = (v: unknown): Record<string, GroupTree> =>
  Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).map(([symbol, tree]) => [symbol, cleanGroupTree(tree)]));

export function cleanGroupTree(v: unknown): GroupTree {
  const o = (v && typeof v === "object" ? v : {}) as { groups?: unknown; of?: unknown };
  const groups: DrawGroup[] = [];
  for (const raw of Array.isArray(o.groups) ? o.groups : []) {
    const { id, name, parent, hidden, locked, collapsed } = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    if (!Number.isInteger(id) || groups.some((g) => g.id === id)) continue;
    groups.push({
      id: id as number,
      name: typeof name === "string" && name.trim() ? name.trim().slice(0, 80) : "Group",
      parent: Number.isInteger(parent) ? (parent as number) : null,
      ...(hidden === true && { hidden: true }),
      ...(locked === true && { locked: true }),
      ...(collapsed === true && { collapsed: true }),
    });
  }
  const t: GroupTree = { groups, of: {} };
  for (const g of groups) {
    const seen = new Set([g.id]);
    let p = byId(t, g.parent);
    if (!p) g.parent = null;
    while (p && !seen.has(p.id) && seen.size < MAX_GROUP_DEPTH) { seen.add(p.id); p = byId(t, p.parent); }
    if (p) g.parent = null;
  }
  const of = (o.of && typeof o.of === "object" ? o.of : {}) as Record<string, unknown>;
  for (const [id, p] of Object.entries(of)) if (Number.isInteger(Number(id)) && byId(t, p as number) && Number.isInteger(p)) t.of[Number(id)] = p as number;
  return t;
}
