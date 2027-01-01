import type { PineFill, PineIndicator } from "../../pine/pine";
import { type PineStyles, tint as pineTint, shown } from "../../pine/pineStyle";
import { drawPineTables } from "../../pine/pineTable";
import { plot } from "./canvas";
import type { Geo, Scene } from "./scene";

export function pineValues(out: PineIndicator, at: number, st: PineStyles): (number | null)[] {
  return out.plots.filter((p, k) => p.linewidth > 0 && shown(st, `plot:${k}`)).map((p) => p.values[at]);
}

function pineShape(ctx: CanvasRenderingContext2D, shape: string, x: number, y: number, r: number) {
  ctx.beginPath();
  if (shape === "cross" || shape === "xcross") {
    const d = shape === "cross" ? [[r, 0], [0, r]] : [[r, r], [r, -r]];
    for (const [dx, dy] of d) {
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
    }
    return ctx.stroke();
  }
  if (shape === "circle") ctx.arc(x, y, r, 0, Math.PI * 2);
  else if (shape === "square" || shape === "flag" || shape.startsWith("label")) ctx.rect(x - r, y - r, r * 2, r * 2);
  else {
    const pts = shape === "diamond" ? [[0, -r], [r, 0], [0, r], [-r, 0]] : shape.endsWith("down") ? [[-r, -r], [r, -r], [0, r]] : [[0, -r], [r, r], [-r, r]];
    pts.forEach(([dx, dy], k) => (k ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy)));
    ctx.closePath();
  }
  ctx.fill();
}

