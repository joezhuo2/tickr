import { summarize, type CurvePoint, type ExitReason, type Param, type Report, type Side, type Trade } from "./backtest";
import { atr, bollinger, ema, rsi, sma } from "./strategy";
import type { Candle } from "./types";

export class PineError extends Error {
  constructor(line: number, message: string) {
    super(`Line ${line}: ${message}`);
  }
}

const fail = (line: number, message: string): never => {
  throw new PineError(line, message);
};

type Value = number | boolean | string;
type Call = { k: "call"; name: string; args: Node[]; named: Record<string, Node>; line: number; bound?: Record<string, Node>; pure?: boolean };
type Node =
  | { k: "lit"; v: Value; int: boolean; line: number; pos: number; len: number }
  | { k: "id"; name: string; line: number }
  | Call
  | { k: "un"; op: string; a: Node; line: number }
  | { k: "bin"; op: string; a: Node; b: Node; line: number; trunc?: boolean }
  | { k: "tern"; c: Node; a: Node; b: Node; line: number }
  | { k: "idx"; a: Node; n: Node; line: number; mut?: boolean }
  | { k: "pick"; a: Node; i: number; of: number; line: number };
type Stmt =
  | { k: "decl"; name: string; init: Node; persist: boolean; type: string | null; line: number }
  | { k: "set"; name: string; value: Node; line: number }
  | { k: "if"; cond: Node; then: Stmt[]; else: Stmt[]; line: number }
  | { k: "expr"; e: Node; line: number };

type Tok = { t: "num" | "str" | "id" | "op" | "nl" | "in" | "de" | "end"; v: string; line: number; pos: number };

const TOKEN = /[ \t\r]+|\/\/.*|(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|#[0-9a-fA-F]{6,8}\b)|([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)|(:=|==|!=|<=|>=|=>|[-+*/%]=|[-+*/%<>=?:,()[\]])/y;
const KEYWORDS = new Set(["if", "else", "for", "while", "switch", "var", "varip", "import", "export", "type", "method", "enum", "and", "or", "not"]);
const TYPES = new Set(["int", "float", "bool", "string", "color", "series", "simple", "const"]);
const PREC = new Map(Object.entries({ or: 1, and: 2, "==": 3, "!=": 3, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 }));

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  const levels = [0];
  let depth = 0;
  let pos = 0;
  let line = 0;
  for (const text of src.split("\n")) {
    line++;
    const toks: Tok[] = [];
    let at = 0;
    while (at < text.length) {
      TOKEN.lastIndex = at;
      const m = TOKEN.exec(text);
      if (!m) return fail(line, `unexpected character '${text[at]}'`);
      at = TOKEN.lastIndex;
      const t = m[1] != null ? "num" : m[2] != null ? "str" : m[3] != null ? "id" : m[4] != null ? "op" : null;
      if (t) toks.push({ t, v: m[0], line, pos: pos + m.index });
    }
    pos += text.length + 1;
    if (!toks.length) continue;
    const indent = /^[ \t]*/.exec(text)![0].replace(/\t/g, "    ").length;
    if (depth === 0 && (indent % 4 === 0 || !out.length)) {
      if (out.length) out.push({ t: "nl", v: "", line: out[out.length - 1].line, pos });
      if (indent > levels[levels.length - 1]) {
        levels.push(indent);
        out.push({ t: "in", v: "", line, pos });
      }
      while (indent < levels[levels.length - 1]) {
        levels.pop();
        out.push({ t: "de", v: "", line, pos });
      }
      if (indent !== levels[levels.length - 1]) fail(line, "inconsistent indentation");
    }
    for (const tok of toks) {
      if (tok.t === "op" && (tok.v === "(" || tok.v === "[")) depth++;
      if (tok.t === "op" && (tok.v === ")" || tok.v === "]")) depth = Math.max(0, depth - 1);
      out.push(tok);
    }
  }
  line = out.length ? out[out.length - 1].line : 1;
  out.push({ t: "nl", v: "", line, pos });
  for (let k = 1; k < levels.length; k++) out.push({ t: "de", v: "", line, pos });
  out.push({ t: "end", v: "", line, pos });
  return out;
}

