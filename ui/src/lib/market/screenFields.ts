import { digitsFor, num, signed } from "../format";
import { priceDigits } from "../instrument";
import type { MarketRow } from "./marketUniverse";
import { CHART_PATTERN_INFO, CHART_PATTERN_KINDS, PATTERN_INFO, PATTERN_KINDS } from "../studies/patternInfo";
import { recentChartPatterns } from "./screenExtras";
import { DEFAULT_COLUMNS, FIELDS, MAX_VALUES, SECTORS, migrateRule, type Choice, type FieldDef } from "./screener";
import { sma } from "../options/strategy";
import { STUDIES, atr, computeStudy, ema, historicalVolatility, hma, wma } from "../studies/studies";
import { SETTING_FIELDS, SETTING_LABELS, type SettingGroup } from "../studies/studySettings";
import type { Candle, ScreenFundamentals, ScreenOp, ScreenRule } from "../types";

export type FieldType = "number" | "percent" | "boolean" | "enum";
export type FieldValue = number | string | boolean | string[] | null | undefined;
export type Item = MarketRow & Partial<Omit<ScreenFundamentals, "symbol" | "error">> & { daily?: readonly Candle[] };

export interface ScreenField {
  id: string;
  label: string;
  group: string;
  type: FieldType;
  stage: 1 | 2;
  rust?: boolean;
  unit?: string;
  digits?: number;
  start?: number;
  signed?: boolean;
  options?: readonly Choice[];
  get: (r: Item) => FieldValue;
}

const DAY = 86_400;
const PATTERN_BARS = 150;
export const STAGE2_CAP = 300;
export const MAX_COLUMNS = 40;

const memo = new WeakMap<readonly Candle[], Map<string, unknown>>();
function once<T>(b: readonly Candle[], key: string, f: () => T): T {
  let m = memo.get(b);
  if (!m) memo.set(b, (m = new Map()));
  if (!m.has(key)) m.set(key, f());
  return m.get(key) as T;
}

const fin = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const pctFrom = (x: number | null | undefined, base: number | null | undefined) => (x != null && base != null && base > 0 ? (x / base - 1) * 100 : null);
const closes = (b: readonly Candle[]) => once(b, "c", () => b.map((c) => c.c));
const lastAt = (b: readonly Candle[], s: readonly (number | null)[], back = 0) => fin(s[b.length - 1 - back]);
const close = (b: readonly Candle[], back = 0) => fin(b[b.length - 1 - back]?.c);
const onBars = (f: (b: readonly Candle[]) => FieldValue) => (r: Item): FieldValue => (r.daily?.length ? f(r.daily) : null);

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

function baseBack(b: readonly Candle[], days: number): number | null {
  const last = b[b.length - 1];
  if (!last) return null;
  const target = last.t - days * DAY;
  for (let i = b.length - 1; i >= 0; i--) if (b[i].t <= target) return b[i].c;
  return b[0].t - target <= 4 * DAY ? b[0].c : null;
}

function baseYtd(b: readonly Candle[]): number | null {
  const year = (t: number) => new Date(t * 1000).getUTCFullYear();
  const current = year(b[b.length - 1].t);
  for (let i = b.length - 1; i >= 0; i--) if (year(b[i].t) < current) return b[i].c;
  return null;
}

function window(b: readonly Candle[], n: number): readonly Candle[] | null {
  return b.length >= n ? b.slice(b.length - n) : null;
}

const smaS = (b: readonly Candle[], n: number) => once(b, `sma${n}`, () => sma(closes(b), n));
const emaS = (b: readonly Candle[], n: number) => once(b, `ema${n}`, () => ema(closes(b), n));
const wmaS = (b: readonly Candle[], n: number) => once(b, `wma${n}`, () => wma(b, n));
const hmaS = (b: readonly Candle[], n: number) => once(b, `hma${n}`, () => hma(b, n));
const MA = { sma: smaS, ema: emaS, wma: wmaS, hma: hmaS };
type MaKind = keyof typeof MA;

function crossedWithin(b: readonly Candle[], a: readonly (number | null)[], c: readonly (number | null)[], bars: number, up: boolean): boolean | null {
  const n = b.length;
  if (fin(a[n - 1]) == null || fin(c[n - 1]) == null) return null;
  for (let i = n - 1; i >= Math.max(1, n - bars); i--) {
    const [a0, a1, c0, c1] = [fin(a[i - 1]), fin(a[i]), fin(c[i - 1]), fin(c[i])];
    if (a0 == null || a1 == null || c0 == null || c1 == null) continue;
    if (up ? a0 <= c0 && a1 > c1 : a0 >= c0 && a1 < c1) return true;
  }
  return false;
}

const pct = (id: string, label: string, group: string, get: ScreenField["get"], stage: 1 | 2 = 2, start = 0): ScreenField => ({ id, label, group, type: "percent", stage, unit: "%", digits: 2, signed: true, start, get });
const numeric = (id: string, label: string, group: string, get: ScreenField["get"], stage: 1 | 2 = 2, unit = "", digits = 2, start = 0): ScreenField => ({ id, label, group, type: "number", stage, unit, digits, start, get });
const flag = (id: string, label: string, group: string, get: ScreenField["get"], stage: 1 | 2 = 2): ScreenField => ({ id, label, group, type: "boolean", stage, get });
const enumOf = (id: string, label: string, group: string, get: ScreenField["get"], options?: readonly Choice[]): ScreenField => ({ id, label, group, type: "enum", stage: 1, options, get });

