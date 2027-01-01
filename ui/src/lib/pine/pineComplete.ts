import { DRAW } from "./pineDraw";
import { LIB, COLORS, MATH } from "./pineLib";
import { KEYWORDS, TYPE_WORDS } from "./pineParse";
import { TA, TA_VARS } from "./pineTa";

export type Kind = "keyword" | "variable" | "constant" | "function" | "namespace" | "type" | "user";
export interface Item { label: string; kind: Kind; detail: string; insert: string }
export interface Completion { from: number; to: number; items: Item[] }
export interface Hint { name: string; params: string[]; active: number; ret: string; before: boolean; after: boolean }

const MAX_ITEMS = 60;
const WINDOW = 6;

const COMMON = "?tooltip ?inline ?group ?confirm ?display ?active";
const WINDOWED = "?title ?shorttitle ?overlay ?format ?precision ?scale";
const STATIC_P: Record<string, string> = {
  indicator: `${WINDOWED} ?max_bars_back ?timeframe ?timeframe_gaps ?explicit_plot_zorder ?max_lines_count ?max_labels_count ?max_boxes_count ?calc_bars_count ?max_polylines_count ?dynamic_requests ?behind_chart`,
  strategy: `${WINDOWED} ?pyramiding ?calc_on_order_fills ?calc_on_every_tick ?max_bars_back ?backtest_fill_limits_assumption ?default_qty_type ?default_qty_value ?initial_capital ?currency ?slippage ?commission_type ?commission_value ?process_orders_on_close ?close_entries_rule ?margin_long ?margin_short ?explicit_plot_zorder ?max_lines_count ?max_labels_count ?max_boxes_count ?calc_bars_count ?risk_free_rate ?use_bar_magnifier ?fill_orders_on_standard_ohlc ?max_polylines_count ?dynamic_requests ?behind_chart`,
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
  alertcondition: "condition ?title ?message",
  alert: "message ?freq",
  "strategy.entry": "id direction ?qty ?limit ?stop ?oca_name ?oca_type ?comment ?alert_message ?disable_alert",
  "strategy.order": "id direction ?qty ?limit ?stop ?oca_name ?oca_type ?comment ?alert_message ?disable_alert",
  "strategy.close": "id ?comment ?qty ?qty_percent ?alert_message ?immediately ?disable_alert",
  "strategy.close_all": "?comment ?alert_message ?immediately ?disable_alert",
  "strategy.exit": "id ?from_entry ?qty ?qty_percent ?profit ?limit ?loss ?stop ?trail_price ?trail_points ?trail_offset ?oca_name ?comment ?comment_profit ?comment_loss ?comment_trailing ?alert_message ?alert_profit ?alert_loss ?alert_trailing ?disable_alert",
  "strategy.cancel": "id",
  "strategy.cancel_all": "",
  "request.security": "symbol timeframe expression ?gaps ?lookahead ?ignore_invalid_symbol ?currency ?calc_bars_count",
  "request.security_lower_tf": "symbol timeframe expression ?ignore_invalid_symbol ?currency ?ignore_invalid_timeframe ?calc_bars_count",
  time: "?timeframe ?session ?timezone",
  time_close: "?timeframe ?session ?timezone",
  "timeframe.in_seconds": "?timeframe",
  "timeframe.from_seconds": "seconds",
  "timeframe.change": "timeframe",
  "runtime.error": "message",
  na: "x",
  "table.new": "position columns rows ?bgcolor ?frame_color ?frame_width ?border_color ?border_width",
  "table.cell": "table_id column row ?text ?width ?height ?text_color ?text_halign ?text_valign ?text_size ?bgcolor",
  "log.info": "message",
  "log.warning": "message",
  "log.error": "message",
};

const MATH_P: Record<string, string> = { "math.pow": "base exponent", "math.round": "number ?precision", "math.max": "number0 number1", "math.min": "number0 number1", "math.avg": "number0 number1", int: "x", float: "x" };

