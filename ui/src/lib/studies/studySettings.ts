import { LINE_STYLES, LINE_WIDTHS, type LineStyle } from "./chartPatternStyles";
import { cleanVisible } from "./studyVisibility";
import type { IntervalClass } from "../types";

export const PIVOT_TYPES = ["classic", "fibonacci", "camarilla", "woodie"] as const;
export type PivotType = (typeof PIVOT_TYPES)[number];
export const SR_SORTS = { touches: "Most retests", recent: "Most recent", closest: "Closest to price", sides: "Closest above and below" } as const;
export type SrSort = keyof typeof SR_SORTS;

export const SOURCES = ["close", "open", "high", "low", "hl2", "hlc3", "ohlc4"] as const;

interface Field { label: string; def: number; min: number; max: number; step: number; options?: readonly string[]; hint?: string; quiet?: boolean }

const len = (def: number, label = "Length"): Field => ({ label, def, min: 1, max: 500, step: 1 });
const source: Field = { label: "Source", def: 0, min: 0, max: SOURCES.length - 1, step: 1, options: SOURCES };

export const VWAP_ANCHORS = ["session", "week", "month", "quarter", "year"] as const;
const band = (n: number, def: number): Field => ({ label: `Band ${n}`, def, min: 0, max: 20, step: 0.1, hint: "Distance of this pair of bands from VWAP; 0 hides it", quiet: true });