const G = {
  desc: "Descriptive",
  value: "Valuation & fundamentals",
  quote: "Price & volume",
  perf: "Performance",
  hilo: "Highs & lows",
  ma: "Moving averages",
  cross: "Crossovers & states",
  gaps: "Gaps",
  vol: "Volatility",
  volume: "Volume",
  candles: "Candlestick patterns (built-in universes)",
  charts: "Chart patterns",
};

const BUCKETS: [string, number][] = [["Mega", 200e9], ["Large", 10e9], ["Mid", 2e9], ["Small", 300e6], ["Micro", 50e6], ["Nano", 0]];

const descriptive: ScreenField[] = [
  enumOf("industry", "Industry", G.desc, (r) => r.industry),
  enumOf("country", "Country", G.desc, (r) => r.country),
  enumOf("exchange", "Exchange", G.desc, (r) => r.exchange),
  enumOf("currency", "Currency", G.desc, (r) => r.currency),
  enumOf("cap_size", "Market cap size", G.desc, (r) => (r.market_cap ? BUCKETS.find(([, min]) => r.market_cap! >= min)?.[0] : null), BUCKETS.map(([b]) => ({ value: b, label: b }))),
  numeric("ipo_year", "IPO year", G.desc, (r) => r.ipo_year, 1, "", 0, 2015),
  numeric("analyst_rating", "Analyst rating (1 buy to 5 sell)", G.value, (r) => r.analyst_rating, 1, "", 1, 2),
  numeric("forward_pe", "Forward P/E", G.value, (r) => r.forward_pe, 1, "", 1, 20),
  numeric("price_to_book", "Price to book", G.value, (r) => r.price_to_book, 1, "", 2, 3),
  numeric("book_value", "Book value per share", G.value, (r) => r.book_value, 1),
  numeric("eps_forward", "Forward EPS", G.value, (r) => r.eps_forward, 1),
  pct("eps_growth_fwd", "Forward EPS growth %", G.value, (r) => (r.eps != null && r.eps > 0 ? pctFrom(r.eps_forward, r.eps) : null), 1, 10),
  pct("earnings_yield", "Earnings yield %", G.value, (r) => (r.eps != null && r.price ? (r.eps / r.price) * 100 : null), 1, 5),
  numeric("dividend_rate", "Dividend per share", G.value, (r) => r.dividend_rate, 1),
  numeric("shares", "Shares outstanding (M)", G.value, (r) => (r.shares == null ? null : r.shares / 1e6), 1, "M", 1, 100),
  numeric("net_change", "Net change", G.quote, (r) => r.net_change, 1, "", 2, 0),
  numeric("dollar_volume", "Dollar volume ($M)", G.quote, (r) => (r.price != null && r.volume != null ? (r.price * r.volume) / 1e6 : null), 1, "M", 1, 10),
  numeric("open", "Open", G.quote, (r) => r.open, 1),
  numeric("day_high", "Day high", G.quote, (r) => r.day_high, 1),
  numeric("day_low", "Day low", G.quote, (r) => r.day_low, 1),
  numeric("prev_close", "Previous close", G.quote, (r) => r.prev_close, 1),
  pct("day_range_pct", "Day range %", G.quote, (r) => (r.day_high != null && r.day_low != null && r.prev_close ? ((r.day_high - r.day_low) / r.prev_close) * 100 : null), 1, 3),
  pct("from_open", "Change from open %", G.quote, (r) => pctFrom(r.price, r.open), 1),
  numeric("high_52w", "52W high", G.quote, (r) => r.high_52w, 1),
  numeric("low_52w", "52W low", G.quote, (r) => r.low_52w, 1),
  pct("from_high_52w_q", "From 52W high % (quote)", G.quote, (r) => pctFrom(r.price, r.high_52w), 1, -10),
  pct("from_low_52w_q", "From 52W low % (quote)", G.quote, (r) => pctFrom(r.price, r.low_52w), 1, 10),
  numeric("avg_volume_3m", "Avg volume 3M (M)", G.quote, (r) => (r.avg_volume_3m == null ? null : r.avg_volume_3m / 1e6), 1, "M", 2, 1),
  numeric("avg_volume_10d", "Avg volume 10D (M)", G.quote, (r) => (r.avg_volume_10d == null ? null : r.avg_volume_10d / 1e6), 1, "M", 2, 1),
  numeric("rel_volume_q", "Relative volume vs 3M avg (quote)", G.quote, (r) => (r.volume != null && r.avg_volume_3m ? r.volume / r.avg_volume_3m : null), 1, "x", 2, 1.5),
  pct("vs_avg50_q", "Price vs 50-day avg % (quote)", G.quote, (r) => pctFrom(r.price, r.avg_50d), 1),
  pct("vs_avg200_q", "Price vs 200-day avg % (quote)", G.quote, (r) => pctFrom(r.price, r.avg_200d), 1),
];

