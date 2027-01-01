import { MARKER_GAP, markerGeometry, markerHeight, markerStyle } from "../../studies/patternMarkers";
import { SWING_KINDS } from "../../studies/chartPatterns";
import { chartPatternStyles, patternMarkers } from "../../studies/indicatorStore.svelte";
import { chartStyle, lineDash } from "../../studies/chartPatternStyles";
import { dense, labelWidth } from "./canvas";
import type { Geo, Scene } from "./scene";

export function drawPatternMarkers(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { candles, ohlc } = scene;
  for (const [i, list] of scene.marks.patternsAt) {
    if (i < g.from || i > g.to) continue;
    const c = candles[i];
    const x = g.x(i);
    for (const up of [true, false]) {
      let y = up ? g.y(ohlc ? c.l : c.c) + 5 : g.y(ohlc ? c.h : c.c) - 5;
      ctx.fillStyle = ctx.strokeStyle = v(up ? "--up" : "--down");
      for (const p of list) {
        if (p.direction !== (up ? "bullish" : "bearish")) continue;
        const m = markerStyle(patternMarkers.map, p.kind);
        const mk = markerGeometry(m.shape, m.size, up, x, y);
        ctx.lineWidth = 1.5 * m.size;
        ctx.beginPath();
        for (const poly of mk.polys) poly.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        if (mk.stroke) ctx.stroke();
        else ctx.fill();
        y += (up ? 1 : -1) * (markerHeight(m.size) + MARKER_GAP);
      }
    }
  }
  ctx.lineWidth = 1;
}

export function drawChartPatterns(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  ctx.font = `10px ${v("--font")}`;
  if (scene.ink.widthFont !== v("--font") || scene.ink.widths.size > 5000) {
    scene.ink.widths.clear();
    scene.ink.widthFont = v("--font");
  }
  const drawn = dense(g) ? new Set<number>() : null;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  const label = (text: string, col: string, x: number, y: number, dir: 1 | -1, first: number, last: number) =>
    scene.ink.patternLabels.push({ text, col, x, y, w: labelWidth(scene, ctx, text), h: 12, dir, first, last });
  for (const { p, xs, zone, lines } of scene.marks.placedPatterns) {
    if (xs[xs.length - 1] < g.from || xs[0] > g.to) continue;
    const st = chartStyle(chartPatternStyles.map, p.kind);
    const col = st.color || v(p.bias === "bullish" ? "--up" : p.bias === "bearish" ? "--down" : "--muted");
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    if (SWING_KINDS.has(p.kind)) {
      const high = p.kind === "swing_high";
      const x = g.x(xs[0]);
      const y = g.y(p.points[0].price) + (high ? -4 : 4);
      const spot = (Math.round(x / 3) * 8192 + Math.round(y / 3)) * 2 + (high ? 1 : 0);
      if (!drawn?.has(spot)) {
        drawn?.add(spot);
        const mk = markerGeometry("triangle", 0.75, !high, x, y);
        ctx.beginPath();
        for (const poly of mk.polys) poly.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.fill();
      }
      const ly = y + (high ? -1 : 1) * (markerHeight(0.75) + 1);
      label(p.label ?? p.name, col, x, high ? ly - 12 : ly, high ? -1 : 1, xs[0], xs[0]);
      continue;
    }
    if (st.shade && zone.length) {
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = st.fill || col;
      ctx.beginPath();
      for (const q of zone) ctx.lineTo(g.x(q.i), g.y(q.price));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.lineWidth = st.width + 0.4;
    if (!/fvg$/.test(p.kind)) {
      if (g.step * (xs[xs.length - 1] - xs[0]) < 2) {
        const ys = p.points.map((q) => g.y(q.price));
        const top = Math.min(...ys);
        ctx.fillRect(g.x(xs[0]) - ctx.lineWidth / 2, top, ctx.lineWidth, Math.max(...ys) - top);
      } else {
        ctx.beginPath();
        p.points.forEach((q, k) => ctx.lineTo(g.x(xs[k]), g.y(q.price)));
        ctx.stroke();
      }
    }
    ctx.lineWidth = st.width;
    ctx.setLineDash(lineDash(st.line, st.width));
    for (const l of lines) {
      if (g.step * Math.abs(l.j - l.i) < 1 && Math.abs(g.y(l.a) - g.y(l.b)) < 1) continue;
      ctx.beginPath();
      ctx.moveTo(g.x(l.i), g.y(l.a));
      ctx.lineTo(g.x(l.j), g.y(l.b));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    const k = p.points.reduce((best, q, n) => (q.price > p.points[best].price ? n : best), 0);
    label(`${p.name}${p.confirmed ? (p.label ? ` ${p.label}` : "") : "?"}`, col, g.x(xs[k]), g.y(p.points[k].price) - 18, -1, xs[0], xs[xs.length - 1]);
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
}