export const SETTING_FIELDS = {
  stoch: { k: len(14, "%K"), smooth: len(3, "Smoothing"), d: len(3, "%D") },
  ichimoku: { conversion: len(9, "Conversion"), base: len(26, "Base"), spanB: len(52, "Span B"), displacement: len(26, "Displacement") },
  supertrend: { length: len(10, "ATR period"), multiplier: { label: "Multiplier", def: 3, min: 0.5, max: 10, step: 0.1 } },
  keltner: { ema: len(20, "EMA length"), atr: len(10, "ATR length"), multiplier: { label: "Multiplier", def: 2, min: 0.5, max: 10, step: 0.1 }, source },
  donchian: { length: len(20) },
  cci: { length: len(20) },
  willr: { length: len(14) },
  mfi: { length: len(14) },
  sma: { length: len(20), source },
  ema: { length: len(20), source },
  vwap_study: {
    anchor: { label: "Anchor period", def: 0, min: 0, max: VWAP_ANCHORS.length - 1, step: 1, options: VWAP_ANCHORS, hint: "VWAP starts again at the first bar of each period" },
    source: { ...source, def: SOURCES.indexOf("hlc3") },
    offset: { label: "Offset", def: 0, min: -500, max: 500, step: 1, hint: "Bars to shift the lines right, or left when negative", quiet: true },
    mode: { label: "Bands in", def: 0, min: 0, max: 1, step: 1, options: ["standard deviations", "percent"] },
    band1: band(1, 1),
    band2: band(2, 0),
    band3: band(3, 0),
  },
  wma: { length: len(20), source },
  hma: { length: len(20), source },
  vwma: { length: len(20), source },
  zigzag: { percent: { label: "Reversal %", def: 5, min: 0.1, max: 50, step: 0.1 } },
  linreg: { length: { label: "Length", def: 100, min: 2, max: 500, step: 1 }, deviations: { label: "Deviations", def: 2, min: 0.5, max: 5, step: 0.1 }, source },
  stochrsi: { rsi: len(14, "RSI length"), stoch: len(14, "Stoch length"), k: len(3, "%K"), d: len(3, "%D"), source },
  aroon: { length: len(25) },
  cmf: { length: len(20) },
  roc: { length: len(9), source },
  rsi_study: { length: len(14), source },
  macd_study: { fast: len(12, "Fast"), slow: len(26, "Slow"), signal: len(9, "Signal"), source },
  psar: { step: { label: "Step", def: 0.02, min: 0.001, max: 1, step: 0.001 }, max: { label: "Max", def: 0.2, min: 0.01, max: 1, step: 0.01 } },
  atr: { length: len(14) },
  adx: { length: len(14) },
  dmi: { length: len(14) },
  bbpct: { length: len(20), multiplier: { label: "Multiplier", def: 2, min: 0.5, max: 5, step: 0.1 }, source },
  bbw: { length: len(20), multiplier: { label: "Multiplier", def: 2, min: 0.5, max: 5, step: 0.1 }, source },
  ao: { fast: len(5, "Fast"), slow: len(34, "Slow") },
  trix: { length: len(18), source },
  tsi: { long: len(25, "Long"), short: len(13, "Short"), signal: len(13, "Signal"), source },
  vortex: { length: { label: "Length", def: 14, min: 2, max: 500, step: 1 } },
  chop: { length: { label: "Length", def: 14, min: 2, max: 500, step: 1 } },
  hv: { length: { label: "Length", def: 10, min: 2, max: 500, step: 1 }, periods: { label: "Bars per year", def: 252, min: 1, max: 100000, step: 1 }, source },
  ad: {},
  dema: { length: len(20), source },
  tema: { length: len(20), source },
  kama: { length: len(10), fast: len(2, "Fast"), slow: len(30, "Slow"), source },
  alligator: { jaw: len(13, "Jaw"), teeth: len(8, "Teeth"), lips: len(5, "Lips"), jawShift: { label: "Jaw shift", def: 8, min: 0, max: 100, step: 1 }, teethShift: { label: "Teeth shift", def: 5, min: 0, max: 100, step: 1 }, lipsShift: { label: "Lips shift", def: 3, min: 0, max: 100, step: 1 } },
  fractals: { periods: { label: "Periods", def: 2, min: 1, max: 20, step: 1 } },
  correl: { length: { label: "Length", def: 20, min: 2, max: 500, step: 1 }, symbol: { label: "Compare #", def: 1, min: 1, max: 8, step: 1 }, source },
  vdelta: {},
  cvd: {},
  klinger: { fast: len(34, "Fast"), slow: len(55, "Slow"), signal: len(13, "Signal") },
  force: { length: len(13) },
  eom: { length: len(14) },
  nvi: {},
  pvi: {},
  pvt: {},
  rvol: { length: len(10, "Sessions") },
  squeeze: { length: { label: "Length", def: 20, min: 2, max: 500, step: 1 }, bb: { label: "Bollinger multiplier", def: 2, min: 0.5, max: 5, step: 0.1 }, kc: { label: "Keltner multiplier", def: 1.5, min: 0.5, max: 5, step: 0.1 } },
  ppo: { fast: len(12, "Fast"), slow: len(26, "Slow"), signal: len(9, "Signal"), source },
  uo: { fast: len(7, "Fast"), mid: len(14, "Middle"), slow: len(28, "Slow") },
  fisher: { length: len(9) },
  stc: { length: len(10, "Cycle"), fast: len(23, "Fast"), slow: len(50, "Slow"), source },
  wavetrend: { channel: len(10, "Channel"), average: len(21, "Average") },
  coppock: { wma: len(10, "WMA"), long: len(14, "Long ROC"), short: len(11, "Short ROC"), source },
  kst: { signal: len(9, "Signal"), source },
  dpo: { length: len(20), source },
  crsi: { rsi: len(3, "RSI"), streak: len(2, "Streak"), rank: { label: "Rank", def: 100, min: 2, max: 500, step: 1 }, source },
  elder: { length: len(13) },
  bop: { length: len(14, "Smoothing") },
  mass: { ema: len(9, "EMA"), sum: len(25, "Sum") },
  cmo: { length: len(9), source },
  mom: { length: len(10), source },
  rs: { symbol: { label: "Compare #", def: 1, min: 1, max: 8, step: 1 }, source },
  ribbon: { start: len(10, "First length"), step: len(10, "Step"), count: { label: "Lines", def: 6, min: 2, max: 8, step: 1 }, source },
  envelope: { length: len(20), percent: { label: "Percent", def: 2.5, min: 0.1, max: 50, step: 0.1 }, source },
  mcginley: { length: len(14), source },
  lsma: { length: { label: "Length", def: 25, min: 2, max: 500, step: 1 }, source },
  alma: { length: len(9), offset: { label: "Offset", def: 0.85, min: 0, max: 1, step: 0.01 }, sigma: { label: "Sigma", def: 6, min: 1, max: 20, step: 0.1 }, source },
  chandelier: { length: len(22), multiplier: { label: "Multiplier", def: 3, min: 0.5, max: 10, step: 0.1 } },
  atr_stop: { length: len(14), multiplier: { label: "Multiplier", def: 3, min: 0.5, max: 10, step: 0.1 } },
  tpo_ib: { minutes: { label: "Minutes", def: 60, min: 5, max: 240, step: 5 } },
  tpo_singles: {},
  tpo_npoc: {},
} as const;