const PERF: [string, string, (b: readonly Candle[]) => number | null][] = [
  ["perf_1d", "Perf 1D %", (b) => close(b, 1)],
  ["perf_2d", "Perf 2D %", (b) => close(b, 2)],
  ["perf_3d", "Perf 3D %", (b) => close(b, 3)],
  ["perf_1w", "Perf 1W %", (b) => baseBack(b, 7)],
  ["perf_2w", "Perf 2W %", (b) => baseBack(b, 14)],
  ["perf_1m", "Perf 1M %", (b) => baseBack(b, 30)],
  ["perf_2m", "Perf 2M %", (b) => baseBack(b, 61)],
  ["perf_3m", "Perf 3M %", (b) => baseBack(b, 91)],
  ["perf_6m", "Perf 6M %", (b) => baseBack(b, 182)],
  ["perf_9m", "Perf 9M %", (b) => baseBack(b, 273)],
  ["perf_ytd", "Perf YTD %", baseYtd],
  ["perf_1y", "Perf 1Y %", (b) => baseBack(b, 365)],
  ["perf_2y", "Perf 2Y %", (b) => baseBack(b, 730)],
  ["perf_3y", "Perf 3Y %", (b) => baseBack(b, 1095)],
  ["perf_5y", "Perf 5Y %", (b) => baseBack(b, 1825)],
];
const performance = PERF.map(([id, label, base]) => pct(id, label, G.perf, onBars((b) => pctFrom(close(b), base(b)))));

const HILO_SPANS: [number, string][] = [[5, "5D"], [10, "10D"], [20, "20D"], [50, "50D"], [100, "100D"], [200, "200D"], [252, "52W"], [504, "2Y"], [756, "3Y"], [1260, "5Y"]];
const hiOf = (b: readonly Candle[], n: number) => once(b, `hi${n}`, () => (window(b, n) ? Math.max(...window(b, n)!.map((c) => c.h)) : null));
const loOf = (b: readonly Candle[], n: number) => once(b, `lo${n}`, () => (window(b, n) ? Math.min(...window(b, n)!.map((c) => c.l)) : null));
const spanId = (n: number) => (n === 252 ? "52w" : String(n));
const highsLows: ScreenField[] = [
  ...HILO_SPANS.flatMap(([n, label]) => [
    pct(`from_high_${spanId(n)}`, `From ${label} high %`, G.hilo, onBars((b) => pctFrom(close(b), hiOf(b, n))), 2, -10),
    pct(`from_low_${spanId(n)}`, `From ${label} low %`, G.hilo, onBars((b) => pctFrom(close(b), loOf(b, n))), 2, 10),
  ]),
  ...[5, 10, 20, 50, 100, 252].flatMap((n) => [
    flag(`new_high_${n}`, `New ${n}-day high`, G.hilo, onBars((b) => (hiOf(b, n) == null ? null : b[b.length - 1].h >= hiOf(b, n)!))),
    flag(`new_low_${n}`, `New ${n}-day low`, G.hilo, onBars((b) => (loOf(b, n) == null ? null : b[b.length - 1].l <= loOf(b, n)!))),
  ]),
  ...[10, 20, 50, 252].map((n) =>
    numeric(`range_pos_${n}`, `Position in ${n}-day range %`, G.hilo, onBars((b) => {
      const [hi, lo, c] = [hiOf(b, n), loOf(b, n), close(b)];
      return hi != null && lo != null && c != null && hi > lo ? ((c - lo) / (hi - lo)) * 100 : null;
    }), 2, "%", 1, 50),
  ),
  ...(["high", "low"] as const).map((side) =>
    numeric(`bars_since_${side}_252`, `Bars since 52W ${side}`, G.hilo, onBars((b) => {
      const w = window(b, 252);
      if (!w) return null;
      const target = side === "high" ? hiOf(b, 252) : loOf(b, 252);
      for (let i = w.length - 1; i >= 0; i--) if ((side === "high" ? w[i].h : w[i].l) === target) return w.length - 1 - i;
      return null;
    }), 2, "", 0, 20),
  ),
];

const MA_LENGTHS: Record<MaKind, number[]> = {
  sma: [5, 10, 20, 30, 50, 100, 150, 200, 250],
  ema: [5, 8, 9, 10, 12, 13, 20, 21, 26, 30, 34, 50, 55, 89, 100, 200],
  wma: [10, 20, 50, 100, 200],
  hma: [9, 20, 50, 100],
};
const maName = (k: MaKind) => (k === "hma" ? "Hull MA" : k.toUpperCase());
const movingAverages: ScreenField[] = [
  ...(Object.keys(MA_LENGTHS) as MaKind[]).flatMap((k) =>
    MA_LENGTHS[k].map((n) => pct(`vs_${k}${n}`, `Price vs ${maName(k)} ${n} %`, G.ma, onBars((b) => pctFrom(close(b), lastAt(b, MA[k](b, n)))))),
  ),
  ...([["sma", [10, 20, 50, 100, 200]], ["ema", [9, 21, 50, 200]]] as [MaKind, number[]][]).flatMap(([k, ns]) =>
    ns.map((n) => flag(`above_${k}${n}`, `Price above ${maName(k)} ${n}`, G.ma, onBars((b) => {
      const [c, m] = [close(b), lastAt(b, MA[k](b, n))];
      return c == null || m == null ? null : c > m;
    }))),
  ),
  ...[20, 50, 200].map((n) => flag(`sma${n}_rising`, `SMA ${n} rising (vs 5 bars ago)`, G.ma, onBars((b) => {
    const [now, then] = [lastAt(b, smaS(b, n)), lastAt(b, smaS(b, n), 5)];
    return now == null || then == null ? null : now > then;
  }))),
];

