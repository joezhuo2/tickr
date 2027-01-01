import { netSentiment, num } from "../../format";
import { prefs } from "../../ui/prefsStore.svelte";
import { axisTag, clipPlot } from "./canvas";
import type { Geo, Scene } from "./scene";

export function drawEvents(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { PAD } = scene;
  clipPlot(scene, ctx);
  const stacked = new Map<number, number>();
  for (const [color, at] of [
    ["--accent", scene.marks.earningsAt],
    ["--rating", scene.marks.ratingsAt],
    ["--news", scene.marks.newsAt],
    ["--dividend", scene.marks.dividendsAt],
    ["--split", scene.marks.splitsAt],
  ] as const) {
    ctx.fillStyle = v(color);
    for (const i of at.keys()) {
      const k = stacked.get(i) ?? 0;
      stacked.set(i, k + 1);
      ctx.beginPath();
      const y = PAD.t + g.priceH - 5 - 10 * k;
      ctx.arc(g.x(i), y, 4, 0, Math.PI * 2);
      ctx.fill();
      const tone = at === scene.marks.newsAt ? netSentiment(scene.marks.newsAt.get(i)!.map((a) => a.sentiment)) : "neutral";
      if (tone !== "neutral") {
        ctx.fillStyle = v(tone === "positive" ? "--up" : "--down");
        ctx.beginPath();
        ctx.arc(g.x(i), y, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = v(color);
      }
    }
  }
  ctx.restore();
}

export function drawFills(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { PAD } = scene;
  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD.l - 4, PAD.t, g.plotW + 8, g.mainH);
  ctx.clip();
  ctx.strokeStyle = v("--bg");
  ctx.lineWidth = 1;
  for (const m of scene.marks.fillMarks) {
    if (m.i < g.i0 || m.i > g.i1) continue;
    const x = g.x(m.i);
    const y = g.y(m.price);
    const dir = m.buy ? 1 : -1;
    ctx.fillStyle = v(m.buy ? "--up" : "--down");
    ctx.beginPath();
    ctx.moveTo(x, y + dir * 2);
    ctx.lineTo(x - 5, y + dir * 10);
    ctx.lineTo(x + 5, y + dir * 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawOrderLines(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { PAD, width } = scene;
  for (const line of scene.orderLines) {
    const at = scene.tools.orderDrag?.id === line.id ? scene.tools.orderDrag.price : line.price;
    const y = Math.round(g.y(at)) + 0.5;
    if (y < PAD.t || y > PAD.t + g.mainH) continue;
    const col = v(line.side === "buy" ? "--up" : "--down");
    ctx.strokeStyle = col;
    ctx.lineWidth = scene.tools.orderDrag?.id === line.id ? 2 : 1;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(PAD.l, y);
    ctx.lineTo(width - PAD.r, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `10px ${v("--font")}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    const text = `${line.label} @ ${num(at)}`;
    ctx.fillStyle = v("--bg");
    ctx.fillRect(PAD.l + 4, y - 14, ctx.measureText(text).width + 6, 13);
    ctx.fillStyle = col;
    ctx.fillText(text, PAD.l + 7, y - 2);
    ctx.font = `11px ${v("--font")}`;
    axisTag(scene, ctx, y, g.label(at), col, v("--bg"));
  }
}

export function drawBidAsk(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, q: { bid: number; ask: number }) {
  const { PAD, width } = scene;
  const [ya, yb] = [q.ask, q.bid].map((p) => Math.round(g.y(p)) + 0.5);
  if (Math.min(ya, yb) < PAD.t || Math.max(ya, yb) > PAD.t + g.mainH) return;
  const cols = [v("--down"), v("--up")];
  if (prefs.bidask_lines) {
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    [ya, yb].forEach((y, k) => {
      ctx.strokeStyle = cols[k];
      ctx.beginPath();
      ctx.moveTo(PAD.l, y);
      ctx.lineTo(width - PAD.r, y);
      ctx.stroke();
    });
    ctx.setLineDash([]);
  }
  if (!prefs.bidask_labels) return;
  const mid = (ya + yb) / 2;
  const apart = Math.abs(ya - yb) < 16 ? (ya <= yb ? -8 : 8) : null;
  axisTag(scene, ctx, apart == null ? ya : mid + apart, g.label(q.ask), cols[0], v("--bg"));
  axisTag(scene, ctx, apart == null ? yb : mid - apart, g.label(q.bid), cols[1], v("--bg"));
  const text = `spread ${num(q.ask - q.bid)}`;
  ctx.font = `10px ${v("--font")}`;
  const w = ctx.measureText(text).width + 6;
  ctx.fillStyle = v("--bg");
  ctx.fillRect(width - PAD.r - w - 2, mid - 6, w, 12);
  ctx.fillStyle = v("--muted");
  ctx.textAlign = "right";
  ctx.fillText(text, width - PAD.r - 5, mid);
  ctx.font = `11px ${v("--font")}`;
  ctx.textAlign = "left";
}
