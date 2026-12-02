import { color, Draw, isNa, num, PArr, text, type Args, type Run, type Value } from "./pineBase";
import type { Call } from "./pineParse";
import type { Builtin } from "./pineTa";

type Kind = Draw["kind"];
type Field = "x1" | "y1" | "x2" | "y2" | "xloc" | "yloc" | "text" | "color" | "textcolor" | "bgcolor" | "style" | "size" | "width" | "extend";

export const KINDS: Kind[] = ["label", "line", "box"];
export const MAX_DRAWS = 500;
export const DEFAULT_DRAWS = 50;

const NUMS = new Set<Field>(["x1", "y1", "x2", "y2", "width"]);
const COLS = new Set<Field>(["color", "textcolor", "bgcolor"]);

function add(x: Run, d: Draw): Draw {
  const o = x.out;
  if (!o || x.htf) return d;
  o.draws.push(d);
  let n = 0;
  for (const q of o.draws) if (q.kind === d.kind) n++;
  if (n > o.max[d.kind]) {
    const k = o.draws.findIndex((q) => q.kind === d.kind);
    o.draws[k].dead = true;
    o.draws.splice(k, 1);
  }
  return d;
}

function remove(x: Run, d: Draw): void {
  d.dead = true;
  const o = x.out;
  const k = o ? o.draws.indexOf(d) : -1;
  if (k >= 0) o!.draws.splice(k, 1);
}

const obj = (v: Value | undefined): Draw | null => (v instanceof Draw && !v.dead ? v : null);

function set(d: Draw, f: Field, v: Value | undefined, e: Call): void {
  if (NUMS.has(f)) (d[f] as number) = num(v, e.line);
  else if (COLS.has(f)) (d[f] as string | null) = color(v) ?? "";
  else (d[f] as string) = isNa(v) ? "" : String(v);
}

const str = (v: Value | undefined, e: Call, d: string) => text(v, e.line) ?? d;
const opt = (v: Value | undefined, d: string) => (typeof v === "string" ? v : d);
const col = (v: Value | undefined) => (v === undefined ? null : (color(v) ?? ""));
const n = (v: Value | undefined, e: Call, d: number) => (v === undefined ? d : num(v, e.line));

const setter = (p: string, fields: Field[]): Builtin => ({
  p: `id ${p}`,
  f: (a, _x, _s, e) => {
    const d = obj(a[0]);
    if (d) fields.forEach((f, k) => a[k + 1] !== undefined && set(d, f, a[k + 1], e));
    return NaN;
  },
});

const getter = (f: Field): Builtin => ({ p: "id", int: f === "x1" || f === "x2", f: (a) => obj(a[0])?.[f] ?? NaN });

const copy: Builtin = {
  p: "id",
  f: (a, x) => {
    const d = obj(a[0]);
    return d ? add(x, Object.assign(new Draw(d.kind, 0, 0, 0, 0), d, { dead: false })) : NaN;
  },
};

const del: Builtin = {
  p: "id",
  f: (a, x) => {
    const d = obj(a[0]);
    if (d) remove(x, d);
    return NaN;
  },
};