type Line = { id: string; label: string; get: (b: readonly Candle[]) => readonly (number | null)[] };
const line = (k: MaKind | "price", n = 0): Line =>
  k === "price" ? { id: "price", label: "Price", get: closes } : { id: `${k}${n}`, label: `${maName(k)} ${n}`, get: (b) => MA[k](b, n) };
const PAIRS: [Line, Line, string?][] = [
  [line("sma", 50), line("sma", 200), "Golden cross"],
  [line("sma", 20), line("sma", 50)],
  [line("ema", 9), line("ema", 21)],
  [line("ema", 12), line("ema", 26)],
  [line("price"), line("sma", 20)],
  [line("price"), line("sma", 50)],
  [line("price"), line("sma", 200)],
];
const crossovers: ScreenField[] = [
  ...PAIRS.flatMap(([a, c, name]) =>
    [5, 10, 20].flatMap((within) =>
      ([true, false] as const).map((up) =>
        flag(
          `x_${up ? "up" : "dn"}_${a.id}_${c.id}_${within}`,
          `${name ? `${up ? name : "Death cross"} (${a.label} ${up ? "over" : "under"} ${c.label})` : `${a.label} crossed ${up ? "above" : "below"} ${c.label}`} within ${within} bars`,
          G.cross,
          onBars((b) => crossedWithin(b, a.get(b), c.get(b), within, up)),
        ),
      ),
    ),
  ),
  ...PAIRS.slice(0, 4).map(([a, c]) => flag(`${a.id}_above_${c.id}`, `${a.label} above ${c.label}`, G.cross, onBars((b) => {
    const [x, y] = [lastAt(b, a.get(b)), lastAt(b, c.get(b))];
    return x == null || y == null ? null : x > y;
  }))),
];

const gapAt = (b: readonly Candle[], back: number) => {
  const i = b.length - 1 - back;
  return i >= 1 ? pctFrom(b[i].o, b[i - 1].c) : null;
};
const gapList = (b: readonly Candle[], n: number) => once(b, `gaps${n}`, () => (b.length > n ? Array.from({ length: n }, (_, k) => gapAt(b, k)).filter((g): g is number => g != null) : []));
const gaps: ScreenField[] = [
  pct("gap_prev", "Previous bar gap %", G.gaps, onBars((b) => gapAt(b, 1))),
  ...[20, 50].map((n) => pct(`gap_abs_avg_${n}`, `Avg absolute gap ${n}D %`, G.gaps, onBars((b) => mean(gapList(b, n).map(Math.abs))), 2, 1)),
  pct("gap_up_max_20", "Largest gap up 20D %", G.gaps, onBars((b) => (gapList(b, 20).length ? Math.max(...gapList(b, 20)) : null)), 2, 2),
  pct("gap_down_max_20", "Largest gap down 20D %", G.gaps, onBars((b) => (gapList(b, 20).length ? Math.min(...gapList(b, 20)) : null)), 2, -2),
  flag("gap_filled", "Today's gap filled", G.gaps, onBars((b) => {
    const [c, p] = [b[b.length - 1], b[b.length - 2]];
    if (!c || !p || c.o === p.c) return null;
    return c.o > p.c ? c.l <= p.c : c.h >= p.c;
  })),
];

const volatility: ScreenField[] = [
  ...[5, 7, 10, 14, 20, 50].map((n) => pct(n === 14 ? "atr_pct" : `atr_pct_${n}`, `ATR ${n} %`, G.vol, onBars((b) => {
    const a = lastAt(b, once(b, `atr${n}`, () => atr(b, n)));
    const c = close(b);
    return a != null && c ? (a / c) * 100 : null;
  }), 2, 3)),
  ...[10, 20, 30, 60, 100, 252].map((n) => pct(`hv_${n}`, `Historical volatility ${n}D %`, G.vol, onBars((b) => lastAt(b, once(b, `hv${n}`, () => historicalVolatility(closes(b), n, 252)))), 2, 30)),
  pct("range_today", "Today's range %", G.vol, onBars((b) => {
    const c = b[b.length - 1];
    return c.c > 0 ? ((c.h - c.l) / c.c) * 100 : null;
  }), 2, 3),
  ...[5, 20].map((n) => pct(`range_avg_${n}`, `Avg daily range ${n}D %`, G.vol, onBars((b) => {
    const w = window(b, n);
    return w ? mean(w.filter((c) => c.c > 0).map((c) => ((c.h - c.l) / c.c) * 100)) : null;
  }), 2, 3)),
];

