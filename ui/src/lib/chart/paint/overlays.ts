import type { Line } from "../../types";
import { legendText, valueArea, volumeProfile } from "../../studies/indicators";
import { num } from "../../format";
import { studySettings as ss } from "../../studies/studyStore.svelte";
import { axisTag, fillBetween, strokeLine, valueAt } from "./canvas";
import { drawChartPatterns, drawPatternMarkers } from "./patterns";
import { profileAlpha, profileLevels } from "./profile";
import type { Geo, Legend, Scene } from "./scene";

export function drawOverlays(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { width, PAD, candles, ohlc } = scene;
  const a = scene.analysis!;
  const s = scene.show!;
  const { align } = scene;
  const right = width - PAD.r;
  const priceBottom = PAD.t + g.mainH;
  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD.l, PAD.t, g.plotW, g.mainH);
  ctx.clip();
  ctx.lineWidth = 1;

  // Fibonacci: swing line plus levels from the swing start rightwards.
  if (s.fib && a.fib) {
    const f = a.fib;
    const x0 = scene.indexOf.has(f.from.t) ? g.x(scene.indexOf.get(f.from.t)!) : PAD.l;
    const x1 = scene.indexOf.has(f.to.t) ? g.x(scene.indexOf.get(f.to.t)!) : right;
    ctx.strokeStyle = v("--fib");
    ctx.fillStyle = v("--fib");
    ctx.setLineDash([1, 3]);
    ctx.beginPath();
    ctx.moveTo(x0, g.y(f.from.price));
    ctx.lineTo(x1, g.y(f.to.price));
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.font = `10px ${v("--font")}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    for (const l of f.levels) {
      const y = Math.round(g.y(l.price)) + 0.5;
      if (y < PAD.t || y > priceBottom) continue;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.fillText(`${l.label}${l.kind === "extension" ? " ext" : ""} ${num(l.price)}`, x0 + 3, y - 1);
    }
    ctx.setLineDash([]);
  }

  // Moving averages, bands and VWAP, with a legend.
  ctx.font = `10px ${v("--font")}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const group: Legend[] = [];
  scene.ink.legends.push(group);
  const legend = (label: string, col: string, lines: Line[]) => group.push({ text: (at) => legendText(label, lines.map((l) => (l.visible ? valueAt(scene.align, l, at) : null))), col: () => col });
  const legendRaw = (text: string, col: string) => group.push({ text: () => text, col: () => col });
  if (s.bollinger) {
    const [up, mid, lo] = a.series.bollinger;
    ctx.fillStyle = up.color ? `${up.color}18` : v("--bb-fill");
    fillBetween(ctx, g, (i) => valueAt(align, up, i), (i) => valueAt(align, lo, i));
    ctx.lineWidth = 1;
    ctx.strokeStyle = mid.color || v("--bb");
    for (const line of [up, mid, lo]) strokeLine(scene, ctx, line, g.y, g);
    legend(mid.label, mid.color || v("--bb"), [up, mid, lo]);
  }
  if (s.vwap) {
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = (a.series.vwap.color || v("--vwap"));
    strokeLine(scene, ctx, a.series.vwap, g.y, g);
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.55;
    for (const band of a.series.vwap_bands) if (band.visible) strokeLine(scene, ctx, band, g.y, g);
    ctx.globalAlpha = 1;
    legend(a.series.vwap.label, (a.series.vwap.color || v("--vwap")), [a.series.vwap]);
  }
  if (s.opening_range && a.series.opening_range.some((l) => l.values.some((x) => x != null))) {
    const col = a.series.opening_range[0].color || v("--or");
    const [orHigh, orLow] = a.series.opening_range;
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.08;
    fillBetween(ctx, g, (i) => valueAt(align, orHigh, i), (i) => valueAt(align, orLow, i));
    ctx.globalAlpha = 1;
    ctx.strokeStyle = col;
    a.series.opening_range.forEach((line, k) => {
      ctx.lineWidth = k < 2 ? 1.4 : 1;
      ctx.globalAlpha = k < 2 ? 1 : 0.6;
      strokeLine(scene, ctx, line, g.y, g);
    });
    ctx.globalAlpha = 1;
    legend(a.series.opening_range[0].label, col, [orHigh, orLow]);
    ctx.save();
    ctx.font = `bold 11px ${v("--font")}`;
    ctx.textAlign = "center";
    for (const m of scene.marks.orMarks) {
      if (m.i < g.from || m.i > g.to) continue;
      const c = candles[m.i];
      const above = m.side === "up";
      ctx.fillStyle = v((m.kind === "retest") === above ? "--up" : "--down");
      ctx.textBaseline = above ? "bottom" : "top";
      ctx.fillText(m.kind === "failed" ? "✕" : "✓", g.x(m.i), g.y(above ? (ohlc ? c.h : c.c) : (ohlc ? c.l : c.c)) + (above ? -12 : 12));
    }
    ctx.restore();
  }

  const profile = s.volume_profile ? volumeProfile(candles, g.i0, g.i1) : null;
  if (profile) {
    const peak = Math.max(...profile.volumes);
    const va = ss.showPoc ? valueArea(profile.volumes, ss.vpArea) : null;
    ctx.fillStyle = v("--muted");
    profile.volumes.forEach((vol, k) => {
      const top = g.y(profile.lo + (k + 1) * profile.step);
      const bottom = g.y(profile.lo + k * profile.step);
      const w = peak > 0 ? (vol / peak) * g.plotW * 0.25 : 0;
      ctx.globalAlpha = profileAlpha(k, vol, peak, va);
      ctx.fillRect(right - w, top, w, Math.max(1, bottom - top - 1));
    });
    ctx.globalAlpha = 1;
    if (va) {
      profileLevels(ctx, g, profile, va, PAD.l, right, v);
      const price = (k: number) => profile.lo + k * profile.step;
      const [poc, vah, val] = [price(va.poc + 0.5), price(va.hi + 1), price(va.lo)];
      ctx.save();
      ctx.fillStyle = v("--muted");
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(`POC ${num(poc)}`, right - 3, g.y(poc) - 1);
      ctx.fillText(`VAH ${num(vah)}`, right - 3, g.y(vah) - 1);
      ctx.fillText(`VAL ${num(val)}`, right - 3, g.y(val) - 1);
      ctx.restore();
      legendRaw(`Volume profile  POC ${num(poc)} / VAH ${num(vah)} / VAL ${num(val)}`, v("--muted"));
    }
  }
  if (s.levels) {
    ctx.lineWidth = 1;
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    for (const line of a.series.levels) {
      const col = line.color || v("--levels");
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      strokeLine(scene, ctx, line, g.y, g);
      let at = -1;
      for (let i = g.i1; i >= g.i0 && at < 0; i--) if (valueAt(align, line, i) != null) at = i;
      if (at < 0) continue;
      const val = valueAt(align, line, at)!;
      const y = g.y(val);
      if (y >= PAD.t && y <= priceBottom) ctx.fillText(`${line.label} ${num(val)}`, Math.min(g.x(at), right) - 4, y - 2);
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  // Targets: full-width levels, labeled inside the plot.
  ctx.font = `10px ${v("--font")}`;
  for (const t of scene.marks.targetLevels) {
    const y = Math.round(g.y(t.price)) + 0.5;
    ctx.strokeStyle = v(t.color);
    ctx.fillStyle = v(t.color);
    ctx.lineWidth = 1.2;
    ctx.setLineDash(t.dash);
    ctx.beginPath();
    ctx.moveTo(PAD.l, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText(t.label, right - 4, y - 2);
  }

  if (s.patterns) drawPatternMarkers(scene, ctx, g, v);
  if (s.chart_patterns) drawChartPatterns(scene, ctx, g, v);
  ctx.restore();

  if (s.volume_ma) {
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = a.series.volume_ma.color || v("--vol-ma");
    strokeLine(scene, ctx, a.series.volume_ma, (x) => Math.max(g.vy(x), g.volTop), g);
    ctx.setLineDash([]);
  }

  // Target prices on the axis (outside the clip).
  ctx.font = `11px ${v("--font")}`;
  for (const t of scene.marks.targetLevels) {
    const y = Math.round(g.y(t.price)) + 0.5;
    if (y >= PAD.t && y <= priceBottom) axisTag(scene, ctx, y, g.label(t.price), v(t.color), v("--bg"));
  }
  ctx.font = `11px ${v("--font")}`;
}
