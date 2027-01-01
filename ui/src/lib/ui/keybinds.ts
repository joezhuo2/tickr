// In-window shortcuts: single keys, matched without Ctrl, Alt or Cmd.

import { MORE_TOOLS, type MoreTool, type Tool } from "../drawing/drawTools";
import type { Keybinds, Overlays } from "../types";

export type Action = keyof Keybinds;

export type Category = "general" | "chart" | "draw" | "indicators" | "panels" | "options" | "watchlist";

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "general", label: "General" },
  { id: "chart", label: "Chart" },
  { id: "draw", label: "Draw" },
  { id: "indicators", label: "Indicators" },
  { id: "panels", label: "Panels" },
  { id: "options", label: "Options" },
  { id: "watchlist", label: "Watchlist" },
];

export const ACTIONS: { id: Action; label: string; category: Category }[] = [
  { id: "chart_mode", label: "Cycle chart type", category: "chart" },
  { id: "chart_scale", label: "Cycle price scale", category: "chart" },
  { id: "chart_interval", label: "Cycle candle length", category: "chart" },
  { id: "draw_level", label: "Draw level", category: "draw" },
  { id: "draw_trend", label: "Draw trendline", category: "draw" },
  { id: "draw_text", label: "Draw text", category: "draw" },
  { id: "draw_ruler", label: "Ruler", category: "draw" },
  { id: "draw_pen", label: "Draw freehand", category: "draw" },
  { id: "draw_rect", label: "Draw box", category: "draw" },
  { id: "draw_ray", label: "Draw ray", category: "draw" },
  { id: "draw_fib", label: "Draw Fibonacci retracement", category: "draw" },
  { id: "draw_position", label: "Draw long / short position", category: "draw" },
  { id: "draw_avwap", label: "Anchored VWAP", category: "draw" },
  { id: "draw_note", label: "Pin a note", category: "draw" },
  { id: "draw_eraser", label: "Eraser", category: "draw" },
  ...MORE_TOOLS.map((m) => ({ id: `draw_${m.tool}` as const, label: `Draw ${m.label}`, category: "draw" as const })),
  { id: "chart_split", label: "Toggle second chart", category: "chart" },
  { id: "new_window", label: "Open in new window", category: "chart" },
  { id: "chart_replay", label: "Toggle bar replay", category: "chart" },
  { id: "practice", label: "Practice on a random setup", category: "chart" },
  { id: "range", label: "Cycle date range", category: "chart" },
  { id: "refresh", label: "Refresh", category: "chart" },
  { id: "toggle_opening_range", label: "Toggle opening range", category: "indicators" },
  { id: "toggle_levels", label: "Toggle key levels", category: "indicators" },
  { id: "toggle_volume_ma", label: "Toggle volume average", category: "indicators" },
  { id: "toggle_volume_profile", label: "Toggle volume profile", category: "indicators" },
  { id: "indicators", label: "Open Indicators", category: "indicators" },
  { id: "technicals", label: "Open Technicals", category: "panels" },
  { id: "analyze", label: "Analyze / re-analyze", category: "panels" },
  { id: "analysts", label: "Open Analysts", category: "panels" },
  { id: "earnings", label: "Open Earnings", category: "panels" },
  { id: "alerts", label: "Toggle Alerts", category: "panels" },
  { id: "market", label: "Open Market", category: "panels" },
  { id: "events", label: "Open Events", category: "panels" },
  { id: "news", label: "Open News", category: "panels" },
  { id: "options", label: "Open Options", category: "panels" },
  { id: "paper", label: "Open Paper trading", category: "panels" },
  { id: "backtest", label: "Open Strategy backtest", category: "panels" },
  { id: "dashboard", label: "Open Strategy dashboard", category: "panels" },
  { id: "options_side", label: "Cycle calls / puts / both", category: "options" },
  { id: "options_expiry", label: "Next expiry date", category: "options" },
  { id: "toggle_watchlist", label: "Toggle Watchlist", category: "watchlist" },
  { id: "watchlist", label: "Next watchlist stock", category: "watchlist" },
  { id: "add_watchlist", label: "Add stock to Watchlist", category: "watchlist" },
  { id: "next_group", label: "Next watchlist group", category: "watchlist" },
  { id: "side_panel", label: "Toggle stock overview", category: "general" },
  { id: "search", label: "Open search", category: "general" },
  { id: "previous_symbol", label: "Previous symbol", category: "general" },
  { id: "settings", label: "Toggle Settings", category: "general" },
  { id: "zen_mode", label: "Toggle zen mode (fullscreen chart)", category: "general" },
  { id: "extended_hours", label: "Toggle extended hours", category: "chart" },
  { id: "go_to_date", label: "Go to date", category: "chart" },
  { id: "compare", label: "Compare symbols", category: "chart" },
  { id: "reset_zoom", label: "Reset zoom", category: "chart" },
  { id: "auto_scale", label: "Auto price scale", category: "chart" },
  { id: "left_scale", label: "Cycle left price scale", category: "chart" },
  { id: "layouts", label: "Open chart layouts", category: "chart" },
  { id: "chart_sync", label: "Toggle chart sync", category: "chart" },
  { id: "save_image", label: "Save chart image", category: "chart" },
  { id: "copy_image", label: "Copy chart image", category: "chart" },
  { id: "copy_csv", label: "Copy candles as CSV", category: "chart" },
  { id: "magnet", label: "Toggle magnet", category: "draw" },
  { id: "stay_in_tool", label: "Toggle stay in tool", category: "draw" },
  { id: "hide_drawings", label: "Hide / show drawings", category: "draw" },
  { id: "object_tree", label: "Toggle object tree", category: "draw" },
  { id: "stats", label: "Open Stats and financials", category: "panels" },
  { id: "ownership", label: "Open Ownership", category: "panels" },
  { id: "screener", label: "Open Screener", category: "panels" },
  { id: "portfolio", label: "Open Portfolio", category: "panels" },
  { id: "order_book", label: "Open Order book", category: "panels" },
  { id: "shortcuts", label: "Keyboard shortcuts", category: "general" },
];

