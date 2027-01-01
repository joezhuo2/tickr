import { paneLayout } from "../studies/indicators";

export const PANES = ["rsi", "macd", "stoch", "obv", "cci", "willr", "mfi", "stochrsi", "aroon", "cmf", "roc", "rsi_study", "macd_study", "atr", "adx", "dmi", "bbpct", "bbw", "ao", "trix", "tsi", "vortex", "chop", "hv", "ad", "correl", "vdelta", "cvd", "klinger", "force", "eom", "nvi", "pvi", "pvt", "rvol", "squeeze", "ppo", "uo", "fisher", "stc", "wavetrend", "coppock", "kst", "dpo", "crsi", "elder", "bop", "mass", "cmo", "mom", "rs", "seasonality", "pine", "revenue", "eps", "pe"] as const;
export type PaneId = (typeof PANES)[number] | `${string}-${number}`;
export type Slot = PaneId | "price";
export const LEFT_SCALES = ["off", "same", "percent"] as const;
export type LeftScale = (typeof LEFT_SCALES)[number];
export interface PaneState { groups: Slot[][]; left: LeftScale; heights?: Record<string, number> }

export const PANE_NAMES: Record<(typeof PANES)[number] | "price", string> = { price: "Price", rsi: "RSI", macd: "MACD", stoch: "Stochastic", obv: "OBV", cci: "CCI", willr: "Williams %R", mfi: "MFI", stochrsi: "Stoch RSI", aroon: "Aroon", cmf: "CMF", roc: "ROC", rsi_study: "RSI study", macd_study: "MACD study", atr: "ATR", adx: "ADX", dmi: "DMI", bbpct: "Bollinger %B", bbw: "Bollinger width", ao: "Awesome Oscillator", trix: "TRIX", tsi: "TSI", vortex: "Vortex", chop: "Choppiness", hv: "Historical volatility", ad: "Accumulation/Distribution", correl: "Correlation", vdelta: "Volume delta", cvd: "CVD", klinger: "Klinger", force: "Force index", eom: "Ease of movement", nvi: "NVI", pvi: "PVI", pvt: "PVT", rvol: "Relative volume", squeeze: "TTM Squeeze", ppo: "PPO", uo: "Ultimate oscillator", fisher: "Fisher", stc: "Schaff trend cycle", wavetrend: "WaveTrend", coppock: "Coppock", kst: "KST", dpo: "DPO", crsi: "Connors RSI", elder: "Elder ray", bop: "Balance of power", mass: "Mass index", cmo: "CMO", mom: "Momentum", rs: "Relative strength", seasonality: "Seasonality", pine: "Pine script", revenue: "Revenue", eps: "EPS", pe: "P/E" };

const MIN_WEIGHT = 0.05;
const MAX_WEIGHT = 20;
export const MIN_PANE_PX = 32;

const extraPane = (id: string) => /^([a-z_]+)-(\d+)$/.exec(id);

export function paneName(id: Slot): string {
  const m = extraPane(id);
  return m && (PANES as readonly string[]).includes(m[1]) ? `${PANE_NAMES[m[1] as (typeof PANES)[number]]} ${m[2]}` : (PANE_NAMES[id as (typeof PANES)[number]] ?? id);
}

export function withPanes(state: PaneState, ids: readonly PaneId[]): PaneState {
  const seen = new Set(state.groups.flat());
  const missing = ids.filter((id) => !seen.has(id));
  return missing.length ? { ...state, groups: [...state.groups, ...missing.map((id) => [id])] } : state;
}

export function defaultPanes(): PaneState {
  return { groups: [["price"], ...PANES.map((id) => [id])], left: "off" };
}

export function cleanPanes(v: unknown): PaneState {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const seen = new Set<Slot>();
  const known = new Set<string>(["price", ...PANES]);
  const groups: Slot[][] = [];
  for (const g of Array.isArray(o.groups) ? o.groups : []) {
    if (!Array.isArray(g)) continue;
    const ids = g.filter((id): id is Slot => typeof id === "string" && (known.has(id) || known.has(extraPane(id)?.[1] ?? "")) && !seen.has(id as Slot));
    ids.forEach((id) => seen.add(id));
    if (ids.length) groups.push(ids);
  }
  const at = groups.findIndex((g) => g.includes("price"));
  const price: Slot[] = ["price", ...(at >= 0 ? groups.splice(at, 1)[0].filter((id) => id !== "price") : [])];
  for (const id of PANES) if (!seen.has(id)) groups.push([id]);
  const given = (o.heights && typeof o.heights === "object" ? o.heights : {}) as Record<string, unknown>;
  const heights = Object.fromEntries(Object.entries(given).filter(([k, w]) => (known.has(k) || seen.has(k as Slot)) && typeof w === "number" && w >= MIN_WEIGHT && w <= MAX_WEIGHT)) as Record<string, number>;
  return { groups: [price, ...groups], left: LEFT_SCALES.includes(o.left as LeftScale) ? (o.left as LeftScale) : "off", ...(Object.keys(heights).length ? { heights } : {}) };
}

