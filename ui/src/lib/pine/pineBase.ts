import type { Broker } from "./pineBroker";
import type { Market, Parts, Tf } from "./pineTime";
import type { Candle } from "../types";

export class PineError extends Error {
  constructor(line: number, message: string) {
    super(`Line ${line}: ${message}`);
  }
}

export const fail = (line: number, message: string): never => {
  throw new PineError(line, message);
};

export class PArr {
  constructor(
    public v: Value[],
    public t: string,
  ) {}
}

export class Ref {
  constructor(
    public kind: "plot" | "line",
    public i: number,
  ) {}
}

export class Draw {
  dead = false;
  constructor(
    public kind: "label" | "line" | "box",
    public x1: number,
    public y1: number,
    public x2: number,
    public y2: number,
    public xloc = "bar_index",
    public yloc = "price",
    public text = "",
    public color: string | null = null,
    public textcolor: string | null = null,
    public bgcolor: string | null = null,
    public style = "",
    public size = "normal",
    public width = 1,
    public extend = "none",
  ) {}
}

export class UType {
  idx: Map<string, number>;
  constructor(
    public name: string,
    public names: string[],
    public types: string[],
    public defs: Value[],
  ) {
    this.idx = new Map(names.map((n, i) => [n, i]));
  }
}

export class Obj {
  constructor(
    public t: UType,
    public f: Value[],
  ) {}
  copy(): Obj {
    return new Obj(this.t, this.f.slice());
  }
}

export class EnumT {
  vals = new Map<string, EnumV>();
  constructor(public name: string) {}
}

export class EnumV {
  constructor(
    public e: EnumT,
    public name: string,
    public title: string,
  ) {}
}

export class PMat {
  constructor(
    public m: Value[][],
    public cols: number,
    public t: string,
  ) {}
  copy(): PMat {
    return new PMat(
      this.m.map((r) => r.slice()),
      this.cols,
      this.t,
    );
  }
}

export class PMap {
  constructor(
    public m: Map<Value, Value>,
    public t: string,
  ) {}
  copy(): PMap {
    return new PMap(new Map(this.m), this.t);
  }
}

export type Cell = { text: string; bgcolor: string | null; textcolor: string | null; size: string; halign: string; valign: string; width: number; height: number; tooltip: string };

export class Table {
  dead = false;
  cells = new Map<number, Cell>();
  merges: [number, number, number, number][] = [];
  constructor(
    public position: string,
    public cols: number,
    public rows: number,
    public bgcolor: string | null,
    public framecolor: string | null,
    public framewidth: number,
    public bordercolor: string | null,
    public borderwidth: number,
  ) {}
}

export type Value = number | boolean | string | PArr | Ref | Draw | Obj | EnumV | PMat | PMap | Table | Value[];
export type LogRec = { level: "info" | "warning" | "error"; bar: number; time: number; message: string };
export type Args = (Value | undefined)[];

export class Buf<T = Value> {
  a: T[] = [];
  bar = -1;
  n = 0;
  set(bar: number, v: T): void {
    if (bar === this.bar) this.a[this.a.length - 1] = v;
    else {
      this.bar = bar;
      this.n++;
      if (this.a.length >= 20_000) this.a = this.a.slice(10_000);
      this.a.push(v);
    }
  }
  get(k: number): T | number {
    const j = this.a.length - 1 - k;
    return j >= 0 ? this.a[j] : NaN;
  }
}

export interface FDef { slots: number; sites: number; persist: number[]; hist: number[] }
export interface Frame { d: FDef; key: string; v: Value[]; h: (Buf | undefined)[]; s: any[]; bar: number; pass: number; snap: Value[] | null }
export const frame = (d: FDef, key: string): Frame => ({ d, key, v: [], h: [], s: [], bar: -1, pass: -1, snap: null });

export type PlotRec = { title: string; style: string; linewidth: number; histbase: number; offset: number; display: number; vals: (number | null)[]; cols: (string | null)[]; init: boolean };
export type LineRec = { price: number; color: string | null; title: string; style: string; display: number; init: boolean };
export type MarkRec = { title: string; kind: "shape" | "char" | "arrow"; shape: string; location: string; text: string; size: string; offset: number; display: number; points: { i: number; price: number | null; color: string | null; up?: boolean }[]; init: boolean };
export type FillRec = { a: Ref | null; b: Ref | null; display: number; cols: (string | null)[]; init: boolean };
export type AlertRec = { title: string; message: string; prev: boolean; last: boolean };
export interface Out { plots: PlotRec[]; lines: LineRec[]; marks: MarkRec[]; fills: FillRec[]; bg: (string | null)[] | null; bars: (string | null)[] | null; draws: Draw[]; tables: Table[]; max: Record<Draw["kind"], number>; alerts: AlertRec[]; fired: string[] }

export interface Group { idx: Int32Array; first: Uint8Array; last: Uint8Array; lastOf: number[]; firstOf: number[] }
export interface SecRt { inline: boolean; key: string; la: boolean; gaps: boolean; lower: boolean; n: number; vals: Map<string, Value[]> | null; grp: Group | null; sym: string; data: readonly Candle[] | null; at: Int32Array | null }

export interface Run {
  c: Candle[];
  bar: number;
  pass: number;
  re: boolean;
  htf: string;
  g: Frame;
  f: Frame;
  jump: number;
  loops: number;
  loopMax: number;
  line: number;
  tz: string;
  market: Market;
  tf: Tf;
  v6: boolean;
  mintick: number;
  symbol: string;
  last: number;
  conf: boolean;
  broker: Broker | null;
  out: Out | null;
  inp: Value[];
  cap: Map<string, Value> | null;
  secs: SecRt[];
  lt: Parts | null;
  ltBar: number;
  depth: number;
  logs: LogRec[];
  prof: Float64Array | null;
}

export const truthy = (v: Value | undefined): boolean => v === true || (typeof v === "number" && v !== 0 && v === v);
export const isNa = (v: Value | undefined): boolean => v === undefined || (typeof v === "number" && v !== v);

export const describe = (v: Value | undefined): string =>
  typeof v === "number" ? "number" : typeof v === "boolean" ? "true/false value" : typeof v === "string" ? "string" : v instanceof PArr ? "array" : v instanceof Ref ? "plot" : v instanceof Draw ? v.kind : v instanceof Obj ? v.t.name : v instanceof EnumV ? v.e.name : v instanceof PMat ? "matrix" : v instanceof PMap ? "map" : v instanceof Table ? "table" : Array.isArray(v) ? "tuple" : "missing value";

export function num(v: Value | undefined, line: number): number {
  if (typeof v === "number") return v;
  if (v === undefined) return NaN;
  return fail(line, `expected a number but found a ${describe(v)}`);
}

export function text(v: Value | undefined, line: number): string | null {
  if (typeof v === "string") return v;
  if (isNa(v)) return null;
  return fail(line, `expected a string but found a ${describe(v)}`);
}

export const color = (v: Value | undefined): string | null => (typeof v === "string" ? v : null);
