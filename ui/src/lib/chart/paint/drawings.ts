import { type Pixel, SHAPE_LABELS, arrowHead, brushWidth, calloutGeometry, channelLines, fibExtLevels, fibFanRays, fibLevels, fibTimeZones, gannFanRays, iconBounds, iconShape, markerPath, measuredMoveEnd, necklineEnds, pathBounds, patternRatios, pitchforkLines, pointLabel, positionLevels, positionPoints, positionR, rayEnd, rulerMeasurement, timeToIndex, visibleOn } from "../../drawing/drawing";
import { SHAPE_KINDS, drawingShape } from "../../drawing/drawShapes";
import { drawingFlag } from "../../drawing/drawGroupStore.svelte";
import { num } from "../../format";
import { rectBetween, replaceDrawings } from "../../drawing/drawSelect";
import { rr } from "../../drawing/rrStore.svelte";
import { avwapPath, handles, positionRight, positionTargetY, screen, shapeView, stroked } from "../../drawing/drawingHit";
import { axisTag } from "./canvas";
import { drawProfile } from "./profile";
import type { Scene } from "./scene";

export function drawDrawings(scene: Scene, ctx: CanvasRenderingContext2D, v: (name: string) => string) {
  const { PAD, width, geo, tools, axisTimes } = scene;
  ctx.font = `11px ${v("--font")}`;
  const shown = tools.groupMoved ? replaceDrawings(tools.list, tools.groupMoved) : tools.list;
  const items = [...(tools.hideDrawings ? [] : shown.filter((d) => d.kind !== "note" && !drawingFlag(tools.drawingSymbol, d, "hidden") && visibleOn(d, scene.intervalCls) && !tools.erasing?.includes(d.id) && (!tools.preview || !tools.gesture?.original || d.id !== tools.preview.id))), ...(tools.preview ? [tools.preview] : [])];
  for (const d of items) {
    const a = screen(scene, d.points[0]);
    const two = handles(d.kind);
    const pts = (d.kind === "position" ? positionPoints(d.points, rr.reward).slice(0, 3) : d.points).map((p) => screen(scene, p));
    const b = two ? pts[1] : a;
    const c = pts[2] ?? b;
    const wide = !["hline", "trend", "rect", "text", "pen", "arrow", "ellipse", "polyline", "brush"].includes(d.kind);
    const path = stroked(d.kind) || d.kind === "polyline" ? pts : null;
    const box = path ? pathBounds(path) : { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
    const bottom = PAD.t + geo.mainH, right = width - PAD.r;
    if (!wide && (box.maxY < PAD.t || box.minY > bottom)) continue;
    if (d.kind !== "hline" && !wide && (box.maxX < PAD.l || box.minX > right)) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.l, PAD.t, geo.plotW, geo.mainH);
    ctx.clip();
    const sel = tools.isSelected(d.id);
    ctx.strokeStyle = d.color || v(sel ? "--text" : "--muted");
    ctx.fillStyle = d.color || v("--text");
    ctx.lineWidth = (d.width || 1) + (sel ? 1 : 0);
    if (d.dashed) ctx.setLineDash([6, 4]);
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    if (d.kind === "text") {
      ctx.fillText(d.text, a.x, a.y);
      if (sel) ctx.strokeRect(a.x - 2, a.y - 13, ctx.measureText(d.text).width + 4, 16);
    } else if (path && d.kind === "polyline") {
      ctx.lineJoin = "round";
      ctx.beginPath();
      path.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
    } else if (path) {
      if (d.kind === "brush") {
        ctx.globalAlpha = sel ? 0.5 : 0.35;
        ctx.strokeStyle = d.color || v("--accent");
        ctx.lineWidth = brushWidth(d.width);
      }
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length - 1; i++) ctx.quadraticCurveTo(path[i].x, path[i].y, (path[i].x + path[i + 1].x) / 2, (path[i].y + path[i + 1].y) / 2);
      ctx.lineTo(path[path.length - 1].x, path[path.length - 1].y);
      ctx.stroke();
    } else if (d.kind === "avwap") {
      const line = avwapPath(scene, d);
      ctx.strokeStyle = d.color || v("--vwap");
      ctx.beginPath();
      line.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      if (line.length) ctx.fillText("AVWAP", line[0].x + 3, line[0].y - 3);
    } else if (SHAPE_KINDS.has(d.kind)) {
      const shape = drawingShape(d, pts, shapeView(scene, ctx));
      const trace = (line: Pixel[]) => line.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.globalAlpha = 0.08;
      for (const f of shape.fills) { ctx.beginPath(); trace(f); ctx.fill(); }
      ctx.globalAlpha = 1;
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (const line of shape.lines) trace(line);
      ctx.stroke();
      const fill = ctx.fillStyle;
      for (const b of shape.boxes) {
        ctx.fillStyle = v("--bg");
        ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
        ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      }
      ctx.fillStyle = fill;
      for (const l of shape.labels) ctx.fillText(l.text, l.x, l.y);
    } else if (d.kind === "rect") {
      ctx.globalAlpha = 0.08;
      ctx.fillRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
      ctx.globalAlpha = 1;
      ctx.strokeRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
    } else if (d.kind === "ellipse") {
      ctx.beginPath();
      ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
      ctx.globalAlpha = 0.08;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
    } else if (d.kind === "gannfan" || d.kind === "fibfan") {
      const rays = d.kind === "gannfan" ? gannFanRays(a, b) : fibFanRays(a, b).map((r) => ({ label: String(r.ratio), through: r.through }));
      ctx.beginPath();
      for (const r of rays) {
        const end = rayEnd(a, r.through, PAD.l, right);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(end.x, end.y);
      }
      ctx.stroke();
      for (const r of rays) ctx.fillText(r.label, r.through.x + 3, r.through.y - 2);
    } else if (d.kind === "fibtime") {
      const zones = fibTimeZones(timeToIndex(axisTimes, d.points[0].t), timeToIndex(axisTimes, d.points[1].t));
      ctx.beginPath();
      for (const z of zones) {
        const x = Math.round(geo.x(z.index)) + 0.5;
        ctx.moveTo(x, PAD.t);
        ctx.lineTo(x, bottom);
      }
      ctx.stroke();
      for (const z of zones) ctx.fillText(String(z.step), geo.x(z.index) + 3, PAD.t + 14);
    } else if (d.kind === "icon") {
      const shape = iconShape(d.icon, a);
      ctx.fillStyle = ctx.strokeStyle = d.color || v("--text");
      ctx.lineWidth = Math.max(2, ctx.lineWidth);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const poly of shape.fill) {
        ctx.beginPath();
        poly.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fill();
      }
      for (const line of shape.stroke) {
        ctx.beginPath();
        line.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
      }
      if (shape.text) {
        ctx.font = `bold 15px ${v("--font")}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(shape.text, a.x, a.y + 1);
      }
      if (sel) {
        const box = iconBounds(a);
        ctx.lineWidth = 1;
        ctx.strokeRect(box.minX - 2, box.minY - 2, box.maxX - box.minX + 4, box.maxY - box.minY + 4);
      }
    } else if (d.kind === "fib") {
      for (const l of fibLevels(d.points[0].price, d.points[1].price)) {
        const y = Math.round(geo.y(l.price)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(box.minX, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillText(`${l.ratio} ${num(l.price)}`, box.minX + 3, y - 1);
      }
    } else if (d.kind === "position") {
      const pos = positionLevels(d.points[0].price, d.points[1].price, rr.reward);
      const levels = positionPoints(d.points, rr.reward);
      const r = positionR(levels);
      const targetY = positionTargetY(scene, d);
      const x1 = positionRight(a, b);
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = v("--down");
      ctx.fillRect(box.minX, Math.min(a.y, b.y), x1 - box.minX, Math.abs(a.y - b.y));
      ctx.fillStyle = v("--up");
      ctx.fillRect(box.minX, Math.min(a.y, targetY), x1 - box.minX, Math.abs(a.y - targetY));
      ctx.globalAlpha = 1;
      ctx.fillStyle = v("--text");
      for (const [y, label] of [[a.y, `${pos.long ? "Long" : "Short"} ${num(d.points[0].price)}`], [b.y, `Stop ${num(d.points[1].price)} (${num(pos.riskPct, 2)}%) ${+r.stop.toFixed(2)}R`], [targetY, `${+r.target.toFixed(2)}R ${num(levels[2].price)}`]] as const) {
        ctx.beginPath();
        ctx.moveTo(box.minX, y);
        ctx.lineTo(x1, y);
        ctx.stroke();
        ctx.fillText(label, box.minX + 3, y - 2);
      }
    } else if (d.kind === "vline") {
      ctx.beginPath();
      ctx.moveTo(Math.round(a.x) + 0.5, PAD.t);
      ctx.lineTo(Math.round(a.x) + 0.5, bottom);
      ctx.stroke();
    } else if (d.kind === "hray") {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(right, a.y);
      ctx.stroke();
      ctx.fillText(num(d.points[0].price), a.x + 3, a.y - 2);
    } else if (d.kind === "vprofile") {
      const clampIndex = (t: number) => Math.max(0, Math.min(geo.n - 1, Math.round(timeToIndex(scene.times, t))));
      const [i0, i1] = [clampIndex(Math.min(d.points[0].t, d.points[1].t)), clampIndex(Math.max(d.points[0].t, d.points[1].t))];
      drawProfile(scene, ctx, geo, i0, i1, v);
      ctx.strokeRect(box.minX, box.minY, Math.max(1, box.maxX - box.minX), Math.max(1, box.maxY - box.minY));
    } else if (d.kind === "prange" || d.kind === "drange") {
      const m = rulerMeasurement(d.points[0], d.points[1], axisTimes);
      const x0 = box.minX, x1 = box.maxX;
      const y0 = d.kind === "drange" ? PAD.t : box.minY, y1 = d.kind === "drange" ? bottom : box.maxY;
      const fill = ctx.fillStyle;
      ctx.globalAlpha = 0.1;
      ctx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
      ctx.globalAlpha = 1;
      ctx.beginPath();
      if (d.kind === "prange") {
        ctx.moveTo(x0, a.y); ctx.lineTo(x1, a.y);
        ctx.moveTo(x0, b.y); ctx.lineTo(x1, b.y);
        ctx.moveTo((x0 + x1) / 2, a.y); ctx.lineTo((x0 + x1) / 2, b.y);
      } else {
        ctx.moveTo(a.x, y0); ctx.lineTo(a.x, y1);
        ctx.moveTo(b.x, y0); ctx.lineTo(b.x, y1);
        ctx.moveTo(a.x, (a.y + b.y) / 2); ctx.lineTo(b.x, (a.y + b.y) / 2);
      }
      ctx.stroke();
      ctx.fillStyle = fill;
      const sign = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}`;
      const label = d.kind === "prange" ? `${sign(m.delta)} (${sign(m.percent)}%)` : `${m.bars} bars · ${m.elapsed}`;
      ctx.fillText(label, x0 + 3, d.kind === "prange" ? box.minY - 2 : Math.max(PAD.t + 14, (a.y + b.y) / 2 - 3));
    } else if (d.kind === "channel" || d.kind === "pitchfork") {
      const lines = d.kind === "channel" ? channelLines(a, b, c) : pitchforkLines(a, b, c, PAD.l, right);
      if (d.kind === "channel") {
        ctx.globalAlpha = 0.07;
        ctx.beginPath();
        ctx.moveTo(lines[0][0].x, lines[0][0].y);
        ctx.lineTo(lines[0][1].x, lines[0][1].y);
        ctx.lineTo(lines[1][1].x, lines[1][1].y);
        ctx.lineTo(lines[1][0].x, lines[1][0].y);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.beginPath();
      for (const [s, e] of lines) { ctx.moveTo(s.x, s.y); ctx.lineTo(e.x, e.y); }
      ctx.stroke();
    } else if (d.kind === "measuredmove") {
      const e = measuredMoveEnd(a, b, c);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(e.x, e.y);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      ctx.restore();
      ctx.fillText(num(geo.price(e.y)), e.x + 4, e.y - 3);
    } else if (d.kind === "fibext") {
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      ctx.restore();
      for (const l of fibExtLevels(d.points[0].price, d.points[1].price, d.points[2].price)) {
        const y = Math.round(geo.y(l.price)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(c.x, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillText(`${l.ratio} ${num(l.price)}`, c.x + 3, y - 1);
      }
    } else if (SHAPE_LABELS[d.kind]) {
      if (d.kind === "xabcd") {
        ctx.globalAlpha = 0.1;
        for (const tri of [pts.slice(0, 3), pts.slice(2, 5)]) {
          ctx.beginPath();
          tri.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      ctx.beginPath();
      pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (d.kind === "headshoulders") {
        const [s, e] = necklineEnds(pts);
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(e.x, e.y);
      }
      ctx.stroke();
      ctx.textAlign = "center";
      const ratios = patternRatios(d.kind, d.points.map((q) => q.price));
      if (ratios.length) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        for (const r of ratios) { ctx.moveTo(pts[r.from].x, pts[r.from].y); ctx.lineTo(pts[r.to].x, pts[r.to].y); }
        ctx.stroke();
        ctx.restore();
      }
      for (const r of ratios) ctx.fillText(num(r.ratio, 3), (pts[r.from].x + pts[r.to].x) / 2, (pts[r.from].y + pts[r.to].y) / 2 - 2);
      SHAPE_LABELS[d.kind]!.forEach((label, k) => {
        const at = pointLabel(pts, k);
        ctx.textBaseline = at.above ? "bottom" : "top";
        if (label) ctx.fillText(label, at.x, at.y);
      });
    } else if (d.kind === "callout") {
      const { box, tail } = calloutGeometry(a, b, ctx.measureText(d.text).width);
      const fill = ctx.fillStyle;
      ctx.beginPath();
      ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(tail.x, tail.y);
      ctx.stroke();
      ctx.fillStyle = v("--bg");
      ctx.fillRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
      ctx.strokeRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
      ctx.fillStyle = fill;
      ctx.textBaseline = "middle";
      ctx.fillText(d.text, box.minX + 6, b.y);
    } else if (d.kind === "arrowup" || d.kind === "arrowdown") {
      ctx.fillStyle = d.color || v(d.kind === "arrowup" ? "--up" : "--down");
      ctx.beginPath();
      markerPath(a, d.kind === "arrowup").forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
      if (sel) ctx.stroke();
    } else {
      if (d.kind === "arrow") {
        const [l, r] = arrowHead(a, b);
        ctx.beginPath();
        ctx.moveTo(l.x, l.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(r.x, r.y);
        ctx.stroke();
      }
      const end = d.kind === "ray" ? rayEnd(a, b, PAD.l, right) : b;
      ctx.beginPath();
      ctx.moveTo(d.kind === "hline" ? PAD.l : a.x, a.y);
      ctx.lineTo(d.kind === "hline" ? right : end.x, end.y);
      ctx.stroke();
    }
    if (two && sel) for (const p of pts) { ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill(); }
    if (tools.tool === "ruler" && d === tools.preview) {
      const label = rulerMeasurement(d.points[0], d.points[1], axisTimes).label;
      const x = Math.max(PAD.l + 3, Math.min(b.x, right - ctx.measureText(label).width - 3));
      const y = Math.max(PAD.t + 16, Math.min(b.y - 6, bottom));
      ctx.fillStyle = v("--bg");
      ctx.fillRect(x - 2, y - 14, ctx.measureText(label).width + 4, 16);
      ctx.fillStyle = v("--text");
      ctx.fillText(label, x, y);
    }
    ctx.restore();
    if (d.kind === "hline") axisTag(scene, ctx, a.y, geo.label(d.points[0].price), d.color || v("--muted"), v("--bg"));
  }
  if (tools.marquee) {
    const r = rectBetween(tools.marquee.start, tools.marquee.end);
    ctx.save();
    ctx.strokeStyle = v("--accent");
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
    ctx.restore();
  }
}
