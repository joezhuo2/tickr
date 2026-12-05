import { TOKENS } from "./display";
import { groupActions, type Category } from "./keybinds";
import { indicatorCatalog } from "./indicatorCatalog";
import { CHART_PATTERN_INFO, CHART_PATTERN_KINDS } from "./patternInfo";
import { AI_FEATURES } from "./types";

export type SettingsTab = "display" | "hotkeys" | "chart" | "notifications" | "data" | "ai" | "backup" | "connections";

export interface SettingEntry {
  label: string;
  section: string;
  tab: SettingsTab;
  group?: Category;
  part?: ChartGroup;
  indicator?: string;
}

export const CHART_GROUPS = [
  { id: "sessions", label: "Sessions" },
  { id: "scale", label: "Price scale" },
  { id: "live", label: "Live updates" },
  { id: "limits", label: "Limits" },
  { id: "drawings", label: "Drawings" },
  { id: "dots", label: "Dots" },
  { id: "alerts", label: "Alerts" },
  { id: "analysis", label: "Analysis" },
] as const;
export type ChartGroup = (typeof CHART_GROUPS)[number]["id"];

const entry = (tab: SettingsTab, section: string, labels: string[]): SettingEntry[] => labels.map((label) => ({ label, section, tab }));
const chart = (part: ChartGroup, labels: string[]): SettingEntry[] =>
  labels.map((label) => ({ label, section: `Chart · ${CHART_GROUPS.find((g) => g.id === part)?.label}`, tab: "chart", part }));

const ANALYSIS = indicatorCatalog([]).filter((x) => x.kind === "analysis");
export const ANALYSIS_HOME = ANALYSIS[0].id;

export const SETTINGS: SettingEntry[] = [
  ...entry("display", "Display", ["Show tour", "Theme", "Main color", "Sub color", "Font", "Number font", "Text size", "Gain/loss colors", "Clock", "Date order", "Home currency", "Background refresh", "Reset all colors", ...TOKENS.map((t) => t.label)]),
  { label: "Show or hide tickr", section: "Hotkeys · General", tab: "hotkeys", group: "general" },
  { label: "Reset all keybinds", section: "Hotkeys · General", tab: "hotkeys", group: "general" },
  { label: "Quick quote popup", section: "Hotkeys · General", tab: "hotkeys", group: "general" },
  ...entry("display", "Display", ["Hover peek"]),
  ...groupActions().flatMap((g) => g.actions.map((a) => ({ label: a.label, section: `Hotkeys · ${g.label}`, tab: "hotkeys" as const, group: g.id }))),
  ...chart("sessions", ["Extended-hours candles", "Shade pre-market and after-hours", "Chart times", "Time zone name", "Session break lines", "Remember interval and type per symbol"]),
  ...chart("scale", ["Invert price scale", "High and low labels", "Bid and ask labels", "Bid and ask lines", "Adjusted prices", "Grid lines", "Watermark"]),
  ...chart("live", ["Live candles", "Chart refresh", "Live update rate"]),
  ...chart("limits", ["Maximum candles to load", "Backtest sweep limit", "Compare overlay limit"]),
  ...chart("drawings", ["R:R reward multiple"]),
  ...chart("dots", ["Earnings", "News", "Analyst ratings"]),
  ...chart("alerts", ["Check indicator and drawing alerts in the background"]),
  ...entry("notifications", "Notifications", ["Do not disturb", "Daily digest"]),
  { label: "Auto analyze", section: "Indicators · Technical analysis", tab: "chart", part: "analysis", indicator: ANALYSIS_HOME },
  ...ANALYSIS.map((x) => ({ label: x.label, section: "Indicators · Technical analysis", tab: "chart" as const, part: "analysis" as const, indicator: x.id })),
  ...["Minimum candles for patterns", ...CHART_PATTERN_KINDS.map((k) => CHART_PATTERN_INFO[k].name)].map((label) => ({ label, section: "Indicators · Chart patterns", tab: "chart" as const, part: "analysis" as const, indicator: "analysis:chart_patterns" })),
  ...entry("data", "Market data", ["Provider", "Clear cached history", "Import candles from CSV", "SEC contact email"]),
  ...entry("ai", "AI", ["News analysis", "Provider", "Base URL", "Model", ...AI_FEATURES.map((f) => f.label), "API key"]),
  ...entry("display", "Display · Tray", ["Tray icon shows", "Rotate every", "Floating ticker"]),
  ...entry("backup", "Backup", ["Export", "Import"]),
  ...entry("backup", "Backup · Scheduled", ["Save automatically", "Folder", "How often", "Files to keep", "Back up now"]),
  ...entry("connections", "Connections", ["Copy diagnostics", "Save crash reports", "Clear crash reports"]),
];

export function matchSettings(query: string, entries: readonly SettingEntry[] = SETTINGS, limit = 8): SettingEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries.slice(0, limit);
  const rank = (e: SettingEntry) => {
    const label = e.label.toLowerCase();
    if (label.startsWith(q)) return 0;
    if (label.includes(q)) return 1;
    return e.section.toLowerCase().includes(q) ? 2 : 3;
  };
  return entries
    .map((e, i) => ({ e, i, r: rank(e) }))
    .filter((x) => x.r < 3)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}