const FLOAT = "series float";
const RET: Record<string, string> = {
  na: "series bool",
  nz: FLOAT,
  fixnan: FLOAT,
  "ta.crossover": "series bool",
  "ta.crossunder": "series bool",
  "ta.cross": "series bool",
  "ta.rising": "series bool",
  "ta.falling": "series bool",
  "ta.barssince": "series int",
  "ta.highestbars": "series int",
  "ta.lowestbars": "series int",
  "ta.macd": "[series float, series float, series float]",
  "ta.bb": "[series float, series float, series float]",
  "ta.kc": "[series float, series float, series float]",
  "ta.dmi": "[series float, series float, series float]",
  "ta.stoch": FLOAT,
  "ta.supertrend": "[series float, series int]",
  "str.length": "series int",
  "str.contains": "series bool",
  "str.startswith": "series bool",
  "str.endswith": "series bool",
  "str.pos": "series int",
  "str.tonumber": FLOAT,
  "str.split": "array<string>",
  "array.size": "series int",
  "array.includes": "series bool",
  "array.indexof": "series int",
  "array.new_float": "array<float>",
  "array.new_int": "array<int>",
  "array.new_bool": "array<bool>",
  "array.new_string": "array<string>",
  "array.new_color": "array<color>",
  "array.new": "array<type>",
  "array.from": "array<type>",
  "color.new": "series color",
  "color.rgb": "series color",
  "color.from_gradient": "series color",
  "request.security": "series <type of expression>",
  "request.security_lower_tf": "array<type>",
  "label.new": "series label",
  "line.new": "series line",
  "box.new": "series box",
  "table.new": "table",
  "strategy.entry": "void",
  "strategy.exit": "void",
  "strategy.order": "void",
  "strategy.close": "void",
  "strategy.close_all": "void",
  plot: "plot",
  hline: "hline",
  fill: "void",
  time: "series int",
  time_close: "series int",
  timestamp: "series int",
  "timeframe.in_seconds": "series int",
  "timeframe.from_seconds": "series string",
  "timeframe.change": "series bool",
};
for (const k of ["input.int", "input.float", "input.bool", "input.string", "input.color", "input.source", "input.time", "input.session", "input.timeframe", "input.symbol", "input.price"]) RET[k] = `input ${k.slice(6)}`;
RET.input = "input <type of defval>";
for (const k of [...MATH.keys()]) RET[k] ??= FLOAT;
for (const k of Object.keys(LIB)) if (k.startsWith("str.")) RET[k] ??= "series string";
for (const k of Object.keys(TA)) RET[k] ??= FLOAT;

