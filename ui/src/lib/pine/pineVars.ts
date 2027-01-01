import { autoContract } from "../futures";
import type { Candle } from "../types";
import { fail, num, type Run, type Value } from "./pineBase";
import type { Ev } from "./pineContext";
import { COLORS } from "./pineLib";
import { newDay, type Builtin } from "./pineTa";
import { bucket, bucketKey, inSession, isoWeek, parseTf, parts, period, session, type Tf } from "./pineTime";
import type { PineStyle } from "./pineTypes";

export const SOURCES = ["open", "high", "low", "close", "volume", "hl2", "hlc3", "ohlc4", "hlcc4"];
export const CANDLE: Record<string, (c: Candle, i: number) => number> = {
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

export const STYLES: Record<string, PineStyle> = { line: "line", linebr: "line", stepline: "stepline", steplinebr: "stepline", stepline_diamond: "stepline", histogram: "histogram", columns: "columns", area: "area", areabr: "area", circles: "circles", cross: "cross" };
export const CONSTS = new Map<string, Value>([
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

export const ENUM = /^(label|line|box|table|xloc|yloc|extend|position|text|font|alert|scale|currency|adjustment|splits|dividends|earnings|backadjustment|settlement_as_close)\.\w+$/;
const STATE = ["position_size", "position_avg_price", "equity", "netprofit", "openprofit", "closedtrades", "opentrades", "wintrades", "losstrades", "eventrades", "initial_capital", "grossprofit", "grossloss", "max_drawdown", "max_runup"];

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

export const market = (x: Run, i: number) => !intraday(x) || ((m) => m >= 570 && m < 960)(minuteOf(x, i));
export const st = (name: string) => (x: Run) => (x.broker ? x.broker.state(name, x.bar) : name === "position_size" ? 0 : NaN);

export const BVARS = new Map<string, { ev: Ev; int?: boolean }>([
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

export const EXTRA: Record<string, Builtin> = {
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
