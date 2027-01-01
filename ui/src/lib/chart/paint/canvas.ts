import type { Line } from "../../types";
import type { Series } from "../../studies/studies";
import { boxPen, columnBoxes, columnPen } from "../decimate";
import { panes } from "../paneStore.svelte";
import { scaleLabel } from "../scale";
import type { Geo, Scene } from "./scene";

export function valueAt(align: number[], line: Line, i: number): number | null {
  const k = align[i];
  return k == null || k < 0 ? null : (line.values[k] ?? null);
}

export function clipPlot(scene: Scene, ctx: CanvasRenderingContext2D) {
  const { PAD, height } = scene;
  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD.l - 4, 0, scene.geo.plotW + 8, height);
  ctx.clip();
}

export const dense = (g: Geo) => g.step * (window.devicePixelRatio || 1) < 1;

export function traceLine(ctx: CanvasRenderingContext2D, g: Geo, solid: boolean, trace: (pen: { to(x: number, y: number): void; lift(): void }) => void) {
  const dpr = window.devicePixelRatio || 1;
  if (solid && dense(g)) {
    const fill = ctx.fillStyle;
    ctx.fillStyle = ctx.strokeStyle;
    trace(boxPen(ctx, dpr, ctx.lineWidth));
    ctx.fillStyle = fill;
    return;
  }
  ctx.beginPath();
  trace(columnPen(ctx, dpr));
  ctx.stroke();
}

export function fillBetween(ctx: CanvasRenderingContext2D, g: Geo, a: (i: number) => number | null, b: (i: number) => number | null) {
  if (dense(g)) {
    const boxes = columnBoxes(ctx, window.devicePixelRatio || 1);
    for (let i = g.from; i <= g.to; i++) {
      const [p, q] = [a(i), b(i)];
      if (p == null || q == null) boxes.flush();
      else boxes.add(g.x(i), g.y(p), g.y(q));
    }
    boxes.flush();
    return;
  }
  let from = g.from;
  for (let i = g.from; i <= g.to + 1; i++) {
    if (i <= g.to && a(i) != null && b(i) != null) continue;
    if (i - from > 1) {
      ctx.beginPath();
      for (let k = from; k < i; k++) ctx.lineTo(g.x(k), g.y(a(k)!));
      for (let k = i - 1; k >= from; k--) ctx.lineTo(g.x(k), g.y(b(k)!));
      ctx.closePath();
      ctx.fill();
    }
    from = i + 1;
  }
}

export function fillBand(ctx: CanvasRenderingContext2D, g: Geo, a: Series, b: Series, keep: (a: number, b: number) => boolean = () => true) {
  const boxes = dense(g) ? columnBoxes(ctx, window.devicePixelRatio || 1) : null;
  if (!boxes) ctx.beginPath();
  for (let i = Math.max(1, g.i0); i <= Math.min(a.length - 1, g.j1 + 1); i++) {
    const a0 = a[i - 1], a1 = a[i], b0 = b[i - 1], b1 = b[i];
    if (a0 == null || a1 == null || b0 == null || b1 == null || !keep(a1, b1)) continue;
    if (boxes) {
      boxes.add(g.x(i), g.y(a1), g.y(b1));
      continue;
    }
    ctx.moveTo(g.x(i - 1), g.y(a0));
    ctx.lineTo(g.x(i), g.y(a1));
    ctx.lineTo(g.x(i), g.y(b1));
    ctx.lineTo(g.x(i - 1), g.y(b0));
  }
  if (boxes) boxes.flush();
  else ctx.fill();
}

export function bars(ctx: CanvasRenderingContext2D, g: Geo, y: (v: number) => number, value: (i: number) => number | null) {
  const zero = y(0);
  const w = g.step * 0.6;
  const boxes = w < 1 ? columnBoxes(ctx, window.devicePixelRatio || 1) : null;
  for (let i = g.i0; i <= g.i1; i++) {
    const val = value(i);
    if (val == null) continue;
    const top = y(val);
    if (boxes) boxes.add(g.x(i), top, zero);
    else ctx.fillRect(g.x(i) - g.step * 0.3, Math.min(top, zero), w, Math.abs(top - zero));
  }
  boxes?.flush();
}

/** Strokes a series in two parts: dashed during warm-up, solid after. */
export function strokeLine(scene: Scene, ctx: CanvasRenderingContext2D, line: Line, y: (v: number) => number, g: Geo) {
  const at = scene.align;
  const { values } = line;
  for (const warm of [true, false]) {
    ctx.setLineDash(warm ? [3, 3] : []);
    traceLine(ctx, g, !warm, (pen) => {
      for (let i = g.from; i <= g.to; i++) {
        const k = at[i];
        const val = k == null || k < 0 ? null : (values[k] ?? null);
        if (val == null || (y === g.y && g.scale === "log" && val <= 0) || (warm ? k > line.full_from : k < line.full_from)) pen.lift();
        else pen.to(g.x(i), y(val));
      }
      pen.lift();
    });
  }
  ctx.setLineDash([]);
}

export function dotRow(ctx: CanvasRenderingContext2D, g: Geo, values: Series, y: (v: number) => number) {
  const small = dense(g);
  if (!small) ctx.beginPath();
  let last = -Infinity;
  for (let i = Math.max(0, g.i0); i <= g.i1; i++) {
    const val = values[i];
    if (val == null) continue;
    const x = g.x(i);
    if (small) {
      if (x - last < 1) continue;
      last = x;
      ctx.fillRect(x - 1.3, y(val) - 1.3, 2.6, 2.6);
      continue;
    }
    ctx.moveTo(x + 1.5, y(val));
    ctx.arc(x, y(val), 1.5, 0, Math.PI * 2);
  }
  if (!small) ctx.fill();
}

export function labelWidth(scene: Scene, ctx: CanvasRenderingContext2D, text: string): number {
  let w = scene.ink.widths.get(text);
  if (w === undefined) scene.ink.widths.set(text, (w = ctx.measureText(text).width));
  return w;
}

export function hoverBox(ctx: CanvasRenderingContext2D, v: (name: string) => string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = v("--tooltip-bg");
  ctx.strokeStyle = v("--faint");
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = v("--text");
}

/** Tag on the price axis, like the crosshair's. */
export function axisTag(scene: Scene, ctx: CanvasRenderingContext2D, y: number, text: string, bg: string, fg: string) {
  const { width, PAD } = scene;
  ctx.fillStyle = bg;
  ctx.fillRect(width - PAD.r + 2, y - 8, PAD.r - 4, 16);
  ctx.fillStyle = fg;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width - PAD.r + 6, y);
}

export function plot(ctx: CanvasRenderingContext2D, g: Geo, values: (number | null)[], y: (v: number) => number, step = false) {
  traceLine(ctx, g, !ctx.getLineDash().length, (pen) => {
    let prev: number | null = null;
    for (let i = Math.max(0, g.i0 - 1); i <= Math.min(values.length - 1, g.j1 + 1); i++) {
      const val = values[i];
      if (val == null || !Number.isFinite(val)) { pen.lift(); prev = null; continue; }
      if (step && prev != null && prev !== val) pen.to(g.x(i), y(prev));
      pen.to(g.x(i), y(val));
      prev = val;
    }
    pen.lift();
  });
}

export function leftLabel(t: number, g: Geo) {
  return panes.left === "percent" ? scaleLabel(t, "percent", g.base) : g.label(t);
}