const avgVolume = (b: readonly Candle[], n: number, skipLast: boolean) => {
  const end = skipLast ? b.length - 1 : b.length;
  return end >= n ? mean(b.slice(end - n, end).map((c) => c.v)) : null;
};
const volumeFields: ScreenField[] = [
  ...[5, 10, 20, 50, 100].map((n) => numeric(n === 20 ? "rel_volume" : `rvol_${n}`, `Relative volume vs ${n}D avg`, G.volume, onBars((b) => {
    const avg = avgVolume(b, n, true);
    return avg ? b[b.length - 1].v / avg : null;
  }), 2, "x", 2, 1.5)),
  ...[10, 20, 50, 90].map((n) => numeric(`avg_vol_${n}`, `Avg volume ${n}D (M)`, G.volume, onBars((b) => {
    const avg = avgVolume(b, n, false);
    return avg == null ? null : avg / 1e6;
  }), 2, "M", 2, 1)),
  numeric("avg_dollar_vol_20", "Avg dollar volume 20D ($M)", G.volume, onBars((b) => {
    const w = window(b, 20);
    return w ? mean(w.map((c) => c.c * c.v))! / 1e6 : null;
  }), 2, "M", 1, 10),
  numeric("updown_vol_20", "Up/down volume ratio 20D", G.volume, onBars((b) => {
    const w = window(b, 21);
    if (!w) return null;
    let [up, down] = [0, 0];
    for (let i = 1; i < w.length; i++) (w[i].c >= w[i - 1].c ? (up += w[i].v) : (down += w[i].v));
    return down ? up / down : null;
  }), 2, "x", 2, 1),
  numeric("vol_trend_10_50", "Avg volume 10D vs 50D", G.volume, onBars((b) => {
    const [a, c] = [avgVolume(b, 10, false), avgVolume(b, 50, false)];
    return a != null && c ? a / c : null;
  }), 2, "x", 2, 1),
];

type Spec = [group: SettingGroup, outs: [key: string, label: string][], variants: Record<string, number>[], kind?: "raw" | "dist" | "up"];
const one: [string, string][] = [["value", ""]];
const lens = (...ns: number[]) => ns.map((length) => ({ length }));
const SPECS: Spec[] = [
  ["rsi_study", one, lens(2, 3, 5, 7, 9, 14, 21, 25, 50)],
  ["stoch", [["k", "%K"], ["d", "%D"]], [{ k: 14, smooth: 3, d: 3 }, { k: 5, smooth: 3, d: 3 }, { k: 21, smooth: 7, d: 7 }]],
  ["stochrsi", [["k", "%K"], ["d", "%D"]], [{ rsi: 14, stoch: 14, k: 3, d: 3 }, { rsi: 7, stoch: 7, k: 3, d: 3 }]],
  ["cci", one, lens(14, 20, 50, 100)],
  ["willr", one, lens(10, 14, 21)],
  ["mfi", one, lens(10, 14, 21)],
  ["macd_study", [["line", "line"], ["signal", "signal"], ["hist", "histogram"]], [{ fast: 12, slow: 26, signal: 9 }, { fast: 5, slow: 35, signal: 5 }, { fast: 8, slow: 17, signal: 9 }]],
  ["adx", one, lens(7, 14, 21, 28)],
  ["dmi", [["plus", "+DI"], ["minus", "-DI"]], lens(7, 14, 21)],
  ["aroon", [["up", "up"], ["down", "down"]], lens(14, 25, 50)],
  ["cmf", one, lens(10, 20, 50)],
  ["roc", one, lens(5, 9, 12, 25, 50)],
  ["bbpct", one, [{ length: 20, multiplier: 2 }, { length: 10, multiplier: 1.5 }, { length: 50, multiplier: 2.5 }]],
  ["bbw", one, [{ length: 20, multiplier: 2 }, { length: 10, multiplier: 1.5 }, { length: 50, multiplier: 2.5 }]],
  ["ao", one, [{ fast: 5, slow: 34 }]],
  ["trix", one, lens(9, 18, 30)],
  ["tsi", [["value", ""], ["signal", "signal"]], [{ long: 25, short: 13, signal: 13 }]],
  ["vortex", [["plus", "+VI"], ["minus", "-VI"]], lens(14, 21)],
  ["chop", one, lens(14, 28)],
  ["klinger", [["value", ""], ["signal", "signal"]], [{ fast: 34, slow: 55, signal: 13 }]],
  ["force", one, lens(2, 13)],
  ["eom", one, lens(14)],
  ["squeeze", one, [{ length: 20, bb: 2, kc: 1.5 }]],
  ["ppo", [["line", "line"], ["signal", "signal"], ["hist", "histogram"]], [{ fast: 12, slow: 26, signal: 9 }]],
  ["uo", one, [{ fast: 7, mid: 14, slow: 28 }]],
  ["fisher", [["value", ""], ["signal", "signal"]], lens(9)],
  ["stc", one, [{ length: 10, fast: 23, slow: 50 }]],
  ["wavetrend", [["value", ""], ["signal", "signal"]], [{ channel: 10, average: 21 }]],
  ["coppock", one, [{ wma: 10, long: 14, short: 11 }]],
  ["kst", [["value", ""], ["signal", "signal"]], [{ signal: 9 }]],
  ["dpo", one, lens(20)],
  ["crsi", one, [{ rsi: 3, streak: 2, rank: 100 }]],
  ["elder", [["plus", "bull power"], ["minus", "bear power"]], lens(13)],
  ["bop", one, lens(14)],
  ["mass", one, [{ ema: 9, sum: 25 }]],
  ["cmo", one, lens(9, 14, 20)],
  ["mom", one, lens(10, 20)],
  ["kama", one, [{ length: 10, fast: 2, slow: 30 }], "dist"],
  ["dema", one, lens(20, 50), "dist"],
  ["tema", one, lens(20, 50), "dist"],
  ["mcginley", one, lens(14), "dist"],
  ["alma", one, [{ length: 9, offset: 0.85, sigma: 6 }], "dist"],
  ["lsma", one, lens(25), "dist"],
  ["vwma", one, lens(20, 50), "dist"],
  ["keltner", [["upper", "upper"], ["lower", "lower"]], [{ ema: 20, atr: 10, multiplier: 2 }], "dist"],
  ["donchian", [["upper", "upper"], ["lower", "lower"]], lens(20, 55), "dist"],
  ["ichimoku", [["tenkan", "conversion"], ["kijun", "base"]], [{ conversion: 9, base: 26, spanB: 52, displacement: 26 }], "dist"],
  ["linreg", [["mid", "mid"]], [{ length: 100, deviations: 2 }], "dist"],
  ["supertrend", one, [{ length: 10, multiplier: 3 }], "dist"],
  ["psar", one, [{ step: 0.02, max: 0.2 }], "dist"],
  ["chandelier", one, [{ length: 22, multiplier: 3 }], "dist"],
  ["atr_stop", one, [{ length: 14, multiplier: 3 }], "dist"],
  ["supertrend", [["up", ""]], [{ length: 10, multiplier: 3 }], "up"],
  ["psar", [["up", ""]], [{ step: 0.02, max: 0.2 }], "up"],
  ["chandelier", [["up", ""]], [{ length: 22, multiplier: 3 }], "up"],
  ["atr_stop", [["up", ""]], [{ length: 14, multiplier: 3 }], "up"],
];