export type SettingGroup = keyof typeof SETTING_FIELDS;

export const STUDY_TIMEFRAMES = ["5m", "15m", "30m", "60m", "4h", "1d", "1wk", "1mo"] as const;
export const NO_TIMEFRAME: readonly SettingGroup[] = ["ichimoku", "zigzag", "linreg", "alligator", "fractals", "correl", "vdelta", "cvd", "nvi", "pvi", "pvt", "rvol", "rs", "tpo_ib", "tpo_singles", "tpo_npoc", "vwap_study"];
export const CHAINABLE: readonly SettingGroup[] = ["sma", "ema", "wma", "hma", "dema", "tema", "kama"];
export const STYLED: readonly SettingGroup[] = ["ema", "vwap_study"];
export const MAX_EXTRAS = 24;

export interface LineLook { color: string; line: LineStyle; width: number }
export const DEFAULT_LOOK: LineLook = { color: "", line: "solid", width: 1 };

export interface StudyInstance { key: string; study: SettingGroup; params: Record<string, number>; tf: string; input?: string }

export type StudySettings = {
  [G in SettingGroup]: { [F in keyof (typeof SETTING_FIELDS)[G]]: number };
} & { pivotType: PivotType; timeframes: Partial<Record<SettingGroup, string>>; inputs: Partial<Record<SettingGroup, string>>; extras: StudyInstance[]; showPoc: boolean; fvgHour: boolean; fvgDay: boolean; vpArea: number; srMax: number; srMin: number; srDays: number; srSort: SrSort; srMerge: number; srMergeUnit: "%" | "$"; visible: Record<string, IntervalClass[]>; styles: Record<string, LineLook> };

export const SETTING_LABELS: Record<SettingGroup, string> = {
  stoch: "Stochastic",
  ichimoku: "Ichimoku",
  supertrend: "Supertrend",
  keltner: "Keltner",
  donchian: "Donchian",
  cci: "CCI",
  willr: "Williams %R",
  mfi: "MFI",
  sma: "SMA",
  ema: "EMA",
  vwap_study: "VWAP",
  wma: "WMA",
  hma: "Hull MA",
  vwma: "VWMA",
  zigzag: "ZigZag",
  linreg: "Linear regression",
  stochrsi: "Stoch RSI",
  aroon: "Aroon",
  cmf: "CMF",
  roc: "ROC",
  rsi_study: "RSI",
  macd_study: "MACD",
  psar: "Parabolic SAR",
  atr: "ATR",
  adx: "ADX",
  dmi: "DMI",
  bbpct: "Bollinger %B",
  bbw: "Bollinger width",
  ao: "Awesome Oscillator",
  trix: "TRIX",
  tsi: "TSI",
  vortex: "Vortex",
  chop: "Choppiness",
  hv: "Historical volatility",
  ad: "Accumulation/Distribution",
  dema: "DEMA",
  tema: "TEMA",
  kama: "KAMA",
  alligator: "Alligator",
  fractals: "Fractals",
  correl: "Correlation",
  vdelta: "Volume delta",
  cvd: "CVD",
  klinger: "Klinger",
  force: "Force index",
  eom: "Ease of movement",
  nvi: "NVI",
  pvi: "PVI",
  pvt: "PVT",
  rvol: "Relative volume",
  squeeze: "TTM Squeeze",
  ppo: "PPO",
  uo: "Ultimate oscillator",
  fisher: "Fisher",
  stc: "Schaff trend cycle",
  wavetrend: "WaveTrend",
  coppock: "Coppock",
  kst: "KST",
  dpo: "DPO",
  crsi: "Connors RSI",
  elder: "Elder ray",
  bop: "Balance of power",
  mass: "Mass index",
  cmo: "CMO",
  mom: "Momentum",
  rs: "Relative strength",
  ribbon: "MA ribbon",
  envelope: "MA envelope",
  mcginley: "McGinley",
  lsma: "LSMA",
  alma: "ALMA",
  chandelier: "Chandelier exit",
  atr_stop: "ATR stop",
  tpo_ib: "Initial balance",
  tpo_singles: "Single prints",
  tpo_npoc: "Naked POCs",
};

