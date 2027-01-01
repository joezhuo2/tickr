import type { Param, Report } from "../backtest/backtest";
import { autoContract } from "../futures";
import { Broker, type BrokerOpts } from "./pineBroker";
import { Buf, color, describe, Draw, EnumT, EnumV, fail, frame, isNa, num, Obj, PArr, PineError, PMap, PMat, Ref, Table, text, truthy, UType, type Args, type FDef, type Frame, type Group, type Out, type Run, type SecRt, type Value } from "./pineBase";
import { DEFAULT_DRAWS, DRAW, drawMethod, liveDraws, MAX_DRAWS } from "./pineDraw";
import { COLORS, isColor, LIB, MATH } from "./pineLib";
import { MAP, MAT, targs } from "./pineMatrix";
import { parse, prefixed, TYPE_WORDS, type Call, type FnParam, type Node, type Stmt } from "./pineParse";
import { newDay, TA, TA_VARS, type Builtin } from "./pineTa";
import { bucket, bucketKey, closesBucket, inSession, isIntradayTf, isoWeek, marketOf, parseTf, parts, period, sameTf, session, tfFromInterval, type Market, type Tf } from "./pineTime";
import type { Candle } from "../types";

export { PineError };

export type PineKind = "strategy" | "indicator" | "library";
export type PineInputType = "int" | "float" | "bool" | "string" | "source" | "color" | "time" | "session" | "timeframe" | "symbol" | "text_area" | "price" | "enum";
export interface PineInput {
  id: string;
  title: string;
  type: PineInputType;
  defval: number | boolean | string;
  minval?: number;
  maxval?: number;
  step?: number;
  options?: (number | string)[];
  tooltip?: string;
  group?: string;
  inline?: string;
}
export type PineInputs = Record<string, number | boolean | string>;
export interface PineContext { symbol?: string; interval?: string; timezone?: string; mintick?: number; intrabar?: readonly Candle[]; libraries?: Record<string, string>; security?: Record<string, readonly Candle[]>; profile?: boolean }
export interface PineLog { level: "info" | "warning" | "error"; bar: number; time: number; message: string }
export interface PineProfileLine { line: number; ms: number; calls: number }
export interface PineSecurityRequest { symbol: string; timeframe: string }
export interface PineTableCell { column: number; row: number; colspan: number; rowspan: number; text: string; bgcolor: string | null; textcolor: string | null; size: string; halign: "left" | "center" | "right"; valign: "top" | "center" | "bottom"; width: number; height: number; tooltip: string }
export interface PineTable { position: string; columns: number; rows: number; bgcolor: string | null; bordercolor: string | null; borderwidth: number; framecolor: string | null; framewidth: number; cells: PineTableCell[] }
export type PineStyle = "line" | "stepline" | "histogram" | "columns" | "area" | "circles" | "cross";
export interface PinePlot { title: string; color: string | null; bars: boolean; values: (number | null)[]; style: PineStyle; linewidth: number; histbase: number; colors?: (string | null)[] }
export interface PineLine { price: number; color: string | null; title: string; style: "solid" | "dotted" | "dashed" }
export interface PineMark { title: string; kind: "shape" | "char" | "arrow"; shape: string; location: "abovebar" | "belowbar" | "top" | "bottom" | "absolute"; text: string; size: string; points: { i: number; price: number | null; color: string | null; up?: boolean }[] }
export interface PineFill { from: { plot: number } | { line: number }; to: { plot: number } | { line: number }; color: string | null; colors?: (string | null)[] }
export interface PineDrawing { kind: "label" | "line" | "box"; x1: number; y1: number; x2: number; y2: number; yloc: string; text: string; color: string | null; textcolor: string | null; bgcolor: string | null; style: string; size: string; width: number; extend: string }
export interface PineAlert { title: string; message: string; prev: boolean; last: boolean }
export interface PineIndicator { title: string; overlay: boolean; plots: PinePlot[]; lines: PineLine[]; marks: PineMark[]; fills: PineFill[]; bg: (string | null)[] | null; barcolors: (string | null)[] | null; drawings: PineDrawing[]; tables: PineTable[]; alerts: PineAlert[]; calls: string[]; logs: PineLog[]; profile?: PineProfileLine[] }

type Ev = (x: Run) => Value;
type C = { ev: Ev; int: boolean; n: number; t?: string };
type Sym = { slot: number; g: boolean; int: boolean; t?: string };
type Fn = { params: FnParam[]; d: FDef; body: Ev; n: number; int: boolean; t?: string; m: boolean; reads: Set<number>; secs: Set<number>; defs: (Ev | null)[]; done: boolean };
type Track = { reads: Set<number>; writes: Set<number>; secs: Set<number> };
type Top = Track & { ev: Ev };
type Input = PineInput & { name: string | null; lit: Node | null; call: string; top: boolean; titleArg: string; vals?: Map<string, Value> };
type SecSpec = { line: number; sym: Ev; tf: Ev; gaps: Ev | null; la: Ev | null; lower: boolean };
type MarkSpec = { kind: "shape" | "char" | "arrow" };
interface Prog { globals: Map<string, number>; v6: boolean; kind: PineKind; decl: Record<string, Ev>; tops: Top[]; g: FDef; inputs: Input[]; inputSlots: [number, number][]; secs: SecSpec[]; plots: number; lines: number; marks: MarkSpec[]; fills: number; bg: boolean; bars: boolean; alerts: number; size: number; profile: boolean }

const NONE: C = { ev: () => NaN, int: false, n: 1 };
const LOOP_LIMIT = 1_000_000;
const LOOP_TOTAL = 100_000_000;
const MAX_DEPTH = 500;
const COLL: Record<string, Builtin> = { ...MAT, ...MAP };
const NS = ["array", "str", "matrix", "map", "table"];
const builtinOf = (name: string): Builtin | undefined => LIB[name] ?? COLL[name] ?? DRAW[name];
const nsOf = (v: Value | undefined) => (v instanceof PMat ? "matrix" : v instanceof PMap ? "map" : v instanceof Table ? "table" : v instanceof Draw ? "draw" : v instanceof PArr ? "array" : typeof v === "string" ? "str" : "");
const keepType = (t: string) => /^(matrix|map)</.test(t) || t === "table";
const SOURCES = ["open", "high", "low", "close", "volume", "hl2", "hlc3", "ohlc4", "hlcc4"];
const CANDLE: Record<string, (c: Candle, i: number) => number> = {
  open: (c) => c.o,
  high: (c) => c.h,
  low: (c) => c.l,
  close: (c) => c.c,
  volume: (c) => c.v,
  time: (c) => c.t * 1000,
  bar_index: (_, i) => i,
  hl2: (c) => (c.h + c.l) / 2,
  hlc3: (c) => (c.h + c.l + c.c) / 3,
  ohlc4: (c) => (c.o + c.h + c.l + c.c) / 4,
  hlcc4: (c) => (c.h + c.l + 2 * c.c) / 4,
};
const STYLES: Record<string, PineStyle> = { line: "line", linebr: "line", stepline: "stepline", steplinebr: "stepline", stepline_diamond: "stepline", histogram: "histogram", columns: "columns", area: "area", areabr: "area", circles: "circles", cross: "cross" };
const CONSTS = new Map<string, Value>([
  ...Object.entries({ long: "long", short: "short", fixed: "fixed", cash: "cash", percent_of_equity: "percent_of_equity", "commission.percent": "percent", "commission.cash_per_order": "cash_per_order", "commission.cash_per_contract": "cash_per_contract", "oca.cancel": "cancel", "oca.reduce": "reduce", "oca.none": "none", "direction.long": "long", "direction.short": "short", "direction.all": "all", account_currency: "USD" }).map(([k, v]): [string, Value] => [`strategy.${k}`, v]),
  ...["cancel", "reduce", "none"].map((k): [string, Value] => [`oca.${k}`, k]),
  ...Object.entries(COLORS).map(([k, v]): [string, Value] => [`color.${k}`, v]),
  ...Object.entries(STYLES).map(([k, v]): [string, Value] => [`plot.style_${k}`, v]),
  ...["solid", "dotted", "dashed"].map((x): [string, Value] => [`hline.style_${x}`, x]),
  ...["xcross", "cross", "circle", "triangleup", "triangledown", "flag", "arrowup", "arrowdown", "labelup", "labeldown", "square", "diamond"].map((x): [string, Value] => [`shape.${x}`, x]),
  ...["abovebar", "belowbar", "top", "bottom", "absolute"].map((x): [string, Value] => [`location.${x}`, x]),
  ...["auto", "tiny", "small", "normal", "large", "huge"].map((x): [string, Value] => [`size.${x}`, x]),
  ...Object.entries({ none: 0, pane: 1, data_window: 2, price_scale: 4, status_line: 8, all: 15 }).map(([k, v]): [string, Value] => [`display.${k}`, v]),
  ...["price", "volume", "percent", "mintick", "inherit"].map((x): [string, Value] => [`format.${x}`, x]),
  ["barmerge.gaps_on", true],
  ["barmerge.gaps_off", false],
  ["barmerge.lookahead_on", true],
  ["barmerge.lookahead_off", false],
  ["order.ascending", "ascending"],
  ["order.descending", "descending"],
  ...["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].map((d, i): [string, Value] => [`dayofweek.${d}`, i + 1]),
  ["session.regular", "regular"],
  ["session.extended", "extended"],
  ["math.pi", Math.PI],
  ["math.e", Math.E],
  ["math.phi", (1 + Math.sqrt(5)) / 2],
  ["math.rphi", (Math.sqrt(5) - 1) / 2],
]);
const ENUM = /^(label|line|box|table|xloc|yloc|extend|position|text|font|alert|scale|currency|adjustment|splits|dividends|earnings|backadjustment|settlement_as_close)\.\w+$/;
const IGNORED = /^(max_bars_back|(label|line|box|table|linefill|polyline|chart\.point)\.\w+)$/;
const DECLS = new Set(["strategy", "indicator", "study", "library"]);
const DECL_PARAMS: Record<string, string> = {
  strategy:
    "?title ?shorttitle ?overlay ?format ?precision ?scale ?pyramiding ?calc_on_order_fills ?calc_on_every_tick ?max_bars_back ?backtest_fill_limits_assumption ?default_qty_type ?default_qty_value ?initial_capital ?currency ?slippage ?commission_type ?commission_value ?process_orders_on_close ?close_entries_rule ?margin_long ?margin_short ?explicit_plot_zorder ?max_lines_count ?max_labels_count ?max_boxes_count ?calc_bars_count ?risk_free_rate ?use_bar_magnifier ?fill_orders_on_standard_ohlc ?max_polylines_count ?dynamic_requests ?behind_chart",
  indicator: "?title ?shorttitle ?overlay ?format ?precision ?scale ?max_bars_back ?timeframe ?timeframe_gaps ?explicit_plot_zorder ?max_lines_count ?max_labels_count ?max_boxes_count ?calc_bars_count ?max_polylines_count ?dynamic_requests ?behind_chart",
  library: "title ?overlay ?dynamic_requests",
};
const COMMON = "?tooltip ?inline ?group ?confirm ?display ?active";
const INPUTS: Record<string, string> = {
  input: `defval ?title ${COMMON}`,
  "input.int": `defval ?title ?minval ?maxval ?step ${COMMON} ?options`,
  "input.float": `defval ?title ?minval ?maxval ?step ${COMMON} ?options`,
  "input.bool": `defval ?title ${COMMON}`,
  "input.string": `defval ?title ?options ${COMMON}`,
  "input.color": `defval ?title ${COMMON}`,
  "input.source": `defval ?title ${COMMON}`,
  "input.time": `defval ?title ${COMMON}`,
  "input.session": `defval ?title ?options ${COMMON}`,
  "input.timeframe": `defval ?title ?options ${COMMON}`,
  "input.symbol": `defval ?title ${COMMON}`,
  "input.text_area": `defval ?title ${COMMON}`,
  "input.price": `defval ?title ${COMMON}`,
  "input.enum": `defval ?title ?options ${COMMON}`,
};
const OPTIONS_FORM = `defval ?title ?options ${COMMON}`;
const OUTPUTS: Record<string, string> = {
  plot: "series ?title ?color ?linewidth ?style ?trackprice ?histbase ?offset ?join ?editable ?show_last ?display ?format ?precision ?force_overlay ?linestyle",
  hline: "price ?title ?color ?linestyle ?linewidth ?editable ?display",
  plotshape: "series ?title ?style ?location ?color ?offset ?text ?textcolor ?editable ?size ?show_last ?display ?format ?precision ?force_overlay",
  plotchar: "series ?title ?char ?location ?color ?offset ?text ?textcolor ?editable ?size ?show_last ?display ?format ?precision ?force_overlay",
  plotarrow: "series ?title ?colorup ?colordown ?offset ?minheight ?maxheight ?editable ?show_last ?display ?format ?precision ?force_overlay",
  plotcandle: "open high low close ?title ?color ?wickcolor ?editable ?show_last ?bordercolor ?display ?format ?precision ?force_overlay",
  plotbar: "open high low close ?title ?color ?editable ?show_last ?display ?format ?precision ?force_overlay",
  bgcolor: "color ?offset ?editable ?show_last ?title ?display ?force_overlay",
  barcolor: "color ?offset ?editable ?show_last ?title ?display",
  fill: "plot1 plot2 ?color ?title ?editable ?show_last ?fillgaps ?display",
};
const GRADIENT = "plot1 plot2 top_value bottom_value top_color bottom_color ?title ?display ?fillgaps ?editable";
const STRATEGY: Record<string, string> = {
  "strategy.entry": "id direction ?qty ?limit ?stop ?oca_name ?oca_type ?comment ?alert_message ?disable_alert",
  "strategy.order": "id direction ?qty ?limit ?stop ?oca_name ?oca_type ?comment ?alert_message ?disable_alert",
  "strategy.close": "id ?comment ?qty ?qty_percent ?alert_message ?immediately ?disable_alert",
  "strategy.close_all": "?comment ?alert_message ?immediately ?disable_alert",
  "strategy.exit":
    "id ?from_entry ?qty ?qty_percent ?profit ?limit ?loss ?stop ?trail_price ?trail_points ?trail_offset ?oca_name ?comment ?comment_profit ?comment_loss ?comment_trailing ?alert_message ?alert_profit ?alert_loss ?alert_trailing ?disable_alert",
  "strategy.cancel": "id",
  "strategy.cancel_all": "",
};
const TRADE_FIELDS = new Set(["entry_price", "exit_price", "entry_bar_index", "exit_bar_index", "entry_time", "exit_time", "profit", "size", "commission", "entry_id", "exit_id", "entry_comment", "exit_comment"]);
const STATE = ["position_size", "position_avg_price", "equity", "netprofit", "openprofit", "closedtrades", "opentrades", "wintrades", "losstrades", "eventrades", "initial_capital", "grossprofit", "grossloss", "max_drawdown", "max_runup"];

const ELEM = new Set(["array.get", "array.first", "array.last", "array.pop", "array.shift", "array.remove"]);
const strip = (p: string) => p.replace(/^[?!]/, "");
const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i)).join(", ");
const what = (e: Node) => (e.k === "call" ? e.name : "the expression");

