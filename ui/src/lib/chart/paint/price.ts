import type { Brick } from "../charttypes";
import type { Candle } from "../../types";
import { columnBoxes, columns } from "../decimate";
import { clipPlot, dense, traceLine } from "./canvas";
import { drawFootprint } from "./footprint";
import { drawTpo } from "./tpo";
import type { Geo, Scene } from "./scene";

export function drawPrice(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, dpr: number) {
  const { candles, PAD, width, ohlc, mode } = scene;
  const up = v("--up");
  const down = v("--down");
  // Volume.
  clipPlot(scene, ctx);
  const bw = Math.max(1, g.step * 0.65);
  const cols = g.step * dpr < 1 ? columns(candles, g.from, g.to, g.x, dpr) : null;
  if (cols) {
    ctx.globalAlpha = 0.28;
    for (const rising of [true, false]) {
      ctx.fillStyle = rising ? up : down;
      for (const c of cols) {
        if (c.c >= c.o !== rising) continue;
        const y = g.vy(c.v);
        ctx.fillRect(c.x - 0.5 / dpr, y, 1 / dpr, g.volTop + g.volH - y);
      }
    }
  } else {
    for (let i = g.from; i <= g.to; i++) {
      const c = candles[i];
      ctx.fillStyle = c.c >= c.o ? up : down;
      ctx.globalAlpha = 0.28;
      const y = g.vy(c.v);
      ctx.fillRect(g.x(i) - bw / 2, y, bw, g.volTop + g.volH - y);
    }
  }
  ctx.globalAlpha = 1;

  if (g.scale === "log") {
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.l - 4, PAD.t, g.plotW + 8, g.mainH);
    ctx.clip();
  }

  if (g.scale === "percent" || g.scale === "indexed") {
    const y = Math.round(g.y(g.base)) + 0.5;
    ctx.strokeStyle = v("--muted");
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(PAD.l, y);
    ctx.lineTo(width - PAD.r, y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Previous close.
  if (scene.prevClose != null) {
    const y = Math.round(g.y(scene.prevClose)) + 0.5;
    ctx.strokeStyle = v("--muted");
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(PAD.l, y);
    ctx.lineTo(width - PAD.r, y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (ohlc && cols && mode !== "tpo" && mode !== "hlcarea") drawColumns(ctx, g, up, down, cols, dpr);
  else if (mode === "kagi") drawKagi(scene, ctx, g, up, down);
  else if (mode === "pointfigure") drawPointFigure(scene, ctx, g, up, down, bw);
  else if (mode === "hlcarea") drawHlcArea(scene, ctx, g, v, up, down);
  else if (mode === "tpo") drawTpo(scene, ctx, g, v);
  else if (ohlc) drawCandles(scene, ctx, g, v, up, down, bw);
  else if (mode === "columns") drawCloseColumns(scene, ctx, g, up, down, bw);
  else if (g.n > 0) drawCloseLine(scene, ctx, g, v, up, down, dpr);
  ctx.restore();

  if (g.scale === "log") ctx.restore();
}

function drawColumns(ctx: CanvasRenderingContext2D, g: Geo, up: string, down: string, cols: NonNullable<ReturnType<typeof columns>>, dpr: number) {
  ctx.lineWidth = 1 / dpr;
  for (const rising of [true, false]) {
    ctx.beginPath();
    for (const c of cols) {
      if (c.c >= c.o !== rising) continue;
      const top = g.y(c.h);
      ctx.moveTo(c.x, top);
      ctx.lineTo(c.x, Math.max(g.y(c.l), top + 1 / dpr));
    }
    ctx.strokeStyle = rising ? up : down;
    ctx.stroke();
  }
  ctx.lineWidth = 1;
}

function drawKagi(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, up: string, down: string) {
  const { candles } = scene;
  const stroke = (xa: number, ya: number, xb: number, yb: number, thick: boolean) => {
    ctx.strokeStyle = thick ? up : down;
    ctx.lineWidth = thick ? 3 : 1.2;
    ctx.beginPath();
    ctx.moveTo(xa, ya);
    ctx.lineTo(xb, yb);
    ctx.stroke();
  };
  for (let i = g.from; i <= g.to; i++) {
    const b = candles[i] as Brick;
    const x = g.x(i);
    const y0 = g.y(b.o);
    if (i > 0) stroke(g.x(i - 1), y0, x, y0, !!b.thick);
    if (b.flip === undefined) stroke(x, y0, x, g.y(b.c), !!b.thick);
    else {
      stroke(x, y0, x, g.y(b.flip), !!b.thick);
      stroke(x, g.y(b.flip), x, g.y(b.c), !b.thick);
    }
  }
  ctx.lineWidth = 1;
}

function drawPointFigure(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, up: string, down: string, bw: number) {
  const { candles, PAD } = scene;
  ctx.lineWidth = 1.2;
  for (let i = g.from; i <= g.to; i++) {
    const b = candles[i] as Brick;
    if (!b.box) continue;
    const x = g.x(i);
    const rising = b.c >= b.o;
    const boxH = Math.abs(g.y(b.l + b.box) - g.y(b.l));
    ctx.strokeStyle = rising ? up : down;
    ctx.beginPath();
    if (boxH < 4) {
      ctx.moveTo(x, g.y(b.h));
      ctx.lineTo(x, g.y(b.l));
    } else {
      const rx = Math.max(1, Math.min(bw / 2, boxH / 2) - 1);
      const ry = boxH / 2 - 1;
      for (let j = 0, n = Math.round((b.h - b.l) / b.box); j < n; j++) {
        const cy = (g.y(b.l + j * b.box) + g.y(b.l + (j + 1) * b.box)) / 2;
        if (cy < PAD.t - boxH || cy > PAD.t + g.mainH + boxH) continue;
        if (rising) {
          ctx.moveTo(x - rx, cy - ry);
          ctx.lineTo(x + rx, cy + ry);
          ctx.moveTo(x + rx, cy - ry);
          ctx.lineTo(x - rx, cy + ry);
        } else {
          ctx.moveTo(x + rx, cy);
          ctx.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2);
        }
      }
    }
    ctx.stroke();
  }
  ctx.lineWidth = 1;
}

function drawHlcArea(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, up: string, down: string) {
  const { candles } = scene;
  const trace = (pick: (c: Candle) => number) => {
    for (let i = g.from; i <= g.to; i++) ctx.lineTo(g.x(i), g.y(pick(candles[i])));
  };
  const back = (pick: (c: Candle) => number) => {
    for (let i = g.to; i >= g.from; i--) ctx.lineTo(g.x(i), g.y(pick(candles[i])));
  };
  const band = (top: (c: Candle) => number, bottom: (c: Candle) => number, col: string) => {
    ctx.beginPath();
    trace(top);
    back(bottom);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  const edge = (pick: (c: Candle) => number, col: string) => {
    ctx.beginPath();
    trace(pick);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = "round";
    ctx.stroke();
  };
  band((c) => c.h, (c) => c.c, up);
  band((c) => c.c, (c) => c.l, down);
  edge((c) => c.h, up);
  edge((c) => c.l, down);
  edge((c) => c.c, v("--accent"));
  ctx.lineWidth = 1;
}

function drawCandles(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, up: string, down: string, bw: number) {
  const { mode, candles } = scene;
  let volMax = 0;
  const feet = mode === "footprint" ? drawFootprint(scene, ctx, g, v, up, down) : Infinity;
  if (mode === "volcandles") for (let i = g.from; i <= g.to; i++) volMax = Math.max(volMax, candles[i].v);
  for (let i = g.from; i <= g.to; i++) {
    const c = candles[i];
    const x = Math.round(g.x(i)) + 0.5;
    const col = c.c >= c.o ? up : down;
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = mode === "highlow" ? Math.max(1, Math.min(3, bw / 2)) : 1;
    ctx.beginPath();
    ctx.moveTo(x, g.y(c.h));
    ctx.lineTo(x, g.y(c.l));
    ctx.stroke();
    if (mode === "highlow") continue;
    const w = i >= feet ? 3 : mode === "volcandles" && c.v > 0 ? Math.max(1, (g.step * 0.95 * c.v) / volMax) : bw;
    const top = g.y(Math.max(c.o, c.c));
    const h = Math.max(1, g.y(Math.min(c.o, c.c)) - top);
    if (mode === "bars") {
      ctx.beginPath();
      ctx.moveTo(x - bw / 2, Math.round(g.y(c.o)) + 0.5);
      ctx.lineTo(x, Math.round(g.y(c.o)) + 0.5);
      ctx.moveTo(x, Math.round(g.y(c.c)) + 0.5);
      ctx.lineTo(x + bw / 2, Math.round(g.y(c.c)) + 0.5);
      ctx.stroke();
    } else if (mode === "hollow" && c.c >= c.o && bw >= 3) {
      ctx.clearRect(x - bw / 2, top, bw, h);
      ctx.strokeRect(Math.round(x - bw / 2) + 0.5, Math.round(top) + 0.5, Math.max(1, Math.round(bw) - 1), Math.max(1, Math.round(h) - 1));
    } else ctx.fillRect(x - w / 2, top, w, h);
  }
}

function drawCloseColumns(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, up: string, down: string, bw: number) {
  const { PAD, candles } = scene;
  const priceBottom = PAD.t + g.priceH;
  for (let i = g.from; i <= g.to; i++) {
    const c = candles[i];
    ctx.fillStyle = c.c >= (candles[i - 1]?.c ?? c.o) ? up : down;
    const y = g.y(c.c);
    ctx.fillRect(g.x(i) - bw / 2, y, bw, Math.max(1, priceBottom - y));
  }
}

function drawCloseLine(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, up: string, down: string, dpr: number) {
  const { PAD, mode, width, height, candles } = scene;
  const priceBottom = PAD.t + g.priceH;
  const baseY = mode === "baseline" ? Math.round(g.y(scene.prevClose ?? g.base)) + 0.5 : priceBottom;
  for (const above of mode === "baseline" ? [true, false] : [true]) {
    const col = mode === "baseline" ? (above ? up : down) : mode === "area" ? v("--accent") : scene.trendUp ? up : down;
    ctx.save();
    if (mode === "baseline") {
      ctx.beginPath();
      ctx.rect(0, above ? 0 : baseY, width, above ? baseY : height - baseY);
      ctx.clip();
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    traceLine(ctx, g, true, (pen) => {
      for (let i = g.from; i <= g.to; i++) {
        if (mode === "stepline" && i > g.from) pen.to(g.x(i), g.y(candles[i - 1].c));
        pen.to(g.x(i), g.y(candles[i].c));
      }
      pen.lift();
    });
    if (mode === "line" || mode === "stepline" || mode === "markers") {
      const grad = ctx.createLinearGradient(0, PAD.t, 0, priceBottom);
      grad.addColorStop(0, col);
      grad.addColorStop(1, "transparent");
      ctx.fillStyle = grad;
    } else ctx.fillStyle = col;
    ctx.globalAlpha = 0.18;
    if (dense(g)) {
      const boxes = columnBoxes(ctx, dpr);
      for (let i = g.from; i <= g.to; i++) boxes.add(g.x(i), g.y(candles[i].c), baseY);
      boxes.flush();
    } else {
      ctx.lineTo(g.x(g.to), baseY);
      ctx.lineTo(g.x(g.from), baseY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  if (mode === "markers" && g.step >= 3) {
    ctx.fillStyle = scene.trendUp ? up : down;
    ctx.beginPath();
    for (let i = g.from; i <= g.to; i++) {
      const x = g.x(i);
      ctx.moveTo(x + 2.5, g.y(candles[i].c));
      ctx.arc(x, g.y(candles[i].c), 2.5, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  if (mode === "baseline") {
    ctx.strokeStyle = v("--muted");
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(PAD.l, baseY);
    ctx.lineTo(width - PAD.r, baseY);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