const BAR_VARS = ["open", "high", "low", "close", "volume", "time", "bar_index", "hl2", "hlc3", "ohlc4", "hlcc4", "time_close", "last_bar_index", "last_bar_time", "timenow", "year", "month", "weekofyear", "dayofmonth", "dayofweek", "hour", "minute", "second", "na"];
const BAR_NS_VARS = [
  ...["isfirst", "islast", "ishistory", "isrealtime", "isnew", "isconfirmed", "islastconfirmedhistory"].map((k) => `barstate.${k}`),
  ...["ticker", "tickerid", "root", "prefix", "description", "mintick", "pricescale", "minmove", "pointvalue", "currency", "basecurrency", "timezone", "session", "type", "volumetype"].map((k) => `syminfo.${k}`),
  ...["period", "main_period", "multiplier", "isintraday", "isdaily", "isweekly", "ismonthly", "isminutes", "isseconds", "isticks", "isdwm"].map((k) => `timeframe.${k}`),
  ...["ismarket", "ispremarket", "ispostmarket", "isfirstbar", "isfirstbar_regular", "islastbar", "islastbar_regular"].map((k) => `session.${k}`),
  ...["position_size", "position_avg_price", "equity", "netprofit", "openprofit", "closedtrades", "opentrades", "wintrades", "losstrades", "eventrades", "initial_capital", "grossprofit", "grossloss", "max_drawdown", "max_runup"].map((k) => `strategy.${k}`),
];
const CONSTANTS = [
  ...["long", "short", "fixed", "cash", "percent_of_equity", "commission.percent", "commission.cash_per_order", "commission.cash_per_contract", "oca.cancel", "oca.reduce", "oca.none", "direction.long", "direction.short", "direction.all", "account_currency"].map((k) => `strategy.${k}`),
  ...["cancel", "reduce", "none"].map((k) => `oca.${k}`),
  ...Object.keys(COLORS).map((k) => `color.${k}`),
  ...["line", "linebr", "stepline", "steplinebr", "stepline_diamond", "histogram", "columns", "area", "areabr", "circles", "cross"].map((k) => `plot.style_${k}`),
  ...["solid", "dotted", "dashed"].map((k) => `hline.style_${k}`),
  ...["xcross", "cross", "circle", "triangleup", "triangledown", "flag", "arrowup", "arrowdown", "labelup", "labeldown", "square", "diamond"].map((k) => `shape.${k}`),
  ...["abovebar", "belowbar", "top", "bottom", "absolute"].map((k) => `location.${k}`),
  ...["auto", "tiny", "small", "normal", "large", "huge"].map((k) => `size.${k}`),
  ...["none", "pane", "data_window", "price_scale", "status_line", "all"].map((k) => `display.${k}`),
  ...["price", "volume", "percent", "mintick", "inherit"].map((k) => `format.${k}`),
  "barmerge.gaps_on",
  "barmerge.gaps_off",
  "barmerge.lookahead_on",
  "barmerge.lookahead_off",
  "order.ascending",
  "order.descending",
  ...["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].map((k) => `dayofweek.${k}`),
  "session.regular",
  "session.extended",
  "math.pi",
  "math.e",
  "math.phi",
  "math.rphi",
];
const EXTRA_KEYWORDS = ["true", "false", "to", "by", "in"];

export const VARIABLES = [...BAR_VARS, ...Object.keys(TA_VARS), ...BAR_NS_VARS];
export const CONSTANT_NAMES = CONSTANTS;
export const FUNCTIONS = [...new Set([...Object.keys(TA), ...Object.keys(LIB), ...Object.keys(DRAW), ...MATH.keys(), ...Object.keys(STATIC_P)])];
export const KEYWORD_NAMES = [...KEYWORDS, ...EXTRA_KEYWORDS, ...[...TYPE_WORDS].filter((t) => t !== "matrix" && t !== "map")];

const strip = (p: string) => p.replace(/^[?!]/, "");

function staticParams(name: string): string[] | null {
  const p = STATIC_P[name] ?? TA[name]?.p ?? LIB[name]?.p ?? DRAW[name]?.p ?? (MATH.has(name) ? (MATH_P[name] ?? ((m) => (m.max === 1 ? "number" : "number1 number2"))(MATH.get(name)!)) : undefined);
  if (p === undefined) return null;
  return p.split(" ").filter(Boolean).map((x) => (x[0] === "?" ? `${strip(x)}?` : x));
}

const FN_NAMES = new Set(FUNCTIONS);
const VAR_NAMES = new Set([...VARIABLES, ...CONSTANTS]);

function namespaces(): Set<string> {
  const out = new Set<string>();
  for (const n of [...FN_NAMES, ...VAR_NAMES]) {
    const parts = n.split(".");
    for (let i = 1; i < parts.length; i++) out.add(parts.slice(0, i).join("."));
  }
  return out;
}
const NS = namespaces();

const STATIC_ITEMS: Item[] = (() => {
  const items = new Map<string, Item>();
  const put = (it: Item) => {
    if (!items.has(it.label)) items.set(it.label, it);
  };
  for (const n of VARIABLES) put({ label: n, kind: "variable", detail: "built-in variable", insert: n });
  for (const n of CONSTANTS) put({ label: n, kind: "constant", detail: "constant", insert: n });
  for (const n of KEYWORD_NAMES) put({ label: n, kind: TYPE_WORDS.has(n) ? "type" : "keyword", detail: TYPE_WORDS.has(n) ? "type" : "keyword", insert: n });
  for (const n of FN_NAMES) put({ label: n, kind: "function", detail: `(${(staticParams(n) ?? []).join(", ")})${RET[n] ? ` → ${RET[n]}` : ""}`, insert: NS.has(n) ? n : `${n}(` });
  for (const n of NS) put({ label: n, kind: "namespace", detail: "namespace", insert: `${n}.` });
  return [...items.values()];
})();

export function maskCode(src: string): string {
  let out = "";
  let q = "";
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === "\n") {
      q = "";
      out += c;
    } else if (q === "/") out += " ";
    else if (q) {
      if (c === "\\" && i + 1 < src.length && src[i + 1] !== "\n") {
        out += "  ";
        i++;
      } else {
        out += c === q ? c : " ";
        if (c === q) q = "";
      }
    } else if (c === "/" && src[i + 1] === "/") {
      q = "/";
      out += "  ";
      i++;
    } else {
      if (c === '"' || c === "'") q = c;
      out += c;
    }
  }
  return out;
}