function parse(src: string): Stmt[] {
  const toks = lex(src);
  let p = 0;
  const is = (v: string, t: Tok["t"] = "op") => toks[p].t === t && toks[p].v === v;
  const eat = (v: string, t: Tok["t"] = "op") => is(v, t) && !!++p;
  const show = (tok: Tok) => (tok.t === "nl" ? "the end of the line" : tok.t === "end" || tok.t === "de" ? "the end of the block" : tok.t === "in" ? "indentation" : `'${tok.v}'`);
  const want = (v: string) => eat(v) || fail(toks[p].line, `expected '${v}' but found ${show(toks[p])}`);

  function expr(): Node {
    const c = binary(1);
    if (!eat("?")) return c;
    const a = expr();
    want(":");
    return { k: "tern", c, a, b: expr(), line: c.line };
  }

  function binary(min: number): Node {
    let a = unary();
    for (;;) {
      const tok = toks[p];
      const prec = tok.t === "op" || tok.t === "id" ? PREC.get(tok.v) : undefined;
      if (prec == null || prec < min) return a;
      p++;
      a = { k: "bin", op: tok.v, a, b: binary(prec + 1), line: tok.line };
    }
  }

  function unary(): Node {
    const tok = toks[p];
    if (eat("-") || eat("+") || eat("not", "id")) return { k: "un", op: tok.v, a: unary(), line: tok.line };
    let a = primary();
    while (eat("[")) {
      const n = expr();
      want("]");
      a = { k: "idx", a, n, line: a.line };
    }
    return a;
  }

  function primary(): Node {
    const tok = toks[p++];
    const lit = (v: Value, int = false): Node => ({ k: "lit", v, int, line: tok.line, pos: tok.pos, len: tok.v.length });
    if (tok.t === "num") return lit(Number(tok.v), /^\d+$/.test(tok.v));
    if (tok.t === "str") return lit(tok.v[0] === "#" ? tok.v : tok.v.slice(1, -1));
    if (tok.t === "op" && tok.v === "(") {
      const e = expr();
      want(")");
      return e;
    }
    if (tok.t === "op" && tok.v === "[") return fail(tok.line, "array and tuple literals are not supported");
    if (tok.t !== "id") return fail(tok.line, `unexpected ${show(tok)}`);
    if (tok.v === "true" || tok.v === "false") return lit(tok.v === "true");
    if (KEYWORDS.has(tok.v)) return fail(tok.line, `'${tok.v}' is not supported here`);
    if (!eat("(")) return { k: "id", name: tok.v, line: tok.line };
    const args: Node[] = [];
    const named: Record<string, Node> = {};
    while (!is(")")) {
      if (toks[p].t === "id" && toks[p + 1].t === "op" && toks[p + 1].v === "=") {
        const name = toks[p].v;
        p += 2;
        named[name] = expr();
      } else if (Object.keys(named).length) fail(toks[p].line, "a positional argument cannot follow a named one");
      else args.push(expr());
      if (!eat(",")) break;
    }
    want(")");
    return { k: "call", name: tok.v, args, named, line: tok.line };
  }

  function body(): Stmt[] {
    if (!(toks[p].t === "nl" && toks[p + 1].t === "in")) fail(toks[p].line, `expected an indented block but found ${show(toks[p])}`);
    p += 2;
    const out: Stmt[] = [];
    while (toks[p].t !== "de") out.push(...statement());
    p++;
    return out;
  }

  function conditional(): Stmt {
    const line = toks[p++].line;
    const cond = expr();
    const then = body();
    const other = eat("else", "id") ? (is("if", "id") ? [conditional()] : body()) : [];
    return { k: "if", cond, then, else: other, line };
  }

  function statement(): Stmt[] {
    const first = toks[p];
    const line = first.line;
    if (first.t === "in") fail(line, "unexpected indentation");
    if (is("if", "id")) return [conditional()];
    const out: Stmt[] = [];
    if (eat("[")) {
      const names: string[] = [];
      do {
        if (toks[p].t !== "id") fail(line, `expected a name but found ${show(toks[p])}`);
        names.push(toks[p++].v);
      } while (eat(","));
      want("]");
      want("=");
      const a = expr();
      names.forEach((name, i) => name !== "_" && out.push({ k: "decl", name, init: { k: "pick", a, i, of: names.length, line }, persist: false, type: null, line }));
    } else {
      if (is("varip", "id")) fail(line, "'varip' is not supported");
      const persist = eat("var", "id");
      let type: string | null = null;
      while (toks[p].t === "id" && TYPES.has(toks[p].v) && toks[p + 1].t === "id") type = toks[p++].v;
      const name = toks[p];
      const op = toks[p + 1].t === "op" ? toks[p + 1].v : "";
      if (name.t === "id" && (op === "=" || (!persist && !type && /^(:|[-+*/%])=$/.test(op)))) {
        if (KEYWORDS.has(name.v) || name.v.includes(".")) fail(line, `cannot assign to '${name.v}'`);
        p += 2;
        const value = expr();
        if (op === "=") out.push({ k: "decl", name: name.v, init: value, persist, type, line });
        else out.push({ k: "set", name: name.v, value: op === ":=" ? value : { k: "bin", op: op[0], a: { k: "id", name: name.v, line }, b: value, line }, line });
      } else {
        if (persist || type) fail(line, `expected a declaration but found ${show(name)}`);
        const e = expr();
        if (is("=>")) fail(line, "user-defined functions are not supported");
        out.push({ k: "expr", e, line });
      }
    }
    if (toks[p].t !== "nl") fail(toks[p].line, `unexpected ${show(toks[p])}`);
    p++;
    return out;
  }

  const out: Stmt[] = [];
  while (toks[p].t !== "end") {
    if (toks[p].t === "nl") p++;
    else out.push(...statement());
  }
  return out;
}

