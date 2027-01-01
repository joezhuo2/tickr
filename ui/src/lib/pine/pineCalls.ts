import { describe, Draw, fail, frame, isNa, num, Obj, PArr, PMap, PMat, Table, text, truthy, UType, type Args, type Frame, type Value } from "./pineBase";
import { bindArgs, commit, elem, enter, lookup, utype, type C, type Ctx, type Fn } from "./pineContext";
import { DRAW, drawMethod } from "./pineDraw";
import { expr } from "./pineExpr";
import { LIB, MATH } from "./pineLib";
import { MAP, MAT, targs } from "./pineMatrix";
import { strategyCall } from "./pineOrders";
import { input, INPUTS, output, OUTPUTS } from "./pineOutputs";
import type { Call, Node } from "./pineParse";
import { security } from "./pineSecurity";
import { DECLS } from "./pineStatements";
import { TA, type Builtin } from "./pineTa";
import { EXTRA } from "./pineVars";

const MAX_DEPTH = 500;
const COLL: Record<string, Builtin> = { ...MAT, ...MAP };
const NS = ["array", "str", "matrix", "map", "table"];
const builtinOf = (name: string): Builtin | undefined => LIB[name] ?? COLL[name] ?? DRAW[name];
const nsOf = (v: Value | undefined) => (v instanceof PMat ? "matrix" : v instanceof PMap ? "map" : v instanceof Table ? "table" : v instanceof Draw ? "draw" : v instanceof PArr ? "array" : typeof v === "string" ? "str" : "");
const IGNORED = /^(max_bars_back|(label|line|box|table|linefill|polyline|chart\.point)\.\w+)$/;

const ELEM = new Set(["array.get", "array.first", "array.last", "array.pop", "array.shift", "array.remove"]);