export const DRAW: Record<string, Builtin> = {
  "label.new": {
    p: "x y ?text ?xloc ?yloc ?color ?style ?textcolor ?size ?textalign ?tooltip ?text_font_family ?force_overlay ?text_formatting",
    f: (a: Args, x, _s, e) => add(x, new Draw("label", num(a[0], e.line), num(a[1], e.line), NaN, NaN, opt(a[3], "bar_index"), opt(a[4], "price"), str(a[2], e, ""), col(a[5]), col(a[7]), null, opt(a[6], "style_label_down"), opt(a[8], "normal"))),
  },
  "line.new": {
    p: "x1 y1 x2 y2 ?xloc ?extend ?color ?style ?width ?force_overlay",
    f: (a, x, _s, e) => add(x, new Draw("line", num(a[0], e.line), num(a[1], e.line), num(a[2], e.line), num(a[3], e.line), opt(a[4], "bar_index"), "price", "", col(a[6]), null, null, opt(a[7], "style_solid"), "normal", n(a[8], e, 1), opt(a[5], "none"))),
  },
  "box.new": {
    p: "left top right bottom ?border_color ?border_width ?border_style ?extend ?xloc ?bgcolor ?text ?text_size ?text_color ?text_halign ?text_valign ?text_wrap ?text_font_family ?force_overlay ?text_formatting",
    f: (a, x, _s, e) => add(x, new Draw("box", num(a[0], e.line), num(a[1], e.line), num(a[2], e.line), num(a[3], e.line), opt(a[8], "bar_index"), "price", str(a[10], e, ""), col(a[4]), col(a[12]), col(a[9]), opt(a[6], "style_solid"), opt(a[11], "auto"), n(a[5], e, 1), opt(a[7], "none"))),
  },
  "label.set_x": setter("x", ["x1"]),
  "label.set_y": setter("y", ["y1"]),
  "label.set_xy": setter("x y", ["x1", "y1"]),
  "label.set_text": setter("text", ["text"]),
  "label.set_color": setter("color", ["color"]),
  "label.set_textcolor": setter("textcolor", ["textcolor"]),
  "label.set_style": setter("style", ["style"]),
  "label.set_size": setter("size", ["size"]),
  "label.set_xloc": setter("x xloc", ["x1", "xloc"]),
  "label.set_yloc": setter("yloc", ["yloc"]),
  "label.get_x": getter("x1"),
  "label.get_y": getter("y1"),
  "label.get_text": { p: "id", f: (a) => obj(a[0])?.text ?? NaN },
  "line.set_x1": setter("x", ["x1"]),
  "line.set_y1": setter("y", ["y1"]),
  "line.set_x2": setter("x", ["x2"]),
  "line.set_y2": setter("y", ["y2"]),
  "line.set_xy1": setter("x y", ["x1", "y1"]),
  "line.set_xy2": setter("x y", ["x2", "y2"]),
  "line.set_xloc": setter("x1 x2 xloc", ["x1", "x2", "xloc"]),
  "line.set_color": setter("color", ["color"]),
  "line.set_width": setter("width", ["width"]),
  "line.set_style": setter("style", ["style"]),
  "line.set_extend": setter("extend", ["extend"]),
  "line.get_x1": getter("x1"),
  "line.get_y1": getter("y1"),
  "line.get_x2": getter("x2"),
  "line.get_y2": getter("y2"),
  "line.get_price": {
    p: "id x",
    f: (a, _x, _s, e) => {
      const d = obj(a[0]);
      const at = num(a[1], e.line);
      return d && d.x2 !== d.x1 ? d.y1 + ((d.y2 - d.y1) * (at - d.x1)) / (d.x2 - d.x1) : NaN;
    },
  },
  "box.set_left": setter("left", ["x1"]),
  "box.set_top": setter("top", ["y1"]),
  "box.set_right": setter("right", ["x2"]),
  "box.set_bottom": setter("bottom", ["y2"]),
  "box.set_lefttop": setter("left top", ["x1", "y1"]),
  "box.set_rightbottom": setter("right bottom", ["x2", "y2"]),
  "box.set_border_color": setter("color", ["color"]),
  "box.set_bgcolor": setter("color", ["bgcolor"]),
  "box.set_border_width": setter("width", ["width"]),
  "box.set_border_style": setter("style", ["style"]),
  "box.set_extend": setter("extend", ["extend"]),
  "box.set_text": setter("text", ["text"]),
  "box.set_text_color": setter("text_color", ["textcolor"]),
  "box.set_text_size": setter("text_size", ["size"]),
  "box.get_left": getter("x1"),
  "box.get_top": getter("y1"),
  "box.get_right": getter("x2"),
  "box.get_bottom": getter("y2"),
  ...Object.fromEntries(KINDS.flatMap((k) => [[`${k}.delete`, del], [`${k}.copy`, copy]])),
};

export function liveDraws(x: Run, kind: string): PArr {
  return new PArr(x.out ? x.out.draws.filter((d) => d.kind === kind) : [], kind);
}

export function drawMethod(m: string, args: number): string | null {
  const names = KINDS.map((k) => `${k}.${m}`).filter((k) => DRAW[k]);
  return names.find((k) => DRAW[k].p.split(" ").filter((p) => p[0] !== "?").length === args + 1) ?? names[0] ?? null;
}
