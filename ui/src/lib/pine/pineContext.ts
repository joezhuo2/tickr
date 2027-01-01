import { Buf, fail, Obj, PArr, PMap, PMat, type FDef, type Frame, type Run, type Value, type EnumT, type UType } from "./pineBase";
import type { Call, FnParam, Node, Stmt } from "./pineParse";
import { marketOf, tfFromInterval } from "./pineTime";
import type { PineInput, PineKind } from "./pineTypes";
import { CANDLE } from "./pineVars";

export type Ev = (x: Run) => Value;
export type C = { ev: Ev; int: boolean; n: number; t?: string };
export type Sym = { slot: number; g: boolean; int: boolean; t?: string };
export type Fn = { params: FnParam[]; d: FDef; body: Ev; n: number; int: boolean; t?: string; m: boolean; reads: Set<number>; secs: Set<number>; defs: (Ev | null)[]; done: boolean };
export type Track = { reads: Set<number>; writes: Set<number>; secs: Set<number> };
export type Top = Track & { ev: Ev };
export type Input = PineInput & { name: string | null; lit: Node | null; call: string; top: boolean; titleArg: string; vals?: Map<string, Value> };
export type SecSpec = { line: number; sym: Ev; tf: Ev; gaps: Ev | null; la: Ev | null; lower: boolean };
export type MarkSpec = { kind: "shape" | "char" | "arrow" };
export interface Prog { globals: Map<string, number>; v6: boolean; kind: PineKind; decl: Record<string, Ev>; tops: Top[]; g: FDef; inputs: Input[]; inputSlots: [number, number][]; secs: SecSpec[]; plots: number; lines: number; marks: MarkSpec[]; fills: number; bg: boolean; bars: boolean; alerts: number; size: number; profile: boolean }

export interface Ctx {
  readonly v6: boolean;
  readonly isStrategy: boolean;
  timed: boolean;
  g: FDef;
  cur: FDef;
  scopes: Map<string, Sym>[];
  inFn: Fn | null;
  track: Track | null;
  loops: number;
  fns: Map<string, Fn[]>;
  preFns: Map<Stmt, Fn>;
  types: Map<string, UType>;
  enums: Map<string, EnumT>;
  pre: Map<Node, C>;
  globals: Map<string, number>;
  inputs: Input[];
  inputSlots: [number, number][];
  secs: SecSpec[];
  marks: MarkSpec[];
  plots: number;
  lines: number;
  fills: number;
  alerts: number;
  bg: boolean;
  bars: boolean;
}

export const NONE: C = { ev: () => NaN, int: false, n: 1 };
const keepType = (t: string) => /^(matrix|map)</.test(t) || t === "table";
export const strip = (p: string) => p.replace(/^[?!]/, "");
export const what = (e: Node) => (e.k === "call" ? e.name : "the expression");

export function bindArgs(e: Call, params: string[]): (Node | undefined)[] {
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

export function enter(x: Run, f: Frame): void {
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

export function commit(x: Run, f: Frame): void {
  const h = f.d.hist;
  for (let i = 0; i < h.length; i++) {
    const s = h[i];
    let b = f.h[s];
    if (!b) f.h[s] = b = new Buf();
    const v = f.v[s];
    b.set(x.bar, v === undefined ? NaN : v);
  }
}

export const lookup = (cx: Ctx, name: string): Sym | null => {
  for (let i = cx.scopes.length - 1; i >= 0; i--) {
    const s = cx.scopes[i].get(name);
    if (s) return s;
  }
  return null;
};

export const local = (cx: Ctx) => !!cx.inFn || cx.scopes.length > 1;

export const elem = (t: string | undefined) => (t?.startsWith("array<") ? t.slice(6, -1) : undefined);

export const utype = (cx: Ctx, t: string | null | undefined): string | undefined => (t && (cx.types.has(elem(t) ?? t) || cx.enums.has(t) || keepType(t)) ? t : undefined);

export function declare(cx: Ctx, name: string, line: number, int: boolean, t?: string): Sym {
  if (CANDLE[name] || name === "na") fail(line, `cannot redefine the built-in '${name}'`);
  const top = cx.scopes[cx.scopes.length - 1];
  if (top.has(name)) fail(line, `'${name}' is already declared; declaring a name twice is not supported`);
  const sym = { slot: cx.cur.slots++, g: cx.cur === cx.g, int, t };
  top.set(name, sym);
  if (sym.g && cx.scopes.length === 1) cx.globals.set(name, sym.slot);
  if (sym.g && cx.track) cx.track.writes.add(sym.slot);
  return sym;
}

export function dummy(g: Frame, v6: boolean): Run {
  return { c: [], bar: 0, pass: 0, re: false, htf: "", g, f: g, jump: 0, loops: 0, loopMax: Infinity, line: 0, tz: "America/New_York", market: marketOf("", "America/New_York"), tf: tfFromInterval("1d"), v6, mintick: 0.01, symbol: "", last: 0, conf: true, broker: null, out: null, inp: [], cap: null, secs: [], lt: null, ltBar: -1, depth: 0, logs: [], prof: null };
}