interface UserFn { name: string; params: string[]; method: boolean }
interface Declared { items: Item[]; fns: Map<string, UserFn>; types: Map<string, string[]> }

const splitParams = (s: string): string[] => s.split(",").map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean);
const lastWord = (s: string): string => /([A-Za-z_]\w*)\s*(?:=.*)?$/s.exec(s.trim())?.[1] ?? "";

function declared(masked: string): Declared {
  const items = new Map<string, Item>();
  const fns = new Map<string, UserFn>();
  const types = new Map<string, string[]>();
  const put = (name: string, detail: string, insert = name) => {
    if (name && !items.has(name)) items.set(name, { label: name, kind: "user", detail, insert });
  };
  for (const m of masked.matchAll(/^[ \t]*(?:export[ \t]+)?(method[ \t]+)?([A-Za-z_]\w*)[ \t]*\(([^()]*)\)[ \t]*=>/gm)) {
    const params = splitParams(m[3]);
    fns.set(m[2], { name: m[2], params, method: !!m[1] });
    put(m[2], `function(${params.join(", ")})`, `${m[2]}(`);
    for (const p of params) put(lastWord(p), "parameter");
  }
  for (const m of masked.matchAll(/^[ \t]*(?:export[ \t]+)?type[ \t]+([A-Za-z_]\w*)[ \t]*\n((?:[ \t]+[^\n]*(?:\n|$))*)/gm)) {
    const fields = m[2].split("\n").filter((l) => l.trim()).map((l) => lastWord(l.split("=")[0]));
    types.set(m[1], fields);
    put(m[1], "type");
  }
  for (const m of masked.matchAll(/^[ \t]*(?:(?:var|varip)[ \t]+)?(?:(?:const|simple|series)[ \t]+)?(?:[A-Za-z_][\w.]*(?:<[^>\n]*>)?(?:\[\])?[ \t]+)?([A-Za-z_]\w*)[ \t]*(?::=|=(?!=))/gm)) put(m[1], "variable");
  for (const m of masked.matchAll(/^[ \t]*\[([^\]\n]*)\][ \t]*=(?!=)/gm)) for (const n of m[1].split(",")) put(n.trim(), "variable");
  for (const m of masked.matchAll(/\bfor[ \t]+(?:\[([^\]\n]*)\]|([A-Za-z_]\w*))/g)) for (const n of (m[1] ?? m[2]).split(",")) put(n.trim(), "variable");
  return { items: [...items.values()], fns, types };
}

const MODS = new Set(["var", "varip", "const", "simple", "series", "export", "method", "type", "for", "if", "while", "switch", "else"]);

