import { axisRange } from "../scrollback";
import { axisTime } from "../../format";
import { displayOffset, isExtendedSession, isIntraday, sessionBreaks } from "../../session";
import { intervalLabel } from "../../types";
import { panes } from "../paneStore.svelte";
import { prefs } from "../../ui/prefsStore.svelte";
import { scaleTicks } from "../scale";
import { clipPlot, leftLabel } from "./canvas";
import type { Geo, Scene } from "./scene";

export function drawBackdrop(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { height, PAD, chart, clock, width, candles, highlight, sessions, axisTimes, zone } = scene;
  const bottom = height - PAD.b;
  if (prefs.watermark && chart && !g.hidePrice) {
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = v("--text");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const size = Math.max(18, Math.min(96, g.plotW / 8, g.priceH / 3));
    const cx = PAD.l + g.plotW / 2;
    const cy = PAD.t + g.priceH / 2;
    ctx.font = `600 ${size}px ${v("--font")}`;
    ctx.fillText(chart.meta.symbol, cx, cy - size * 0.2);
    ctx.font = `${Math.round(size * 0.4)}px ${v("--font")}`;
    ctx.fillText(intervalLabel(chart.interval), cx, cy + size * 0.55);
    ctx.restore();
  }

  if (highlight) {
    const i = scene.indexOf.get(highlight.from);
    const j = scene.indexOf.get(highlight.to);
    if (i != null && j != null) {
      clipPlot(scene, ctx);
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = v("--accent");
      ctx.fillRect(g.x(i) - g.step / 2, PAD.t, g.step * (j - i + 1), bottom - PAD.t);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  }

  // Extended-hours shading.
  if (scene.shadeSessions && scene.hasExtended) {
    clipPlot(scene, ctx);
    ctx.fillStyle = v("--ext-shade");
    for (let i = g.from; i <= g.to; i++) {
      if (!isExtendedSession(sessions[i])) continue;
      let j = i;
      while (j < g.to && isExtendedSession(sessions[j + 1])) j++;
      ctx.fillRect(g.x(i) - g.step / 2, PAD.t, g.step * (j - i + 1) + 0.5, bottom - PAD.t);
      i = j;
    }
    ctx.restore();
  }

  if (prefs.session_breaks && chart && isIntraday(chart.interval)) {
    clipPlot(scene, ctx);
    ctx.strokeStyle = v("--muted");
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    for (const i of sessionBreaks(scene.times, clock, g.from, g.to)) {
      const x = Math.round(g.x(i) - g.step / 2) + 0.5;
      ctx.moveTo(x, PAD.t);
      ctx.lineTo(x, bottom);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // Grid and price axis.
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const t of scaleTicks(g.lo, g.hi, g.scale, g.base, 4)) {
    const y = Math.round(g.y(t)) + 0.5;
    if (y < PAD.t || y > g.volTop) continue;
    if (prefs.grid) {
      ctx.strokeStyle = v("--grid");
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(PAD.l, y);
      ctx.lineTo(width - PAD.r, y);
      ctx.stroke();
    }
    ctx.fillStyle = v("--muted");
    ctx.fillText(g.label(t), width - PAD.r + 8, y);
    if (panes.left !== "off") {
      ctx.textAlign = "right";
      ctx.fillText(leftLabel(t, g), PAD.l - 6, y);
      ctx.textAlign = "left";
    }
  }

  // Time axis: about one label per 110 px.
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = v("--muted");
  if (g.n > 0 && chart) {
    const labels = axisRange(chart.range, chart.interval, candles[g.i1].t - candles[g.i0].t);
    const every = Math.max(1, Math.ceil(scene.view.count / Math.max(1, Math.floor(g.plotW / 110))));
    const off = Math.floor(every / 2);
    for (let i = off + Math.ceil((g.i0 - off) / every) * every; i <= g.j1; i += every) {
      const x = g.x(i);
      if (x < PAD.l || x > width - PAD.r || axisTimes[i] == null) continue;
      if (prefs.grid) {
        ctx.strokeStyle = v("--grid");
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, PAD.t);
        ctx.lineTo(Math.round(x) + 0.5, bottom);
        ctx.stroke();
      }
      ctx.fillText(axisTime(axisTimes[i], displayOffset(axisTimes[i], zone, clock, chart.interval), labels, chart.interval), x, height - 6);
    }
  }
}