const SHORT: Partial<Record<SettingGroup, string>> = { rsi_study: "rsi", macd_study: "macd" };
const defaults = (g: SettingGroup) => Object.fromEntries(Object.entries(SETTING_FIELDS[g]).map(([k, f]) => [k, (f as { def: number }).def]));
const studyGroup = (g: SettingGroup) => `Studies: ${STUDIES.find((s) => s.id === g)?.category ?? "Other"}`;
const valueText = (v: number) => String(v).replace(".", "p");

function studyField(g: SettingGroup, [out, outLabel]: [string, string], variant: Record<string, number>, kind: "raw" | "dist" | "up"): ScreenField {
  const vals = Object.values(variant);
  const params = { ...defaults(g), ...variant };
  const key = `${g}:${JSON.stringify(params)}`;
  const rec = (b: readonly Candle[]) => once(b, key, () => computeStudy(g, b, params));
  const series = (b: readonly Candle[]) => rec(b)[out] ?? [];
  const base = SHORT[g] ?? g;
  const id = `${kind === "up" ? `${base}_up` : kind === "dist" ? `vs_${base}${out === "value" ? "" : `_${out}`}` : `${base}${out === "value" ? "" : `_${out}`}`}_${vals.map(valueText).join("_")}`;
  const name = `${SETTING_LABELS[g]}${outLabel ? ` ${outLabel}` : ""} (${vals.join(", ")})`;
  if (kind === "up") return flag(id, `${SETTING_LABELS[g]} bullish (${vals.join(", ")})`, G.cross, onBars((b) => (lastAt(b, rec(b).value ?? []) == null ? null : series(b)[b.length - 1] != null)));
  if (kind === "dist") return pct(id, `Price vs ${name} %`, studyGroup(g), onBars((b) => pctFrom(close(b), lastAt(b, series(b)))));
  return numeric(id, name, studyGroup(g), onBars((b) => lastAt(b, series(b))));
}

const studyFields = SPECS.flatMap(([g, outs, variants, kind = "raw"]) => variants.flatMap((v) => outs.map((o) => studyField(g, o, v, kind))));

const STATES: ScreenField[] = [
  flag("macd_above_signal", "MACD above signal (12, 26, 9)", G.cross, onBars((b) => {
    const r = once(b, "macd:12,26,9", () => computeStudy("macd_study", b, { ...defaults("macd_study") }));
    const [l, s] = [lastAt(b, r.line ?? []), lastAt(b, r.signal ?? [])];
    return l == null || s == null ? null : l > s;
  })),
  flag("squeeze_on", "TTM Squeeze on", G.cross, onBars((b) => {
    const r = once(b, "squeeze:default", () => computeStudy("squeeze", b, { ...defaults("squeeze") }));
    return lastAt(b, r.value ?? []) == null ? null : (r.on ?? [])[b.length - 1] != null;
  })),
];

const patternsRecent = (b: readonly Candle[]) => once(b, "patterns", () => recentChartPatterns(b.slice(-PATTERN_BARS)));
const candlePatterns = PATTERN_KINDS.map((k): ScreenField => ({ id: `cdl_${k}`, label: PATTERN_INFO[k].name, group: G.candles, type: "boolean", stage: 2, rust: true, get: (r) => (r.patterns ? r.patterns.includes(k) : null) }));
const chartPatterns = CHART_PATTERN_KINDS.map((k) => flag(`pat_${k}`, CHART_PATTERN_INFO[k].name, G.charts, (r) => (r.daily?.length ? patternsRecent(r.daily).includes(k) : r.patterns?.includes(k) ? true : null)));