const SERIES = new Map<string, (c: Candle, i: number) => number>(
  Object.entries({
    open: (c: Candle) => c.o,
    high: (c: Candle) => c.h,
    low: (c: Candle) => c.l,
    close: (c: Candle) => c.c,
    volume: (c: Candle) => c.v,
    time: (c: Candle) => c.t * 1000,
    bar_index: (_: Candle, i: number) => i,
    hl2: (c: Candle) => (c.h + c.l) / 2,
    hlc3: (c: Candle) => (c.h + c.l + c.c) / 3,
    ohlc4: (c: Candle) => (c.o + c.h + c.l + c.c) / 4,
  }),
);
const COLORS = { aqua: "#00BCD4", black: "#363A45", blue: "#2962FF", fuchsia: "#E040FB", gray: "#787B86", green: "#4CAF50", lime: "#00E676", maroon: "#880E4F", navy: "#311B92", olive: "#808000", orange: "#FF9800", purple: "#9C27B0", red: "#F23645", silver: "#B2B5BE", teal: "#089981", white: "#FFFFFF", yellow: "#FDD835" };
const CONSTS = new Map<string, Value>([
  ["strategy.long", "long"],
  ["strategy.short", "short"],
  ...Object.entries(COLORS).map(([k, v]): [string, Value] => [`color.${k}`, v]),
  ...["line", "stepline", "histogram", "columns", "area", "circles", "cross"].map((x): [string, Value] => [`plot.style_${x}`, x]),
  ...["solid", "dotted", "dashed"].map((x): [string, Value] => [`hline.style_${x}`, x]),
]);
const OUTPUT = new Map(
  Object.entries({
    plot: "series ?title ?color ?linewidth ?style ?trackprice ?histbase ?offset ?join ?editable ?show_last ?display ?format ?precision ?force_overlay ?linestyle",
    hline: "price ?title ?color ?linestyle ?linewidth ?editable ?display",
  }).map(([k, v]) => [k, v.split(" ")]),
);
const CHECKED = ["series", "price", "title", "color", "style"];
const hex = (x: number) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0");

export type PineKind = "strategy" | "indicator";
export interface PinePlot { title: string; color: string | null; bars: boolean; values: (number | null)[] }
export interface PineIndicator { title: string; overlay: boolean; plots: PinePlot[]; lines: { price: number; color: string | null }[] }
const STATE = ["strategy.position_size", "strategy.position_avg_price"];
const IGNORED = /^(plot\w*|bgcolor|barcolor|fill|hline|alert|alertcondition|(label|line|box|table|linefill|polyline|log)\.\w+)$/;
const INPUTS = new Set(["input", "input.int", "input.float", "input.bool", "input.source"]);