function bindArgs(e: Call, params: string[]): (Node | undefined)[] {
  const names = params.map(strip);
  const out: (Node | undefined)[] = new Array(names.length);
  if (e.args.length > names.length) fail(e.line, `${e.name} takes at most ${names.length} arguments`);
  e.args.forEach((a, k) => (out[k] = a));
  for (const [k, v] of Object.entries(e.named)) {
    const i = names.indexOf(k);
    if (i < 0) fail(e.line, `argument '${k}' of ${e.name} is not supported`);
    if (out[i]) fail(e.line, `argument '${k}' of ${e.name} is given twice`);
    out[i] = v;
  }
  params.forEach((x, k) => {
    if (x[0] !== "?" && !out[k]) fail(e.line, `${e.name} needs the '${names[k]}' argument`);
  });
  return out;
}

const lt = (x: Run) => {
  if (x.ltBar !== x.bar || !x.lt) {
    x.lt = parts(x.c[x.bar].t * 1000, x.tz);
    x.ltBar = x.bar;
  }
  return x.lt;
};
const intraday = (x: Run) => x.tf.kind === "m" || x.tf.kind === "s";
const minuteOf = (x: Run, i: number) => {
  const p = i === x.bar ? lt(x) : parts(x.c[i].t * 1000, x.tz);
  return p.h * 60 + p.mi;
};
const market = (x: Run, i: number) => !intraday(x) || ((m) => m >= 570 && m < 960)(minuteOf(x, i));
const st = (name: string) => (x: Run) => (x.broker ? x.broker.state(name, x.bar) : name === "position_size" ? 0 : NaN);

const BVARS = new Map<string, { ev: Ev; int?: boolean }>([
  ["time_close", { ev: (x) => (x.c[x.bar].t + x.tf.secs) * 1000, int: true }],
  ["last_bar_index", { ev: (x) => x.last, int: true }],
  ["last_bar_time", { ev: (x) => (x.c[x.last]?.t ?? NaN) * 1000, int: true }],
  ["timenow", { ev: () => Date.now(), int: true }],
  ["year", { ev: (x) => lt(x).y, int: true }],
  ["month", { ev: (x) => lt(x).mo, int: true }],
  ["weekofyear", { ev: (x) => isoWeek(lt(x)), int: true }],
  ["dayofmonth", { ev: (x) => lt(x).d, int: true }],
  ["dayofweek", { ev: (x) => lt(x).dow, int: true }],
  ["hour", { ev: (x) => lt(x).h, int: true }],
  ["minute", { ev: (x) => lt(x).mi, int: true }],
  ["second", { ev: (x) => lt(x).s, int: true }],
  ["barstate.isfirst", { ev: (x) => x.bar === 0 }],
  ["barstate.islast", { ev: (x) => x.bar === x.last }],
  ["barstate.ishistory", { ev: () => true }],
  ["barstate.isrealtime", { ev: () => false }],
  ["barstate.isnew", { ev: () => true }],
  ["barstate.isconfirmed", { ev: (x) => x.conf }],
  ["barstate.islastconfirmedhistory", { ev: (x) => x.bar === x.last }],
  ["syminfo.ticker", { ev: (x) => x.symbol.slice(x.symbol.indexOf(":") + 1) }],
  ["syminfo.tickerid", { ev: (x) => x.symbol }],
  ["syminfo.root", { ev: (x) => x.symbol.slice(x.symbol.indexOf(":") + 1) }],
  ["syminfo.prefix", { ev: (x) => (x.symbol.includes(":") ? x.symbol.slice(0, x.symbol.indexOf(":")) : "") }],
  ["syminfo.description", { ev: (x) => x.symbol }],
  ["syminfo.mintick", { ev: (x) => x.mintick }],
  ["syminfo.pricescale", { ev: (x) => Math.round(1 / x.mintick), int: true }],
  ["syminfo.minmove", { ev: () => 1, int: true }],
  ["syminfo.pointvalue", { ev: (x) => autoContract(x.symbol)?.point ?? 1 }],
  ["syminfo.currency", { ev: () => "USD" }],
  ["syminfo.basecurrency", { ev: () => "" }],
  ["syminfo.timezone", { ev: (x) => x.tz }],
  ["syminfo.session", { ev: () => "regular" }],
  ["syminfo.type", { ev: () => "stock" }],
  ["syminfo.volumetype", { ev: () => "base" }],
  ["timeframe.period", { ev: (x) => period(x.tf, x.v6) }],
  ["timeframe.main_period", { ev: (x) => period(x.tf, x.v6) }],
  ["timeframe.multiplier", { ev: (x) => x.tf.n, int: true }],
  ["timeframe.isintraday", { ev: intraday }],
  ["timeframe.isdaily", { ev: (x) => x.tf.kind === "D" }],
  ["timeframe.isweekly", { ev: (x) => x.tf.kind === "W" }],
  ["timeframe.ismonthly", { ev: (x) => x.tf.kind === "M" }],
  ["timeframe.isminutes", { ev: (x) => x.tf.kind === "m" }],
  ["timeframe.isseconds", { ev: (x) => x.tf.kind === "s" }],
  ["timeframe.isticks", { ev: () => false }],
  ["timeframe.isdwm", { ev: (x) => !intraday(x) }],
  ["session.ismarket", { ev: (x) => market(x, x.bar) }],
  ["session.ispremarket", { ev: (x) => intraday(x) && ((m) => m >= 240 && m < 570)(minuteOf(x, x.bar)) }],
  ["session.ispostmarket", { ev: (x) => intraday(x) && ((m) => m >= 960 && m < 1200)(minuteOf(x, x.bar)) }],
  ["session.isfirstbar", { ev: (x) => market(x, x.bar) && (x.bar === 0 || !market(x, x.bar - 1) || newDay(x)) }],
  ["session.isfirstbar_regular", { ev: (x) => market(x, x.bar) && (x.bar === 0 || !market(x, x.bar - 1) || newDay(x)) }],
  ["session.islastbar", { ev: (x) => lastBarOfSession(x) }],
  ["session.islastbar_regular", { ev: (x) => lastBarOfSession(x) }],
  ...STATE.map((k): [string, { ev: Ev; int?: boolean }] => [`strategy.${k}`, { ev: st(k), int: /trades$/.test(k) }]),
]);

function lastBarOfSession(x: Run): boolean {
  if (!market(x, x.bar)) return false;
  if (!intraday(x)) return true;
  if (x.bar + 1 < x.c.length) return !market(x, x.bar + 1) || newDay(x, x.bar + 1);
  return minuteOf(x, x.bar) + x.tf.secs / 60 >= 960;
}

function timeOf(x: Run, tfv: Value | undefined, sess: Value | undefined, tzv: Value | undefined, close: boolean, line: number): number {
  const ms = x.c[x.bar].t * 1000;
  const tfs = typeof tfv === "string" ? tfv : "";
  const tf = tfs ? (parseTf(tfs) ?? fail(line, `'${tfs}' is not a valid timeframe`)) : x.tf;
  const tz = typeof tzv === "string" && tzv ? tzv : x.tz;
  if (typeof sess === "string" && sess) {
    const s = session(sess) ?? fail(line, `'${sess}' is not a valid session`);
    const p = tz === x.tz ? lt(x) : parts(ms, tz);
    if (!inSession(s, p.h * 60 + p.mi, p.dow)) return NaN;
  }
  const own = tf.secs <= x.tf.secs;
  const start = own ? ms : bucket(tf, ms, x.market);
  return close ? start + (own ? x.tf.secs : tf.secs) * 1000 : start;
}

const tfArg = (v: Value | undefined, x: Run, line: number): Tf => {
  const s = typeof v === "string" ? v : "";
  return s ? (parseTf(s) ?? fail(line, `'${s}' is not a valid timeframe`)) : x.tf;
};

const EXTRA: Record<string, Builtin> = {
  time: { p: "?timeframe ?session ?timezone", int: true, f: (a, x, _s, e) => timeOf(x, a[0], a[1], a[2], false, e.line) },
  time_close: { p: "?timeframe ?session ?timezone", int: true, f: (a, x, _s, e) => timeOf(x, a[0], a[1], a[2], true, e.line) },
  "timeframe.in_seconds": { p: "?timeframe", int: true, f: (a, x, _s, e) => tfArg(a[0], x, e.line).secs },
  "timeframe.from_seconds": {
    p: "seconds",
    f: (a, _x, _s, e) => {
      const s = num(a[0], e.line);
      return s % 2_629_800 === 0 ? `${s / 2_629_800}M` : s % 604_800 === 0 ? `${s / 604_800}W` : s % 86_400 === 0 ? `${s / 86_400}D` : s % 60 === 0 ? String(s / 60) : `${s}S`;
    },
  },
  "timeframe.change": {
    p: "timeframe",
    f: (a, x, _s, e) => {
      if (x.bar === 0) return true;
      const tf = tfArg(a[0], x, e.line);
      if (tf.secs <= x.tf.secs) return true;
      const k = (i: number) => bucketKey(tf, x.c[i].t * 1000, x.market);
      return k(x.bar) !== k(x.bar - 1);
    },
  },
  "runtime.error": { p: "message", f: (a, _x, _s, e) => fail(e.line, String(a[0])) },
};

function enter(x: Run, f: Frame): void {
  if (f.pass === x.pass) return;
  f.pass = x.pass;
  const p = f.d.persist;
  if (!p.length) return;
  const copy = (v: Value) => (v instanceof PArr ? new PArr(v.v.slice(), v.t) : v instanceof Obj || v instanceof PMat || v instanceof PMap ? v.copy() : v);
  if (f.bar === x.bar && f.snap) for (let i = 0; i < p.length; i++) f.v[p[i]] = copy(f.snap[i]);
  else {
    f.bar = x.bar;
    f.snap = p.map((s) => copy(f.v[s]));
  }
}

function commit(x: Run, f: Frame): void {
  const h = f.d.hist;
  for (let i = 0; i < h.length; i++) {
    const s = h[i];
    let b = f.h[s];
    if (!b) f.h[s] = b = new Buf();
    const v = f.v[s];
    b.set(x.bar, v === undefined ? NaN : v);
  }
}

const hoff = (v: Value, line: number): number => {
  const k = num(v, line);
  if (k < 0) fail(line, "a history offset cannot be negative");
  return Math.floor(k);
};

const isDecl = (s: Stmt): s is Extract<Stmt, { k: "expr" }> & { e: Call } => s.k === "expr" && s.e.k === "call" && DECLS.has(s.e.name);

function expand(stmts: Stmt[], libs: Record<string, string> | undefined, stack: string[], foreign: Map<Stmt, { line: number; name: string }>): Stmt[] {
  const out: Stmt[] = [];
  for (const s of stmts) {
    if (s.k !== "import") {
      out.push(s);
      continue;
    }
    const src = libs?.[s.name] ?? Object.entries(libs ?? {}).find(([k]) => k.toLowerCase() === s.name.toLowerCase())?.[1];
    if (src === undefined) fail(s.line, `the library '${s.name}' was not found; save a script that declares library("${s.name}") in tickr`);
    if (stack.includes(s.name)) fail(s.line, `the library imports form a cycle: ${[...stack, s.name].join(" -> ")}`);
    let inner: Stmt[] = [];
    try {
      const parsed = parse(src!);
      const d = parsed.find(isDecl);
      if (d?.e.name !== "library") fail(1, `'${s.name}' is not a library; it must declare library("${s.name}")`);
      inner = expand(
        prefixed(
          parsed.filter((x) => x !== d),
          `${s.alias}.`,
        ),
        libs,
        [...stack, s.name],
        foreign,
      );
    } catch (err) {
      if (!(err instanceof PineError) || stack.length) throw err;
      fail(s.line, `in the library '${s.name}': ${err.message}`);
    }
    if (!stack.length) for (const x of inner) foreign.set(x, { line: s.line, name: s.name });
    out.push(...inner);
  }
  return out;
}

