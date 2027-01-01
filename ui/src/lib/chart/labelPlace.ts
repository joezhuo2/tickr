export type LabelIn = { x: number; y: number; w: number; h: number; dir: 1 | -1; rank: number };
export type Bounds = { left: number; right: number; top: number; bottom: number };

const CELL = 32;

export function placeLabels(items: LabelIn[], b: Bounds, tries = 2): ({ x: number; y: number } | null)[] {
  const out: ({ x: number; y: number } | null)[] = items.map(() => null);
  const placed = new Map<number, { x0: number; y0: number; x1: number; y1: number }[]>();
  const order = items.map((_, i) => i).sort((p, q) => items[q].rank - items[p].rank || p - q);
  for (const i of order) {
    const { w, h, dir } = items[i];
    if (w > b.right - b.left || h > b.bottom - b.top) continue;
    const x0 = Math.max(b.left, Math.min(items[i].x - w / 2, b.right - w));
    const from = Math.floor(x0 / CELL);
    const to = Math.floor((x0 + w) / CELL);
    for (let k = 0; k <= tries; k++) {
      const y0 = Math.max(b.top, Math.min(items[i].y + dir * k * h, b.bottom - h));
      let hit = false;
      for (let c = from; c <= to && !hit; c++) hit = placed.get(c)?.some((r) => x0 < r.x1 && r.x0 < x0 + w && y0 < r.y1 && r.y0 < y0 + h) ?? false;
      if (hit) continue;
      const box = { x0, y0, x1: x0 + w, y1: y0 + h };
      for (let c = from; c <= to; c++) {
        const cell = placed.get(c);
        if (cell) cell.push(box);
        else placed.set(c, [box]);
      }
      out[i] = { x: x0 + w / 2, y: y0 };
      break;
    }
  }
  return out;
}