const round = (x: number, d = 0) => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d)) / 10 ** d;
type Fn = { f: (...a: number[]) => number; min: number; max: number; int?: "always" | "keep" };
const MATH = new Map(
  Object.entries<Fn>({
    "math.abs": { f: Math.abs, min: 1, max: 1, int: "keep" },
    "math.max": { f: Math.max, min: 2, max: 99, int: "keep" },
    "math.min": { f: Math.min, min: 2, max: 99, int: "keep" },
    "math.avg": { f: (...a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, min: 2, max: 99 },
    "math.round": { f: round, min: 1, max: 2 },
    "math.floor": { f: Math.floor, min: 1, max: 1, int: "always" },
    "math.ceil": { f: Math.ceil, min: 1, max: 1, int: "always" },
    "math.sign": { f: Math.sign, min: 1, max: 1, int: "always" },
    "math.sqrt": { f: Math.sqrt, min: 1, max: 1 },
    "math.pow": { f: Math.pow, min: 2, max: 2 },
    "math.log": { f: Math.log, min: 1, max: 1 },
    "math.exp": { f: Math.exp, min: 1, max: 1 },
    nz: { f: (x: number, y = 0) => (Number.isNaN(x) ? y : x), min: 1, max: 2, int: "keep" },
    int: { f: Math.trunc, min: 1, max: 1, int: "always" },
    float: { f: (x: number) => x, min: 1, max: 1 },
  }),
);

function lead(src: number[], f: (v: number[]) => number[]): number[] {
  const k = src.findIndex((x) => !Number.isNaN(x));
  if (k < 0) return src;
  const rest = src.slice(k);
  if (rest.some((x) => Number.isNaN(x))) throw new Error("the source has na values after its first value, which is not supported");
  return [...src.slice(0, k), ...f(rest)];
}

const roll = (x: number[], n: number, f: (...v: number[]) => number) => x.map((_, i) => (i < n - 1 ? NaN : f(...x.slice(i - n + 1, i + 1))));
const mean = (v: number[]) => v.reduce((s, y) => s + y, 0) / v.length;

function rma(x: number[], n: number): number[] {
  const out = sma(x, n);
  for (let i = n; i < x.length; i++) out[i] = (out[i - 1] * (n - 1) + x[i]) / n;
  return out;
}

type Ta = { p: string[]; s: number; n?: number; run: (s: number[][], k: number[], c: readonly Candle[]) => Value[][] };
const TA = new Map(
  Object.entries<Ta>({
    "ta.sma": { p: ["source", "length"], s: 1, run: ([x], [n]) => [lead(x, (v) => sma(v, n))] },
    "ta.ema": { p: ["source", "length"], s: 1, run: ([x], [n]) => [lead(x, (v) => ema(v, n))] },
    "ta.rsi": { p: ["source", "length"], s: 1, run: ([x], [n]) => [lead(x, (v) => rsi(v, n))] },
    "ta.rma": { p: ["source", "length"], s: 1, run: ([x], [n]) => [lead(x, (v) => rma(v, n))] },
    "ta.wma": { p: ["source", "length"], s: 1, run: ([x], [n]) => [roll(x, n, (...v) => v.reduce((s, y, k) => s + y * (k + 1), 0) / ((n * (n + 1)) / 2))] },
    "ta.stdev": { p: ["source", "length"], s: 1, run: ([x], [n]) => [roll(x, n, (...v) => Math.sqrt(mean(v.map((y) => (y - mean(v)) ** 2))))] },
    "ta.change": { p: ["source", "length"], s: 1, run: ([x], [n]) => [x.map((v, i) => v - x[i - n])] },
    "ta.mom": { p: ["source", "length"], s: 1, run: ([x], [n]) => [x.map((v, i) => v - x[i - n])] },
    "ta.roc": { p: ["source", "length"], s: 1, run: ([x], [n]) => [x.map((v, i) => (100 * (v - x[i - n])) / x[i - n])] },
    "ta.stoch": {
      p: ["source", "high", "low", "length"],
      s: 3,
      run: ([x, h, l], [n]) => {
        const hi = roll(h, n, Math.max);
        const lo = roll(l, n, Math.min);
        return [x.map((v, i) => (100 * (v - lo[i])) / (hi[i] - lo[i]))];
      },
    },
    "ta.atr": { p: ["length"], s: 0, run: (_, [n], c) => [atr(c, n)] },
    "ta.highest": { p: ["source", "length"], s: 1, run: ([x], [n]) => [roll(x, n, Math.max)] },
    "ta.lowest": { p: ["source", "length"], s: 1, run: ([x], [n]) => [roll(x, n, Math.min)] },
    "ta.crossover": { p: ["source1", "source2"], s: 2, run: ([a, b]) => [a.map((x, i) => x > b[i] && a[i - 1] <= b[i - 1])] },
    "ta.crossunder": { p: ["source1", "source2"], s: 2, run: ([a, b]) => [a.map((x, i) => x < b[i] && a[i - 1] >= b[i - 1])] },
    "ta.macd": {
      p: ["source", "fastlen", "slowlen", "siglen"],
      s: 1,
      n: 3,
      run: ([x], [fast, slow, signal]) => {
        const s = lead(x, (v) => ema(v, slow));
        const line = lead(x, (v) => ema(v, fast)).map((v, i) => v - s[i]);
        const sig = lead(line, (v) => ema(v, signal));
        return [line, sig, line.map((v, i) => v - sig[i])];
      },
    },
    "ta.bb": { p: ["series", "length", "mult"], s: 1, n: 3, run: ([x], [n, k]) => (["mid", "upper", "lower"] as const).map((band) => lead(x, (v) => bollinger(v, n, k)[band])) },
  }),
);

const STRATEGY = new Map(
  Object.entries({
    "strategy.entry": "id direction ?qty !limit !stop !oca_name !oca_type ?comment ?alert_message ?disable_alert",
    "strategy.close": "id ?comment !qty !qty_percent ?alert_message !immediately ?disable_alert",
    "strategy.close_all": "?comment ?alert_message !immediately ?disable_alert",
    "strategy.exit": "id ?from_entry !qty !qty_percent !profit ?limit !loss ?stop !trail_price !trail_points !trail_offset !oca_name ?comment ?comment_profit ?comment_loss ?comment_trailing ?alert_message ?alert_profit ?alert_loss ?alert_trailing ?disable_alert",
  }).map(([k, v]) => [k, v.split(" ")]),
);
const DECLARATION = "?title ?shorttitle ?overlay ?format ?precision ?scale ?calc_on_every_tick ?max_bars_back ?default_qty_type ?default_qty_value ?initial_capital ?currency ?max_lines_count ?max_labels_count ?max_boxes_count ?timeframe ?timeframe_gaps ?explicit_plot_zorder ?max_polylines_count ?dynamic_requests ?behind_chart".split(" ");

function bind(e: Call, params: string[]): Record<string, Node> {
  const names = params.map((x) => x.replace(/^[?!]/, ""));
  const out: Record<string, Node> = {};
  if (e.args.length > names.length) fail(e.line, `${e.name} takes at most ${names.length} arguments`);
  e.args.forEach((a, k) => (out[names[k]] = a));
  for (const [k, v] of Object.entries(e.named)) {
    if (!names.includes(k)) fail(e.line, `argument '${k}' of ${e.name} is not supported`);
    if (Object.hasOwn(out, k)) fail(e.line, `argument '${k}' of ${e.name} is given twice`);
    out[k] = v;
  }
  params.forEach((x, k) => {
    if (x[0] === "!" && out[names[k]]) fail(e.line, `argument '${names[k]}' of ${e.name} is not supported`);
    if (x[0] !== "?" && x[0] !== "!" && !out[names[k]]) fail(e.line, `${e.name} needs the '${names[k]}' argument`);
  });
  return out;
}

type Input = Param & { pos: number; len: number };
type Info = { lv: number; int: boolean };

function compile(src: string, kind: PineKind = "strategy"): { stmts: Stmt[]; pure: Map<string, Node>; inputs: Input[]; decl: Record<string, Node> } {
  const version = /^\s*\/\/\s*@version\s*=\s*(\d+)/m.exec(src)?.[1];
  if (version !== "5" && version !== "6") fail(1, version ? `Pine version ${version} is not supported; use //@version=5 or //@version=6` : "add a //@version=5 or //@version=6 line");
  const stmts = parse(src);
  const vars = new Map<string, Info>(STATE.map((name) => [name, { lv: 0, int: false }]));
  const pure = new Map<string, Node>();
  const inputs: Input[] = [];
  const mutable = new Set<string>();
  let decl: Record<string, Node> | null = null;

  const collect = (list: Stmt[]): void =>
    list.forEach((s) => {
      if (s.k === "set") mutable.add(s.name);
      if (s.k === "if") collect(s.then), collect(s.else);
    });

  function info(e: Node, tuple = false): Info {
    switch (e.k) {
      case "lit":
        return { lv: 2, int: e.int };
      case "id":
        if (e.name === "na") return { lv: 2, int: true };
        if (SERIES.has(e.name)) return { lv: 1, int: e.name === "bar_index" || e.name === "time" };
        if (CONSTS.has(e.name)) return { lv: 2, int: false };
        return vars.get(e.name) ?? fail(e.line, `'${e.name}' is not defined or not supported`);
      case "un": {
        const a = info(e.a);
        return { lv: a.lv, int: a.int && e.op !== "not" };
      }
      case "bin": {
        const a = info(e.a);
        const b = info(e.b);
        const int = a.int && b.int && "+-*/%".includes(e.op);
        e.trunc = int && e.op === "/";
        return { lv: Math.min(a.lv, b.lv), int };
      }
      case "tern": {
        const c = info(e.c);
        const a = info(e.a);
        const b = info(e.b);
        return { lv: Math.min(c.lv, a.lv, b.lv), int: a.int && b.int };
      }
      case "idx": {
        const a = info(e.a);
        const n = info(e.n);
        e.mut = a.lv === 0;
        if (e.mut && e.a.k !== "id") fail(e.line, "the history operator [] on an expression that depends on a reassigned variable or the position is not supported; assign it to a variable first");
        return { lv: Math.min(a.lv, n.lv, 1), int: a.int };
      }
      case "pick": {
        const n = e.a.k === "call" ? TA.get(e.a.name)?.n : undefined;
        if (e.a.k !== "call" || n == null) return fail(e.line, "only ta.macd and ta.bb can be assigned to a tuple");
        if (n !== e.of) fail(e.line, `${e.a.name} returns ${n} values, not ${e.of}`);
        return info(e.a, true);
      }
      case "call":
        return call(e, tuple);
    }
  }

  function call(e: Call, tuple: boolean): Info {
    const name = e.name;
    const output = kind === "indicator" ? OUTPUT.get(name) : undefined;
    if (output) {
      const bound = (e.bound = bind(e, output));
      CHECKED.forEach((k) => bound[k] && info(bound[k]));
      return { lv: 0, int: false };
    }
    if (name === "color.new" || name === "color.rgb") {
      const [min, max] = name === "color.new" ? [2, 2] : [3, 4];
      if (Object.keys(e.named).length || e.args.length < min || e.args.length > max) fail(e.line, `${name} takes ${min === max ? min : `${min} to ${max}`} arguments, without names`);
      return { lv: Math.min(...e.args.map((x) => info(x).lv)), int: false };
    }
    if (IGNORED.test(name)) return { lv: 2, int: true };
    const m = name === "na" ? { min: 1, max: 1, int: undefined } : MATH.get(name);
    if (m) {
      if (Object.keys(e.named).length) fail(e.line, `named arguments of ${name} are not supported`);
      if (e.args.length < m.min || e.args.length > m.max) fail(e.line, `${name} takes ${m.min === m.max ? m.min : m.max > 2 ? `${m.min} or more` : `${m.min} to ${m.max}`} argument${m.max > 1 ? "s" : ""}`);
      const a = e.args.map((x) => info(x));
      const int = m.int === "always" || (name === "math.round" && a.length === 1) || (m.int === "keep" && a.every((x) => x.int));
      return { lv: Math.min(...a.map((x) => x.lv)), int };
    }
    if (INPUTS.has(name)) {
      const defval = e.args[0] ?? e.named.defval ?? fail(e.line, `${name} needs a default value`);
      e.bound = { defval };
      const d = info(defval);
      return { lv: d.lv, int: name === "input.int" || (name === "input" && d.int) };
    }
    const spec = TA.get(name);
    if (spec) {
      if ((name === "ta.highest" || name === "ta.lowest") && e.args.length === 1 && !Object.keys(e.named).length) e.args.unshift({ k: "id", name: name === "ta.highest" ? "high" : "low", line: e.line });
      if (name === "ta.change" && e.args.length === 1 && !Object.keys(e.named).length) e.args.push({ k: "lit", v: 1, int: true, line: e.line, pos: 0, len: 0 });
      const bound = (e.bound = bind(e, spec.p));
      if (spec.n && !tuple) fail(e.line, `${name} returns ${spec.n} values; write [a, b, c] = ${name}(...)`);
      const lv = spec.p.map((x, k) => {
        const a = info(bound[x]);
        if (k >= spec.s && a.lv < 2) fail(e.line, `the ${x} of ${name} must be a constant (a number or an input)`);
        return a.lv;
      });
      e.pure = lv.every((x) => x >= 1);
      return { lv: e.pure ? 1 : 0, int: false };
    }
    const params = kind === "strategy" ? STRATEGY.get(name) : undefined;
    if (params) {
      e.bound = bind(e, params);
      Object.values(e.bound).forEach((a) => info(a));
      if (name === "strategy.exit" && !e.bound.stop && !e.bound.limit) fail(e.line, "strategy.exit needs a stop or a limit price");
      return { lv: 0, int: false };
    }
    if (kind === "indicator" && /^strategy(\.|$)/.test(name)) fail(e.line, "strategy scripts run in the Backtest panel; declare this one with indicator()");
    return fail(e.line, ["indicator", "study", "library"].includes(name) ? `${name}() scripts cannot be backtested; declare the script with strategy()` : `${name}() is not supported`);
  }

  function scan(list: Stmt[], top: boolean): void {
    for (const s of list) {
      if (s.k === "decl") {
        if (SERIES.has(s.name) || s.name === "na") fail(s.line, `cannot redefine the built-in '${s.name}'`);
        if (vars.has(s.name)) fail(s.line, `'${s.name}' is already declared; declaring a name twice is not supported`);
        const d = info(s.init);
        const isPure = top && !s.persist && !mutable.has(s.name) && d.lv >= 1;
        vars.set(s.name, { lv: isPure ? d.lv : 0, int: s.type === "int" || s.type === "float" ? s.type === "int" : d.int });
        if (isPure) pure.set(s.name, s.init);
        if (top && s.init.k === "call" && ["input", "input.int", "input.float"].includes(s.init.name)) {
          const d = s.init.bound!.defval;
          const title = s.init.args[1] ?? s.init.named.title;
          if (d.k === "lit" && typeof d.v === "number") inputs.push({ id: `input:${s.name}`, label: title?.k === "lit" && typeof title.v === "string" && title.v ? title.v : s.name, value: d.v, pos: d.pos, len: d.len });
        }
      } else if (s.k === "set") {
        if (!vars.has(s.name) || STATE.includes(s.name)) fail(s.line, `'${s.name}' is not declared; declare it with = before using :=`);
        info(s.value);
      } else if (s.k === "if") {
        info(s.cond);
        scan(s.then, false);
        scan(s.else, false);
      } else if (s.e.k === "call" && s.e.name === kind) {
        if (!top || decl) fail(s.line, `${kind}() must be declared once, at the top level`);
        decl = bind(s.e, DECLARATION);
      } else info(s.e);
    }
  }

  collect(stmts);
  scan(stmts, true);
  if (!decl) return fail(1, `the script needs ${kind === "indicator" ? "an indicator" : "a strategy"}(...) declaration`);
  return { stmts: stmts.filter((s) => !(s.k === "expr" && s.e.k === "call" && s.e.name === kind)), pure, inputs, decl };
}

export function checkPine(src: string, kind: PineKind = "strategy"): string | null {
  try {
    compile(src, kind);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export function pineParameters(src: string): Param[] {
  try {
    return compile(src).inputs.map(({ id, label, value }) => ({ id, label, value }));
  } catch {
    return [];
  }
}

export function withInput(src: string, id: string, value: number): string {
  const input = compile(src).inputs.find((x) => x.id === id);
  return input ? src.slice(0, input.pos) + String(value) + src.slice(input.pos + input.len) : src;
}

export function runPine(candles: readonly Candle[], src: string): Report {
  return execute(candles, src).report;
}

export function pineValues(candles: readonly Candle[], src: string, name: string): (number | boolean | string)[] {
  return execute(candles, src, name).watched;
}

export function runIndicator(candles: readonly Candle[], src: string): PineIndicator {
  return execute(candles, src, "", "indicator").indicator;
}

function execute(candles: readonly Candle[], src: string, watch = "", kind: PineKind = "strategy"): { report: Report; watched: Value[]; indicator: PineIndicator } {
  const { stmts, pure, decl } = compile(src, kind);
  const plots = new Map<Node, PinePlot>();
  const hlines = new Map<Node, PineIndicator["lines"][number]>();
  let i = 0;
  const cur = new Map<string, Value>();
  const hist = new Map<string, Value[]>();
  const cache = new Map<Node | string, Value[][]>();
  const recorded = new Map<Node, { bar: number; args: number[][]; out: Value[] }>();
  const trades: Trade[] = [];
  const sides: Side[] = [];
  const curve: CurvePoint[] = [];
  const brackets = new Map<string, { from: string; stop: number; limit: number }>();
  let orders: { id: string | null; dir: Side | null }[] = [];
  let pos = null as { t: number; price: number; dir: Side; id: string } | null;
  let equity = 1;
  let peak = 1;

  const truthy = (v: Value) => v === true || (typeof v === "number" && v !== 0 && !Number.isNaN(v));
  const num = (v: Value, e: Node): number => (typeof v === "number" ? v : fail(e.line, `expected a number but found a ${typeof v === "string" ? "string" : "true/false value"}`));
  const text = (v: Value, e: Node): string => (typeof v === "string" ? v : fail(e.line, "expected a string"));
  const all = (e: Node): Value[] => {
    const save = i;
    const out = candles.map((_, k) => ((i = k), ev(e)));
    i = save;
    return out;
  };

  function ev(e: Node): Value {
    switch (e.k) {
      case "lit":
        return e.v;
      case "id": {
        if (e.name === "na") return NaN;
        const field = SERIES.get(e.name);
        if (field) return field(candles[i], i);
        const init = pure.get(e.name);
        if (!init) return CONSTS.get(e.name) ?? cur.get(e.name) ?? NaN;
        let s = cache.get(e.name);
        if (!s) cache.set(e.name, (s = [all(init)]));
        return s[0][i];
      }
      case "un": {
        const a = ev(e.a);
        return e.op === "not" ? !truthy(a) : e.op === "-" ? -num(a, e) : num(a, e);
      }
      case "bin": {
        const a = ev(e.a);
        const b = ev(e.b);
        if (e.op === "and") return truthy(a) && truthy(b);
        if (e.op === "or") return truthy(a) || truthy(b);
        if (e.op === "==") return a === b;
        if (e.op === "!=") return a !== b && !Number.isNaN(a) && !Number.isNaN(b);
        if (e.op === "+" && typeof a === "string" && typeof b === "string") return a + b;
        const x = num(a, e);
        const y = num(b, e);
        switch (e.op) {
          case "<":
            return x < y;
          case "<=":
            return x <= y;
          case ">":
            return x > y;
          case ">=":
            return x >= y;
          case "+":
            return x + y;
          case "-":
            return x - y;
          case "*":
            return x * y;
          case "/":
            return e.trunc ? Math.trunc(x / y) : x / y;
          default:
            return x % y;
        }
      }
      case "tern":
        return truthy(ev(e.c)) ? ev(e.a) : ev(e.b);
      case "idx": {
        const n = num(ev(e.n), e);
        if (n < 0) fail(e.line, "a history offset cannot be negative");
        const k = i - n;
        if (e.mut && e.a.k === "id") return n === 0 ? ev(e.a) : (hist.get(e.a.name)?.[k] ?? NaN);
        if (!Number.isInteger(k) || k < 0) return NaN;
        const save = i;
        i = k;
        const v = ev(e.a);
        i = save;
        return v;
      }
      case "pick":
        return e.a.k === "call" ? invoke(e.a, e.i) : NaN;
      case "call":
        return invoke(e, 0);
    }
  }

  function invoke(e: Call, out: number): Value {
    if (e.bound && OUTPUT.has(e.name)) {
      const a = e.bound;
      const color = a.color ? ev(a.color) : NaN;
      if (e.name === "hline") {
        if (!hlines.has(e)) hlines.set(e, { price: num(ev(a.price), e), color: typeof color === "string" ? color : null });
        return NaN;
      }
      let p = plots.get(e);
      if (!p) {
        const style = a.style ? ev(a.style) : "line";
        plots.set(e, (p = { title: a.title ? text(ev(a.title), e) : "", color: null, bars: style === "histogram" || style === "columns", values: Array(candles.length).fill(null) }));
      }
      const v = ev(a.series);
      if (typeof v === "number" && Number.isFinite(v)) p.values[i] = v;
      // shortcut: one color per plot (the latest bar's), upgrade when per-bar coloring is wanted
      if (typeof color === "string") p.color = color;
      return NaN;
    }
    if (e.name === "color.new") return text(ev(e.args[0]), e).slice(0, 7) + hex((100 - num(ev(e.args[1]), e)) * 2.55);
    if (e.name === "color.rgb") {
      const [r, g, b, t = 0] = e.args.map((a) => num(ev(a), e));
      return `#${hex(r)}${hex(g)}${hex(b)}${hex((100 - t) * 2.55)}`;
    }
    if (IGNORED.test(e.name)) return NaN;
    if (e.name === "na") return Number.isNaN(ev(e.args[0]));
    const m = MATH.get(e.name);
    if (m) return m.f(...e.args.map((a) => num(ev(a), e)));
    if (INPUTS.has(e.name)) return ev(e.bound!.defval);
    const spec = TA.get(e.name);
    if (!spec) return order(e);
    const args = spec.p.map((x) => e.bound![x]);
    const consts = args.slice(spec.s).map((a, k) => {
      const v = num(ev(a), e);
      const name = spec.p[spec.s + k];
      return name.includes("len") && !(Number.isInteger(v) && v >= 1) ? fail(e.line, `the ${name} of ${e.name} must be a whole number of at least 1`) : v;
    });
    const run = (series: number[][], bars: readonly Candle[]) => {
      try {
        return spec.run(series, consts, bars);
      } catch (err) {
        return fail(e.line, `${e.name}: ${err instanceof Error ? err.message : err}`);
      }
    };
    if (e.pure) {
      let s = cache.get(e);
      if (!s) cache.set(e, (s = run(args.slice(0, spec.s).map((a) => all(a).map((v) => num(v, e))), candles)));
      return s[out][i];
    }
    let r = recorded.get(e);
    if (!r) recorded.set(e, (r = { bar: -1, args: args.slice(0, spec.s).map(() => []), out: [] }));
    if (r.bar !== i) {
      r.bar = i;
      r.args.forEach((h, k) => h.push(num(ev(args[k]), e)));
      r.out = run(r.args, candles.slice(0, i + 1)).map((s) => s[s.length - 1]);
    }
    return r.out[out];
  }

  function order(e: Call): Value {
    const a = e.bound!;
    if (e.name === "strategy.entry") {
      const dir = ev(a.direction);
      if (dir !== "long" && dir !== "short") return fail(e.line, "the direction of strategy.entry must be strategy.long or strategy.short");
      const id = text(ev(a.id), e);
      orders = [...orders.filter((o) => !(o.dir && o.id === id)), { id, dir }];
    } else if (e.name === "strategy.close") {
      const id = text(ev(a.id), e);
      if (pos?.id === id) orders.push({ id, dir: null });
    } else if (e.name === "strategy.close_all") {
      if (pos) orders.push({ id: null, dir: null });
    } else {
      const from = a.from_entry ? text(ev(a.from_entry), e) : "";
      const live = (pos && (!from || pos.id === from)) || orders.some((o) => o.dir && (!from || o.id === from));
      if (live) brackets.set(text(ev(a.id), e), { from, stop: a.stop ? num(ev(a.stop), e) : NaN, limit: a.limit ? num(ev(a.limit), e) : NaN });
    }
    return NaN;
  }

  function exec(list: Stmt[]): void {
    for (const s of list) {
      if (s.k === "decl") {
        if (!pure.has(s.name) && !(s.persist && cur.has(s.name))) cur.set(s.name, ev(s.init));
      } else if (s.k === "set") cur.set(s.name, ev(s.value));
      else if (s.k === "if") exec(truthy(ev(s.cond)) ? s.then : s.else);
      else ev(s.e);
    }
  }

  function close(t: number, price: number, reason: ExitReason) {
    const held = pos!;
    const r = held.dir === "short" ? 1 - price / held.price : price / held.price - 1;
    trades.push({ entry_time: held.t, entry_price: held.price, exit_time: t, exit_price: price, return_pct: r * 100, reason });
    sides.push(held.dir);
    equity *= 1 + r;
    for (const [id, b] of brackets) if (!b.from || b.from === held.id) brackets.delete(id);
    pos = null;
  }

  for (let bar = 0; bar < candles.length; bar++) {
    const c = candles[bar];
    i = bar;
    for (const o of orders) {
      if (!o.dir) {
        if (pos && (o.id == null || pos.id === o.id)) close(c.t, c.o, "signal");
      } else if (pos?.dir !== o.dir) {
        if (pos) close(c.t, c.o, "signal");
        pos = { t: c.t, price: c.o, dir: o.dir, id: o.id! };
      }
    }
    orders = [];
    for (const b of [...brackets.values()]) {
      if (!pos || (b.from && b.from !== pos.id)) continue;
      const short = pos.dir === "short";
      if (short ? c.h >= b.stop : c.l <= b.stop) close(c.t, short ? Math.max(c.o, b.stop) : Math.min(c.o, b.stop), "stop");
      else if (short ? c.l <= b.limit : c.h >= b.limit) close(c.t, short ? Math.min(c.o, b.limit) : Math.max(c.o, b.limit), "target");
    }
    cur.set(STATE[0], pos ? (pos.dir === "short" ? -1 : 1) : 0);
    cur.set(STATE[1], pos ? pos.price : NaN);
    exec(stmts);
    for (const [name, v] of cur) {
      let h = hist.get(name);
      if (!h) hist.set(name, (h = []));
      h[bar] = v;
    }
    const marked = pos ? equity * (pos.dir === "short" ? 2 - c.c / pos.price : c.c / pos.price) : equity;
    peak = Math.max(peak, marked);
    curve.push({ t: c.t, equity: marked, drawdown: 1 - marked / peak });
  }

  const last = candles[candles.length - 1];
  if (pos) close(last.t, last.c, "end");
  const mixed = new Set(sides).size > 1;
  if (mixed) trades.forEach((t, k) => (t.side = sides[k]));
  const init = pure.get(watch);
  const watched = init ? all(init) : Array.from(candles, (_, k) => hist.get(watch)?.[k] ?? NaN);
  const title = decl.title ? ev(decl.title) : "";
  const indicator = { title: typeof title === "string" && title ? title : "Pine", overlay: !!decl.overlay && ev(decl.overlay) === true, plots: [...plots.values()], lines: [...hlines.values()] };
  return { report: summarize(!mixed && sides[0] === "short" ? "short" : "long", trades, curve, candles, equity), watched, indicator };
}