function compile(src: string, mode: PineKind, libs: Record<string, string> | undefined, profile: boolean): Prog {
  const version = /^\s*\/\/\s*@version\s*=\s*(\d+)/m.exec(src)?.[1];
  if (version !== "5" && version !== "6") fail(1, version ? `Pine version ${version} is not supported; use //@version=5 or //@version=6` : "add a //@version=5 or //@version=6 line");
  const v6 = version === "6";
  const foreign = new Map<Stmt, { line: number; name: string }>();
  const stmts = expand(parse(src), libs, [], foreign);
  const size = src.split("\n").length + 1;
  let timed = profile;
  const enums = new Map<string, EnumT>();
  const g: FDef = { slots: 0, sites: 0, persist: [], hist: [] };
  let cur = g;
  let scopes: Map<string, Sym>[] = [new Map()];
  let inFn: Fn | null = null;
  let track: Track | null = null;
  let loops = 0;
  const fns = new Map<string, Fn[]>();
  const types = new Map<string, UType>();
  const pre = new Map<Node, C>();
  const globals = new Map<string, number>();
  const inputs: Input[] = [];
  const inputSlots: [number, number][] = [];
  const secs: SecSpec[] = [];
  const marks: MarkSpec[] = [];
  let plots = 0;
  let lines = 0;
  let fills = 0;
  let alerts = 0;
  let bg = false;
  let bars = false;

  let declStmt: Stmt | null = null;
  for (const s of stmts)
    if (s.k === "expr" && s.e.k === "call" && DECLS.has(s.e.name)) {
      if (declStmt) fail(s.line, `${s.e.name}() must be declared once, at the top level`);
      declStmt = s;
    }
  const decl = declStmt && declStmt.k === "expr" && declStmt.e.k === "call" ? declStmt.e : null;
  if (decl && mode === "strategy" && decl.name !== "strategy") fail(decl.line, `${decl.name}() scripts cannot be backtested; declare the script with strategy()`);
  const isStrategy = decl?.name === "strategy";
  const preFns = new Map<Stmt, Fn>();
  for (const s of stmts) {
    if (s.k !== "fn") continue;
    const list = fns.get(s.name) ?? [];
    const m = !!s.method;
    if (m && !s.params.length) fail(s.line, `the method '${s.name}' needs a first parameter`);
    if (list.some((f) => f.params.length === s.params.length && !(m && f.m && f.params[0].type !== s.params[0].type))) fail(s.line, `'${s.name}' is already declared with ${s.params.length} parameters`);
    const fn: Fn = { params: s.params, d: { slots: 0, sites: 0, persist: [], hist: [] }, body: () => NaN, n: 1, int: false, m, reads: new Set(), secs: new Set(), defs: [], done: false };
    list.push(fn);
    fns.set(s.name, list);
    preFns.set(s, fn);
  }

  const lookup = (name: string): Sym | null => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const s = scopes[i].get(name);
      if (s) return s;
    }
    return null;
  };
  const local = () => !!inFn || scopes.length > 1;
  const elem = (t: string | undefined) => (t?.startsWith("array<") ? t.slice(6, -1) : undefined);
  const utype = (t: string | null | undefined): string | undefined => (t && (types.has(elem(t) ?? t) || enums.has(t) || keepType(t)) ? t : undefined);

  function declare(name: string, line: number, int: boolean, t?: string): Sym {
    if (CANDLE[name] || name === "na") fail(line, `cannot redefine the built-in '${name}'`);
    const top = scopes[scopes.length - 1];
    if (top.has(name)) fail(line, `'${name}' is already declared; declaring a name twice is not supported`);
    const sym = { slot: cur.slots++, g: cur === g, int, t };
    top.set(name, sym);
    if (sym.g && scopes.length === 1) globals.set(name, sym.slot);
    if (sym.g && track) track.writes.add(sym.slot);
    return sym;
  }

  function block(list: Stmt[]): C {
    scopes.push(new Map());
    const cs = list.map(stmt);
    scopes.pop();
    const evs = cs.map((c) => c.ev);
    const n = evs.length;
    const last = cs[n - 1] ?? NONE;
    if (n === 0) return NONE;
    if (n === 1) return last;
    return {
      ev: (x) => {
        let v: Value = NaN;
        for (let i = 0; i < n; i++) {
          v = evs[i](x);
          if (x.jump) return v;
        }
        return v;
      },
      int: last.int,
      n: last.n,
      t: last.t,
    };
  }

  function member(o: C, name: string, line: number, val?: Ev): C {
    if (elem(o.t)) fail(line, `an array has no field '${name}'`);
    const st = o.t ? types.get(o.t) : undefined;
    let ct: UType | undefined = st;
    let ck = st ? (st.idx.get(name) ?? fail(line, `${st.name} has no field '${name}'`)) : -1;
    const A = o.ev;
    const fields = (x: Run): Value[] => {
      const v = A(x);
      if (!(v instanceof Obj)) return fail(line, isNa(v) ? `cannot access the field '${name}' of an na object` : `a ${describe(v)} has no field '${name}'`);
      if (v.t !== ct) {
        ck = v.t.idx.get(name) ?? fail(line, `${v.t.name} has no field '${name}'`);
        ct = v.t;
      }
      return v.f;
    };
    const ft = st ? st.types[ck] : "";
    const ev: Ev = val
      ? (x) => {
          const f = fields(x);
          const k = ck;
          return (f[k] = val(x));
        }
      : (x) => fields(x)[ck];
    return { ev, int: ft === "int", n: 1, t: utype(ft) };
  }

  function chain(name: string, line: number): C {
    const parts = name.split(".");
    let c = ident(parts[0], line);
    for (let i = 1; i < parts.length; i++) c = member(c, parts[i], line);
    return c;
  }

  function defineType(s: Extract<Stmt, { k: "type" }>): C {
    if (local()) fail(s.line, "types must be declared at the top level");
    if (types.has(s.name) || TYPE_WORDS.has(s.name)) fail(s.line, `the type '${s.name}' is already declared`);
    const T = new UType(s.name, [], [], []);
    types.set(s.name, T);
    for (const f of s.fields) {
      const base = elem(f.type) ?? f.type;
      if (!TYPE_WORDS.has(base.replace(/<.*$/, "")) && !types.has(base) && !enums.has(base)) fail(f.line, `unknown type '${base}'`);
      if (T.idx.has(f.name)) fail(f.line, `the field '${f.name}' is already declared in ${s.name}`);
      const def = f.def ? constant(f.def, `default value of the field '${f.name}'`, f.line) : f.type === "bool" && v6 ? false : NaN;
      if (typeof def === "object" && !(def instanceof EnumV)) fail(f.line, `the default value of the field '${f.name}' must be a constant`);
      T.idx.set(f.name, T.names.length);
      T.names.push(f.name);
      T.types.push(f.type);
      T.defs.push(def);
    }
    return NONE;
  }

  function construct(e: Call, T: UType, op: string): C {
    const line = e.line;
    if (op === "copy") {
      const A = expr(bindArgs(e, ["object"])[0]!).ev;
      return { ev: (x) => ((v) => (v instanceof Obj ? v.copy() : isNa(v) ? NaN : fail(line, `${e.name} needs a ${T.name} but found a ${describe(v)}`)))(A(x)), int: false, n: 1, t: T.name };
    }
    if (op !== "new") return fail(line, `${e.name}() is not supported`);
    for (const k of Object.keys(e.named)) if (!T.idx.has(k)) fail(line, `${T.name} has no field '${k}'`);
    const evs = bindArgs(e, T.names.map((n) => `?${n}`)).map((nd) => (nd ? expr(nd).ev : null));
    const defs = T.defs;
    const k = evs.length;
    return {
      ev: (x) => {
        const f = new Array<Value>(k);
        for (let i = 0; i < k; i++) {
          const ev = evs[i];
          f[i] = ev ? ev(x) : defs[i];
        }
        return new Obj(T, f);
      },
      int: false,
      n: 1,
      t: T.name,
    };
  }

  function setField(s: Extract<Stmt, { k: "set" }>, obj: Node): C {
    const line = s.line;
    if (obj.k === "id" && !lookup(obj.name.split(".")[0])) fail(line, `cannot assign to '${obj.name}.${s.name}'`);
    const outer = track;
    if (outer) track = { reads: new Set(), writes: outer.writes, secs: outer.secs };
    const o = expr(obj);
    if (outer) {
      for (const r of track!.reads) {
        outer.reads.add(r);
        outer.writes.add(r);
      }
      track = outer;
    }
    pre.set(obj, o);
    const c = expr(s.op === ":=" ? s.value : { k: "bin", op: s.op[0], a: { k: "fld", a: obj, name: s.name, line }, b: s.value, line });
    pre.delete(obj);
    if (c.n > 1) fail(line, `${what(s.value)} returns ${c.n} values and cannot be assigned to '${s.name}'`);
    const set = member(o, s.name, line, c.ev);
    const ev = set.ev;
    return {
      ev: (x) => {
        x.line = line;
        return ev(x);
      },
      int: set.int,
      n: 1,
      t: set.t,
    };
  }

  function defineEnum(s: Extract<Stmt, { k: "enum" }>): C {
    if (local()) fail(s.line, "enums must be declared at the top level");
    if (enums.has(s.name) || types.has(s.name) || TYPE_WORDS.has(s.name)) fail(s.line, `the type '${s.name}' is already declared`);
    const E = new EnumT(s.name);
    for (const f of s.fields) {
      if (E.vals.has(f.name)) fail(f.line, `the field '${f.name}' is already declared in ${s.name}`);
      const title = f.title ? constant(f.title, `title of the field '${f.name}'`, f.line) : f.name;
      if (typeof title !== "string") fail(f.line, `the title of the field '${f.name}' must be a string`);
      E.vals.set(f.name, new EnumV(E, f.name, title as string));
    }
    enums.set(s.name, E);
    return NONE;
  }

  function stmt(s: Stmt): C {
    const c = stmt0(s);
    if (!timed || c === NONE) return c;
    const ev = c.ev;
    const at = s.line * 2;
    return {
      ...c,
      ev: (x) => {
        const p = x.prof!;
        const t0 = performance.now();
        try {
          return ev(x);
        } finally {
          p[at] += performance.now() - t0;
          p[at + 1]++;
        }
      },
    };
  }

  function stmt0(s: Stmt): C {
    const line = s.line;
    switch (s.k) {
      case "fn":
        defineFn(s);
        return NONE;
      case "type":
        return defineType(s);
      case "enum":
        return defineEnum(s);
      case "import":
        return fail(line, "import must be used at the top level of the script");
      case "break":
      case "continue": {
        if (!loops) fail(line, `'${s.k}' can only be used inside a loop`);
        const j = s.k === "break" ? 1 : 2;
        return {
          ev: (x) => {
            x.jump = j;
            return NaN;
          },
          int: false,
          n: 1,
        };
      }
      case "expr": {
        if (s.e.k === "call" && DECLS.has(s.e.name)) fail(line, `${s.e.name}() must be declared once, at the top level`);
        const c = expr(s.e);
        const ev = c.ev;
        return {
          ev: (x) => {
            x.line = line;
            return ev(x);
          },
          int: c.int,
          n: c.n,
        };
      }
      case "set": {
        if (s.obj) return setField(s, s.obj);
        const sym = lookup(s.name);
        if (!sym) fail(line, CANDLE[s.name] || BVARS.has(s.name) ? `cannot assign to '${s.name}'` : `'${s.name}' is not declared; declare it with = before using :=`);
        if (sym!.g && inFn) fail(line, `cannot change the global variable '${s.name}' inside a function`);
        const value: Node = s.op === ":=" ? s.value : { k: "bin", op: s.op[0], a: { k: "id", name: s.name, line }, b: s.value, line };
        const c = expr(value);
        if (c.n > 1) fail(line, `${what(s.value)} returns ${c.n} values and cannot be assigned to '${s.name}'`);
        const { slot, g: isGlobal } = sym!;
        if (isGlobal && track) track.writes.add(slot);
        const ev = c.ev;
        return {
          ev: isGlobal
            ? (x) => {
                x.line = line;
                return (x.g.v[slot] = ev(x));
              }
            : (x) => {
                x.line = line;
                return (x.f.v[slot] = ev(x));
              },
          int: sym!.int,
          n: 1,
          t: sym!.t,
        };
      }
      case "decl": {
        if (s.tuple) {
          const c = expr(s.init);
          if (c.n !== s.names.length) fail(line, `${what(s.init)} returns ${c.n} value${c.n === 1 ? "" : "s"}, not ${s.names.length}`);
          const slots = s.names.map((nm) => (nm === "_" ? -1 : declare(nm, line, false).slot));
          const k = slots.length;
          const init = c.ev;
          return {
            ev: (x) => {
              x.line = line;
              const t = init(x);
              const f = x.f;
              for (let i = 0; i < k; i++) if (slots[i] >= 0) f.v[slots[i]] = Array.isArray(t) ? (t[i] ?? NaN) : NaN;
              return NaN;
            },
            int: false,
            n: 1,
          };
        }
        const name = s.names[0];
        if (s.init.k === "tup") fail(line, `a tuple can only be assigned to several names, as in [a, b] = ...`);
        const isInput = s.init.k === "call" && (INPUTS[s.init.name] !== undefined || s.init.name === "input.enum");
        const c = isInput ? input(s.init as Call, name) : expr(s.init);
        if (c.n > 1) fail(line, `${what(s.init)} returns ${c.n} values; write [${letters(c.n)}] = ${what(s.init)}(...)`);
        const int = s.type ? s.type === "int" : c.int;
        const t = s.type ? utype(s.type) : c.t;
        const sym = declare(name, line, int, t);
        if (isInput && sym.g) inputSlots.push([sym.slot, inputs.length - 1]);
        const slot = sym.slot;
        const init = c.ev;
        if (s.persist) {
          cur.persist.push(slot);
          return {
            ev: (x) => {
              const f = x.f;
              const v = f.v[slot];
              if (v !== undefined) return v;
              x.line = line;
              return (f.v[slot] = init(x));
            },
            int,
            n: 1,
            t,
          };
        }
        return {
          ev: (x) => {
            x.line = line;
            return (x.f.v[slot] = init(x));
          },
          int,
          n: 1,
          t,
        };
      }
    }
  }

  function defineFn(s: Extract<Stmt, { k: "fn" }>): void {
    if (local()) fail(s.line, "functions must be declared at the top level");
    const fn = preFns.get(s)!;
    fn.defs = s.params.map((p) => (p.def ? expr(p.def).ev : null));
    const save = { cur, track, scopes };
    cur = fn.d;
    inFn = fn;
    track = { reads: fn.reads, writes: new Set(), secs: fn.secs };
    scopes = [scopes[0], new Map()];
    for (const p of s.params) scopes[1].set(p.name, { slot: cur.slots++, g: false, int: p.type === "int", t: utype(p.type) });
    const b = block(s.body);
    fn.body = b.ev;
    fn.n = b.n;
    fn.int = b.int;
    fn.t = b.t;
    fn.done = true;
    ({ cur, track, scopes } = save);
    inFn = null;
  }

  function callUser(e: Call, list: Fn[]): C {
    const fn = list.find((f) => f.params.length >= e.args.length && f.params.every((p, i) => p.def || i < e.args.length || e.named[p.name])) ?? list.find((f) => f.params.length >= e.args.length) ?? list[0];
    const rec = !fn.done;
    const names = fn.params.map((p) => p.name);
    if (e.args.length > names.length) fail(e.line, `${e.name} takes at most ${names.length} arguments`);
    const nodes: (Node | undefined)[] = names.map((_, i) => e.args[i]);
    for (const [k, v] of Object.entries(e.named)) {
      const i = names.indexOf(k);
      if (i < 0) fail(e.line, `argument '${k}' of ${e.name} is not supported`);
      if (nodes[i]) fail(e.line, `argument '${k}' of ${e.name} is given twice`);
      nodes[i] = v;
    }
    const def = (i: number) => fn.defs[i] ?? (fn.params[i].def ? expr(fn.params[i].def!).ev : null);
    const args = nodes.map((nd, i) => (nd ? expr(nd).ev : (def(i) ?? fail(e.line, `${e.name} needs the '${names[i]}' argument`))));
    if (track) {
      for (const r of fn.reads) track.reads.add(r);
      for (const r of fn.secs) track.secs.add(r);
    }
    const site = cur.sites++;
    const np = args.length;
    const { d, body } = fn;
    const tmp = new Array<Value>(np);
    if (rec) {
      const line = e.line;
      return {
        ev: (x) => {
          const vals = new Array<Value>(np);
          for (let i = 0; i < np; i++) vals[i] = args[i](x);
          if (++x.depth > MAX_DEPTH) fail(line, `${e.name} called itself more than ${MAX_DEPTH} levels deep`);
          const caller = x.f;
          let f: Frame = caller.s[site];
          if (!f) caller.s[site] = f = frame(d, `${caller.key}/${site}`);
          if (x.re) enter(x, f);
          for (let i = 0; i < np; i++) f.v[i] = vals[i];
          x.f = f;
          const r = fn.body(x);
          commit(x, f);
          x.f = caller;
          x.depth--;
          return r;
        },
        int: false,
        n: 1,
      };
    }
    return {
      ev: (x) => {
        for (let i = 0; i < np; i++) tmp[i] = args[i](x);
        const caller = x.f;
        let f: Frame = caller.s[site];
        if (!f) caller.s[site] = f = frame(d, `${caller.key}/${site}`);
        if (x.re) enter(x, f);
        for (let i = 0; i < np; i++) f.v[i] = tmp[i];
        x.f = f;
        const r = body(x);
        commit(x, f);
        x.f = caller;
        return r;
      },
      int: fn.int,
      n: fn.n,
      t: fn.t,
    };
  }

  function ident(name: string, line: number): C {
    if (name === "na") return { ev: () => NaN, int: true, n: 1 };
    const sym = lookup(name);
    if (sym) {
      const s = sym.slot;
      if (sym.g && track) track.reads.add(s);
      return { ev: sym.g ? (x) => x.g.v[s] : (x) => x.f.v[s], int: sym.int, n: 1, t: sym.t };
    }
    const dot = name.indexOf(".");
    const head = dot > 0 ? lookup(name.slice(0, dot)) : null;
    if (head?.t && types.get(head.t)?.idx.has(name.slice(dot + 1).split(".")[0])) return chain(name, line);
    const last = name.lastIndexOf(".");
    const E = last > 0 && !head ? enums.get(name.slice(0, last)) : undefined;
    if (E) {
      const v = E.vals.get(name.slice(last + 1)) ?? fail(line, `${E.name} has no field '${name.slice(last + 1)}'`);
      return { ev: () => v, int: false, n: 1, t: E.name };
    }
    const field = CANDLE[name];
    if (field) return { ev: (x) => field(x.c[x.bar], x.bar), int: name === "bar_index" || name === "time", n: 1 };
    const b = BVARS.get(name);
    if (b) return { ev: b.ev, int: !!b.int, n: 1 };
    const tv = TA_VARS[name];
    if (tv) return builtin({ k: "call", name, args: [], named: {}, line }, tv);
    if (CONSTS.has(name)) {
      const v = CONSTS.get(name)!;
      return { ev: () => v, int: typeof v === "number" && Number.isInteger(v), n: 1 };
    }
    if (name === "table.all") return { ev: (x) => new PArr(x.out ? x.out.tables.slice() : [], "table"), int: false, n: 1 };
    if (/^(label|line|box)\.all$/.test(name)) {
      const kind = name.slice(0, name.indexOf("."));
      return { ev: (x) => liveDraws(x, kind), int: false, n: 1 };
    }
    if (ENUM.test(name)) {
      const v = name.slice(name.lastIndexOf(".") + 1);
      return { ev: () => v, int: false, n: 1 };
    }
    if (head) return chain(name, line);
    return fail(line, `'${name}' is not defined or not supported`);
  }

  function binary(e: Extract<Node, { k: "bin" }>): C {
    const a = expr(e.a);
    const b = expr(e.b);
    const A = a.ev;
    const B = b.ev;
    const line = e.line;
    const N = (v: Value) => (typeof v === "number" ? v : num(v, line));
    const both = a.int && b.int;
    const mk = (ev: Ev, int = false): C => ({ ev, int, n: 1 });
    switch (e.op) {
      case "and":
        return mk(
          v6
            ? (x) => truthy(A(x)) && truthy(B(x))
            : (x) => {
                const p = truthy(A(x));
                return truthy(B(x)) && p;
              },
        );
      case "or":
        return mk(
          v6
            ? (x) => truthy(A(x)) || truthy(B(x))
            : (x) => {
                const p = truthy(A(x));
                return truthy(B(x)) || p;
              },
        );
      case "==":
        return mk((x) => A(x) === B(x));
      case "!=":
        return mk((x) => {
          const p = A(x);
          const q = B(x);
          return p !== q && !isNa(p) && !isNa(q);
        });
      case "+":
        return mk((x) => {
          const p = A(x);
          const q = B(x);
          if (typeof p === "number" && typeof q === "number") return p + q;
          if (typeof p === "string" && typeof q === "string") return p + q;
          if ((typeof p === "string" && isNa(q)) || (typeof q === "string" && isNa(p))) return NaN;
          return N(p) + N(q);
        }, both);
      case "-":
        return mk((x) => N(A(x)) - N(B(x)), both);
      case "*":
        return mk((x) => N(A(x)) * N(B(x)), both);
      case "/": {
        const trunc = !v6 && both;
        return mk((x) => {
          const p = N(A(x));
          const q = N(B(x));
          if (q === 0) return NaN;
          return trunc ? Math.trunc(p / q) : p / q;
        }, trunc);
      }
      case "%":
        return mk((x) => N(A(x)) % N(B(x)), both);
      case "<":
        return mk((x) => N(A(x)) < N(B(x)));
      case "<=":
        return mk((x) => N(A(x)) <= N(B(x)));
      case ">":
        return mk((x) => N(A(x)) > N(B(x)));
      default:
        return mk((x) => N(A(x)) >= N(B(x)));
    }
  }

  function history(e: Extract<Node, { k: "idx" }>): C {
    const n = expr(e.n).ev;
    const line = e.line;
    const a = e.a;
    if (a.k === "fld" || (a.k === "id" && a.name.includes(".") && lookup(a.name.slice(0, a.name.indexOf("."))))) fail(line, "the history operator [] cannot be used on a field of an object; assign the field to a variable first");
    if (a.k === "id") {
      const sym = lookup(a.name);
      if (sym) {
        const d = sym.g ? g : cur;
        if (!d.hist.includes(sym.slot)) d.hist.push(sym.slot);
        if (sym.g && track) track.reads.add(sym.slot);
        const s = sym.slot;
        const isG = sym.g;
        return {
          ev: (x) => {
            const k = hoff(n(x), line);
            const f = isG ? x.g : x.f;
            if (k === 0) return f.v[s];
            if (k !== k) return NaN;
            const b = f.h[s];
            return b ? b.get(b.bar === x.bar ? k : k - 1) : NaN;
          },
          int: sym.int,
          n: 1,
          t: sym.t,
        };
      }
      const field = CANDLE[a.name];
      if (field)
        return {
          ev: (x) => {
            const i = x.bar - hoff(n(x), line);
            return i >= 0 && i < x.c.length ? field(x.c[i], i) : NaN;
          },
          int: a.name === "bar_index" || a.name === "time",
          n: 1,
        };
    }
    const inner = expr(a);
    const site = cur.sites++;
    const I = inner.ev;
    return {
      ev: (x) => {
        const k = hoff(n(x), line);
        const v = I(x);
        let b: Buf = x.f.s[site];
        if (!b) x.f.s[site] = b = new Buf();
        b.set(x.bar, v);
        return k === 0 ? v : k !== k ? NaN : b.get(k);
      },
      int: inner.int,
      n: 1,
      t: inner.t,
    };
  }

  function loop(body: () => C, bind: () => void): C {
    scopes.push(new Map());
    bind();
    loops++;
    const c = body();
    loops--;
    scopes.pop();
    return c;
  }

  function expr(e: Node): C {
    const done = pre.get(e);
    if (done) {
      pre.delete(e);
      return done;
    }
    switch (e.k) {
      case "lit": {
        const v = e.v;
        return { ev: () => v, int: e.int, n: 1 };
      }
      case "id":
        return ident(e.name, e.line);
      case "un": {
        const a = expr(e.a);
        const A = a.ev;
        const line = e.line;
        if (e.op === "not") return { ev: (x) => !truthy(A(x)), int: false, n: 1 };
        return { ev: e.op === "-" ? (x) => -num(A(x), line) : (x) => num(A(x), line), int: a.int, n: 1 };
      }
      case "bin":
        return binary(e);
      case "tern": {
        const c = expr(e.c).ev;
        const a = expr(e.a);
        const b = expr(e.b);
        const A = a.ev;
        const B = b.ev;
        return { ev: (x) => (truthy(c(x)) ? A(x) : B(x)), int: a.int && b.int, n: Math.max(a.n, b.n), t: a.t ?? b.t };
      }
      case "idx":
        return history(e);
      case "fld":
        return member(expr(e.a), e.name, e.line);
      case "tup": {
        const items = e.items.map((i) => expr(i).ev);
        const k = items.length;
        return {
          ev: (x) => {
            const out = new Array<Value>(k);
            for (let i = 0; i < k; i++) out[i] = items[i](x);
            return out;
          },
          int: false,
          n: k,
        };
      }
      case "call":
        return call(e);
      case "if": {
        const c = expr(e.cond).ev;
        const t = block(e.then);
        const f = block(e.else);
        const T = t.ev;
        const F = f.ev;
        return { ev: (x) => (truthy(c(x)) ? T(x) : F(x)), int: t.int && f.int, n: Math.max(t.n, e.else.length ? f.n : 1), t: t.t ?? f.t };
      }
      case "switch": {
        const subj = e.subj ? expr(e.subj).ev : null;
        const arms = e.arms.map((a) => ({ c: a.c ? expr(a.c).ev : null, b: block(a.body) }));
        const k = arms.length;
        return {
          ev: (x) => {
            const sv = subj ? subj(x) : undefined;
            for (let i = 0; i < k; i++) {
              const a = arms[i];
              if (!a.c || (subj ? a.c(x) === sv : truthy(a.c(x)))) return a.b.ev(x);
            }
            return NaN;
          },
          int: arms.every((a) => a.b.int),
          n: Math.max(1, ...arms.map((a) => a.b.n)),
        };
      }
      case "for": {
        const from = expr(e.from);
        const to = expr(e.to).ev;
        const by = e.by ? expr(e.by).ev : null;
        let s = 0;
        const body = loop(
          () => block(e.body),
          () => (s = declare(e.v, e.line, from.int).slot),
        );
        const F = from.ev;
        const B = body.ev;
        const line = e.line;
        return {
          ev: (x) => {
            const f = x.f;
            const a = num(F(x), line);
            const b = num(to(x), line);
            if (a !== a || b !== b) return NaN;
            const step = by ? Math.abs(num(by(x), line)) : 1;
            if (!(step > 0)) fail(line, "the step of a for loop must be a positive number");
            const up = a <= b;
            let r: Value = NaN;
            let guard = 0;
            for (let i = a; up ? i <= b : i >= b; i += up ? step : -step) {
              f.v[s] = i;
              r = B(x);
              if (x.jump) {
                const j = x.jump;
                x.jump = 0;
                if (j === 1) break;
              }
              if (++guard > LOOP_LIMIT) fail(line, "the loop ran more than 1,000,000 times on one bar");
              if (++x.loops > x.loopMax) fail(line, "the loops ran more than 100,000,000 times in total");
            }
            return r;
          },
          int: body.int,
          n: body.n,
        };
      }
      case "forin": {
        const ac = expr(e.arr);
        const arr = ac.ev;
        let si = -1;
        let sv = 0;
        const kv = ac.t?.startsWith("map<") ? targs(ac.t) : null;
        const body = loop(
          () => block(e.body),
          () => {
            if (e.i) si = declare(e.i, e.line, !kv, kv ? utype(kv[0]) : undefined).slot;
            sv = declare(e.v, e.line, false, kv ? utype(kv[1]) : ac.t?.startsWith("matrix<") ? `array<${targs(ac.t)[0]}>` : utype(elem(ac.t))).slot;
          },
        );
        const B = body.ev;
        const line = e.line;
        return {
          ev: (x) => {
            let a = arr(x);
            let keys: Value[] | null = null;
            if (a instanceof PMap) {
              keys = [...a.m.keys()];
              a = new PArr([...a.m.values()], "");
            } else if (a instanceof PMat) a = new PArr(a.m.map((row) => new PArr(row.slice(), targs((a as PMat).t)[0])), "");
            if (!(a instanceof PArr)) return isNa(a) ? NaN : fail(line, "for...in needs an array, a matrix or a map");
            const f = x.f;
            let r: Value = NaN;
            for (let k = 0; k < a.v.length; k++) {
              if (si >= 0) f.v[si] = keys ? keys[k] : k;
              f.v[sv] = a.v[k];
              r = B(x);
              if (x.jump) {
                const j = x.jump;
                x.jump = 0;
                if (j === 1) break;
              }
              if (k > LOOP_LIMIT) fail(line, "the loop ran more than 1,000,000 times on one bar");
              if (++x.loops > x.loopMax) fail(line, "the loops ran more than 100,000,000 times in total");
            }
            return r;
          },
          int: body.int,
          n: body.n,
        };
      }
      case "while": {
        const c = expr(e.cond).ev;
        const body = loop(
          () => block(e.body),
          () => {},
        );
        const B = body.ev;
        const line = e.line;
        return {
          ev: (x) => {
            let r: Value = NaN;
            let guard = 0;
            while (truthy(c(x))) {
              r = B(x);
              if (x.jump) {
                const j = x.jump;
                x.jump = 0;
                if (j === 1) break;
              }
              if (++guard > LOOP_LIMIT) fail(line, "the loop ran more than 1,000,000 times on one bar");
              if (++x.loops > x.loopMax) fail(line, "the loops ran more than 100,000,000 times in total");
            }
            return r;
          },
          int: body.int,
          n: body.n,
        };
      }
    }
  }

  function collType(name: string, at: string | undefined, targ: string | undefined): string | undefined {
    if (name === "matrix.new") return `matrix<${targ ?? "float"}>`;
    if (name === "map.new") return `map<${targ ?? "string,float"}>`;
    if (name === "table.new") return "table";
    if (!at || !/^(matrix|map)</.test(at)) return undefined;
    const [k, v] = targs(at);
    if (at.startsWith("matrix<")) return /^matrix\.(copy|submatrix|transpose|sum|diff|pow|inv|kron|concat)$/.test(name) ? at : /^matrix\.(row|col|remove_row|remove_col)$/.test(name) ? `array<${k}>` : name === "matrix.get" ? utype(k) : undefined;
    return name === "map.copy" ? at : name === "map.keys" ? `array<${k}>` : name === "map.values" ? `array<${v}>` : /^map\.(get|put|remove)$/.test(name) ? utype(v) : undefined;
  }

  function builtin(e: Call, b: Builtin): C {
    let callNode = e;
    if (b.src && e.args.length === b.src[0] && !Object.keys(e.named).length) callNode = { ...e, args: [{ k: "id", name: b.src[1], line: e.line }, ...e.args] };
    let cs: (C | null)[];
    if (b.p === "*") {
      if (Object.keys(e.named).length) fail(e.line, `named arguments of ${e.name} are not supported`);
      cs = callNode.args.map(expr);
    } else cs = bindArgs(callNode, b.p ? b.p.split(" ") : []).map((nd) => (nd ? expr(nd) : null));
    const evs = cs.map((c) => (c ? c.ev : null));
    const at = cs[0]?.t;
    const t = ELEM.has(e.name) ? utype(elem(at)) : e.name === "array.copy" || e.name === "array.slice" ? at : e.name === "array.new" ? utype(`array<${e.targ}>`) : e.name === "array.from" && at && !elem(at) ? `array<${at}>` : collType(e.name, at, e.targ);
    const n = typeof b.n === "function" ? b.n(callNode) : (b.n ?? 1);
    const make = b.st;
    const f = b.f;
    const k = evs.length;
    const site = make ? cur.sites++ : -1;
    const a: Args = new Array(k);
    const node = callNode;
    return {
      ev: (x) => {
        for (let i = 0; i < k; i++) {
          const ev = evs[i];
          a[i] = ev ? ev(x) : undefined;
        }
        let s: unknown = null;
        if (make) {
          s = x.f.s[site];
          if (s === undefined) s = x.f.s[site] = make();
        }
        return f(a, x, s, node);
      },
      int: !!b.int,
      n,
      t,
    };
  }

  function ignored(e: Call): C {
    const evs = [...e.args, ...Object.values(e.named)].map((a) => expr(a).ev);
    return {
      ev: (x) => {
        for (const ev of evs) ev(x);
        return NaN;
      },
      int: false,
      n: 1,
    };
  }

  function constant(nd: Node, label: string, line: number): Value {
    const save = { cur, track };
    cur = { slots: 0, sites: 0, persist: [], hist: [] };
    track = null;
    const c = expr(nd);
    ({ cur, track } = save);
    const fr = frame({ slots: 0, sites: 0, persist: [], hist: [] }, "");
    const x = dummy(fr, v6);
    let v: Value | undefined;
    try {
      v = c.ev(x);
    } catch (err) {
      if (err instanceof PineError) throw err;
    }
    if (v === undefined) fail(line, `the ${label} must be a constant`);
    return v!;
  }

  function input(e: Call, name: string | null): C {
    if (local()) fail(e.line, `${e.name}() must be called at the top level of the script`);
    const spec = (e.name === "input.int" || e.name === "input.float") && e.args[2]?.k === "tup" ? OPTIONS_FORM : INPUTS[e.name];
    const params = spec.split(" ");
    const names = params.map(strip);
    const nodes = bindArgs(e, params);
    const node = (k: string) => nodes[names.indexOf(k)];
    const cv = (k: string) => {
      const nd = node(k);
      return nd ? constant(nd, `${k} of ${e.name}`, e.line) : undefined;
    };
    const def = node("defval")!;
    let type: PineInputType;
    let defval: number | boolean | string;
    let vals: Map<string, Value> | undefined;
    let enumName: string | undefined;
    const isSource = def.k === "id" && SOURCES.includes(def.name);
    if (e.name === "input.enum") {
      const v = constant(def, `default value of ${e.name}`, e.line);
      if (!(v instanceof EnumV)) return fail(e.line, "the default value of input.enum must be an enum field such as Kind.a");
      const opts = node("options");
      if (opts && opts.k !== "tup") fail(e.line, "the options of input.enum must be a list like [Kind.a, Kind.b]");
      const allowed = opts ? (opts as { items: Node[] }).items.map((it) => constant(it, "options of input.enum", e.line)) : [...v.e.vals.values()];
      for (const a of allowed) if (!(a instanceof EnumV) || a.e !== v.e) fail(e.line, `the options of input.enum must be fields of ${v.e.name}`);
      vals = new Map((allowed as EnumV[]).map((a) => [a.title, a]));
      vals.set(v.title, v);
      enumName = v.e.name;
      type = "enum";
      defval = v.title;
    } else if (e.name === "input.source" || (e.name === "input" && isSource)) {
      if (!isSource) fail(e.line, `the default value of ${e.name} must be a price series such as close`);
      type = "source";
      defval = (def as { name: string }).name;
    } else {
      const v = constant(def, `default value of ${e.name}`, e.line);
      if (e.name === "input") type = typeof v === "boolean" ? "bool" : typeof v === "string" ? (isColor(v) ? "color" : "string") : expr(def).int ? "int" : "float";
      else type = e.name.slice(6) as PineInputType;
      const want = type === "int" || type === "float" || type === "price" || type === "time" ? "number" : type === "bool" ? "boolean" : "string";
      if (typeof v !== want || (type === "color" && !isColor(v))) fail(e.line, `the default value of ${e.name} must be a ${type === "bool" ? "true/false value" : type === "color" ? "color" : want}`);
      defval = v as number | boolean | string;
    }
    const k = inputs.length;
    const id = name ?? `#${k}`;
    const titleArg = cv("title");
    const meta: Partial<PineInput> = {};
    for (const key of ["minval", "maxval", "step"] as const) {
      const v = cv(key);
      if (typeof v === "number") meta[key] = v;
    }
    for (const key of ["tooltip", "group", "inline"] as const) {
      const v = cv(key);
      if (typeof v === "string") meta[key] = v;
    }
    const opts = node("options");
    if (vals) meta.options = [...vals.keys()];
    else if (opts) {
      if (opts.k !== "tup") fail(e.line, `the options of ${e.name} must be a list like [1, 2, 3]`);
      meta.options = (opts as { items: Node[] }).items.map((it) => constant(it, `options of ${e.name}`, e.line)).filter((v): v is number | string => typeof v === "number" || typeof v === "string");
    }
    const title = typeof titleArg === "string" && titleArg ? titleArg : (name ?? id);
    inputs.push({ id, title, type, defval, ...meta, name, lit: def.k === "lit" ? def : null, call: e.name, top: !local(), titleArg: typeof titleArg === "string" ? titleArg : "", vals });
    if (type === "source")
      return {
        ev: (x) => CANDLE[x.inp[k] as string](x.c[x.bar], x.bar),
        int: false,
        n: 1,
      };
    return { ev: (x) => x.inp[k], int: type === "int", n: 1, t: enumName };
  }

  function security(e: Call): C {
    const lower = e.name === "request.security_lower_tf";
    const params = (lower ? "symbol timeframe expression ?ignore_invalid_symbol ?currency ?ignore_invalid_timeframe ?calc_bars_count" : "symbol timeframe expression ?gaps ?lookahead ?ignore_invalid_symbol ?currency ?calc_bars_count").split(" ");
    const nodes = bindArgs(e, params);
    const sym = expr(nodes[0]!).ev;
    const tf = expr(nodes[1]!).ev;
    const gaps = !lower && nodes[3] ? expr(nodes[3]).ev : null;
    const la = !lower && nodes[4] ? expr(nodes[4]).ev : null;
    const ex = expr(nodes[2]!);
    const id = secs.length;
    secs.push({ line: e.line, sym, tf, gaps, la, lower });
    if (track) track.secs.add(id);
    const E = ex.ev;
    const line = e.line;
    const n = ex.n;
    const nan = (): Value => (n > 1 ? Array.from({ length: n }, () => NaN) : NaN);
    return {
      ev: (x) => {
        const r = x.secs[id];
        if (!r) return nan();
        if (r.inline) {
          const v = E(x);
          return lower ? new PArr([v], "float") : v;
        }
        if (x.htf) {
          if (x.htf !== r.key) fail(line, "request.security cannot use the result of another request.security on a different timeframe");
          const v = E(x);
          x.cap!.set(`${x.f.key}#${id}`, v);
          return v;
        }
        const vals = r.vals!.get(`${x.f.key}#${id}`);
        if (r.at) {
          const j = r.at[x.bar];
          return j < 0 || !vals ? nan() : (vals[j] ?? nan());
        }
        const grp = r.grp!;
        const h = grp.idx[x.bar];
        const fresh = r.la ? grp.first[x.bar] : grp.last[x.bar];
        if (!vals || (r.gaps && !fresh)) return nan();
        if (r.la) return vals[grp.lastOf[h]] ?? nan();
        return vals[fresh || x.bar === x.last ? x.bar : grp.lastOf[h - 1]] ?? nan();
      },
      int: ex.int,
      n,
    };
  }

  function output(e: Call): C {
    const name = e.name;
    if (local()) fail(e.line, `${name}() cannot be called inside a function or a local block`);
    if (name === "plotcandle" || name === "plotbar") {
      bindArgs(e, OUTPUTS[name].split(" "));
      return ignored(e);
    }
    const line = e.line;
    const gradient = name === "fill" && (e.args.length >= 5 || "top_color" in e.named || "top_value" in e.named);
    const named = name === "fill" ? Object.fromEntries(Object.entries(e.named).map(([k, v]) => [k === "hline1" ? "plot1" : k === "hline2" ? "plot2" : k, v])) : e.named;
    const params = (gradient ? GRADIENT : OUTPUTS[name]).split(" ");
    const names = params.map(strip);
    const nodes = bindArgs({ ...e, named }, params);
    const all: Ev[] = [];
    const ev = (k: string) => {
      const nd = nodes[names.indexOf(k)];
      const f = nd ? expr(nd).ev : null;
      if (f) all.push(f);
      return f;
    };
    const str = (f: Ev | null, x: Run, d: string) => (f ? (text(f(x), line) ?? d) : d);
    const nm = (f: Ev | null, x: Run, d: number) => (f ? num(f(x), line) : d);
    const mk = (f: Ev): C => ({
      ev: (x) => {
        if (!x.htf) return f(x);
        for (const a of all) a(x);
        return NaN;
      },
      int: false,
      n: 1,
    });
    switch (name) {
      case "plot": {
        const idx = plots++;
        const [S, T, Col, LW, ST, HB, OF, DS] = ["series", "title", "color", "linewidth", "style", "histbase", "offset", "display"].map(ev);
        const ref = new Ref("plot", idx);
        return mk((x) => {
          const o = x.out;
          if (!o) return ref;
          const p = o.plots[idx];
          if (!p.init) {
            p.init = true;
            p.title = str(T, x, "");
            p.style = ST ? String(ST(x)) : "line";
            p.linewidth = nm(LW, x, 1);
            p.histbase = nm(HB, x, 0);
            p.offset = nm(OF, x, 0);
            p.display = nm(DS, x, 15);
          }
          const v = S!(x);
          const y = typeof v === "boolean" ? (v ? 1 : 0) : num(v, line);
          if (Number.isFinite(y)) p.vals[x.bar] = y;
          if (Col) p.cols[x.bar] = color(Col(x));
          return ref;
        });
      }
      case "hline": {
        const idx = lines++;
        const [P, T, Col, LS, DS] = ["price", "title", "color", "linestyle", "display"].map(ev);
        const ref = new Ref("line", idx);
        return mk((x) => {
          const l = x.out?.lines[idx];
          if (l && !l.init) {
            l.init = true;
            l.price = num(P!(x), line);
            l.title = str(T, x, "");
            l.color = Col ? color(Col(x)) : null;
            l.style = LS ? String(LS(x)) : "solid";
            l.display = nm(DS, x, 15);
          }
          return ref;
        });
      }
      case "plotshape":
      case "plotchar":
      case "plotarrow": {
        const kind = name === "plotshape" ? "shape" : name === "plotchar" ? "char" : "arrow";
        const idx = marks.length;
        marks.push({ kind });
        const [S, T, SH, LOC, Col, OF, TX, SZ, DS, UP, DN] = ["series", "title", kind === "char" ? "char" : "style", "location", "color", "offset", "text", "size", "display", "colorup", "colordown"].map((k) => (names.includes(k) ? ev(k) : null));
        return mk((x) => {
          const m = x.out?.marks[idx];
          if (!m) return NaN;
          if (!m.init) {
            m.init = true;
            m.title = str(T, x, "");
            m.shape = kind === "arrow" ? "arrow" : str(SH, x, kind === "char" ? "★" : "xcross");
            m.location = kind === "arrow" ? "belowbar" : str(LOC, x, "abovebar");
            m.text = str(TX, x, "");
            m.size = str(SZ, x, "auto");
            m.offset = nm(OF, x, 0);
            m.display = nm(DS, x, 15);
          }
          const v = S!(x);
          if (kind === "arrow") {
            if (typeof v === "number" && v === v && v !== 0) {
              const up = v > 0;
              m.points.push({ i: x.bar, price: null, color: up ? (UP ? color(UP(x)) : COLORS.green) : DN ? color(DN(x)) : COLORS.red, up });
            }
          } else if (v === true || (typeof v === "number" && v === v)) m.points.push({ i: x.bar, price: m.location === "absolute" && typeof v === "number" ? v : null, color: Col ? color(Col(x)) : null });
          return NaN;
        });
      }
      case "bgcolor":
      case "barcolor": {
        if (name === "bgcolor") bg = true;
        else bars = true;
        const [Col, OF] = ["color", "offset"].map(ev);
        return mk((x) => {
          const o = x.out;
          const list = o && (name === "bgcolor" ? o.bg : o.bars);
          if (!list) return NaN;
          const c = color(Col!(x));
          const i = x.bar + nm(OF, x, 0);
          if (c && i >= 0 && i < list.length) list[i] = c;
          return NaN;
        });
      }
      default: {
        const idx = fills++;
        const [A, B, Col, DS] = ["plot1", "plot2", gradient ? "top_color" : "color", "display"].map(ev);
        return mk((x) => {
          const f = x.out?.fills[idx];
          if (!f) return NaN;
          if (!f.init) {
            f.init = true;
            const a = A!(x);
            const b = B!(x);
            if (!(a instanceof Ref) || !(b instanceof Ref)) fail(line, "fill needs two plots or two hlines");
            f.a = a as Ref;
            f.b = b as Ref;
            f.display = nm(DS, x, 15);
          }
          if (Col) f.cols[x.bar] = color(Col(x));
          return NaN;
        });
      }
    }
  }

  function strategyCall(e: Call): C {
    const name = e.name;
    if (!isStrategy) fail(e.line, `${name}() can only be used in a strategy() script`);
    if (name.startsWith("strategy.risk.")) return ignored(e);
    const line = e.line;
    const acc = /^strategy\.(closedtrades|opentrades)\.(\w+)$/.exec(name);
    if (acc) {
      if (!TRADE_FIELDS.has(acc[2]) || (acc[1] === "opentrades" && /^exit_/.test(acc[2]))) fail(line, `${name}() is not supported`);
      const N = expr(bindArgs(e, ["trade_num"])[0]!).ev;
      const closed = acc[1] === "closedtrades";
      const field = acc[2];
      return { ev: (x) => (x.broker ? (closed ? x.broker.closedField(field, num(N(x), line)) : x.broker.openField(field, num(N(x), line), x.bar)) : NaN), int: /bar_index|time/.test(field), n: 1 };
    }
    const spec = STRATEGY[name];
    if (spec === undefined) return fail(line, `${name}() is not supported`);
    const params = spec ? spec.split(" ") : [];
    const names = params.map(strip);
    const nodes = bindArgs(e, params);
    const has = (k: string) => !!nodes[names.indexOf(k)];
    const ev = (k: string) => {
      const nd = nodes[names.indexOf(k)];
      return nd ? expr(nd).ev : null;
    };
    const s = (f: Ev | null, x: Run) => (f ? (text(f(x), line) ?? "") : "");
    const n = (f: Ev | null, x: Run) => (f ? num(f(x), line) : NaN);
    const mk = (f: (x: Run, b: Broker) => void): C => ({
      ev: (x) => {
        if (x.broker) f(x, x.broker);
        return NaN;
      },
      int: false,
      n: 1,
    });
    switch (name) {
      case "strategy.entry":
      case "strategy.order": {
        const [ID, D, Q, L, S, ON, OT, CM] = ["id", "direction", "qty", "limit", "stop", "oca_name", "oca_type", "comment"].map(ev);
        return mk((x, b) => {
          const dir = D!(x);
          if (dir !== "long" && dir !== "short") fail(line, `the direction of ${name} must be strategy.long or strategy.short`);
          b.entry({ kind: name === "strategy.entry" ? "entry" : "order", id: s(ID, x), dir: dir === "long" ? 1 : -1, qty: n(Q, x), limit: n(L, x), stop: n(S, x), oca: s(ON, x), ocaType: OT ? String(OT(x)) : "none", comment: s(CM, x) });
        });
      }
      case "strategy.close": {
        const [ID, CM, Q, QP, IM] = ["id", "comment", "qty", "qty_percent", "immediately"].map(ev);
        return mk((x, b) => b.close(s(ID, x), n(Q, x), n(QP, x), IM ? IM(x) === true : false, s(CM, x), x.bar));
      }
      case "strategy.close_all": {
        const [CM, IM] = ["comment", "immediately"].map(ev);
        return mk((x, b) => b.close(null, NaN, NaN, IM ? IM(x) === true : false, s(CM, x), x.bar));
      }
      case "strategy.exit": {
        if (!["stop", "limit", "profit", "loss", "trail_price", "trail_points"].some(has)) fail(line, "strategy.exit needs a stop, limit, profit, loss or trailing stop argument");
        const [ID, FE, Q, QP, PR, L, LO, S, TP, TPT, TO, CM] = ["id", "from_entry", "qty", "qty_percent", "profit", "limit", "loss", "stop", "trail_price", "trail_points", "trail_offset", "comment"].map(ev);
        return mk((x, b) => b.exit({ id: s(ID, x), from: s(FE, x), qty: n(Q, x), pct: n(QP, x), profit: n(PR, x), limit: n(L, x), loss: n(LO, x), stop: n(S, x), tprice: n(TP, x), tpoints: n(TPT, x), toff: n(TO, x), comment: s(CM, x) }));
      }
      case "strategy.cancel": {
        const ID = ev("id");
        return mk((x, b) => b.cancel(s(ID, x)));
      }
      default:
        return mk((_, b) => b.cancel(null));
    }
  }

  function method(recv: Node, m: string, e: Call): C {
    const rc = expr(recv);
    pre.set(recv, rc);
    const rt = rc.t;
    const own = fns.get(m)?.filter((f) => f.m && (rt ? f.params[0].type === rt : !LIB[`array.${m}`] && !LIB[`str.${m}`]));
    if (own?.length) return callUser({ ...e, recv: undefined, args: [recv, ...e.args] }, own);
    const T = rt && !elem(rt) ? types.get(rt) : undefined;
    if (T) {
      if (m !== "copy" || e.args.length) return fail(e.line, `the method '${m}' is not supported on ${rt}`);
      return construct({ ...e, recv: undefined, name: `${rt}.copy`, args: [recv] }, T, "copy");
    }
    const call: Call = { ...e, recv: undefined, name: m, args: [recv, ...e.args] };
    const ns = rt?.startsWith("matrix<") ? "matrix" : rt?.startsWith("map<") ? "map" : rt === "table" ? "table" : rt?.startsWith("array<") ? "array" : null;
    if (ns) {
      const b = builtinOf(`${ns}.${m}`);
      return b ? builtin({ ...call, name: `${ns}.${m}` }, b) : ns === "table" ? ignored(call) : fail(e.line, `${ns}.${m}() is not supported`);
    }
    if (m === "copy" && !e.args.length) {
      pre.delete(recv);
      const A = rc.ev;
      const line = e.line;
      return { ev: (x) => ((v) => (v instanceof Obj || v instanceof PMat || v instanceof PMap ? v.copy() : v instanceof PArr ? new PArr(v.v.slice(), v.t) : isNa(v) ? NaN : fail(line, `a ${describe(v)} cannot be copied`)))(A(x)), int: false, n: 1 };
    }
    const named = Object.keys(e.named).length > 0;
    const opts = NS.map((n) => `${n}.${m}`).filter((n) => builtinOf(n));
    const draw = drawMethod(m, named ? -1 : e.args.length);
    if (draw) opts.push(draw);
    if (!opts.length) return /^set_/.test(m) ? ignored(call) : fail(e.line, `the method '${m}' is not supported`);
    if (opts.length === 1 || named) return builtin({ ...call, name: opts[0] }, builtinOf(opts[0])!);
    const bs = opts.map((n) => ({ ns: DRAW[n] && !n.startsWith("table.") ? "draw" : n.slice(0, n.indexOf(".")), b: builtinOf(n)!, c: { ...call, name: n } }));
    return builtin(
      { ...call, name: opts[0] },
      {
        p: "*",
        int: bs.every((o) => o.b.int),
        f: (a, x, s, _c) => {
          const k = nsOf(a[0]);
          const o = bs.find((q) => q.ns === k) ?? bs[0];
          return o.b.f(a, x, s, o.c);
        },
      },
    );
  }

  function alertCall(e: Call): C {
    const cond = e.name === "alertcondition";
    const nodes = bindArgs(e, (cond ? "condition ?title ?message" : "message ?freq").split(" "));
    const [A, T, M] = nodes.map((nd) => (nd ? expr(nd).ev : null));
    const idx = cond ? alerts++ : -1;
    const line = e.line;
    return {
      ev: (x) => {
        const v = A!(x);
        const o = x.out;
        if (!o || x.htf) return NaN;
        if (!cond) {
          if (x.bar === x.last) o.fired.push(text(v, line) ?? "");
          return NaN;
        }
        const r = o.alerts[idx];
        if (!r.title) {
          r.title = (T ? text(T(x), line) : null) || `Alert ${idx + 1}`;
          r.message = (M ? text(M(x), line) : null) ?? "";
        }
        if (x.bar === x.last) r.last = truthy(v);
        else if (x.bar === x.last - 1) r.prev = truthy(v);
        return NaN;
      },
      int: false,
      n: 1,
    };
  }

  function call(e: Call): C {
    const name = e.name;
    if (e.recv) return method(e.recv, name, e);
    const dot = name.indexOf(".");
    const last = name.lastIndexOf(".");
    const head = dot > 0 ? lookup(name.slice(0, dot)) : null;
    if (head && (dot === last || head.t)) return method({ k: "id", name: name.slice(0, last), line: e.line }, name.slice(last + 1), e);
    const ut = last > 0 ? types.get(name.slice(0, last)) : undefined;
    if (ut) return construct(e, ut, name.slice(last + 1));
    const user = fns.get(name);
    if (user) return callUser(e, user);
    if (DECLS.has(name)) return fail(e.line, `${name}() must be declared once, at the top level`);
    if (INPUTS[name] !== undefined || name === "input.enum") return input(e, null);
    if (name === "request.security" || name === "request.security_lower_tf") return security(e);
    if (/^(request|ticker)\./.test(name)) return fail(e.line, `${name}() is not supported`);
    if (OUTPUTS[name] !== undefined) return output(e);
    if (name.startsWith("strategy.")) return strategyCall(e);
    if (name === "na") {
      if (Object.keys(e.named).length || e.args.length !== 1) fail(e.line, "na takes 1 argument");
      const A = expr(e.args[0]).ev;
      return { ev: (x) => isNa(A(x)), int: false, n: 1 };
    }
    const m = MATH.get(name);
    if (m) {
      if (Object.keys(e.named).length) fail(e.line, `named arguments of ${name} are not supported`);
      if (e.args.length < m.min || e.args.length > m.max) fail(e.line, `${name} takes ${m.min === m.max ? m.min : m.max > 2 ? `${m.min} or more` : `${m.min} to ${m.max}`} argument${m.max > 1 ? "s" : ""}`);
      const cs = e.args.map(expr);
      const evs = cs.map((c) => c.ev);
      const int = m.int === "always" || (name === "math.round" && cs.length === 1) || (m.int === "keep" && cs.every((c) => c.int));
      const f = m.f;
      const line = e.line;
      if (evs.length === 1) {
        const A = evs[0];
        return { ev: (x) => f(num(A(x), line)), int, n: 1 };
      }
      if (evs.length === 2) {
        const [A, B] = evs;
        return { ev: (x) => f(num(A(x), line), num(B(x), line)), int, n: 1 };
      }
      return { ev: (x) => f(...evs.map((ev) => num(ev(x), line))), int, n: 1 };
    }
    if (name === "alertcondition" || name === "alert") return alertCall(e);
    if (DRAW[name]) return builtin(e, DRAW[name]);
    if (IGNORED.test(name)) return ignored(e);
    const b = EXTRA[name] ?? LIB[name] ?? TA[name] ?? COLL[name];
    if (b) return builtin(e, b);
    return fail(e.line, `${name}() is not supported`);
  }

  const tops: Top[] = [];
  for (const s of stmts) {
    if (s === declStmt) continue;
    track = { reads: new Set(), writes: new Set(), secs: new Set() };
    const from = foreign.get(s);
    timed = profile && !from;
    let c: C = NONE;
    try {
      c = stmt(s);
    } catch (err) {
      if (!from || !(err instanceof PineError)) throw err;
      fail(from.line, `in the library '${from.name}': ${err.message}`);
    }
    if (s.k !== "fn" && s.k !== "type" && s.k !== "enum") tops.push({ ev: c.ev, ...track });
  }
  track = null;
  timed = false;
  if (!decl) return fail(1, `the script needs ${mode === "strategy" ? "a strategy" : mode === "library" ? "a library" : "an indicator"}(...) declaration`);
  const declNodes = bindArgs(decl, DECL_PARAMS[decl.name === "study" ? "indicator" : decl.name].split(" "));
  const declNames = DECL_PARAMS[decl.name === "study" ? "indicator" : decl.name].split(" ").map(strip);
  const declEv: Record<string, Ev> = {};
  declNodes.forEach((nd, i) => {
    if (!nd) return;
    if (declNames[i] === "timeframe" && !(nd.k === "lit" && nd.v === "")) fail(decl.line, "the timeframe argument of indicator() is not supported");
    declEv[declNames[i]] = expr(nd).ev;
  });
  return { globals, v6, kind: isStrategy ? "strategy" : decl.name === "library" ? "library" : "indicator", decl: declEv, tops, g, inputs, inputSlots, secs, plots, lines, marks, fills, bg, bars, alerts, size, profile };
}

