import { describe, EnumV, fail, isNa, num, PArr, PMap, PMat, text, truthy, type Args, type LogRec, type Run, type Value } from "./pineBase";
import type { Call } from "./pineParse";
import { modeOf } from "./pineRolling";
import type { Builtin } from "./pineTa";
import { formatTime, isoWeek, parseDate, parts, toUtc } from "./pineTime";

export const COLORS: Record<string, string> = { aqua: "#00BCD4", black: "#363A45", blue: "#2962FF", fuchsia: "#E040FB", gray: "#787B86", green: "#4CAF50", lime: "#00E676", maroon: "#880E4F", navy: "#311B92", olive: "#808000", orange: "#FF9800", purple: "#9C27B0", red: "#F23645", silver: "#B2B5BE", teal: "#089981", white: "#FFFFFF", yellow: "#FDD835" };

const hex = (x: number) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0");
const rgba = (c: string): [number, number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), c.length >= 9 ? parseInt(c.slice(7, 9), 16) : 255];
export const isColor = (v: Value | undefined): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(v);

const round = (x: number, d = 0) => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d)) / 10 ** d;
type Fn = { f: (...a: number[]) => number; min: number; max: number; int?: "always" | "keep" };
export const MATH = new Map(
  Object.entries<Fn>({
    "math.abs": { f: Math.abs, min: 1, max: 1, int: "keep" },
    "math.max": { f: Math.max, min: 2, max: 99, int: "keep" },
    "math.min": { f: Math.min, min: 2, max: 99, int: "keep" },
    "math.avg": { f: (...a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, min: 2, max: 99 },
    "math.round": { f: (x: number, d = 0) => Math.round(x * 10 ** d) / 10 ** d, min: 1, max: 2 },
    "math.floor": { f: Math.floor, min: 1, max: 1, int: "always" },
    "math.ceil": { f: Math.ceil, min: 1, max: 1, int: "always" },
    "math.sign": { f: Math.sign, min: 1, max: 1, int: "always" },
    "math.sqrt": { f: Math.sqrt, min: 1, max: 1 },
    "math.pow": { f: Math.pow, min: 2, max: 2 },
    "math.log": { f: Math.log, min: 1, max: 1 },
    "math.log10": { f: Math.log10, min: 1, max: 1 },
    "math.exp": { f: Math.exp, min: 1, max: 1 },
    "math.sin": { f: Math.sin, min: 1, max: 1 },
    "math.cos": { f: Math.cos, min: 1, max: 1 },
    "math.tan": { f: Math.tan, min: 1, max: 1 },
    "math.asin": { f: Math.asin, min: 1, max: 1 },
    "math.acos": { f: Math.acos, min: 1, max: 1 },
    "math.atan": { f: Math.atan, min: 1, max: 1 },
    "math.todegrees": { f: (x: number) => (x * 180) / Math.PI, min: 1, max: 1 },
    "math.toradians": { f: (x: number) => (x * Math.PI) / 180, min: 1, max: 1 },
    int: { f: Math.trunc, min: 1, max: 1, int: "always" },
    float: { f: (x: number) => x, min: 1, max: 1 },
  }),
);

const decimals = (step: number) => Math.max(0, Math.min(10, Math.ceil(-Math.log10(step) - 1e-9)));

function pretty(v: number): string {
  if (v !== v) return "NaN";
  if (Number.isInteger(v)) return String(v);
  return String(+v.toFixed(8));
}

function group(int: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function pattern(v: number, fmt: string): string {
  const m = /^([^#0,.]*)([#0,]*)(?:\.([#0]*))?(.*)$/.exec(fmt);
  if (!m || (!m[2] && m[3] === undefined)) return pretty(v);
  const frac = m[3] ?? "";
  const min = (frac.match(/0/g) ?? []).length;
  let s = Math.abs(v).toFixed(frac.length);
  if (frac.length > min) s = s.replace(new RegExp(`0{0,${frac.length - min}}$`), "").replace(/\.$/, "");
  const [i, f] = s.split(".");
  const whole = m[2].includes(",") ? group(i) : i;
  return `${v < 0 ? "-" : ""}${m[1]}${whole}${f ? `.${f}` : ""}${m[4]}`;
}

function tostr(v: Value | undefined, fmt?: string | null, mintick = 0.01): string {
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return String(v);
  if (v instanceof PArr) return `[${v.v.map((y) => tostr(y, fmt, mintick)).join(", ")}]`;
  if (Array.isArray(v)) return `[${v.map((y) => tostr(y, fmt, mintick)).join(", ")}]`;
  if (v instanceof EnumV) return v.title;
  if (v instanceof PMat) return v.m.map((r) => `[${r.map((y) => tostr(y, fmt, mintick)).join(", ")}]`).join("\n");
  if (v instanceof PMap) return `{${[...v.m].map(([k, y]) => `${tostr(k, fmt, mintick)}: ${tostr(y, fmt, mintick)}`).join(", ")}}`;
  if (typeof v !== "number") return "";
  if (v !== v) return "NaN";
  if (!fmt || fmt === "inherit" || fmt === "price") return pretty(v);
  if (fmt === "mintick") return (Math.round(v / mintick) * mintick).toFixed(decimals(mintick));
  if (fmt === "percent") return `${pretty(round(v, 2))}%`;
  if (fmt === "volume") {
    const a = Math.abs(v);
    const [d, u] = a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : a >= 1e3 ? [1e3, "K"] : [1, ""];
    return `${pretty(round(v / d, 3))}${u}`;
  }
  return pattern(v, fmt);
}

function messageFormat(fmt: string, args: Args, mintick: number): string {
  let out = "";
  for (let i = 0; i < fmt.length; i++) {
    const ch = fmt[i];
    if (ch === "'") {
      const j = fmt.indexOf("'", i + 1);
      if (j === i + 1) out += "'";
      else out += j < 0 ? fmt.slice(i + 1) : fmt.slice(i + 1, j);
      i = j < 0 ? fmt.length : j;
    } else if (ch === "{") {
      const j = fmt.indexOf("}", i);
      if (j < 0) {
        out += fmt.slice(i);
        break;
      }
      const [idx, kind, style] = fmt.slice(i + 1, j).split(",").map((s) => s.trim());
      const v = args[+idx];
      if (typeof v !== "number" || v !== v || (kind !== "number" && kind !== undefined)) out += kind === "date" || kind === "time" ? formatTime(num(v, 0), style || "yyyy-MM-dd", "UTC") : tostr(v, null, mintick);
      else if (!style) out += pattern(v, "#,##0.###");
      else if (style === "integer") out += pattern(Math.round(v), "#,##0");
      else if (style === "percent") out += `${pattern(Math.round(v * 100), "#,##0")}%`;
      else if (style === "currency") out += `$${pattern(v, "#,##0.00")}`;
      else out += pattern(v, style);
      i = j;
    } else out += ch;
  }
  return out;
}

const arr = (v: Value | undefined, e: Call): PArr => (v instanceof PArr ? v : fail(e.line, isNa(v) ? `${e.name}: the array is na` : `${e.name} needs an array but found a ${describe(v)}`));
function index(a: PArr, v: Value | undefined, e: Call, insert = false): number {
  let i = num(v, e.line);
  const n = a.v.length;
  if (i < 0 && i >= -n) i += n;
  if (!Number.isInteger(i) || i < 0 || i > (insert ? n : n - 1)) fail(e.line, `${e.name}: index ${num(v, e.line)} is out of bounds (size ${n})`);
  return i;
}
const nums = (a: PArr) => a.v.filter((y): y is number => typeof y === "number" && y === y);
const str = (v: Value | undefined, e: Call): string | null => text(v, e.line);
const S = (f: (s: string, a: Args, e: Call, x: Run) => Value) => (a: Args, x: Run, _s: unknown, e: Call): Value => {
  const s = str(a[0], e);
  return s === null ? NaN : f(s, a, e, x);
};
const newArr = (t: string, init: Value) => (a: Args, _x: Run, _s: unknown, e: Call) => {
  const n = a[0] === undefined ? 0 : num(a[0], e.line);
  if (!(n >= 0) || !Number.isInteger(n)) fail(e.line, `${e.name}: the size must be a whole number of at least 0`);
  return new PArr(Array.from({ length: n }, () => a[1] ?? init), t);
};
const stat = (f: (v: number[]) => number) => (a: Args, _x: Run, _s: unknown, e: Call) => {
  const v = nums(arr(a[0], e));
  return v.length ? f(v) : NaN;
};
export function medianOf(w: number[]): number {
  const s = w.slice().sort((p, q) => p - q);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

export const mean = (v: number[]) => v.reduce((s, y) => s + y, 0) / v.length;
const variance = (v: number[], biased: boolean) => {
  const m = mean(v);
  return v.reduce((s, y) => s + (y - m) ** 2, 0) / (biased ? v.length : v.length - 1);
};
const cmp = (desc: boolean) => (p: Value, q: Value) => {
  const r = typeof p === "string" && typeof q === "string" ? (p < q ? -1 : p > q ? 1 : 0) : (p as number) - (q as number);
  return desc ? -r : r;
};
const timeArg = (x: Run, v: Value | undefined, tz: Value | undefined, e: Call) => parts(num(v ?? x.c[x.bar].t * 1000, e.line), str(tz, e) ?? x.tz);
const timePart = (f: (p: ReturnType<typeof parts>) => number): Builtin => ({ p: "time ?timezone", int: true, f: (a, x, _s, e) => (isNa(a[0]) ? NaN : f(timeArg(x, a[0], a[1], e))) });

export const LIB: Record<string, Builtin> = {
  nz: { p: "source ?replacement", f: (a) => (isNa(a[0]) ? (a[1] ?? 0) : a[0]!) },
  bool: { p: "x", f: (a) => truthy(a[0]) },
  color: { p: "x", f: (a) => a[0] ?? NaN },
  string: { p: "x", f: (a) => a[0] ?? NaN },
  "math.round_to_mintick": { p: "number", f: (a, x, _s, e) => Math.round(num(a[0], e.line) / x.mintick) * x.mintick },
  "math.random": {
    p: "?min ?max ?seed",
    st: () => ({ s: NaN }),
    f: (a, _x, st, e) => {
      if (st.s !== st.s) st.s = a[2] === undefined ? 12345 : Math.abs(Math.trunc(num(a[2], e.line))) || 1;
      st.s = (st.s * 1103515245 + 12345) % 2147483648;
      const lo = a[0] === undefined ? 0 : num(a[0], e.line);
      const hi = a[1] === undefined ? 1 : num(a[1], e.line);
      return lo + (st.s / 2147483648) * (hi - lo);
    },
  },
  "color.new": {
    p: "color transp",
    f: (a, _x, _s, e) => (isColor(a[0]) ? a[0].slice(0, 7) + hex((100 - num(a[1], e.line)) * 2.55) : NaN),
  },
  "color.rgb": {
    p: "red green blue ?transp",
    f: (a, _x, _s, e) => {
      const [r, g, b] = [0, 1, 2].map((k) => num(a[k], e.line));
      return `#${hex(r)}${hex(g)}${hex(b)}${hex((100 - (a[3] === undefined ? 0 : num(a[3], e.line))) * 2.55)}`;
    },
  },
  "color.r": { p: "color", f: (a) => (isColor(a[0]) ? rgba(a[0])[0] : NaN) },
  "color.g": { p: "color", f: (a) => (isColor(a[0]) ? rgba(a[0])[1] : NaN) },
  "color.b": { p: "color", f: (a) => (isColor(a[0]) ? rgba(a[0])[2] : NaN) },
  "color.t": { p: "color", f: (a) => (isColor(a[0]) ? round(100 - rgba(a[0])[3] / 2.55, 2) : NaN) },
  "color.from_gradient": {
    p: "value bottom_value top_value bottom_color top_color",
    f: (a, _x, _s, e) => {
      const [v, lo, hi] = [0, 1, 2].map((k) => num(a[k], e.line));
      if (v !== v || !isColor(a[3]) || !isColor(a[4])) return NaN;
      const t = hi === lo ? 1 : Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
      const p = rgba(a[3]);
      const q = rgba(a[4]);
      return `#${p.map((c, k) => hex(c + (q[k] - c) * t)).join("")}`;
    },
  },
  "str.tostring": { p: "value ?format", f: (a, x, _s, e) => tostr(a[0], str(a[1], e), x.mintick) },
  "str.tonumber": { p: "string", f: S((s) => (/^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(s) ? Number(s) : NaN)) },
  "str.length": { p: "string", int: true, f: S((s) => s.length) },
  "str.contains": { p: "source str", f: S((s, a, e) => s.includes(str(a[1], e) ?? "\u0000")) },
  "str.startswith": { p: "source str", f: S((s, a, e) => s.startsWith(str(a[1], e) ?? "\u0000")) },
  "str.endswith": { p: "source str", f: S((s, a, e) => s.endsWith(str(a[1], e) ?? "\u0000")) },
  "str.pos": { p: "source str", int: true, f: S((s, a, e) => ((i) => (i < 0 ? NaN : i))(s.indexOf(str(a[1], e) ?? "\u0000"))) },
  "str.substring": { p: "source begin_pos ?end_pos", f: S((s, a, e) => s.substring(num(a[1], e.line), a[2] === undefined ? undefined : num(a[2], e.line))) },
  "str.replace": {
    p: "source target replacement ?occurrence",
    f: S((s, a, e) => {
      const t = str(a[1], e) ?? "";
      const r = str(a[2], e) ?? "";
      let n = a[3] === undefined ? 0 : num(a[3], e.line);
      let at = -1;
      do at = s.indexOf(t, at + 1);
      while (at >= 0 && n-- > 0);
      return at < 0 || !t ? s : s.slice(0, at) + r + s.slice(at + t.length);
    }),
  },
  "str.replace_all": { p: "source target replacement", f: S((s, a, e) => ((t) => (t ? s.split(t).join(str(a[2], e) ?? "") : s))(str(a[1], e) ?? "")) },
  "str.lower": { p: "source", f: S((s) => s.toLowerCase()) },
  "str.upper": { p: "source", f: S((s) => s.toUpperCase()) },
  "str.trim": { p: "source", f: S((s) => s.trim()) },
  "str.split": { p: "string separator", f: S((s, a, e) => new PArr(s.split(str(a[1], e) ?? ""), "string")) },
  "str.repeat": { p: "source repeat ?separator", f: S((s, a, e) => Array.from({ length: Math.max(0, num(a[1], e.line)) }, () => s).join(str(a[2], e) ?? "")) },
  "str.match": {
    p: "source regex",
    f: S((s, a, e) => {
      try {
        return new RegExp(str(a[1], e) ?? "").exec(s)?.[0] ?? "";
      } catch {
        return fail(e.line, "str.match: the regular expression is not valid");
      }
    }),
  },
  "str.format": { p: "*", f: (a, x, _s, e) => messageFormat(str(a[0], e) ?? "", a.slice(1), x.mintick) },
  ...Object.fromEntries(
    (["info", "warning", "error"] as const).map((level): [string, Builtin] => [
      `log.${level}`,
      {
        p: "*",
        f: (a, x, _s, e) => {
          if (x.htf) return NaN;
          const message = a.length > 1 || typeof a[0] === "string" || isNa(a[0]) ? messageFormat(str(a[0], e) ?? "", a.slice(1), x.mintick) : tostr(a[0], null, x.mintick);
          const logs = x.logs;
          logs.push({ level, bar: x.bar, time: (x.c[x.bar]?.t ?? NaN) * 1000, message } satisfies LogRec);
          if (logs.length > 2000) logs.splice(0, logs.length - 1000);
          return NaN;
        },
      },
    ]),
  ),
  "str.format_time": { p: "time ?format ?timezone", f: (a, x, _s, e) => (isNa(a[0]) ? NaN : formatTime(num(a[0], e.line), str(a[1], e) ?? "yyyy-MM-dd'T'HH:mm:ssZ", str(a[2], e) ?? x.tz)) },
  year: timePart((p) => p.y),
  month: timePart((p) => p.mo),
  dayofmonth: timePart((p) => p.d),
  dayofweek: timePart((p) => p.dow),
  hour: timePart((p) => p.h),
  minute: timePart((p) => p.mi),
  second: timePart((p) => p.s),
  weekofyear: timePart(isoWeek),
  timestamp: {
    p: "*",
    int: true,
    f: (a, x, _s, e) => {
      if (typeof a[0] === "string" && a.length === 1) {
        const t = parseDate(a[0]);
        return t === t ? t : fail(e.line, `timestamp: cannot read the date '${a[0]}'`);
      }
      const tz = typeof a[0] === "string" ? a[0] : x.tz;
      const n = (typeof a[0] === "string" ? a.slice(1) : a).map((v) => num(v, e.line));
      if (n.length < 3) fail(e.line, "timestamp needs a year, a month and a day");
      return n.some((v) => v !== v) ? NaN : toUtc(tz, n[0], n[1], n[2], n[3] ?? 0, n[4] ?? 0, n[5] ?? 0);
    },
  },
  "array.from": { p: "*", f: (a) => new PArr(a.map((v) => v ?? NaN), typeof a[0] === "string" ? "string" : typeof a[0] === "boolean" ? "bool" : "float") },
  "array.new_float": { p: "?size ?initial_value", f: newArr("float", NaN) },
  "array.new_int": { p: "?size ?initial_value", f: newArr("int", NaN) },
  "array.new_bool": { p: "?size ?initial_value", f: newArr("bool", false) },
  "array.new_string": { p: "?size ?initial_value", f: newArr("string", NaN) },
  "array.new_color": { p: "?size ?initial_value", f: newArr("color", NaN) },
  "array.new_line": { p: "?size ?initial_value", f: newArr("line", NaN) },
  "array.new_label": { p: "?size ?initial_value", f: newArr("label", NaN) },
  "array.new_box": { p: "?size ?initial_value", f: newArr("box", NaN) },
  "array.new_table": { p: "?size ?initial_value", f: newArr("table", NaN) },
  "array.new_linefill": { p: "?size ?initial_value", f: newArr("linefill", NaN) },
  "array.new": { p: "?size ?initial_value", f: (a, x, s, e) => newArr(e.targ ?? "float", e.targ === "bool" ? false : NaN)(a, x, s, e) },
  "array.size": { p: "id", int: true, f: (a, _x, _s, e) => arr(a[0], e).v.length },
  "array.push": { p: "id value", f: (a, _x, _s, e) => (arr(a[0], e).v.push(a[1] ?? NaN), NaN) },
  "array.unshift": { p: "id value", f: (a, _x, _s, e) => (arr(a[0], e).v.unshift(a[1] ?? NaN), NaN) },
  "array.pop": { p: "id", f: (a, _x, _s, e) => ((v) => (v.length ? v.pop()! : fail(e.line, `${e.name}: the array is empty`)))(arr(a[0], e).v) },
  "array.shift": { p: "id", f: (a, _x, _s, e) => ((v) => (v.length ? v.shift()! : fail(e.line, `${e.name}: the array is empty`)))(arr(a[0], e).v) },
  "array.insert": { p: "id index value", f: (a, _x, _s, e) => ((r) => (r.v.splice(index(r, a[1], e, true), 0, a[2] ?? NaN), NaN))(arr(a[0], e)) },
  "array.remove": { p: "id index", f: (a, _x, _s, e) => ((r) => r.v.splice(index(r, a[1], e), 1)[0])(arr(a[0], e)) },
  "array.clear": { p: "id", f: (a, _x, _s, e) => ((arr(a[0], e).v.length = 0), NaN) },
  "array.get": { p: "id index", f: (a, _x, _s, e) => ((r) => r.v[index(r, a[1], e)])(arr(a[0], e)) },
  "array.set": { p: "id index value", f: (a, _x, _s, e) => ((r) => ((r.v[index(r, a[1], e)] = a[2] ?? NaN), NaN))(arr(a[0], e)) },
  "array.first": { p: "id", f: (a, _x, _s, e) => ((r) => (r.v.length ? r.v[0] : fail(e.line, `${e.name}: the array is empty`)))(arr(a[0], e)) },
  "array.last": { p: "id", f: (a, _x, _s, e) => ((r) => (r.v.length ? r.v[r.v.length - 1] : fail(e.line, `${e.name}: the array is empty`)))(arr(a[0], e)) },
  // shortcut: array.slice returns a copy, not a live view; upgrade if scripts rely on writes through the slice
  "array.slice": { p: "id index_from ?index_to", f: (a, _x, _s, e) => ((r) => new PArr(r.v.slice(index(r, a[1], e, true), a[2] === undefined ? undefined : index(r, a[2], e, true)), r.t))(arr(a[0], e)) },
  "array.copy": { p: "id", f: (a, _x, _s, e) => ((r) => new PArr(r.v.slice(), r.t))(arr(a[0], e)) },
  "array.concat": { p: "id1 id2", f: (a, _x, _s, e) => ((r) => (r.v.push(...arr(a[1], e).v), r))(arr(a[0], e)) },
  "array.fill": {
    p: "id value ?index_from ?index_to",
    f: (a, _x, _s, e) => {
      const r = arr(a[0], e);
      r.v.fill(a[1] ?? NaN, a[2] === undefined ? 0 : index(r, a[2], e, true), a[3] === undefined ? r.v.length : index(r, a[3], e, true));
      return NaN;
    },
  },
  "array.reverse": { p: "id", f: (a, _x, _s, e) => (arr(a[0], e).v.reverse(), NaN) },
  "array.sort": { p: "id ?order", f: (a, _x, _s, e) => (arr(a[0], e).v.sort(cmp(a[1] === "descending")), NaN) },
  "array.sort_indices": {
    p: "id ?order",
    f: (a, _x, _s, e) => {
      const v = arr(a[0], e).v;
      const c = cmp(a[1] === "descending");
      return new PArr(
        v.map((_, i) => i).sort((p, q) => c(v[p], v[q])),
        "int",
      );
    },
  },
  "array.includes": { p: "id value", f: (a, _x, _s, e) => arr(a[0], e).v.includes(a[1] ?? NaN) },
  "array.indexof": { p: "id value", int: true, f: (a, _x, _s, e) => arr(a[0], e).v.indexOf(a[1] ?? NaN) },
  "array.lastindexof": { p: "id value", int: true, f: (a, _x, _s, e) => arr(a[0], e).v.lastIndexOf(a[1] ?? NaN) },
  "array.binary_search": {
    p: "id val",
    int: true,
    f: (a, _x, _s, e) => {
      const v = arr(a[0], e).v as number[];
      const t = num(a[1], e.line);
      let lo = 0;
      let hi = v.length - 1;
      while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (v[m] === t) return m;
        if (v[m] < t) lo = m + 1;
        else hi = m - 1;
      }
      return -1;
    },
  },
  "array.sum": { p: "id", f: stat((v) => v.reduce((s, y) => s + y, 0)) },
  "array.avg": { p: "id", f: stat(mean) },
  "array.min": { p: "id ?nth", f: (a, _x, _s, e) => ((v) => v[a[1] === undefined ? 0 : num(a[1], e.line)] ?? NaN)(nums(arr(a[0], e)).sort((p, q) => p - q)) },
  "array.max": { p: "id ?nth", f: (a, _x, _s, e) => ((v) => v[a[1] === undefined ? 0 : num(a[1], e.line)] ?? NaN)(nums(arr(a[0], e)).sort((p, q) => q - p)) },
  "array.median": { p: "id", f: stat(medianOf) },
  "array.mode": { p: "id", f: stat(modeOf) },
  "array.range": { p: "id", f: stat((v) => Math.max(...v) - Math.min(...v)) },
  "array.stdev": { p: "id ?biased", f: (a, x, s, e) => stat((v) => Math.sqrt(variance(v, a[1] !== false)))(a, x, s, e) },
  "array.variance": { p: "id ?biased", f: (a, x, s, e) => stat((v) => variance(v, a[1] !== false))(a, x, s, e) },
  "array.join": { p: "id ?separator", f: (a, x, _s, e) => arr(a[0], e).v.map((v) => tostr(v, null, x.mintick)).join(str(a[1], e) ?? "") },
  "array.abs": { p: "id", f: (a, _x, _s, e) => ((r) => new PArr(r.v.map((v) => (typeof v === "number" ? Math.abs(v) : v)), r.t))(arr(a[0], e)) },
};
