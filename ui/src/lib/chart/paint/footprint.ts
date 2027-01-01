import { type FootBar, compactSize, footprint } from "../footprint";
import { tpoTick } from "../tpo";
import type { Geo, Scene } from "./scene";

export function drawFootprint(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, up: string, down: string): number {
  const { candles, PAD, footSecs, footTrades, footCache } = scene;
  const from = Math.max(g.from, scene.footFrom);
  if (!footSecs || from > g.to || g.step < FOOT_CELLS) return Infinity;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = g.i0; i <= g.i1; i++) {
    lo = Math.min(lo, candles[i].l);
    hi = Math.max(hi, candles[i].h);
  }
  const tick = tpoTick(lo, hi, Math.max(4, Math.abs(g.y(lo) - g.y(hi)) / 14));
  const bars: [number, FootBar][] = [];
  let max = 0;
  for (let i = from; i <= g.to; i++) {
    const bar = footprint(footTrades, candles[i].t, Math.min(candles[i].t + footSecs, candles[i + 1]?.t ?? Infinity), tick, footCache);
    if (!bar) continue;
    bars.push([i, bar]);
    max = Math.max(max, bar.max);
  }
  const half = Math.min(g.step * 0.47, 90);
  const floor = PAD.t + g.mainH;
  const accent = v("--accent");
  const text = v("--text");
  ctx.textBaseline = "middle";
  for (const [i, bar] of bars) {
    const x = Math.round(g.x(i)) + 0.5;
    for (let r = 0; r < bar.buy.length; r++) {
      const ya = g.y((bar.low + r) * tick);
      const yb = g.y((bar.low + r + 1) * tick);
      const y = Math.min(ya, yb);
      const h = Math.abs(ya - yb);
      if (y > floor || y + h < PAD.t) continue;
      const size = Math.min(11, h - 3, (half - 7) / 2.6);
      const labels = size >= 8;
      if (labels) ctx.font = `${size}px ${v("--font")}`;
      for (const [vol, side] of [[bar.sell[r], -1], [bar.buy[r], 1]]) {
        if (!vol) continue;
        ctx.fillStyle = side < 0 ? down : up;
        ctx.globalAlpha = 0.06 + 0.44 * Math.sqrt(vol / max);
        ctx.fillRect(side < 0 ? x - half : x + 3, y + 0.5, half - 3, Math.max(1, h - 1));
        ctx.globalAlpha = 1;
        if (!labels) continue;
        ctx.fillStyle = text;
        ctx.textAlign = side < 0 ? "right" : "left";
        ctx.fillText(compactSize(vol), x + side * 6, y + h / 2);
      }
      if (r === bar.poc) {
        ctx.fillStyle = accent;
        ctx.fillRect(x - half, y + 0.5, 2, Math.max(1, h - 1));
        ctx.fillRect(x + half - 2, y + 0.5, 2, Math.max(1, h - 1));
      }
    }
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  return from;
}

export const FOOT_CELLS = 16;