function dummy(g: Frame, v6: boolean): Run {
  return { c: [], bar: 0, pass: 0, re: false, htf: "", g, f: g, jump: 0, loops: 0, loopMax: Infinity, line: 0, tz: "America/New_York", market: marketOf("", "America/New_York"), tf: tfFromInterval("1d"), v6, mintick: 0.01, symbol: "", last: 0, conf: true, broker: null, out: null, inp: [], cap: null, secs: [], lt: null, ltBar: -1, depth: 0, logs: [], prof: null };
}

const programs = new Map<string, Prog>();
function program(src: string, mode: PineKind, libs?: Record<string, string>, profile = false): Prog {
  const imports = libs && /^\s*import\s/m.test(src);
  const key = `${mode}\u0000${profile ? 1 : 0}\u0000${src}${imports ? `\u0000${JSON.stringify(libs)}` : ""}`;
  let p = programs.get(key);
  if (!p) {
    p = compile(src, mode, imports ? libs : undefined, profile);
    if (programs.size > 16) programs.delete(programs.keys().next().value!);
    programs.set(key, p);
  }
  return p;
}

function resolveInputs(prog: Prog, overrides: PineInputs): Value[] {
  return prog.inputs.map((i) => {
    const v = Object.hasOwn(overrides, i.id) ? overrides[i.id] : undefined;
    if (i.vals) return i.vals.get(typeof v === "string" ? v : "") ?? i.vals.get(i.defval as string)!;
    if (v === undefined) return i.defval;
    const ok =
      i.type === "int"
        ? typeof v === "number" && Number.isInteger(v)
        : i.type === "float" || i.type === "price" || i.type === "time"
          ? typeof v === "number" && Number.isFinite(v)
          : i.type === "bool"
            ? typeof v === "boolean"
            : i.type === "source"
              ? typeof v === "string" && SOURCES.includes(v)
              : i.type === "color"
                ? isColor(v)
                : typeof v === "string";
    return ok && (!i.options || i.options.includes(v as number | string)) ? v : i.defval;
  });
}