const isGroup = (g: unknown): g is SettingGroup => typeof g === "string" && Object.hasOwn(SETTING_FIELDS, g);

function cleanGroup(group: SettingGroup, v: unknown): Record<string, number> {
  const src = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: Record<string, number> = Object.fromEntries(Object.entries(SETTING_FIELDS[group]).map(([key, f]: [string, Field]) => {
    const n = src[key];
    if (typeof n !== "number" || !Number.isFinite(n)) return [key, f.def];
    const clamped = Math.min(f.max, Math.max(f.min, n));
    return [key, f.step >= 1 ? Math.round(clamped) : Math.round(clamped * 1000) / 1000];
  }));
  if (group === "psar") out.max = Math.max(out.max, out.step);
  return out;
}

function cleanInput(group: SettingGroup, v: unknown, self: string): string | undefined {
  return CHAINABLE.includes(group) && typeof v === "string" && v !== self && /^[a-z_]+(-\d+)?$/.test(v) ? v : undefined;
}

const withInput = (input: string | undefined) => (input ? { input } : {});

function cleanTimeframe(group: SettingGroup, tf: unknown): string {
  return !NO_TIMEFRAME.includes(group) && STUDY_TIMEFRAMES.includes(tf as (typeof STUDY_TIMEFRAMES)[number]) ? (tf as string) : "chart";
}

function cleanStyles(v: unknown, extras: ReadonlySet<string>): Record<string, LineLook> {
  return Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).flatMap(([key, raw]) => {
    if (!STYLED.some((g) => key === g || (key.startsWith(`${g}-`) && extras.has(key))) || !raw || typeof raw !== "object") return [];
    const { color, line, width } = raw as Partial<LineLook>;
    const look: LineLook = {
      color: typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : "",
      line: LINE_STYLES.find((x) => x === line) ?? DEFAULT_LOOK.line,
      width: LINE_WIDTHS.find((x) => x === width) ?? DEFAULT_LOOK.width,
    };
    return look.color || look.line !== DEFAULT_LOOK.line || look.width !== DEFAULT_LOOK.width ? [[key, look]] : [];
  }));
}

