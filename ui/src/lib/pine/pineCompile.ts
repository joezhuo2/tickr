import { fail, PineError, type FDef } from "./pineBase";
import { bindArgs, NONE, strip, type C, type Ctx, type Ev, type Fn, type Prog, type Top } from "./pineContext";
import { expr } from "./pineExpr";
import { parse, prefixed, type Call, type Stmt } from "./pineParse";
import { DECLS, stmt } from "./pineStatements";
import type { PineKind } from "./pineTypes";

const DECL_PARAMS: Record<string, string> = {
  strategy:
    "?title ?shorttitle ?overlay ?format ?precision ?scale ?pyramiding ?calc_on_order_fills ?calc_on_every_tick ?max_bars_back ?backtest_fill_limits_assumption ?default_qty_type ?default_qty_value ?initial_capital ?currency ?slippage ?commission_type ?commission_value ?process_orders_on_close ?close_entries_rule ?margin_long ?margin_short ?explicit_plot_zorder ?max_lines_count ?max_labels_count ?max_boxes_count ?calc_bars_count ?risk_free_rate ?use_bar_magnifier ?fill_orders_on_standard_ohlc ?max_polylines_count ?dynamic_requests ?behind_chart",
  indicator: "?title ?shorttitle ?overlay ?format ?precision ?scale ?max_bars_back ?timeframe ?timeframe_gaps ?explicit_plot_zorder ?max_lines_count ?max_labels_count ?max_boxes_count ?calc_bars_count ?max_polylines_count ?dynamic_requests ?behind_chart",
  library: "title ?overlay ?dynamic_requests",
};

export const isDecl = (s: Stmt): s is Extract<Stmt, { k: "expr" }> & { e: Call } => s.k === "expr" && s.e.k === "call" && DECLS.has(s.e.name);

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
  const foreign = new Map<Stmt, { line: number; name: string }>();
  const stmts = expand(parse(src), libs, [], foreign);
  const size = src.split("\n").length + 1;
  let declStmt: Stmt | null = null;
  for (const s of stmts)
    if (s.k === "expr" && s.e.k === "call" && DECLS.has(s.e.name)) {
      if (declStmt) fail(s.line, `${s.e.name}() must be declared once, at the top level`);
      declStmt = s;
    }
  const decl = declStmt && declStmt.k === "expr" && declStmt.e.k === "call" ? declStmt.e : null;
  if (decl && mode === "strategy" && decl.name !== "strategy") fail(decl.line, `${decl.name}() scripts cannot be backtested; declare the script with strategy()`);
  const g: FDef = { slots: 0, sites: 0, persist: [], hist: [] };
  const cx: Ctx = {
    v6: version === "6",
    isStrategy: decl?.name === "strategy",
    timed: profile,
    g,
    cur: g,
    scopes: [new Map()],
    inFn: null,
    track: null,
    loops: 0,
    fns: new Map(),
    preFns: new Map(),
    types: new Map(),
    enums: new Map(),
    pre: new Map(),
    globals: new Map(),
    inputs: [],
    inputSlots: [],
    secs: [],
    marks: [],
    plots: 0,
    lines: 0,
    fills: 0,
    alerts: 0,
    bg: false,
    bars: false,
  };
  for (const s of stmts) {
    if (s.k !== "fn") continue;
    const list = cx.fns.get(s.name) ?? [];
    const m = !!s.method;
    if (m && !s.params.length) fail(s.line, `the method '${s.name}' needs a first parameter`);
    if (list.some((f) => f.params.length === s.params.length && !(m && f.m && f.params[0].type !== s.params[0].type))) fail(s.line, `'${s.name}' is already declared with ${s.params.length} parameters`);
    const fn: Fn = { params: s.params, d: { slots: 0, sites: 0, persist: [], hist: [] }, body: () => NaN, n: 1, int: false, m, reads: new Set(), secs: new Set(), defs: [], done: false };
    list.push(fn);
    cx.fns.set(s.name, list);
    cx.preFns.set(s, fn);
  }

  const tops: Top[] = [];
  for (const s of stmts) {
    if (s === declStmt) continue;
    cx.track = { reads: new Set(), writes: new Set(), secs: new Set() };
    const from = foreign.get(s);
    cx.timed = profile && !from;
    let c: C = NONE;
    try {
      c = stmt(cx, s);
    } catch (err) {
      if (!from || !(err instanceof PineError)) throw err;
      fail(from.line, `in the library '${from.name}': ${err.message}`);
    }
    if (s.k !== "fn" && s.k !== "type" && s.k !== "enum") tops.push({ ev: c.ev, ...cx.track! });
  }
  cx.track = null;
  cx.timed = false;
  if (!decl) return fail(1, `the script needs ${mode === "strategy" ? "a strategy" : mode === "library" ? "a library" : "an indicator"}(...) declaration`);
  const declNodes = bindArgs(decl, DECL_PARAMS[decl.name === "study" ? "indicator" : decl.name].split(" "));
  const declNames = DECL_PARAMS[decl.name === "study" ? "indicator" : decl.name].split(" ").map(strip);
  const declEv: Record<string, Ev> = {};
  declNodes.forEach((nd, i) => {
    if (!nd) return;
    if (declNames[i] === "timeframe" && !(nd.k === "lit" && nd.v === "")) fail(decl.line, "the timeframe argument of indicator() is not supported");
    declEv[declNames[i]] = expr(cx, nd).ev;
  });
  const { globals, v6, inputs, inputSlots, secs, plots, lines, marks, fills, bg, bars, alerts } = cx;
  return { globals, v6, kind: cx.isStrategy ? "strategy" : decl.name === "library" ? "library" : "indicator", decl: declEv, tops, g, inputs, inputSlots, secs, plots, lines, marks, fills, bg, bars, alerts, size, profile };
}

const programs = new Map<string, Prog>();
export function program(src: string, mode: PineKind, libs?: Record<string, string>, profile = false): Prog {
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