function grouping(c: readonly Candle[], tf: Tf, chart: Tf, market: Market): Group {
  const n = c.length;
  const g: Group = { idx: new Int32Array(n), first: new Uint8Array(n), last: new Uint8Array(n), lastOf: [], firstOf: [] };
  let prev = NaN;
  let h = -1;
  for (let i = 0; i < n; i++) {
    const b = bucketKey(tf, c[i].t * 1000, market);
    if (b !== prev) {
      h++;
      prev = b;
      g.first[i] = 1;
      g.firstOf.push(i);
      if (i > 0) g.last[i - 1] = 1;
    }
    g.idx[i] = h;
    g.lastOf[h] = i;
  }
  if (n && closesBucket(tf, chart, c[n - 1].t * 1000, market)) g.last[n - 1] = 1;
  return g;
}

function prune(prog: Prog, ids: Set<number>): Ev[] {
  const need = prog.tops.map((t) => [...t.secs].some((s) => ids.has(s)));
  const reads = new Set<number>();
  for (let changed = true; changed; ) {
    changed = false;
    prog.tops.forEach((t, i) => need[i] && t.reads.forEach((r) => reads.add(r)));
    prog.tops.forEach((t, i) => {
      if (!need[i] && [...t.writes].some((w) => reads.has(w))) need[i] = changed = true;
    });
  }
  return prog.tops.filter((_, i) => need[i]).map((t) => t.ev);
}

