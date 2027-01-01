import type { PineTable, PineTableCell } from "./pine";

const FONT: Record<string, number> = { tiny: 8, small: 10, normal: 12, large: 16, huge: 22, auto: 12 };
const PAD = 4;
const MARGIN = 6;

const px = (size: string) => FONT[size] ?? (Number(size) > 0 ? Number(size) : 12);
const sum = (v: number[], from = 0, n = v.length) => v.slice(from, from + n).reduce((a, b) => a + b, 0);

export function tableLayout(t: PineTable, measure: (cell: PineTableCell) => [number, number], box: { l: number; t: number; r: number; b: number }) {
  const cw = new Array<number>(t.columns).fill(0);
  const rh = new Array<number>(t.rows).fill(0);
  const sizes = new Map(t.cells.map((c) => [c, measure(c)]));
  for (const [c, [w, h]] of sizes) {
    if (c.colspan === 1) cw[c.column] = Math.max(cw[c.column], w);
    if (c.rowspan === 1) rh[c.row] = Math.max(rh[c.row], h);
  }
  for (const [c, [w, h]] of sizes) {
    const sw = sum(cw, c.column, c.colspan) + t.borderwidth * (c.colspan - 1);
    const sh = sum(rh, c.row, c.rowspan) + t.borderwidth * (c.rowspan - 1);
    if (sw < w) cw[Math.min(t.columns, c.column + c.colspan) - 1] += w - sw;
    if (sh < h) rh[Math.min(t.rows, c.row + c.rowspan) - 1] += h - sh;
  }
  const width = sum(cw) + t.borderwidth * (t.columns - 1) + 2 * t.framewidth;
  const height = sum(rh) + t.borderwidth * (t.rows - 1) + 2 * t.framewidth;
  const [v, hz] = t.position.split("_");
  const x = hz === "left" ? box.l + MARGIN : hz === "right" ? box.r - MARGIN - width : box.l + (box.r - box.l - width) / 2;
  const y = v === "top" ? box.t + MARGIN : v === "bottom" ? box.b - MARGIN - height : box.t + (box.b - box.t - height) / 2;
  const xs = cw.map((_, i) => x + t.framewidth + sum(cw, 0, i) + t.borderwidth * i);
  const ys = rh.map((_, i) => y + t.framewidth + sum(rh, 0, i) + t.borderwidth * i);
  const rect = (c: PineTableCell) => ({ x: xs[c.column], y: ys[c.row], w: sum(cw, c.column, c.colspan) + t.borderwidth * (c.colspan - 1), h: sum(rh, c.row, c.rowspan) + t.borderwidth * (c.rowspan - 1) });
  return { x, y, width, height, rect };
}

export function drawPineTables(ctx: CanvasRenderingContext2D, tables: readonly PineTable[], box: { l: number; t: number; r: number; b: number }, font: string, ink: string): void {
  const W = box.r - box.l;
  const H = box.b - box.t;
  const measure = (c: PineTableCell): [number, number] => {
    ctx.font = `${px(c.size)}px ${font}`;
    const lines = c.text.split("\n");
    const w = Math.max(0, ...lines.map((l) => ctx.measureText(l).width)) + PAD * 2;
    const h = lines.length * px(c.size) * 1.25 + PAD * 2;
    return [Math.max(w, (c.width * W) / 100), Math.max(h, (c.height * H) / 100)];
  };
  for (const t of tables) {
    if (!t.cells.length) continue;
    const L = tableLayout(t, measure, box);
    ctx.save();
    ctx.setLineDash([]);
    if (t.bgcolor) {
      ctx.fillStyle = t.bgcolor;
      ctx.fillRect(L.x, L.y, L.width, L.height);
    }
    for (const c of t.cells) {
      const r = L.rect(c);
      if (c.bgcolor) {
        ctx.fillStyle = c.bgcolor;
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
      if (t.borderwidth > 0 && t.bordercolor) {
        ctx.lineWidth = t.borderwidth;
        ctx.strokeStyle = t.bordercolor;
        ctx.strokeRect(r.x - t.borderwidth / 2, r.y - t.borderwidth / 2, r.w + t.borderwidth, r.h + t.borderwidth);
      }
      if (!c.text) continue;
      const size = px(c.size);
      const lines = c.text.split("\n");
      ctx.font = `${size}px ${font}`;
      ctx.fillStyle = c.textcolor || ink;
      ctx.textAlign = c.halign;
      ctx.textBaseline = "middle";
      const tx = c.halign === "left" ? r.x + PAD : c.halign === "right" ? r.x + r.w - PAD : r.x + r.w / 2;
      const block = lines.length * size * 1.25;
      const top = c.valign === "top" ? r.y + PAD : c.valign === "bottom" ? r.y + r.h - PAD - block : r.y + (r.h - block) / 2;
      lines.forEach((l, k) => ctx.fillText(l, tx, top + (k + 0.5) * size * 1.25));
    }
    if (t.framewidth > 0 && t.framecolor) {
      ctx.lineWidth = t.framewidth;
      ctx.strokeStyle = t.framecolor;
      ctx.strokeRect(L.x + t.framewidth / 2, L.y + t.framewidth / 2, L.width - t.framewidth, L.height - t.framewidth);
    }
    ctx.restore();
  }
}
