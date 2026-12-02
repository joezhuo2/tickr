import type { PositionSizing, Rules } from "./backtest";
import type { Costs } from "./paper";
import type { PineInputs } from "./pine";
import { record } from "./pineStyle";

export type Stage = "build" | "backtest" | "optimize" | "audit" | "ready";
export const STAGES: Stage[] = ["build", "backtest", "optimize", "audit", "ready"];

export interface SavedStrategy {
  id: number;
  name: string;
  symbol: string;
  mode: "rules" | "pine";
  rules: Rules | null;
  pine: string;
  inputs: PineInputs;
  from: string;
  to: string;
  stage: Stage;
  active: boolean;
  created: number;
  updated: number;
  stats: { total_return: number; sharpe: number | null; max_drawdown: number; count: number } | null;
  grade: string;
}

export const MAX_STRATEGIES = 200;

const str = (v: unknown, max = 2_000) => (typeof v === "string" ? v.slice(0, max) : "");
const fin = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function cleanRules(v: unknown): Rules | null {
  const o = record(v);
  if (typeof o.entry !== "string") return null;
  const rules: Rules = { entry: str(o.entry), entry_stop: str(o.entry_stop), exit: str(o.exit), stop_pct: fin(o.stop_pct), target_pct: fin(o.target_pct) };
  if (o.side === "long" || o.side === "short" || o.side === "both") rules.side = o.side;
  if (typeof o.short_entry === "string") rules.short_entry = str(o.short_entry);
  if (typeof o.short_exit === "string") rules.short_exit = str(o.short_exit);
  if (fin(o.capital) != null) rules.capital = o.capital as number;
  const c = record(o.costs);
  if (o.costs) rules.costs = { commission: fin(c.commission) ?? 0, commission_bps: fin(c.commission_bps) ?? 0, slippage_bps: fin(c.slippage_bps) ?? 0 } satisfies Costs;
  const s = record(o.sizing);
  if (["percent", "cash", "qty", "contracts", "risk"].includes(s.mode as string) && fin(s.value) != null) rules.sizing = { mode: s.mode, value: s.value } as PositionSizing;
  const k = record(o.contract);
  const [tick, point] = [fin(k.tick), fin(k.point)];
  if (tick != null && point != null && tick > 0 && point > 0) Object.assign(rules, { contract: { tick, point }, stop_ticks: fin(o.stop_ticks), target_ticks: fin(o.target_ticks) });
  return rules;
}

function cleanStats(v: unknown): SavedStrategy["stats"] {
  const o = record(v);
  const total = fin(o.total_return);
  const dd = fin(o.max_drawdown);
  const count = fin(o.count);
  return total == null || dd == null || count == null ? null : { total_return: total, sharpe: fin(o.sharpe), max_drawdown: dd, count };
}

function cleanInputs(v: unknown): PineInputs {
  return Object.fromEntries(Object.entries(record(v)).filter(([, x]) => typeof x === "boolean" || typeof x === "string" || fin(x) != null)) as PineInputs;
}

function cleanOne(v: unknown, id: number, now: number): SavedStrategy {
  const o = record(v);
  const created = fin(o.created) ?? now;
  return {
    id,
    name: str(o.name, 80).trim() || `Strategy ${id}`,
    symbol: str(o.symbol, 32),
    mode: o.mode === "pine" ? "pine" : "rules",
    rules: cleanRules(o.rules),
    pine: str(o.pine, 100_000),
    inputs: cleanInputs(o.inputs),
    from: str(o.from, 10),
    to: str(o.to, 10),
    stage: STAGES.includes(o.stage as Stage) ? (o.stage as Stage) : "build",
    active: o.active === true,
    created,
    updated: fin(o.updated) ?? created,
    stats: cleanStats(o.stats),
    grade: str(o.grade, 16),
  };
}

export function cleanStrategies(raw: unknown): SavedStrategy[] {
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  const seen = new Set<number>();
  let next = raw.reduce((m: number, x) => Math.max(m, Math.floor(fin(record(x).id) ?? 0)), 0) + 1;
  return raw.slice(0, MAX_STRATEGIES).map((x) => {
    const want = record(x).id;
    const id = typeof want === "number" && Number.isInteger(want) && want > 0 && !seen.has(want) ? want : next++;
    seen.add(id);
    return cleanOne(x, id, now);
  });
}

export function addStrategy(list: readonly SavedStrategy[], partial: Partial<Omit<SavedStrategy, "id">>): { list: SavedStrategy[]; id: number } {
  const id = list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  const now = Date.now();
  return { list: [...list, cleanOne({ ...partial, created: now, updated: now }, id, now)].slice(-MAX_STRATEGIES), id };
}

export function updateStrategy(list: readonly SavedStrategy[], id: number, patch: Partial<Omit<SavedStrategy, "id" | "created">>): SavedStrategy[] {
  const now = Date.now();
  return list.map((s) => (s.id === id ? cleanOne({ ...s, ...patch, updated: now }, id, now) : s));
}

export function removeStrategy(list: readonly SavedStrategy[], id: number): SavedStrategy[] {
  return list.filter((s) => s.id !== id);
}