type Ran = { x: Run; out: Out | null; watched: Value[] };

function execute(candles: readonly Candle[], prog: Prog, overrides: PineInputs, ctx: PineContext, wantOut: boolean, watch = ""): Ran {
  const n = candles.length;
  const tz = ctx.timezone || "America/New_York";
  const chart = tfFromInterval(ctx.interval ?? "1d");
  const mintick = ctx.mintick && ctx.mintick > 0 ? ctx.mintick : (autoContract(ctx.symbol)?.tick ?? 0.01);
  const inp = resolveInputs(prog, overrides);
  const g = frame(prog.g, "");
  const c = candles as Candle[];
  const x: Run = { c, bar: 0, pass: 0, re: false, htf: "", g, f: g, jump: 0, loops: 0, loopMax: wantOut ? LOOP_TOTAL : Infinity, line: 1, tz, market: marketOf(ctx.symbol ?? "", tz), tf: chart, v6: prog.v6, mintick, symbol: ctx.symbol || "SYMBOL", last: n - 1, conf: true, broker: null, out: null, inp, cap: null, secs: [], lt: null, ltBar: -1, depth: 0, logs: [], prof: prog.profile ? new Float64Array(prog.size * 2) : null };
  const out: Out | null = wantOut
    ? {
        plots: Array.from({ length: prog.plots }, () => ({ title: "", style: "line", linewidth: 1, histbase: 0, offset: 0, display: 15, vals: new Array(n).fill(null), cols: new Array(n).fill(null), init: false })),
        lines: Array.from({ length: prog.lines }, () => ({ price: NaN, color: null, title: "", style: "solid", display: 15, init: false })),
        marks: prog.marks.map((m) => ({ title: "", kind: m.kind, shape: "", location: "abovebar", text: "", size: "auto", offset: 0, display: 15, points: [], init: false })),
        fills: Array.from({ length: prog.fills }, () => ({ a: null, b: null, display: 15, cols: new Array(n).fill(null), init: false })),
        bg: prog.bg ? new Array(n).fill(null) : null,
        bars: prog.bars ? new Array(n).fill(null) : null,
        draws: [],
        tables: [],
        max: { label: DEFAULT_DRAWS, line: DEFAULT_DRAWS, box: DEFAULT_DRAWS },
        alerts: Array.from({ length: prog.alerts }, () => ({ title: "", message: "", prev: false, last: false })),
        fired: [],
      }
    : null;
  const watchSlot = watch ? (prog.globals.get(watch) ?? -1) : -1;
  const watched: Value[] = new Array(n).fill(NaN);
  if (!n) return { x, out, watched };
  try {
    for (const [slot, k] of prog.inputSlots) g.v[slot] = prog.inputs[k].type === "source" ? NaN : inp[k];
    const d = (k: string) => (prog.decl[k] ? prog.decl[k](x) : undefined);
    if (out)
      for (const k of ["label", "line", "box"] as const) {
        const m = d(`max_${k}s_count`);
        if (typeof m === "number" && m === m) out.max[k] = Math.min(MAX_DRAWS, Math.max(1, Math.floor(m)));
      }
    if (prog.kind === "strategy") {
      const qt = d("default_qty_type");
      const numOr = (v: Value | undefined, def: number) => (typeof v === "number" && v === v ? v : def);
      const opts: BrokerOpts = {
        capital: numOr(d("initial_capital"), 1_000_000),
        qtyType: qt === undefined ? "units" : qt === "percent_of_equity" ? "percent" : qt === "cash" ? "cash" : "fixed",
        qtyValue: numOr(d("default_qty_value"), 1),
        pyramiding: Math.max(1, numOr(d("pyramiding"), 1)),
        commType: String(d("commission_type") ?? "percent"),
        commValue: numOr(d("commission_value"), 0),
        slippage: numOr(d("slippage"), 0),
        mintick,
        onClose: d("process_orders_on_close") === true,
      };
      x.broker = new Broker(opts, candles, ctx.intrabar);
    }
    x.secs = prog.secs.map((s) => resolveSec(s, x, chart, ctx));
    const keys = new Map<string, { tf: Tf; ids: Set<number>; r: SecRt }>();
    x.secs.forEach((r, id) => {
      if (r.inline) return;
      const k = keys.get(r.key) ?? { tf: parseTf(r.key.slice(r.key.indexOf("|") + 1))!, ids: new Set<number>(), r };
      k.ids.add(id);
      keys.set(r.key, k);
    });
    for (const [key, { tf, ids, r: first }] of keys) {
      const src = first.data ?? candles;
      const market = first.data ? marketOf(first.sym, x.market.anchor ? tz : "America/New_York") : x.market;
      const grp = grouping(src, tf, first.data ? tf : chart, market);
      const vals = prepass(src, prog, first.data ? { ...x, symbol: first.sym, market } : x, key, tf, grp, ids);
      x.secs.forEach((r) => {
        if (r.key === key && !r.inline) {
          r.vals = vals;
          r.grp = grp;
          if (r.data) r.at = align(x, r.data, tf, market, r.la, r.gaps);
        }
      });
    }
    g.v.length = 0;
    x.out = out;
    const tops = prog.tops.map((t) => t.ev);
    const nt = tops.length;
    const broker = x.broker;
    for (let bar = 0; bar < n; bar++) {
      x.bar = bar;
      x.pass++;
      x.jump = 0;
      x.f = g;
      if (broker) broker.open(bar);
      for (let i = 0; i < nt; i++) tops[i](x);
      commit(x, g);
      if (watchSlot >= 0) watched[bar] = g.v[watchSlot] ?? NaN;
      if (broker) broker.after(bar, bar === n - 1);
    }
  } catch (err) {
    if (err instanceof PineError) throw err;
    throw new PineError(x.line || 1, err instanceof Error ? err.message : String(err));
  }
  return { x, out, watched };
}