export function visibleGroups(groups: readonly (readonly Slot[])[], on: (id: PaneId) => boolean): Slot[][] {
  return groups.map((g) => g.filter((id) => id === "price" || on(id))).filter((g) => g.length);
}

function find(groups: readonly (readonly Slot[])[], id: Slot) {
  return groups.findIndex((g) => g.includes(id));
}

function neighbor(groups: readonly (readonly Slot[])[], from: number, dir: -1 | 1, on: (id: PaneId) => boolean, floor: number) {
  for (let k = from + dir; k >= floor && k < groups.length; k += dir) {
    if (groups[k].some((id) => id === "price" || on(id))) return k;
  }
  return -1;
}

export function movePane(state: PaneState, id: PaneId, dir: -1 | 1, on: (id: PaneId) => boolean): PaneState {
  const from = find(state.groups, id);
  if (from <= 0) return state;
  const to = neighbor(state.groups, from, dir, on, 1);
  if (to < 0) return state;
  const groups = state.groups.map((g) => [...g]);
  [groups[from], groups[to]] = [groups[to], groups[from]];
  return { ...state, groups };
}

export function mergeUp(state: PaneState, id: PaneId, on: (id: PaneId) => boolean): PaneState {
  const from = find(state.groups, id);
  if (from <= 0) return state;
  const to = neighbor(state.groups, from, -1, on, 0);
  if (to < 0) return state;
  const groups = state.groups.map((g) => [...g]);
  groups[to].push(...groups[from]);
  groups.splice(from, 1);
  return { ...state, groups };
}

export function unmerge(state: PaneState, id: Slot): PaneState {
  const at = find(state.groups, id);
  if (at < 0 || state.groups[at].length < 2) return state;
  const g = state.groups[at];
  const parts: Slot[][] = g[0] === "price" ? [["price"], ...g.slice(1).map((s) => [s])] : g.map((s) => [s]);
  return { ...state, groups: [...state.groups.slice(0, at).map((x) => [...x]), ...parts, ...state.groups.slice(at + 1).map((x) => [...x])] };
}

export interface PaneRect { ids: PaneId[]; top: number; h: number }
export interface PaneSizes { keys: string[]; natural: number[]; sizes: number[] }

export function paneRects(height: number, visible: readonly (readonly Slot[])[], max: Slot | null, heights: Record<string, number> = {}) {
  const overlays = (visible[0] ?? []).filter((id): id is PaneId => id !== "price");
  const subs = visible.slice(1) as PaneId[][];
  const maxed = max && max !== "price" ? subs.find((g) => g.includes(max)) : undefined;
  const base = paneLayout(height, false, false, max === "price" || maxed ? 0 : subs.length);
  if (maxed) return { priceH: base.priceH, volTop: base.volTop, volH: base.volH, hidePrice: true, overlays, slots: [{ ids: maxed, top: 0, h: height }], sizes: null };
  if (max === "price" || !subs.length) return { priceH: base.priceH, volTop: base.volTop, volH: base.volH, hidePrice: false, overlays, slots: [] as PaneRect[], sizes: null };
  const tops = [0, ...base.extraTops];
  const natural = tops.map((t, k) => (tops[k + 1] ?? height) - t);
  const keys = ["price", ...subs.map((g) => g[0])];
  const weighted = natural.map((n, k) => n * (heights[keys[k]] ?? 1));
  const total = weighted.reduce((a, b) => a + b, 0);
  const custom = keys.some((k) => heights[k] != null);
  const sizes = custom ? weighted.map((w) => (w / total) * height) : natural;
  const f = custom ? sizes[0] / natural[0] : 1;
  let top = sizes[0];
  const slots = subs.map((ids, k) => {
    const r = custom ? { ids, top, h: base.rsiH * (sizes[k + 1] / natural[k + 1]) } : { ids, top: base.extraTops[k], h: base.rsiH };
    top += sizes[k + 1];
    return r;
  });
  return { priceH: base.priceH * f, volTop: base.volTop * f, volH: base.volH * f, hidePrice: false, overlays, slots, sizes: { keys, natural, sizes } as PaneSizes };
}

export function resizePanes(heights: Record<string, number>, s: PaneSizes, border: number, dy: number): Record<string, number> {
  const [a, b] = [border - 1, border];
  if (a < 0 || b >= s.sizes.length) return heights;
  const pair = s.sizes[a] + s.sizes[b];
  const min = Math.min(MIN_PANE_PX, pair / 2);
  const next = [...s.sizes];
  next[a] = Math.min(pair - min, Math.max(min, s.sizes[a] + dy));
  next[b] = pair - next[a];
  const out = { ...heights };
  s.keys.forEach((k, i) => (out[k] = Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, Math.round((next[i] / s.natural[i]) * 1000) / 1000))));
  return out;
}
