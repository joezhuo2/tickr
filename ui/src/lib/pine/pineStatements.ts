import { EnumT, EnumV, fail, UType, type Value } from "./pineBase";
import { declare, elem, local, lookup, NONE, utype, what, type C, type Ctx } from "./pineContext";
import { constant, expr, member } from "./pineExpr";
import { input, INPUTS } from "./pineOutputs";
import { TYPE_WORDS, type Call, type Node, type Stmt } from "./pineParse";
import { BVARS, CANDLE } from "./pineVars";

export const DECLS = new Set(["strategy", "indicator", "study", "library"]);
const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i)).join(", ");

export function block(cx: Ctx, list: Stmt[]): C {
  cx.scopes.push(new Map());
  const cs = list.map((s) => stmt(cx, s));
  cx.scopes.pop();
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

function defineType(cx: Ctx, s: Extract<Stmt, { k: "type" }>): C {
  if (local(cx)) fail(s.line, "types must be declared at the top level");
  if (cx.types.has(s.name) || TYPE_WORDS.has(s.name)) fail(s.line, `the type '${s.name}' is already declared`);
  const T = new UType(s.name, [], [], []);
  cx.types.set(s.name, T);
  for (const f of s.fields) {
    const base = elem(f.type) ?? f.type;
    if (!TYPE_WORDS.has(base.replace(/<.*$/, "")) && !cx.types.has(base) && !cx.enums.has(base)) fail(f.line, `unknown type '${base}'`);
    if (T.idx.has(f.name)) fail(f.line, `the field '${f.name}' is already declared in ${s.name}`);
    const def = f.def ? constant(cx, f.def, `default value of the field '${f.name}'`, f.line) : f.type === "bool" && cx.v6 ? false : NaN;
    if (typeof def === "object" && !(def instanceof EnumV)) fail(f.line, `the default value of the field '${f.name}' must be a constant`);
    T.idx.set(f.name, T.names.length);
    T.names.push(f.name);
    T.types.push(f.type);
    T.defs.push(def);
  }
  return NONE;
}

function setField(cx: Ctx, s: Extract<Stmt, { k: "set" }>, obj: Node): C {
  const line = s.line;
  if (obj.k === "id" && !lookup(cx, obj.name.split(".")[0])) fail(line, `cannot assign to '${obj.name}.${s.name}'`);
  const outer = cx.track;
  if (outer) cx.track = { reads: new Set(), writes: outer.writes, secs: outer.secs };
  const o = expr(cx, obj);
  if (outer) {
    for (const r of cx.track!.reads) {
      outer.reads.add(r);
      outer.writes.add(r);
    }
    cx.track = outer;
  }
  cx.pre.set(obj, o);
  const c = expr(cx, s.op === ":=" ? s.value : { k: "bin", op: s.op[0], a: { k: "fld", a: obj, name: s.name, line }, b: s.value, line });
  cx.pre.delete(obj);
  if (c.n > 1) fail(line, `${what(s.value)} returns ${c.n} values and cannot be assigned to '${s.name}'`);
  const set = member(cx, o, s.name, line, c.ev);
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

function defineEnum(cx: Ctx, s: Extract<Stmt, { k: "enum" }>): C {
  if (local(cx)) fail(s.line, "enums must be declared at the top level");
  if (cx.enums.has(s.name) || cx.types.has(s.name) || TYPE_WORDS.has(s.name)) fail(s.line, `the type '${s.name}' is already declared`);
  const E = new EnumT(s.name);
  for (const f of s.fields) {
    if (E.vals.has(f.name)) fail(f.line, `the field '${f.name}' is already declared in ${s.name}`);
    const title = f.title ? constant(cx, f.title, `title of the field '${f.name}'`, f.line) : f.name;
    if (typeof title !== "string") fail(f.line, `the title of the field '${f.name}' must be a string`);
    E.vals.set(f.name, new EnumV(E, f.name, title as string));
  }
  cx.enums.set(s.name, E);
  return NONE;
}

export function stmt(cx: Ctx, s: Stmt): C {
  const c = stmt0(cx, s);
  if (!cx.timed || c === NONE) return c;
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

function stmt0(cx: Ctx, s: Stmt): C {
  const line = s.line;
  switch (s.k) {
    case "fn":
      defineFn(cx, s);
      return NONE;
    case "type":
      return defineType(cx, s);
    case "enum":
      return defineEnum(cx, s);
    case "import":
      return fail(line, "import must be used at the top level of the script");
    case "break":
    case "continue": {
      if (!cx.loops) fail(line, `'${s.k}' can only be used inside a loop`);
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
      const c = expr(cx, s.e);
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
      if (s.obj) return setField(cx, s, s.obj);
      const sym = lookup(cx, s.name);
      if (!sym) fail(line, CANDLE[s.name] || BVARS.has(s.name) ? `cannot assign to '${s.name}'` : `'${s.name}' is not declared; declare it with = before using :=`);
      if (sym!.g && cx.inFn) fail(line, `cannot change the global variable '${s.name}' inside a function`);
      const value: Node = s.op === ":=" ? s.value : { k: "bin", op: s.op[0], a: { k: "id", name: s.name, line }, b: s.value, line };
      const c = expr(cx, value);
      if (c.n > 1) fail(line, `${what(s.value)} returns ${c.n} values and cannot be assigned to '${s.name}'`);
      const { slot, g: isGlobal } = sym!;
      if (isGlobal && cx.track) cx.track.writes.add(slot);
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
        const c = expr(cx, s.init);
        if (c.n !== s.names.length) fail(line, `${what(s.init)} returns ${c.n} value${c.n === 1 ? "" : "s"}, not ${s.names.length}`);
        const slots = s.names.map((nm) => (nm === "_" ? -1 : declare(cx, nm, line, false).slot));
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
      const c = isInput ? input(cx, s.init as Call, name) : expr(cx, s.init);
      if (c.n > 1) fail(line, `${what(s.init)} returns ${c.n} values; write [${letters(c.n)}] = ${what(s.init)}(...)`);
      const int = s.type ? s.type === "int" : c.int;
      const t = s.type ? utype(cx, s.type) : c.t;
      const sym = declare(cx, name, line, int, t);
      if (isInput && sym.g) cx.inputSlots.push([sym.slot, cx.inputs.length - 1]);
      const slot = sym.slot;
      const init = c.ev;
      if (s.persist) {
        cx.cur.persist.push(slot);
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

function defineFn(cx: Ctx, s: Extract<Stmt, { k: "fn" }>): void {
  if (local(cx)) fail(s.line, "functions must be declared at the top level");
  const fn = cx.preFns.get(s)!;
  fn.defs = s.params.map((p) => (p.def ? expr(cx, p.def).ev : null));
  const save = { cur: cx.cur, track: cx.track, scopes: cx.scopes };
  cx.cur = fn.d;
  cx.inFn = fn;
  cx.track = { reads: fn.reads, writes: new Set(), secs: fn.secs };
  cx.scopes = [cx.scopes[0], new Map()];
  for (const p of s.params) cx.scopes[1].set(p.name, { slot: cx.cur.slots++, g: false, int: p.type === "int", t: utype(cx, p.type) });
  const b = block(cx, s.body);
  fn.body = b.ev;
  fn.n = b.n;
  fn.int = b.int;
  fn.t = b.t;
  fn.done = true;
  ({ cur: cx.cur, track: cx.track, scopes: cx.scopes } = save);
  cx.inFn = null;
}
