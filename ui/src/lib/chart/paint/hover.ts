import { displayOffset } from "../../session";
import { fullTime } from "../../format";
import { panes } from "../paneStore.svelte";
import { placeLabels } from "../labelPlace";
import { hoverBox, leftLabel } from "./canvas";
import type { Geo, Scene } from "./scene";

export function drawHoverLayer(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { height, PAD, candles, width, ohlc, chart, clock, hover, axisTimes, linkedIndex } = scene;
  const bottom = height - PAD.b;
  drawLegends(scene, ctx, g, v);
  ctx.font = `11px ${v("--font")}`;

  // Crosshair.
  if (hover != null && candles[hover] && (g.scale !== "log" || candles[hover].c > 0)) {
    const c = candles[hover];
    const x = Math.round(g.x(hover)) + 0.5;
    const y = Math.round(g.y(c.c)) + 0.5;
    ctx.strokeStyle = v("--crosshair");
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x, PAD.t);
    ctx.lineTo(x, bottom);
    if (!g.hidePrice) {
      ctx.moveTo(PAD.l, y);
      ctx.lineTo(width - PAD.r, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    if (g.hidePrice) return;
    if (!ohlc) {
      ctx.fillStyle = v(scene.trendUp ? "--up" : "--down");
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Price tag on the axis.
    const label = g.label(c.c);
    hoverBox(ctx, v, width - PAD.r + 2, y - 9, PAD.r - 4, 18);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, width - PAD.r + 8, y);
    if (panes.left !== "off") {
      hoverBox(ctx, v, 2, y - 9, PAD.l - 4, 18);
      ctx.textAlign = "right";
      ctx.fillText(leftLabel(c.c, g), PAD.l - 6, y);
    }
  } else if (hover != null && hover >= g.n && chart && axisTimes[hover] != null) {
    const x = Math.round(g.x(hover)) + 0.5;
    ctx.strokeStyle = v("--crosshair");
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x, PAD.t);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.setLineDash([]);
    const label = fullTime(axisTimes[hover], displayOffset(axisTimes[hover], scene.zone, clock, chart.interval), chart.interval);
    const w = ctx.measureText(label).width + 10;
    const left = Math.max(PAD.l, Math.min(width - PAD.r - w, x - w / 2));
    hoverBox(ctx, v, left, bottom + 2, w, PAD.b - 4);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, left + w / 2, bottom + PAD.b / 2);
  } else if (hover == null && linkedIndex >= g.i0 && linkedIndex <= g.i1) {
    const x = Math.round(g.x(linkedIndex)) + 0.5;
    ctx.strokeStyle = v("--crosshair");
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x, PAD.t);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawLegends(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { candles, width, PAD, hover, ink } = scene;
  const at = hover != null && candles[hover] ? hover : g.i1;
  const right = width - PAD.r;
  ink.legendHits = [];
  let y = PAD.t + 2;
  ctx.font = `10px ${v("--font")}`;
  if (!g.hidePrice) {
    const area = { left: PAD.l, right, top: PAD.t, bottom: PAD.t + g.mainH };
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.l, PAD.t, g.plotW, g.mainH);
    ctx.clip();
    ctx.textBaseline = "top";
    ctx.textAlign = "center";
    const under = ink.patternLabels.map((l) => hover != null && l.first <= hover && hover <= l.last);
    const key = under.flatMap((on, n) => (on ? [n] : [])).join();
    if (ink.labelSpots?.key !== key) ink.labelSpots = { key, spots: placeLabels(ink.patternLabels.map((l, n) => ({ ...l, rank: (under[n] ? candles.length : 0) + l.last })), area) };
    ink.labelSpots.spots.forEach((p, n) => {
      if (!p) return;
      ctx.fillStyle = ink.patternLabels[n].col;
      ctx.fillText(ink.patternLabels[n].text, p.x, p.y);
    });
    ctx.textAlign = "left";
    for (const group of ink.legends) {
      let x = PAD.l + 4;
      for (const l of group) {
        const text = l.text(at);
        const w = ctx.measureText(text).width;
        if (x + w > right && x > PAD.l + 4) { x = PAD.l + 4; y += 12; }
        ctx.fillStyle = l.col(at);
        ctx.fillText(text, x, y);
        if (l.key) ink.legendHits.push({ key: l.key, x, y, w });
        x += w + 10;
      }
      if (group.length) y += 12;
    }
    ctx.restore();
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  for (const l of ink.paneLegends) {
    const text = l.text(at);
    if (!text) continue;
    const ly = (l.top ?? y) + 12 * l.row;
    ctx.fillStyle = l.col(at);
    ctx.fillText(text, PAD.l + 4, ly);
    if (l.key) ink.legendHits.push({ key: l.key, x: PAD.l + 4, y: ly, w: ctx.measureText(text).width });
  }
}
