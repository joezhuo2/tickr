import { Buf, describe, fail, frame, isNa, num, Obj, PArr, PineError, PMap, PMat, truthy, UType, type Run, type Value } from "./pineBase";
import { builtin, call } from "./pineCalls";
import { declare, dummy, elem, lookup, utype, type C, type Ctx, type Ev } from "./pineContext";
import { liveDraws } from "./pineDraw";
import { targs } from "./pineMatrix";
import type { Node } from "./pineParse";
import { block } from "./pineStatements";
import { TA_VARS } from "./pineTa";
import { BVARS, CANDLE, CONSTS, ENUM } from "./pineVars";

const LOOP_LIMIT = 1_000_000;

const hoff = (v: Value, line: number): number => {
  const k = num(v, line);
  if (k < 0) fail(line, "a history offset cannot be negative");
  return Math.floor(k);
};

export function member(cx: Ctx, o: C, name: string, line: number, val?: Ev): C {
  if (elem(o.t)) fail(line, `an array has no field '${name}'`);
  const st = o.t ? cx.types.get(o.t) : undefined;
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
  return { ev, int: ft === "int", n: 1, t: utype(cx, ft) };
}

function chain(cx: Ctx, name: string, line: number): C {
  const parts = name.split(".");
  let c = ident(cx, parts[0], line);
  for (let i = 1; i < parts.length; i++) c = member(cx, c, parts[i], line);
  return c;
}

function ident(cx: Ctx, name: string, line: number): C {
  if (name === "na") return { ev: () => NaN, int: true, n: 1 };
  const sym = lookup(cx, name);
  if (sym) {
    const s = sym.slot;
    if (sym.g && cx.track) cx.track.reads.add(s);
    return { ev: sym.g ? (x) => x.g.v[s] : (x) => x.f.v[s], int: sym.int, n: 1, t: sym.t };
  }
  const dot = name.indexOf(".");
  const head = dot > 0 ? lookup(cx, name.slice(0, dot)) : null;
  if (head?.t && cx.types.get(head.t)?.idx.has(name.slice(dot + 1).split(".")[0])) return chain(cx, name, line);
  const last = name.lastIndexOf(".");
  const E = last > 0 && !head ? cx.enums.get(name.slice(0, last)) : undefined;
  if (E) {
    const v = E.vals.get(name.slice(last + 1)) ?? fail(line, `${E.name} has no field '${name.slice(last + 1)}'`);
    return { ev: () => v, int: false, n: 1, t: E.name };
  }
  const field = CANDLE[name];
  if (field) return { ev: (x) => field(x.c[x.bar], x.bar), int: name === "bar_index" || name === "time", n: 1 };
  const b = BVARS.get(name);
  if (b) return { ev: b.ev, int: !!b.int, n: 1 };
  const tv = TA_VARS[name];
  if (tv) return builtin(cx, { k: "call", name, args: [], named: {}, line }, tv);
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
  if (head) return chain(cx, name, line);
  return fail(line, `'${name}' is not defined or not supported`);
}

