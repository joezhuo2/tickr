import { autoContract } from "../futures";
import type { Candle } from "../types";
import { Draw, frame, PineError, Ref, Table, type Out, type Run, type SecRt, type Value } from "./pineBase";
import { Broker, type BrokerOpts } from "./pineBroker";
import { commit, type Prog } from "./pineContext";
import { DEFAULT_DRAWS, MAX_DRAWS } from "./pineDraw";
import { isColor } from "./pineLib";
import { align, grouping, prepass, resolveSec } from "./pineSecurity";
import { marketOf, parseTf, tfFromInterval, type Tf } from "./pineTime";
import type { PineContext, PineDrawing, PineFill, PineIndicator, PineInputs, PineLine, PineMark, PinePlot, PineProfileLine, PineTable, PineTableCell } from "./pineTypes";
import { SOURCES, STYLES } from "./pineVars";

const LOOP_TOTAL = 100_000_000;

export function resolveInputs(prog: Prog, overrides: PineInputs): Value[] {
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

type Ran = { x: Run; out: Out | null; watched: Value[] };

export function execute(candles: readonly Candle[], prog: Prog, overrides: PineInputs, ctx: PineContext, wantOut: boolean, watch = ""): Ran {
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

export function assemble(prog: Prog, out: Out, x: Run, n: number): PineIndicator {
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

export function profileOut(p: Float64Array): PineProfileLine[] {
  const out: PineProfileLine[] = [];
  for (let line = 1; line * 2 < p.length; line++) if (p[line * 2 + 1]) out.push({ line, ms: p[line * 2], calls: p[line * 2 + 1] });
  return out;
}