const generated: ScreenField[] = [...descriptive, ...performance, ...highsLows, ...movingAverages, ...crossovers, ...STATES, ...gaps, ...volatility, ...volumeFields, ...studyFields, ...candlePatterns, ...chartPatterns];
const byGenerated = new Map(generated.map((f) => [f.id, f]));

const ALIAS: Record<string, string> = { rsi: "rsi_14", macd_hist: "macd_hist_12_26_9", change: "perf_1d", gap_pct: "gap_today" };
const LEGACY_GROUP: Record<string, string> = { "Price & volume": G.quote, Performance: G.perf, Technical: "Technical", Fundamentals: G.value };
const ROW_STAGE = new Set(["price", "change", "volume"]);

const gapToday = pct("gap_today", "Gap %", G.gaps, onBars((b) => gapAt(b, 0)));
const fallbacks = new Map<string, ScreenField>([...byGenerated, ["gap_today", gapToday], ["price", numeric("price", "", "", onBars((b) => close(b)))], ["volume", numeric("volume", "", "", onBars((b) => b[b.length - 1].v / 1e6))]]);

function legacy(def: FieldDef): ScreenField {
  const stage1 = def.fund || ROW_STAGE.has(def.key);
  const back = fallbacks.get(ALIAS[def.key] ?? def.key);
  const type: FieldType = def.text ? "enum" : def.unit === "%" ? "percent" : "number";
  return {
    id: def.key,
    label: def.label,
    group: LEGACY_GROUP[def.group] ?? def.group,
    type,
    stage: stage1 ? 1 : 2,
    rust: !stage1 || undefined,
    unit: def.unit,
    digits: def.digits,
    start: def.start,
    signed: def.signed,
    options: def.options,
    get: (r) => {
      const v = def.get(r);
      const empty = v == null || (typeof v === "number" && !Number.isFinite(v)) || (def.key === "pattern" && Array.isArray(v) && !r.patterns && !!r.daily);
      if (!empty) return v;
      if (def.key === "pattern") return r.daily?.length ? patternsRecent(r.daily) : v;
      return back ? back.get(r) : v;
    },
  };
}

const legacyFields = FIELDS.map(legacy);
const legacyIds = new Set(legacyFields.map((f) => f.id));

export const CATALOGUE: ScreenField[] = [...legacyFields, ...generated.filter((f) => !legacyIds.has(f.id))];
const byId = new Map(CATALOGUE.map((f) => [f.id, f]));
export const CATALOGUE_GROUPS = [...new Set(CATALOGUE.map((f) => f.group))];

export const fieldById = (id: string): ScreenField | undefined => byId.get(id);

export const needsDaily = (f: ScreenField, builtIn: boolean) => f.stage === 2 && !(builtIn && f.rust);

export function cleanFieldColumns(keys: readonly string[] | undefined): string[] {
  const known = [...new Set(keys ?? [])].filter((k) => byId.has(k)).slice(0, MAX_COLUMNS);
  return known.length ? known : DEFAULT_COLUMNS;
}

