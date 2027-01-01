import { CHART_MODES } from "./charttypes";
import { cleanGrid, type GridState } from "./chartgrid";
import { cleanPanes, type PaneState } from "./panes";
import type { PineScript } from "../pine/pineScripts";
import { STUDIES } from "../studies/studies";
import { cleanSettings, type StudySettings } from "../studies/studySettings";
import { RANGES, validInterval, type ChartMode } from "../types";

export interface ChartSetup {
  symbol: string;
  range: string;
  interval: string;
  mode: ChartMode;
  studies: Record<string, boolean>;
  study_settings: StudySettings;
  panes: PaneState;
  split: boolean;
  sync_range: boolean;
  grid: GridState;
  pine_on: number[];
}

export interface NamedLayout extends ChartSetup {
  name: string;
}

export const LAYOUTS_KEY = "tickr.chartLayouts";
export const MAX_LAYOUTS = 50;
export const MAX_NAME = 40;

type Store = Pick<Storage, "getItem" | "setItem">;

const record = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;

export function cleanSetup(v: unknown): ChartSetup | null {
  const o = record(v);
  const symbol = typeof o.symbol === "string" ? o.symbol.trim().toUpperCase().slice(0, 48) : "";
  if (!symbol) return null;
  const range = RANGES.some((r) => r.id === o.range) ? (o.range as string) : "1y";
  const studies = record(o.studies);
  return {
    symbol,
    range,
    interval: validInterval(range, typeof o.interval === "string" ? o.interval : "auto"),
    mode: CHART_MODES.find((m) => m.id === o.mode)?.id ?? "candles",
    studies: Object.fromEntries(STUDIES.map((s) => [s.id, studies[s.id] === true])),
    study_settings: cleanSettings(o.study_settings),
    panes: cleanPanes(o.panes),
    split: o.split === true,
    sync_range: o.sync_range === true,
    grid: cleanGrid(o.grid) ?? { grid: "side", panes: [] },
    pine_on: Array.isArray(o.pine_on) ? o.pine_on.filter((id): id is number => Number.isInteger(id)) : [],
  };
}

export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function cleanLayouts(v: unknown): NamedLayout[] {
  if (!Array.isArray(v)) return [];
  const out: NamedLayout[] = [];
  for (const item of v) {
    const name = typeof item?.name === "string" ? cleanName(item.name) : "";
    const setup = cleanSetup(item);
    if (name && setup && !out.some((l) => same(l.name, name))) out.push({ name, ...setup });
  }
  return out.slice(0, MAX_LAYOUTS);
}

export function saveNamed(list: readonly NamedLayout[], name: string, setup: ChartSetup): NamedLayout[] | string {
  const n = cleanName(name);
  if (!n) return "Name the layout first";
  const at = list.findIndex((l) => same(l.name, n));
  if (at < 0 && list.length >= MAX_LAYOUTS) return `Up to ${MAX_LAYOUTS} layouts`;
  const next = { name: at < 0 ? n : list[at].name, ...setup };
  return at < 0 ? [...list, next] : list.map((l, i) => (i === at ? next : l));
}

export function renameNamed(list: readonly NamedLayout[], from: string, to: string): NamedLayout[] | string {
  const n = cleanName(to);
  if (!n) return "Name the layout first";
  if (list.some((l) => same(l.name, n) && !same(l.name, from))) return `A layout named ${n} already exists`;
  return list.map((l) => (same(l.name, from) ? { ...l, name: n } : l));
}

export function deleteNamed(list: readonly NamedLayout[], name: string): NamedLayout[] {
  return list.filter((l) => !same(l.name, name));
}

export function findNamed(list: readonly NamedLayout[], name: string): NamedLayout | null {
  const n = cleanName(name);
  return list.find((l) => same(l.name, n)) ?? null;
}

export function pineFlags(list: readonly PineScript[], on: readonly number[]): PineScript[] {
  return list.map((s) => (s.on === on.includes(s.id) ? s : { ...s, on: !s.on }));
}

export function loadLayouts(store: Store): NamedLayout[] {
  try { return cleanLayouts(JSON.parse(store.getItem(LAYOUTS_KEY) ?? "null")); } catch { return []; }
}

export function storeLayouts(store: Store, list: readonly NamedLayout[]): boolean {
  try {
    store.setItem(LAYOUTS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