// shortcut: barcolor repaints candle bodies only and opaque fills are softened because they draw over the candles, draw them under the price when exact TradingView layering matters
export function drawPine(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, out: PineIndicator, y: (val: number) => number, top: number, h: number, st: PineStyles): string {
  const { candles, PAD, width } = scene;
  const a = Math.max(0, g.i0);
  const b = Math.min(candles.length - 1, g.i1);
  const soft = (c: string) => (c.length === 7 ? 0.25 : 1);
  let first: string | null = null;
  ctx.save();
  if (out.bg && shown(st, "bg")) {
    for (let i = a; i <= b; i++) {
      const c = out.bg[i];
      if (!c) continue;
      ctx.globalAlpha = soft(c);
      ctx.fillStyle = c;
      const x0 = Math.round(g.x(i) - g.step / 2);
      ctx.fillRect(x0, top, Math.round(g.x(i) + g.step / 2) - x0, h);
    }
  }
  const band = (p: (i: number) => number | null, q: (i: number) => number | null, color: (i: number) => string | null | undefined) => {
    for (let i = Math.max(1, a); i <= b; i++) {
      const c = color(i);
      const [p0, p1, q0, q1] = [p(i - 1), p(i), q(i - 1), q(i)];
      if (!c || p0 == null || p1 == null || q0 == null || q1 == null) continue;
      ctx.globalAlpha = soft(c);
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(g.x(i - 1), y(p0));
      ctx.lineTo(g.x(i), y(p1));
      ctx.lineTo(g.x(i), y(q1));
      ctx.lineTo(g.x(i - 1), y(q0));
      ctx.fill();
    }
  };
  const side = (r: PineFill["from"]) => ("plot" in r ? (i: number) => out.plots[r.plot]?.values[i] ?? null : () => out.lines[r.line]?.price ?? null);
  out.fills.forEach((f, k) => {
    const set = pineTint(st, `fill:${k}`);
    if (shown(st, `fill:${k}`)) band(side(f.from), side(f.to), (i) => set ?? (f.colors ? f.colors[i] : f.color));
  });
  ctx.globalAlpha = 1;
  out.lines.forEach((l, k) => {
    if (!shown(st, `line:${k}`)) return;
    ctx.setLineDash(l.style === "solid" ? [] : l.style === "dotted" ? [2, 3] : [6, 4]);
    ctx.strokeStyle = pineTint(st, `line:${k}`) ?? l.color ?? v("--muted");
    ctx.beginPath();
    ctx.moveTo(PAD.l, Math.round(y(l.price)) + 0.5);
    ctx.lineTo(width - PAD.r, Math.round(y(l.price)) + 0.5);
    ctx.stroke();
  });
  ctx.setLineDash([]);
  out.plots.forEach((p, k) => {
    const key = `plot:${k}`;
    if (!shown(st, key) || !(p.linewidth > 0)) return;
    const set = pineTint(st, key);
    const base = set ?? p.color ?? v(`--ma-${(k % 5) + 1}`);
    const colors = set ? undefined : p.colors;
    const col = (i: number) => (colors ? colors[i] : base);
    first ??= base;
    if (p.bars || p.style === "circles" || p.style === "cross") {
      const w = p.style === "histogram" ? Math.max(1, Math.min(2, g.step * 0.6)) : Math.max(1, g.step * 0.6);
      ctx.globalAlpha = p.bars ? 0.6 : 1;
      for (let i = a; i <= b; i++) {
        const value = p.values[i];
        const c = col(i);
        if (value == null || !c) continue;
        ctx.fillStyle = ctx.strokeStyle = c;
        if (p.bars) ctx.fillRect(g.x(i) - w / 2, Math.min(y(value), y(p.histbase)), w, Math.abs(y(value) - y(p.histbase)));
        else pineShape(ctx, p.style === "cross" ? "cross" : "circle", g.x(i), y(value), 1 + p.linewidth);
      }
      ctx.globalAlpha = 1;
      return;
    }
    if (p.style === "area") band((i) => p.values[i], () => p.histbase, (i) => { const c = col(i); return c ? c.slice(0, 7) : c; });
    ctx.globalAlpha = 1;
    ctx.lineWidth = p.linewidth;
    const stepped = p.style === "stepline";
    if (!colors) {
      ctx.strokeStyle = base;
      plot(ctx, g, p.values, y, stepped);
    } else {
      const last = Math.min(p.values.length - 1, g.j1 + 1);
      for (let i = Math.max(1, a); i <= last; ) {
        let j = i;
        while (j < last && colors[j + 1] === colors[i]) j++;
        if (colors[i]) {
          ctx.strokeStyle = colors[i]!;
          plot(ctx, { ...g, i0: i, j1: j - 1 }, p.values, y, stepped);
        }
        i = j + 1;
      }
    }
    ctx.lineWidth = 1;
  });
  if (out.barcolors && out.overlay && shown(st, "barcolor")) {
    const bw = Math.max(1, g.step * 0.65);
    for (let i = a; i <= b; i++) {
      const c = out.barcolors[i];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(g.x(i) - bw / 2, Math.min(y(candles[i].o), y(candles[i].c)), bw, Math.max(1, Math.abs(y(candles[i].o) - y(candles[i].c))));
    }
  }
  ctx.font = `10px ${v("--font")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  out.marks.forEach((m, k) => {
    const key = `mark:${k}`;
    if (!shown(st, key)) return;
    const r = ({ tiny: 3, small: 4, normal: 5, large: 7, huge: 9 } as Record<string, number>)[m.size] ?? 4;
    for (const pt of m.points) {
      if (pt.i < a || pt.i > b) continue;
      const above = m.kind === "arrow" ? pt.up === false : m.location === "abovebar" || m.location === "top";
      const edge = above ? top + r + 3 : top + h - r - 3;
      const py = m.location === "absolute" ? (pt.price != null ? y(pt.price) : NaN) : !out.overlay || m.location === "top" || m.location === "bottom" ? edge : above ? y(candles[pt.i].h) - r - 4 : y(candles[pt.i].l) + r + 4;
      if (!Number.isFinite(py)) continue;
      ctx.fillStyle = ctx.strokeStyle = pineTint(st, key) ?? pt.color ?? v("--accent");
      if (m.kind === "char") ctx.fillText(m.shape, g.x(pt.i), py);
      else pineShape(ctx, m.kind === "arrow" ? (above ? "triangledown" : "triangleup") : m.shape, g.x(pt.i), py, r);
      if (m.text) ctx.fillText(m.text, g.x(pt.i), py + (above ? -r - 7 : r + 7));
    }
  });
  if (out.drawings.length) pineDrawings(scene, ctx, g, v, out, y, top, h, st);
  if (out.tables.length) drawPineTables(ctx, out.tables, { l: PAD.l, t: top, r: width - PAD.r, b: top + h }, v("--font"), v("--text"));
  ctx.restore();
  return first ?? v("--ma-1");
}

function pineDrawings(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, out: PineIndicator, y: (val: number) => number, top: number, h: number, st: PineStyles) {
  const { PAD, width } = scene;
  const left = PAD.l;
  const right = width - PAD.r;
  const accent = v("--accent");
  const font = (size: string) => ({ tiny: 8, small: 10, large: 14, huge: 18 } as Record<string, number>)[size] ?? 11;
  const dash = (style: string) => ctx.setLineDash(style.endsWith("dashed") ? [6, 4] : style.endsWith("dotted") ? [2, 3] : []);
  const reach = (x1: number, y1: number, x2: number, y2: number, extend: string): [number, number, number, number] => {
    if (x1 === x2 || extend === "none") return [x1, y1, x2, y2];
    const k = (y2 - y1) / (x2 - x1);
    const [ax, ay, bx, by] = x1 < x2 ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
    const l = extend === "left" || extend === "both" ? left : ax;
    const r = extend === "right" || extend === "both" ? right : bx;
    return [l, ay + k * (l - ax), r, by + k * (r - bx)];
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, right - left, h);
  ctx.clip();
  for (const d of out.drawings) {
    if (!shown(st, `draw:${d.kind}`) || !Number.isFinite(d.x1) || !Number.isFinite(d.y1)) continue;
    const x1 = g.x(d.x1);
    const y1 = y(d.y1);
    if (d.kind === "line" || d.kind === "box") {
      if (!Number.isFinite(d.x2) || !Number.isFinite(d.y2)) continue;
      const x2 = g.x(d.x2);
      const y2 = y(d.y2);
      ctx.lineWidth = d.width;
      ctx.strokeStyle = d.color ?? accent;
      dash(d.style);
      if (d.kind === "line") {
        if (d.color === "") continue;
        const [ax, ay, bx, by] = reach(x1, y1, x2, y2, d.extend);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        continue;
      }
      const l = d.extend === "left" || d.extend === "both" ? left : Math.min(x1, x2);
      const r = d.extend === "right" || d.extend === "both" ? right : Math.max(x1, x2);
      const t = Math.min(y1, y2);
      const bh = Math.abs(y2 - y1);
      if (d.bgcolor !== "") {
        ctx.fillStyle = d.bgcolor ?? accent;
        ctx.globalAlpha = d.bgcolor == null ? 0.2 : 1;
        ctx.fillRect(l, t, r - l, bh);
        ctx.globalAlpha = 1;
      }
      if (d.color !== "" && d.width > 0) ctx.strokeRect(l, t, r - l, bh);
      if (d.text) {
        ctx.font = `${font(d.size)}px ${v("--font")}`;
        ctx.fillStyle = d.textcolor || v("--text");
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(d.text, (l + r) / 2, t + bh / 2);
      }
      continue;
    }
    if (x1 < left - 200 || x1 > right + 200) continue;
    const size = font(d.size);
    const style = d.style.replace(/^style_/, "");
    const lines = d.text ? d.text.split("\n") : [];
    ctx.font = `${size}px ${v("--font")}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.setLineDash([]);
    const fill = d.color ?? "#2962FF";
    if (!style.startsWith("label") && style !== "none" && style !== "text_outline") {
      const r = size / 2;
      ctx.fillStyle = ctx.strokeStyle = fill || accent;
      const up = style.endsWith("up");
      const py = d.yloc === "abovebar" ? y1 - r - 4 : d.yloc === "belowbar" ? y1 + r + 4 : y1;
      if (fill) pineShape(ctx, style === "arrowup" ? "triangleup" : style === "arrowdown" ? "triangledown" : style, x1, py, r);
      ctx.fillStyle = d.textcolor || v("--text");
      lines.forEach((s, k) => ctx.fillText(s, x1, up ? py + r + 4 + size * (k + 0.5) : py - r - 4 - size * (lines.length - k - 0.5)));
      continue;
    }
    const lh = size + 2;
    const w = Math.max(0, ...lines.map((s) => ctx.measureText(s).width)) + 8;
    const bh = lines.length * lh + 4;
    const pin = style === "none" || style === "text_outline" || style === "label_center" ? 0 : 5;
    let cx = x1;
    let cy = y1;
    if (style === "label_down") cy = y1 - pin - bh / 2;
    else if (style === "label_up") cy = y1 + pin + bh / 2;
    else if (style === "label_left") cx = x1 + pin + w / 2;
    else if (style === "label_right") cx = x1 - pin - w / 2;
    if (style !== "none" && style !== "text_outline" && fill) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(cx - w / 2, cy - bh / 2, w, bh, 3);
      if (pin) {
        const [ex, ey] = style === "label_down" ? [0, bh / 2] : style === "label_up" ? [0, -bh / 2] : style === "label_left" ? [-w / 2, 0] : [w / 2, 0];
        const vertical = ex === 0;
        ctx.moveTo(cx + ex + (vertical ? -pin : 0), cy + ey + (vertical ? 0 : -pin));
        ctx.lineTo(x1, y1);
        ctx.lineTo(cx + ex + (vertical ? pin : 0), cy + ey + (vertical ? 0 : pin));
      }
      ctx.fill();
    }
    ctx.fillStyle = d.textcolor || (style === "none" || style === "text_outline" || !fill ? v("--text") : "#FFFFFF");
    lines.forEach((s, k) => ctx.fillText(s, cx, cy - bh / 2 + 2 + lh * (k + 0.5)));
  }
  ctx.restore();
}