export function searchFields(query: string, fields: readonly ScreenField[] = CATALOGUE): ScreenField[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...fields];
  return fields.filter((f) => {
    const hay = `${f.label} ${f.group} ${f.id}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export type UiOp = "above" | "below" | "between" | "equals" | "true" | "false" | "is" | "any";
export const UI_OP_LABEL: Record<UiOp, string> = { above: "above", below: "below", between: "between", equals: "equals", true: "is true", false: "is false", is: "is", any: "is any of" };

export function uiOps(f: ScreenField): UiOp[] {
  if (f.type === "boolean") return ["true", "false"];
  if (f.type === "enum") return ["is", "any"];
  return ["above", "below", "between", "equals"];
}

export function uiOpOf(rule: ScreenRule, f: ScreenField | undefined): UiOp {
  if (f?.type === "boolean") return rule.values?.[0] === "false" ? "false" : "true";
  if (rule.op === "is" && f && f.type !== "enum") return "equals";
  return rule.op;
}

export function toRule(kind: string, op: UiOp, value: number, value2: number, values: string[]): ScreenRule {
  if (op === "true" || op === "false") return { kind, op: "is", value: 0, values: [op] };
  if (op === "equals") return { kind, op: "is", value, values: [String(value)] };
  if (op === "is" || op === "any") return { kind, op, value: 0, values: [...values] };
  return { kind, op: op as ScreenOp, value, ...(op === "between" ? { value2 } : {}) };
}

export function defaultRule(f: ScreenField): ScreenRule {
  if (f.type === "boolean") return toRule(f.id, "true", 0, 0, []);
  if (f.type === "enum") return { kind: f.id, op: "is", value: 0, values: [] };
  return { kind: f.id, op: f.id === "rsi" ? "below" : "above", value: f.id === "rsi" ? 30 : (f.start ?? 0) };
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function ruleOk(raw: ScreenRule): boolean {
  const rule = migrateRule(raw);
  const f = byId.get(rule.kind);
  if (!f) return false;
  const values = rule.values ?? [];
  if (f.type === "boolean") return rule.op === "is" && values.length === 1 && (values[0] === "true" || values[0] === "false");
  if (f.type === "enum") return (rule.op === "is" || rule.op === "any") && values.length >= 1 && values.length <= MAX_VALUES && (rule.op !== "is" || values.length === 1) && values.every((v) => v.length > 0 && v.length <= 40);
  const nums = rule.op === "between" ? [rule.value, rule.value2] : [rule.value];
  if (!nums.every(finite)) return false;
  if (rule.kind === "rsi" && !nums.every((v) => v >= 0 && v <= 100)) return false;
  if (rule.op === "is") return values.length === 1 && Number(values[0]) === rule.value;
  return rule.op === "above" || rule.op === "below" || rule.op === "between";
}

export function ruleMatches(r: Item, raw: ScreenRule): boolean {
  if (!ruleOk(raw)) return false;
  const rule = migrateRule(raw);
  const f = byId.get(rule.kind)!;
  const v = f.get(r);
  const values = rule.values ?? [];
  if (f.type === "boolean") return typeof v === "boolean" && v === (values[0] === "true");
  if (f.type === "enum") {
    if (Array.isArray(v)) return values.some((x) => v.includes(x));
    return typeof v === "string" && values.some((x) => x.toLowerCase() === v.toLowerCase());
  }
  if (!finite(v)) return false;
  if (rule.op === "is") return Number(v.toFixed(f.digits ?? 2)) === rule.value;
  if (rule.op === "between") {
    const [lo, hi] = [Math.min(rule.value, rule.value2!), Math.max(rule.value, rule.value2!)];
    return v >= lo && v <= hi;
  }
  return rule.op === "above" ? v > rule.value : v < rule.value;
}

export function filterItems<T extends Item>(items: readonly T[], rules: readonly ScreenRule[]): T[] {
  const active = rules.filter(ruleOk);
  return items.filter((r) => !r.error && active.every((rule) => ruleMatches(r, rule)));
}

export function splitRules(rules: readonly ScreenRule[], builtIn: boolean): { pre: ScreenRule[]; post: ScreenRule[] } {
  const late = (r: ScreenRule) => {
    const f = byId.get(migrateRule(r).kind);
    return !!f && needsDaily(f, builtIn);
  };
  return { pre: rules.filter((r) => !late(r)), post: rules.filter(late) };
}

export function rankForBars<T extends Item>(items: readonly T[], cap = STAGE2_CAP): T[] {
  const capOf = (r: Item) => r.market_cap ?? -1;
  const dollars = (r: Item) => (r.price ?? 0) * (r.volume ?? 0);
  return [...items].sort((a, b) => capOf(b) - capOf(a) || dollars(b) - dollars(a)).slice(0, cap);
}

export function formatValue(f: ScreenField, r: Item): string {
  const v = f.get(r);
  if (Array.isArray(v)) return v.length ? v.map((k) => f.options?.find((o) => o.value === k)?.label ?? k).join(", ") : "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (v == null || (typeof v === "number" && !Number.isFinite(v))) return "—";
  if (typeof v === "string") return v;
  const digits = f.id === "price" ? (priceDigits(r.symbol, v) ?? digitsFor(v)) : (f.digits ?? 2);
  return `${f.signed ? signed(v, digits) : num(v, digits)}${f.unit ?? ""}`;
}

export function enumOptions(f: ScreenField, items: readonly Item[], limit = 300): Choice[] {
  if (f.options && f.id !== "sector") return [...f.options];
  const seen = new Set<string>(f.id === "sector" ? SECTORS : []);
  for (const r of items) {
    const v = f.get(r);
    if (typeof v === "string" && v) seen.add(v);
  }
  return [...seen].sort().slice(0, limit).map((v) => ({ value: v, label: v }));
}

export type SortDir = "asc" | "desc";

export function sortByField<T extends Item>(items: readonly T[], key: string | null, dir: SortDir): T[] {
  if (!key) return [...items];
  const f = byId.get(key);
  const read = (r: T): number | string | null => {
    const v = key === "symbol" ? r.symbol : f?.get(r);
    if (typeof v === "boolean") return v ? 1 : 0;
    if (Array.isArray(v)) return v.length ? v.join(", ") : null;
    return typeof v === "string" || finite(v) ? v : null;
  };
  const sign = dir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    const [x, y] = [read(a), read(b)];
    if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1;
    if (typeof x === "string" || typeof y === "string") return sign * String(x).localeCompare(String(y));
    return sign * (x - y);
  });
}

export function ruleText(rule: ScreenRule): string {
  const r = migrateRule(rule);
  const f = byId.get(r.kind);
  const label = f?.label ?? r.kind;
  const op = uiOpOf(r, f);
  if (op === "true" || op === "false") return `${label} ${UI_OP_LABEL[op]}`;
  if (op === "between") return `${label} between ${r.value} and ${r.value2}`;
  if (op === "is" || op === "any") return `${label} ${UI_OP_LABEL[op]} ${(r.values ?? []).join(", ")}`;
  return `${label} ${UI_OP_LABEL[op]} ${r.value}`;
}