export const DEFAULT_KEYBINDS: Keybinds = {
  chart_mode: "c",
  chart_scale: "l",
  chart_interval: "i",
  draw_level: "1",
  draw_trend: "2",
  draw_text: "3",
  draw_ruler: "4",
  draw_pen: "5",
  draw_rect: "[",
  draw_ray: "]",
  draw_fib: ";",
  draw_position: "'",
  draw_avwap: "/",
  draw_note: "`",
  draw_eraser: "",
  ...(Object.fromEntries(MORE_TOOLS.map((m) => [`draw_${m.tool}`, ""])) as Record<`draw_${MoreTool}`, string>),
  chart_split: "j",
  new_window: "=",
  chart_replay: "y",
  practice: "q",
  refresh: "r",
  range: "v",
  technicals: "t",
  analysts: "a",
  earnings: "e",
  watchlist: "x",
  search: "s",
  settings: ",",
  toggle_watchlist: "w",
  side_panel: "\\",
  alerts: "p",
  market: "m",
  news: "n",
  analyze: "z",
  options: "o",
  paper: "h",
  backtest: ".",
  dashboard: "",
  options_side: "u",
  options_expiry: "d",
  add_watchlist: "f",
  events: "k",
  next_group: "g",
  previous_symbol: "b",
  toggle_opening_range: "6",
  toggle_levels: "7",
  toggle_volume_ma: "8",
  toggle_volume_profile: "9",
  zen_mode: "F11",
  indicators: "",
  extended_hours: "F4",
  go_to_date: "",
  compare: "",
  reset_zoom: "",
  auto_scale: "",
  left_scale: "",
  layouts: "",
  chart_sync: "",
  save_image: "",
  copy_image: "",
  copy_csv: "",
  magnet: "",
  stay_in_tool: "",
  hide_drawings: "",
  object_tree: "",
  stats: "F2",
  ownership: "",
  screener: "",
  portfolio: "",
  order_book: "",
  shortcuts: "?",
};

export const CHART_HOTKEYS = ["go_to_date", "compare", "reset_zoom", "auto_scale", "left_scale", "save_image", "copy_image", "copy_csv", "magnet", "stay_in_tool", "hide_drawings", "object_tree"] as const satisfies readonly Action[];
export type ChartHotkey = (typeof CHART_HOTKEYS)[number];

export const isChartHotkey = (a: Action): a is ChartHotkey => (CHART_HOTKEYS as readonly Action[]).includes(a);

