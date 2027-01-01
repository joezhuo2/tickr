import { color, EnumV, fail, num, Ref, text, type Run, type Value } from "./pineBase";
import { ignored } from "./pineCalls";
import { bindArgs, local, strip, type C, type Ctx, type Ev } from "./pineContext";
import { constant, expr } from "./pineExpr";
import { COLORS, isColor } from "./pineLib";
import type { Call, Node } from "./pineParse";
import type { PineInput, PineInputType } from "./pineTypes";
import { CANDLE, SOURCES } from "./pineVars";

const COMMON = "?tooltip ?inline ?group ?confirm ?display ?active";
export const INPUTS: Record<string, string> = {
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
export const OUTPUTS: Record<string, string> = {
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

export function input(cx: Ctx, e: Call, name: string | null): C {
  if (local(cx)) fail(e.line, `${e.name}() must be called at the top level of the script`);
  const spec = (e.name === "input.int" || e.name === "input.float") && e.args[2]?.k === "tup" ? OPTIONS_FORM : INPUTS[e.name];
  const params = spec.split(" ");
  const names = params.map(strip);
  const nodes = bindArgs(e, params);
  const node = (k: string) => nodes[names.indexOf(k)];
  const cv = (k: string) => {
    const nd = node(k);
    return nd ? constant(cx, nd, `${k} of ${e.name}`, e.line) : undefined;
  };
  const def = node("defval")!;
  let type: PineInputType;
  let defval: number | boolean | string;
  let vals: Map<string, Value> | undefined;
  let enumName: string | undefined;
  const isSource = def.k === "id" && SOURCES.includes(def.name);
  if (e.name === "input.enum") {
    const v = constant(cx, def, `default value of ${e.name}`, e.line);
    if (!(v instanceof EnumV)) return fail(e.line, "the default value of input.enum must be an enum field such as Kind.a");
    const opts = node("options");
    if (opts && opts.k !== "tup") fail(e.line, "the options of input.enum must be a list like [Kind.a, Kind.b]");
    const allowed = opts ? (opts as { items: Node[] }).items.map((it) => constant(cx, it, "options of input.enum", e.line)) : [...v.e.vals.values()];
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
    const v = constant(cx, def, `default value of ${e.name}`, e.line);
    if (e.name === "input") type = typeof v === "boolean" ? "bool" : typeof v === "string" ? (isColor(v) ? "color" : "string") : expr(cx, def).int ? "int" : "float";
    else type = e.name.slice(6) as PineInputType;
    const want = type === "int" || type === "float" || type === "price" || type === "time" ? "number" : type === "bool" ? "boolean" : "string";
    if (typeof v !== want || (type === "color" && !isColor(v))) fail(e.line, `the default value of ${e.name} must be a ${type === "bool" ? "true/false value" : type === "color" ? "color" : want}`);
    defval = v as number | boolean | string;
  }
  const k = cx.inputs.length;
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
    meta.options = (opts as { items: Node[] }).items.map((it) => constant(cx, it, `options of ${e.name}`, e.line)).filter((v): v is number | string => typeof v === "number" || typeof v === "string");
  }
  const title = typeof titleArg === "string" && titleArg ? titleArg : (name ?? id);
  cx.inputs.push({ id, title, type, defval, ...meta, name, lit: def.k === "lit" ? def : null, call: e.name, top: !local(cx), titleArg: typeof titleArg === "string" ? titleArg : "", vals });
  if (type === "source")
    return {
      ev: (x) => CANDLE[x.inp[k] as string](x.c[x.bar], x.bar),
      int: false,
      n: 1,
    };
  return { ev: (x) => x.inp[k], int: type === "int", n: 1, t: enumName };
}

export function output(cx: Ctx, e: Call): C {
  const name = e.name;
  if (local(cx)) fail(e.line, `${name}() cannot be called inside a function or a local block`);
  if (name === "plotcandle" || name === "plotbar") {
    bindArgs(e, OUTPUTS[name].split(" "));
    return ignored(cx, e);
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
    const f = nd ? expr(cx, nd).ev : null;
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
      const idx = cx.plots++;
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
      const idx = cx.lines++;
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
      const idx = cx.marks.length;
      cx.marks.push({ kind });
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
      if (name === "bgcolor") cx.bg = true;
      else cx.bars = true;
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
      const idx = cx.fills++;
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