export function cleanSettings(v: unknown): StudySettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const group of Object.keys(SETTING_FIELDS) as SettingGroup[]) out[group] = cleanGroup(group, o[group]);
  out.pivotType = PIVOT_TYPES.includes(o.pivotType as PivotType) ? o.pivotType : "classic";
  const tfs = (o.timeframes && typeof o.timeframes === "object" ? o.timeframes : {}) as Record<string, unknown>;
  out.timeframes = Object.fromEntries(Object.entries(tfs).filter(([g]) => isGroup(g)).map(([g, tf]) => [g, cleanTimeframe(g as SettingGroup, tf)]).filter(([, tf]) => tf !== "chart"));
  const inputs = (o.inputs && typeof o.inputs === "object" ? o.inputs : {}) as Record<string, unknown>;
  out.inputs = Object.fromEntries(Object.entries(inputs).flatMap(([g, x]) => {
    const input = isGroup(g) ? cleanInput(g, x, g) : undefined;
    return input ? [[g, input]] : [];
  }));
  const seen = new Set<string>();
  out.extras = (Array.isArray(o.extras) ? o.extras : []).flatMap((x): StudyInstance[] => {
    if (!x || typeof x !== "object" || !isGroup(x.study) || typeof x.key !== "string") return [];
    if (!new RegExp(`^${x.study}-([2-9]|[1-9]\\d+)$`).test(x.key) || seen.has(x.key)) return [];
    seen.add(x.key);
    return [{ key: x.key, study: x.study, params: cleanGroup(x.study, x.params), tf: cleanTimeframe(x.study, x.tf), ...withInput(cleanInput(x.study, x.input, x.key)) }];
  }).slice(0, MAX_EXTRAS);
  out.vpArea = typeof o.vpArea === "number" && Number.isFinite(o.vpArea) ? Math.min(95, Math.max(50, Math.round(o.vpArea))) : 70;
  out.showPoc = typeof o.showPoc === "boolean" ? o.showPoc : true;
  out.fvgHour = typeof o.fvgHour === "boolean" ? o.fvgHour : true;
  out.fvgDay = typeof o.fvgDay === "boolean" ? o.fvgDay : true;
  out.srMax = typeof o.srMax === "number" && Number.isFinite(o.srMax) ? Math.min(20, Math.max(0, Math.round(o.srMax))) : 4;
  out.srMin = typeof o.srMin === "number" && Number.isFinite(o.srMin) ? Math.min(50, Math.max(2, Math.round(o.srMin))) : 2;
  out.srDays = typeof o.srDays === "number" && Number.isFinite(o.srDays) ? Math.min(3650, Math.max(0, Math.round(o.srDays))) : 0;
  out.srSort = typeof o.srSort === "string" && Object.hasOwn(SR_SORTS, o.srSort) ? o.srSort : "touches";
  out.srMerge = typeof o.srMerge === "number" && Number.isFinite(o.srMerge) ? Math.round(Math.min(10_000, Math.max(0, o.srMerge)) * 1000) / 1000 : 0.5;
  out.srMergeUnit = o.srMergeUnit === "$" ? "$" : "%";
  out.visible = cleanVisible(o.visible, seen);
  out.styles = cleanStyles(o.styles, seen);
  return out as StudySettings;
}

export const defaultSettings = (): StudySettings => cleanSettings(null);

export function studyInstances(on: Partial<Record<string, boolean>>, s: StudySettings): StudyInstance[] {
  const first = (Object.keys(SETTING_FIELDS) as SettingGroup[]).filter((g) => on[g]).map((g) => ({ key: g, study: g, params: s[g] as Record<string, number>, tf: s.timeframes[g] ?? "chart", ...withInput(s.inputs[g]) }));
  return [...first, ...s.extras];
}

export function nextKey(study: SettingGroup, s: StudySettings): string {
  let n = 2;
  while (s.extras.some((x) => x.key === `${study}-${n}`)) n++;
  return `${study}-${n}`;
}

export function instanceLabel(key: string): string {
  const [g, n] = key.split("-");
  return isGroup(g) ? `${SETTING_LABELS[g]}${n ? ` ${n}` : ""}` : key;
}

export function paramText(inst: StudyInstance): string {
  const parts = Object.entries(SETTING_FIELDS[inst.study]).map(([k, f]: [string, Field]) => (f.options ? (inst.params[k] !== f.def ? f.options[inst.params[k]] : "") : f.quiet ? "" : String(inst.params[k])));
  return [...parts, inst.input ? `on ${instanceLabel(inst.input)}` : ""].filter(Boolean).join(" ");
}