const short = (v: string) => v.slice(v.indexOf(":") + 1).toUpperCase();

function secTarget(s: SecSpec, x: Run, chart: Tf): { sym: string; tf: Tf; tfv: string; other: boolean } {
  let sym: Value | undefined;
  let tfv: Value | undefined;
  try {
    sym = s.sym(x);
    tfv = s.tf(x);
  } catch (err) {
    if (err instanceof PineError) throw err;
  }
  if (typeof sym !== "string") fail(s.line, "the symbol of request.security must be a string such as \"AAPL\", syminfo.tickerid or an input.symbol() value");
  if (typeof tfv !== "string") fail(s.line, "the timeframe of request.security must be a constant string such as \"D\"");
  const tf = (tfv as string) ? parseTf(tfv as string) : chart;
  if (!tf) return fail(s.line, `'${tfv}' is not a valid timeframe`);
  return { sym: sym as string, tf, tfv: tfv as string, other: short(sym as string) !== short(x.symbol) };
}

function resolveSec(s: SecSpec, x: Run, chart: Tf, ctx: PineContext): SecRt {
  const { sym, tf, tfv, other } = secTarget(s, x, chart);
  const base: SecRt = { inline: true, key: "", la: false, gaps: false, lower: s.lower, n: 1, vals: null, grp: null, sym: short(sym), data: null, at: null };
  const opts = { la: s.la ? s.la(x) === true : false, gaps: s.gaps ? s.gaps(x) === true : false };
  if (other) {
    if (s.lower) return fail(s.line, "request.security_lower_tf only supports the chart's own symbol");
    if (tf.secs < chart.secs) return fail(s.line, `request.security on a lower timeframe ('${tfv}') than the chart is not supported`);
    const key = `${short(sym)}|${period(tf, true)}`;
    const data = ctx.security?.[key];
    if (!data?.length) return fail(s.line, `request.security has no candles for '${sym}' on the ${period(tf, true)} timeframe; tickr could not load that symbol`);
    return { ...base, ...opts, inline: false, key, data };
  }
  if (sameTf(tf, chart)) return base;
  if (s.lower) return fail(s.line, "request.security_lower_tf only supports the chart's own timeframe");
  if (tf.secs < chart.secs) return fail(s.line, `request.security on a lower timeframe ('${tfv}') than the chart is not supported`);
  return { ...base, ...opts, inline: false, key: period(tf, true) };
}