function construct(cx: Ctx, e: Call, T: UType, op: string): C {
  const line = e.line;
  if (op === "copy") {
    const A = expr(cx, bindArgs(e, ["object"])[0]!).ev;
    return { ev: (x) => ((v) => (v instanceof Obj ? v.copy() : isNa(v) ? NaN : fail(line, `${e.name} needs a ${T.name} but found a ${describe(v)}`)))(A(x)), int: false, n: 1, t: T.name };
  }
  if (op !== "new") return fail(line, `${e.name}() is not supported`);
  for (const k of Object.keys(e.named)) if (!T.idx.has(k)) fail(line, `${T.name} has no field '${k}'`);
  const evs = bindArgs(e, T.names.map((n) => `?${n}`)).map((nd) => (nd ? expr(cx, nd).ev : null));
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

function callUser(cx: Ctx, e: Call, list: Fn[]): C {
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
  const def = (i: number) => fn.defs[i] ?? (fn.params[i].def ? expr(cx, fn.params[i].def!).ev : null);
  const args = nodes.map((nd, i) => (nd ? expr(cx, nd).ev : (def(i) ?? fail(e.line, `${e.name} needs the '${names[i]}' argument`))));
  if (cx.track) {
    for (const r of fn.reads) cx.track.reads.add(r);
    for (const r of fn.secs) cx.track.secs.add(r);
  }
  const site = cx.cur.sites++;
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

function collType(cx: Ctx, name: string, at: string | undefined, targ: string | undefined): string | undefined {
  if (name === "matrix.new") return `matrix<${targ ?? "float"}>`;
  if (name === "map.new") return `map<${targ ?? "string,float"}>`;
  if (name === "table.new") return "table";
  if (!at || !/^(matrix|map)</.test(at)) return undefined;
  const [k, v] = targs(at);
  if (at.startsWith("matrix<")) return /^matrix\.(copy|submatrix|transpose|sum|diff|pow|inv|kron|concat)$/.test(name) ? at : /^matrix\.(row|col|remove_row|remove_col)$/.test(name) ? `array<${k}>` : name === "matrix.get" ? utype(cx, k) : undefined;
  return name === "map.copy" ? at : name === "map.keys" ? `array<${k}>` : name === "map.values" ? `array<${v}>` : /^map\.(get|put|remove)$/.test(name) ? utype(cx, v) : undefined;
}

export function builtin(cx: Ctx, e: Call, b: Builtin): C {
  let callNode = e;
  if (b.src && e.args.length === b.src[0] && !Object.keys(e.named).length) callNode = { ...e, args: [{ k: "id", name: b.src[1], line: e.line }, ...e.args] };
  let cs: (C | null)[];
  if (b.p === "*") {
    if (Object.keys(e.named).length) fail(e.line, `named arguments of ${e.name} are not supported`);
    cs = callNode.args.map((a) => expr(cx, a));
  } else cs = bindArgs(callNode, b.p ? b.p.split(" ") : []).map((nd) => (nd ? expr(cx, nd) : null));
  const evs = cs.map((c) => (c ? c.ev : null));
  const at = cs[0]?.t;
  const t = ELEM.has(e.name) ? utype(cx, elem(at)) : e.name === "array.copy" || e.name === "array.slice" ? at : e.name === "array.new" ? utype(cx, `array<${e.targ}>`) : e.name === "array.from" && at && !elem(at) ? `array<${at}>` : collType(cx, e.name, at, e.targ);
  const n = typeof b.n === "function" ? b.n(callNode) : (b.n ?? 1);
  const make = b.st;
  const f = b.f;
  const k = evs.length;
  const site = make ? cx.cur.sites++ : -1;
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

export function ignored(cx: Ctx, e: Call): C {
  const evs = [...e.args, ...Object.values(e.named)].map((a) => expr(cx, a).ev);
  return {
    ev: (x) => {
      for (const ev of evs) ev(x);
      return NaN;
    },
    int: false,
    n: 1,
  };
}

function method(cx: Ctx, recv: Node, m: string, e: Call): C {
  const rc = expr(cx, recv);
  cx.pre.set(recv, rc);
  const rt = rc.t;
  const own = cx.fns.get(m)?.filter((f) => f.m && (rt ? f.params[0].type === rt : !LIB[`array.${m}`] && !LIB[`str.${m}`]));
  if (own?.length) return callUser(cx, { ...e, recv: undefined, args: [recv, ...e.args] }, own);
  const T = rt && !elem(rt) ? cx.types.get(rt) : undefined;
  if (T) {
    if (m !== "copy" || e.args.length) return fail(e.line, `the method '${m}' is not supported on ${rt}`);
    return construct(cx, { ...e, recv: undefined, name: `${rt}.copy`, args: [recv] }, T, "copy");
  }
  const call: Call = { ...e, recv: undefined, name: m, args: [recv, ...e.args] };
  const ns = rt?.startsWith("matrix<") ? "matrix" : rt?.startsWith("map<") ? "map" : rt === "table" ? "table" : rt?.startsWith("array<") ? "array" : null;
  if (ns) {
    const b = builtinOf(`${ns}.${m}`);
    return b ? builtin(cx, { ...call, name: `${ns}.${m}` }, b) : ns === "table" ? ignored(cx, call) : fail(e.line, `${ns}.${m}() is not supported`);
  }
  if (m === "copy" && !e.args.length) {
    cx.pre.delete(recv);
    const A = rc.ev;
    const line = e.line;
    return { ev: (x) => ((v) => (v instanceof Obj || v instanceof PMat || v instanceof PMap ? v.copy() : v instanceof PArr ? new PArr(v.v.slice(), v.t) : isNa(v) ? NaN : fail(line, `a ${describe(v)} cannot be copied`)))(A(x)), int: false, n: 1 };
  }
  const named = Object.keys(e.named).length > 0;
  const opts = NS.map((n) => `${n}.${m}`).filter((n) => builtinOf(n));
  const draw = drawMethod(m, named ? -1 : e.args.length);
  if (draw) opts.push(draw);
  if (!opts.length) return /^set_/.test(m) ? ignored(cx, call) : fail(e.line, `the method '${m}' is not supported`);
  if (opts.length === 1 || named) return builtin(cx, { ...call, name: opts[0] }, builtinOf(opts[0])!);
  const bs = opts.map((n) => ({ ns: DRAW[n] && !n.startsWith("table.") ? "draw" : n.slice(0, n.indexOf(".")), b: builtinOf(n)!, c: { ...call, name: n } }));
  return builtin(cx, 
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

function alertCall(cx: Ctx, e: Call): C {
  const cond = e.name === "alertcondition";
  const nodes = bindArgs(e, (cond ? "condition ?title ?message" : "message ?freq").split(" "));
  const [A, T, M] = nodes.map((nd) => (nd ? expr(cx, nd).ev : null));
  const idx = cond ? cx.alerts++ : -1;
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

export function call(cx: Ctx, e: Call): C {
  const name = e.name;
  if (e.recv) return method(cx, e.recv, name, e);
  const dot = name.indexOf(".");
  const last = name.lastIndexOf(".");
  const head = dot > 0 ? lookup(cx, name.slice(0, dot)) : null;
  if (head && (dot === last || head.t)) return method(cx, { k: "id", name: name.slice(0, last), line: e.line }, name.slice(last + 1), e);
  const ut = last > 0 ? cx.types.get(name.slice(0, last)) : undefined;
  if (ut) return construct(cx, e, ut, name.slice(last + 1));
  const user = cx.fns.get(name);
  if (user) return callUser(cx, e, user);
  if (DECLS.has(name)) return fail(e.line, `${name}() must be declared once, at the top level`);
  if (INPUTS[name] !== undefined || name === "input.enum") return input(cx, e, null);
  if (name === "request.security" || name === "request.security_lower_tf") return security(cx, e);
  if (/^(request|ticker)\./.test(name)) return fail(e.line, `${name}() is not supported`);
  if (OUTPUTS[name] !== undefined) return output(cx, e);
  if (name.startsWith("strategy.")) return strategyCall(cx, e);
  if (name === "na") {
    if (Object.keys(e.named).length || e.args.length !== 1) fail(e.line, "na takes 1 argument");
    const A = expr(cx, e.args[0]).ev;
    return { ev: (x) => isNa(A(x)), int: false, n: 1 };
  }
  const m = MATH.get(name);
  if (m) {
    if (Object.keys(e.named).length) fail(e.line, `named arguments of ${name} are not supported`);
    if (e.args.length < m.min || e.args.length > m.max) fail(e.line, `${name} takes ${m.min === m.max ? m.min : m.max > 2 ? `${m.min} or more` : `${m.min} to ${m.max}`} argument${m.max > 1 ? "s" : ""}`);
    const cs = e.args.map((a) => expr(cx, a));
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
  if (name === "alertcondition" || name === "alert") return alertCall(cx, e);
  if (DRAW[name]) return builtin(cx, e, DRAW[name]);
  if (IGNORED.test(name)) return ignored(cx, e);
  const b = EXTRA[name] ?? LIB[name] ?? TA[name] ?? COLL[name];
  if (b) return builtin(cx, e, b);
  return fail(e.line, `${name}() is not supported`);
}