const VIEW_HOTKEYS = new Set<Action>(["reset_zoom", "auto_scale", "left_scale"]);

export const keyTip = (label: string, key: string) => (key ? `${label} (${keyLabel(key)})` : label);

export function moreToolFor(action: Action): Tool | null {
  if (action === "draw_eraser") return "eraser";
  return MORE_TOOLS.find((m) => `draw_${m.tool}` === action)?.tool ?? null;
}

export function keybindsCustomized(binds: Keybinds): boolean {
  return ACTIONS.some((a) => binds[a.id] !== DEFAULT_KEYBINDS[a.id]);
}

export function groupActions(): { id: Category; label: string; actions: typeof ACTIONS }[] {
  return CATEGORIES.map((c) => ({ ...c, actions: ACTIONS.filter((a) => a.category === c.id) })).filter((g) => g.actions.length);
}

const RESERVED = new Set(["Shift", "Control", "Alt", "Meta", "Escape", "Tab", "Enter", " ", "CapsLock", "Dead", "Unidentified"]);

/** The binding for a keydown: a lowercase character or a key name ("F5"), or null when it can't be bound. */
export function bindKey(e: { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean }): string | null {
  if (e.ctrlKey || e.altKey || e.metaKey || RESERVED.has(e.key)) return null;
  return e.key.length === 1 ? e.key.toLowerCase() : e.key;
}

const CODE_KEYS: Record<string, string> = { Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backquote: "`" };

export function latinKey(e: { key: string; code: string }): string {
  if (e.key.length !== 1 || /[\p{Script=Latin}\p{Script=Common}]/u.test(e.key)) return e.key.toLowerCase();
  return /^Key([A-Z])$/.exec(e.code)?.[1].toLowerCase() ?? CODE_KEYS[e.code] ?? e.key;
}

export function actionFor(binds: Keybinds, key: string): Action | null {
  if (!key) return null;
  return ACTIONS.find((a) => binds[a.id] === key)?.id ?? null;
}

/** Binds `key` to `id`; an action already on that key takes `id`'s old key. */
export function rebind(binds: Keybinds, id: Action, key: string): Keybinds {
  const next = { ...binds };
  const other = actionFor(binds, key);
  if (other) next[other] = binds[id];
  next[id] = key;
  return next;
}

const DRAW_ACTIONS = ACTIONS.filter((a) => a.category === "draw").map((a) => a.id);

const REPLAY_ACTIONS = new Set<Action>([...DRAW_ACTIONS, "chart_mode", "chart_scale", "chart_interval", "chart_replay", "practice", "range", "refresh", "technicals", "paper", "analyze", "toggle_opening_range", "toggle_levels", "toggle_volume_ma", "toggle_volume_profile", "search", "previous_symbol", "watchlist", "add_watchlist", "settings", "side_panel", "chart_split", "zen_mode", "indicators", "shortcuts"]);

export function replayAllows(action: Action): boolean {
  return REPLAY_ACTIONS.has(action) || VIEW_HOTKEYS.has(action) || action === "save_image" || action === "copy_image";
}

const PRACTICE_ACTIONS = new Set<Action>(["chart_mode", "chart_scale", "practice", "technicals", "analyze", "settings", "side_panel", "shortcuts", ...DRAW_ACTIONS]);

export function practiceAllows(action: Action): boolean {
  return PRACTICE_ACTIONS.has(action) || VIEW_HOTKEYS.has(action);
}

/** The overlay an indicator toggle action switches. */
export function overlayFor(action: Action): keyof Overlays | null {
  return action.startsWith("toggle_") && action !== "toggle_watchlist" ? (action.slice(7) as keyof Overlays) : null;
}

export function keyLabel(key: string): string {
  return key.length === 1 ? key.toUpperCase() : key || "—";
}

export function nextGroupTab(names: string[], tab: string | null): string | null {
  if (!names.length) return null;
  if (tab === null) return names[0];
  const i = names.indexOf(tab);
  return i < 0 ? names[0] : (names[i + 1] ?? null);
}

export function typesToSearch(binds: Keybinds, e: { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean }): boolean {
  return !e.ctrlKey && !e.altKey && !e.metaKey && /^[a-z0-9]$/i.test(e.key) && !actionFor(binds, e.key.toLowerCase());
}