function binary(cx: Ctx, e: Extract<Node, { k: "bin" }>): C {
  const a = expr(cx, e.a);
  const b = expr(cx, e.b);
  const A = a.ev;
  const B = b.ev;
  const line = e.line;
  const N = (v: Value) => (typeof v === "number" ? v : num(v, line));
  const both = a.int && b.int;
  const mk = (ev: Ev, int = false): C => ({ ev, int, n: 1 });
  switch (e.op) {
    case "and":
      return mk(
        cx.v6
          ? (x) => truthy(A(x)) && truthy(B(x))
          : (x) => {
              const p = truthy(A(x));
              return truthy(B(x)) && p;
            },
      );
    case "or":
      return mk(
        cx.v6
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
      const trunc = !cx.v6 && both;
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

function history(cx: Ctx, e: Extract<Node, { k: "idx" }>): C {
  const n = expr(cx, e.n).ev;
  const line = e.line;
  const a = e.a;
  if (a.k === "fld" || (a.k === "id" && a.name.includes(".") && lookup(cx, a.name.slice(0, a.name.indexOf("."))))) fail(line, "the history operator [] cannot be used on a field of an object; assign the field to a variable first");
  if (a.k === "id") {
    const sym = lookup(cx, a.name);
    if (sym) {
      const d = sym.g ? cx.g : cx.cur;
      if (!d.hist.includes(sym.slot)) d.hist.push(sym.slot);
      if (sym.g && cx.track) cx.track.reads.add(sym.slot);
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
  const inner = expr(cx, a);
  const site = cx.cur.sites++;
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

function loop(cx: Ctx, body: () => C, bind: () => void): C {
  cx.scopes.push(new Map());
  bind();
  cx.loops++;
  const c = body();
  cx.loops--;
  cx.scopes.pop();
  return c;
}

export function expr(cx: Ctx, e: Node): C {
  const done = cx.pre.get(e);
  if (done) {
    cx.pre.delete(e);
    return done;
  }
  switch (e.k) {
    case "lit": {
      const v = e.v;
      return { ev: () => v, int: e.int, n: 1 };
    }
    case "id":
      return ident(cx, e.name, e.line);
    case "un": {
      const a = expr(cx, e.a);
      const A = a.ev;
      const line = e.line;
      if (e.op === "not") return { ev: (x) => !truthy(A(x)), int: false, n: 1 };
      return { ev: e.op === "-" ? (x) => -num(A(x), line) : (x) => num(A(x), line), int: a.int, n: 1 };
    }
    case "bin":
      return binary(cx, e);
    case "tern": {
      const c = expr(cx, e.c).ev;
      const a = expr(cx, e.a);
      const b = expr(cx, e.b);
      const A = a.ev;
      const B = b.ev;
      return { ev: (x) => (truthy(c(x)) ? A(x) : B(x)), int: a.int && b.int, n: Math.max(a.n, b.n), t: a.t ?? b.t };
    }
    case "idx":
      return history(cx, e);
    case "fld":
      return member(cx, expr(cx, e.a), e.name, e.line);
    case "tup": {
      const items = e.items.map((i) => expr(cx, i).ev);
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
      return call(cx, e);
    case "if": {
      const c = expr(cx, e.cond).ev;
      const t = block(cx, e.then);
      const f = block(cx, e.else);
      const T = t.ev;
      const F = f.ev;
      return { ev: (x) => (truthy(c(x)) ? T(x) : F(x)), int: t.int && f.int, n: Math.max(t.n, e.else.length ? f.n : 1), t: t.t ?? f.t };
    }
    case "switch": {
      const subj = e.subj ? expr(cx, e.subj).ev : null;
      const arms = e.arms.map((a) => ({ c: a.c ? expr(cx, a.c).ev : null, b: block(cx, a.body) }));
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
      const from = expr(cx, e.from);
      const to = expr(cx, e.to).ev;
      const by = e.by ? expr(cx, e.by).ev : null;
      let s = 0;
      const body = loop(cx, 
        () => block(cx, e.body),
        () => (s = declare(cx, e.v, e.line, from.int).slot),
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
      const ac = expr(cx, e.arr);
      const arr = ac.ev;
      let si = -1;
      let sv = 0;
      const kv = ac.t?.startsWith("map<") ? targs(ac.t) : null;
      const body = loop(cx, 
        () => block(cx, e.body),
        () => {
          if (e.i) si = declare(cx, e.i, e.line, !kv, kv ? utype(cx, kv[0]) : undefined).slot;
          sv = declare(cx, e.v, e.line, false, kv ? utype(cx, kv[1]) : ac.t?.startsWith("matrix<") ? `array<${targs(ac.t)[0]}>` : utype(cx, elem(ac.t))).slot;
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
      const c = expr(cx, e.cond).ev;
      const body = loop(cx, 
        () => block(cx, e.body),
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

export function constant(cx: Ctx, nd: Node, label: string, line: number): Value {
  const save = { cur: cx.cur, track: cx.track };
  cx.cur = { slots: 0, sites: 0, persist: [], hist: [] };
  cx.track = null;
  const c = expr(cx, nd);
  ({ cur: cx.cur, track: cx.track } = save);
  const fr = frame({ slots: 0, sites: 0, persist: [], hist: [] }, "");
  const x = dummy(fr, cx.v6);
  let v: Value | undefined;
  try {
    v = c.ev(x);
  } catch (err) {
    if (err instanceof PineError) throw err;
  }
  if (v === undefined) fail(line, `the ${label} must be a constant`);
  return v!;
}