export function completionAt(src: string, caret: number): Completion | null {
  const before = maskCode(src.slice(0, caret));
  const mem = /(?<![\w.#])([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\.(\w*)$/.exec(before);
  const dec = declared(maskCode(src));
  if (mem) {
    const ns = mem[1];
    const q = mem[2].toLowerCase();
    const seen = new Map<string, Item>();
    for (const it of STATIC_ITEMS) {
      if (!it.label.startsWith(`${ns}.`)) continue;
      const rest = it.label.slice(ns.length + 1);
      const seg = rest.split(".")[0];
      if (seen.has(seg) || !seg.toLowerCase().includes(q)) continue;
      seen.set(seg, rest.includes(".") ? { label: seg, kind: "namespace", detail: "namespace", insert: `${seg}.` } : { ...it, label: seg, insert: it.insert.slice(ns.length + 1) });
    }
    if (dec.types.has(ns)) seen.set("new", { label: "new", kind: "function", detail: `(${dec.types.get(ns)!.join(", ")}) → ${ns}`, insert: "new(" });
    const items = rank([...seen.values()], q, false);
    return items.length ? { from: caret - mem[2].length, to: caret, items } : null;
  }
  const w = /(?<![\w.#])([A-Za-z_]\w*)$/.exec(before);
  if (!w) return null;
  const q = w[1].toLowerCase();
  const pool = [...dec.items, ...STATIC_ITEMS].filter((it) => !(it.kind === "user" && it.label === w[1]));
  const items = rank(pool, q, true);
  if (items.length === 1 && items[0].label === w[1]) return null;
  return items.length ? { from: caret - w[1].length, to: caret, items } : null;
}

function rank(pool: Item[], q: string, top: boolean): Item[] {
  const seen = new Set<string>();
  const scored: [number, Item][] = [];
  for (const it of pool) {
    if (seen.has(it.label)) continue;
    const l = it.label.toLowerCase();
    const dotted = top && it.label.includes(".");
    const hit = q === "" || (!dotted && l.startsWith(q)) ? 0 : l.includes(q) && (q.length >= 2 || !top) ? 1 : -1;
    if (hit < 0) continue;
    seen.add(it.label);
    scored.push([hit, it]);
  }
  scored.sort((a, b) => a[0] - b[0] || +(b[1].kind === "user") - +(a[1].kind === "user") || a[1].label.length - b[1].label.length || (a[1].label < b[1].label ? -1 : 1));
  return scored.slice(0, MAX_ITEMS).map((s) => s[1]);
}

interface Frame { open: string; at: number; commas: number; arg: number }

function frames(masked: string): Frame[] {
  const st: Frame[] = [];
  for (let i = 0; i < masked.length; i++) {
    const c = masked[i];
    if (c === "(" || c === "[" || c === "{") st.push({ open: c, at: i, commas: 0, arg: i + 1 });
    else if (c === ")" || c === "]" || c === "}") st.pop();
    else if (c === "," && st.length) {
      const t = st[st.length - 1];
      t.commas++;
      t.arg = i + 1;
    }
  }
  return st;
}

function lookup(name: string, dec: Declared): { params: string[]; ret: string } | null {
  const user = dec.fns.get(name);
  if (user) return { params: user.params, ret: "" };
  const t = dec.types.get(name.slice(0, name.lastIndexOf(".")));
  if (t && name.endsWith(".new")) return { params: t, ret: name.slice(0, -4) };
  const sp = staticParams(name);
  if (sp && FN_NAMES.has(name)) return { params: sp, ret: RET[name] ?? "" };
  const dot = name.lastIndexOf(".");
  if (dot > 0 && !NS.has(name.slice(0, dot))) {
    const tail = name.slice(dot + 1);
    const um = dec.fns.get(tail);
    if (um?.method) return { params: um.params.slice(1), ret: "" };
    for (const ns of ["array", "str"]) {
      const p = staticParams(`${ns}.${tail}`);
      if (p && FN_NAMES.has(`${ns}.${tail}`)) return { params: p.slice(1), ret: RET[`${ns}.${tail}`] ?? "" };
    }
  }
  return null;
}

export function hintAt(src: string, caret: number): Hint | null {
  const before = maskCode(src.slice(0, caret));
  const st = frames(before);
  let f: Frame | undefined;
  for (let i = st.length - 1; i >= 0; i--) if (st[i].open === "(") { f = st[i]; break; }
  if (!f) return null;
  const callee = /([A-Za-z_][\w.]*)\s*(?:<[^<>()\n]*>)?\s*$/.exec(before.slice(0, f.at));
  if (!callee) return null;
  const name = callee[1];
  if (MODS.has(name) || KEYWORDS.has(name)) return null;
  const sig = lookup(name, declared(maskCode(src)));
  if (!sig) return null;
  const names = sig.params.map((p) => p.replace(/\?$/, "").split(/[\s=]/)[0]);
  const given = /^\s*([A-Za-z_]\w*)\s*=(?!=)/.exec(before.slice(f.arg));
  const at = given ? names.indexOf(given[1]) : f.commas;
  const active = at >= 0 && at < sig.params.length ? at : -1;
  if (sig.params.length <= WINDOW) return { name, params: sig.params, active, ret: sig.ret, before: false, after: false };
  const start = Math.max(0, Math.min(sig.params.length - WINDOW, (active < 0 ? 0 : active) - 2));
  return { name, params: sig.params.slice(start, start + WINDOW), active: active < 0 ? -1 : active - start, ret: sig.ret, before: start > 0, after: start + WINDOW < sig.params.length };
}