function align({ c, tf: chart, market: own }: Run, data: readonly Candle[], tf: Tf, market: Market, la: boolean, gaps: boolean): Int32Array {
  const n = c.length;
  const at = new Int32Array(n);
  const m = isIntradayTf(chart) ? market : own;
  const sameHours = m.tz === own.tz && m.shift === own.shift;
  const b = (t: number) => bucketKey(tf, t * 1000, m);
  const db = data.map((d) => bucketKey(tf, d.t * 1000, market));
  let j = -1;
  let prev = -2;
  for (let i = 0; i < n; i++) {
    const cb = b(c[i].t);
    while (j + 1 < db.length && db[j + 1] <= cb) j++;
    const last = i + 1 === n;
    const open = !la && j >= 0 && db[j] === cb && (sameHours && !last ? b(c[i + 1].t) === cb : !closesBucket(tf, chart, c[i].t * 1000, m));
    const k = open && !last ? j - 1 : j;
    at[i] = gaps && (k === prev || (open && last)) ? -1 : k;
    prev = k;
  }
  return at;
}

export function pineSecurityRequests(src: string, inputs: PineInputs = {}, ctx: PineContext = {}): PineSecurityRequest[] {
  const kind = pineKind(src);
  if (kind === "library") return [];
  const prog = program(src, kind === "strategy" ? "strategy" : "indicator", ctx.libraries);
  if (!prog.secs.length) return [];
  const chart = tfFromInterval(ctx.interval ?? "1d");
  const x = dummy(frame(prog.g, ""), prog.v6);
  x.inp = resolveInputs(prog, inputs);
  x.symbol = ctx.symbol || "SYMBOL";
  x.tf = chart;
  for (const [slot, k] of prog.inputSlots) x.g.v[slot] = prog.inputs[k].type === "source" ? NaN : x.inp[k];
  const out = new Map<string, PineSecurityRequest>();
  for (const s of prog.secs) {
    const { sym, tf, other } = secTarget(s, x, chart);
    if (other && !s.lower && tf.secs >= chart.secs) out.set(`${short(sym)}|${period(tf, true)}`, { symbol: short(sym), timeframe: period(tf, true) });
  }
  return [...out.values()];
}

function prepass(candles: readonly Candle[], prog: Prog, main: Run, key: string, tf: Tf, grp: Group, ids: Set<number>): Map<string, Value[]> {
  const n = candles.length;
  const vals = new Map<string, Value[]>();
  const tops = prune(prog, ids);
  const hc: Candle[] = [];
  const g = frame(prog.g, "");
  for (const [slot, k] of prog.inputSlots) g.v[slot] = prog.inputs[k].type === "source" ? NaN : main.inp[k];
  const cap = new Map<string, Value>();
  const x: Run = { ...main, c: hc, bar: 0, pass: 0, re: true, htf: key, g, f: g, tf, last: grp.lastOf.length - 1, broker: null, out: null, cap, lt: null, ltBar: -1 };
  for (let i = 0; i < n; i++) {
    const k = candles[i];
    const h = grp.idx[i];
    if (grp.first[i]) hc.push({ t: k.t, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v });
    else {
      const p = hc[h];
      p.h = Math.max(p.h, k.h);
      p.l = Math.min(p.l, k.l);
      p.c = k.c;
      p.v += k.v;
    }
    x.bar = h;
    x.pass++;
    x.conf = grp.last[i] === 1;
    x.jump = 0;
    x.f = g;
    cap.clear();
    enter(x, g);
    for (const t of tops) t(x);
    commit(x, g);
    for (const [kk, v] of cap) {
      let a = vals.get(kk);
      if (!a) vals.set(kk, (a = new Array(n)));
      a[i] = v;
    }
  }
  return vals;
}

function assemble(prog: Prog, out: Out, x: Run, n: number): PineIndicator {
  const used = new Set(out.fills.flatMap((f) => [f.a, f.b]).filter((r): r is Ref => !!r).map((r) => `${r.kind}${r.i}`));
  const plotMap = new Map<number, number>();
  const lineMap = new Map<number, number>();
  const shift = <T>(v: T[], off: number, empty: T): T[] => (off ? v.map((_, i) => (i - off >= 0 && i - off < n ? v[i - off] : empty)) : v);
  const plots: PinePlot[] = [];
  out.plots.forEach((p, i) => {
    const hidden = !(p.display & 1);
    if (!p.init || (hidden && !used.has(`plot${i}`))) return;
    plotMap.set(i, plots.length);
    const cols = shift(p.cols, p.offset, null);
    const style = STYLES[p.style] ?? "line";
    const plot: PinePlot = { title: p.title, color: p.cols[n - 1] ?? null, bars: style === "histogram" || style === "columns", values: shift(p.vals, p.offset, null), style, linewidth: hidden ? 0 : p.linewidth, histbase: p.histbase };
    if (p.cols.some((c) => c !== p.cols[0])) plot.colors = cols;
    plots.push(plot);
  });
  const lines: PineLine[] = [];
  out.lines.forEach((l, i) => {
    if (!l.init || (!(l.display & 1) && !used.has(`line${i}`))) return;
    lineMap.set(i, lines.length);
    lines.push({ price: l.price, color: l.color, title: l.title, style: l.style === "dotted" || l.style === "dashed" ? l.style : "solid" });
  });
  const marks: PineMark[] = out.marks
    .filter((m) => m.init && m.display & 1)
    .map((m) => ({ title: m.title, kind: m.kind, shape: m.shape, location: (["abovebar", "belowbar", "top", "bottom", "absolute"].includes(m.location) ? m.location : "abovebar") as PineMark["location"], text: m.text, size: m.size, points: m.points.map((p) => ({ ...p, i: p.i + m.offset })).filter((p) => p.i >= 0 && p.i < n) }));
  const ref = (r: Ref) => (r.kind === "plot" ? (plotMap.has(r.i) ? { plot: plotMap.get(r.i)! } : null) : lineMap.has(r.i) ? { line: lineMap.get(r.i)! } : null);
  const fills: PineFill[] = [];
  for (const f of out.fills) {
    if (!f.init || !(f.display & 1) || !f.a || !f.b) continue;
    const from = ref(f.a);
    const to = ref(f.b);
    if (!from || !to) continue;
    const fill: PineFill = { from, to, color: f.cols[n - 1] ?? null };
    if (f.cols.some((c) => c !== f.cols[0])) fill.colors = f.cols;
    fills.push(fill);
  }
  const at = (t: number) => {
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (x.c[mid].t * 1000 < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const bar = (d: Draw, v: number) => (d.xloc === "bar_time" && n ? at(v) : v);
  const drawings: PineDrawing[] = out.draws.map((d) => {
    const x1 = bar(d, d.x1);
    const c = x.c[Math.round(x1)];
    const y1 = d.kind === "label" && c && d.yloc === "abovebar" ? c.h : d.kind === "label" && c && d.yloc === "belowbar" ? c.l : d.y1;
    return { kind: d.kind, x1, y1, x2: d.kind === "label" ? x1 : bar(d, d.x2), y2: d.kind === "label" ? y1 : d.y2, yloc: d.yloc, text: d.text, color: d.color, textcolor: d.textcolor, bgcolor: d.bgcolor, style: d.style, size: d.size, width: d.width, extend: d.extend };
  });
  const title = prog.decl.title ? prog.decl.title(x) : "";
  const res: PineIndicator = { title: typeof title === "string" && title ? title : "Pine", overlay: !!prog.decl.overlay && prog.decl.overlay(x) === true, plots, lines, marks, fills, bg: out.bg, barcolors: out.bars, drawings, tables: out.tables.map(tableOut), alerts: out.alerts.map((a, k) => ({ ...a, title: a.title || `Alert ${k + 1}` })), calls: out.fired, logs: x.logs.slice(-1000) };
  if (x.prof) res.profile = profileOut(x.prof);
  return res;
}

const side = <T extends string>(v: string, all: readonly T[], d: T): T => ((s) => (all.includes(s as T) ? (s as T) : d))(v.replace(/^align_/, ""));

function tableOut(t: Table): PineTable {
  const covered = new Set<number>();
  const spans = new Map<number, [number, number]>();
  for (const [c0, r0, c1, r1] of t.merges) {
    spans.set(r0 * t.cols + c0, [c1 - c0 + 1, r1 - r0 + 1]);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r !== r0 || c !== c0) covered.add(r * t.cols + c);
  }
  const cells: PineTableCell[] = [];
  for (const [k, x] of [...t.cells].sort((p, q) => p[0] - q[0])) {
    if (covered.has(k)) continue;
    const [colspan, rowspan] = spans.get(k) ?? [1, 1];
    cells.push({ column: k % t.cols, row: Math.floor(k / t.cols), colspan, rowspan, text: x.text, bgcolor: x.bgcolor, textcolor: x.textcolor, size: x.size, halign: side(x.halign, ["left", "center", "right"], "center"), valign: side(x.valign, ["top", "center", "bottom"], "center"), width: x.width, height: x.height, tooltip: x.tooltip });
  }
  return { position: t.position, columns: t.cols, rows: t.rows, bgcolor: t.bgcolor, bordercolor: t.bordercolor, borderwidth: t.borderwidth, framecolor: t.framecolor, framewidth: t.framewidth, cells };
}

function profileOut(p: Float64Array): PineProfileLine[] {
  const out: PineProfileLine[] = [];
  for (let line = 1; line * 2 < p.length; line++) if (p[line * 2 + 1]) out.push({ line, ms: p[line * 2], calls: p[line * 2 + 1] });
  return out;
}

export function checkPine(src: string, kind: PineKind = "strategy", ctx: PineContext = {}): string | null {
  try {
    program(src, kind, ctx.libraries);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export function pineInputs(src: string, kind: PineKind = "strategy", ctx: PineContext = {}): PineInput[] {
  try {
    return program(src, kind, ctx.libraries).inputs.map(({ name: _n, lit: _l, call: _c, top: _t, titleArg: _a, vals: _v, ...rest }) => rest);
  } catch {
    return [];
  }
}

const kindOf = (name: string): PineKind => (name === "strategy" ? "strategy" : name === "library" ? "library" : "indicator");

export function pineKind(src: string): PineKind | null {
  try {
    for (const s of parse(src)) if (isDecl(s)) return kindOf(s.e.name);
    return null;
  } catch {
    const m = /^\s*(strategy|indicator|study|library)\s*\(/m.exec(src);
    return m ? kindOf(m[1]) : null;
  }
}

export function pineLibraryName(src: string): string | null {
  return /^\s*library\s*\(/m.test(src) && pineKind(src) === "library" ? (/^\s*library\s*\(\s*(?:title\s*=\s*)?(["'])(.+?)\1/m.exec(src)?.[2] ?? null) : null;
}

const legacy = (src: string) =>
  program(src, "indicator").inputs.filter((i): i is Input & { name: string; lit: Extract<Node, { k: "lit" }> } => i.top && !!i.name && i.lit?.k === "lit" && typeof i.lit.v === "number" && ["input", "input.int", "input.float"].includes(i.call));

export function pineParameters(src: string): Param[] {
  try {
    return legacy(src).map((i) => ({ id: `input:${i.name}`, label: i.titleArg || i.name, value: i.lit.v as number }));
  } catch {
    return [];
  }
}

export function withInput(src: string, id: string, value: number): string {
  const input = legacy(src).find((i) => `input:${i.name}` === id);
  return input ? src.slice(0, input.lit.pos) + String(value) + src.slice(input.lit.pos + input.lit.len) : src;
}

export function runPine(candles: readonly Candle[], src: string, inputs: PineInputs = {}, ctx: PineContext = {}): Report {
  const { x } = execute(candles, program(src, "strategy", ctx.libraries, ctx.profile === true), inputs, ctx, false);
  const report = x.broker ? x.broker.finish() : new Broker({ capital: 1, qtyType: "units", qtyValue: 1, pyramiding: 1, commType: "percent", commValue: 0, slippage: 0, mintick: 0.01, onClose: false }, candles).finish();
  if (x.logs.length) report.logs = x.logs.slice(-1000);
  if (x.prof) report.profile = profileOut(x.prof);
  return report;
}

export function runIndicator(candles: readonly Candle[], src: string, inputs: PineInputs = {}, ctx: PineContext = {}): PineIndicator {
  const prog = program(src, "indicator", ctx.libraries, ctx.profile === true);
  if (prog.kind === "library") fail(1, "a library cannot run on its own; import it from another script");
  const { x, out } = execute(candles, prog, inputs, ctx, true);
  return assemble(prog, out!, x, candles.length);
}

export function pineValues(candles: readonly Candle[], src: string, name: string, ctx: PineContext = {}): (number | boolean | string)[] {
  return execute(candles, program(src, "indicator", ctx.libraries), {}, ctx, false, name).watched as (number | boolean | string)[];
}
