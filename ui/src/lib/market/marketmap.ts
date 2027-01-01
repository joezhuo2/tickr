import { layoutHeatmap, type HeatTile } from "./heatmap";
import type { HeatQuote } from "../types";

export const SECTOR_HEAD = 18;

export interface SectorBlock {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  tiles: HeatTile[];
}

type Weight = (r: HeatQuote) => number;
const byCap: Weight = (r) => r.market_cap;

function group(rows: HeatQuote[], sector: string | null, weight: Weight = byCap): Map<string, HeatQuote[]> {
  const groups = new Map<string, HeatQuote[]>();
  for (const r of rows) {
    if (!(weight(r) > 0) || (sector && r.sector !== sector)) continue;
    const list = groups.get(r.sector);
    if (list) list.push(r);
    else groups.set(r.sector, [r]);
  }
  return groups;
}

export function sectorNames(rows: HeatQuote[], weight: Weight = byCap): string[] {
  const sum = (list: HeatQuote[]) => list.reduce((s, r) => s + weight(r), 0);
  return [...group(rows, null, weight)].sort((a, b) => sum(b[1]) - sum(a[1])).map(([name]) => name);
}

export function layoutMarket(rows: HeatQuote[], sector: string | null, width: number, height: number, weight: Weight = byCap): SectorBlock[] {
  const groups = group(rows, sector, weight);
  const weights = [...groups].map(([id, list]) => ({ id, weight: list.reduce((s, r) => s + weight(r), 0) }));
  return layoutHeatmap(weights, width, height).map((b) => ({
    name: b.id,
    x: b.x,
    y: b.y,
    w: b.w,
    h: b.h,
    tiles: layoutHeatmap(
      groups.get(b.id)!.map((r) => ({ id: r.symbol, weight: weight(r) })),
      b.w,
      Math.max(0, b.h - SECTOR_HEAD),
    ),
  }));
}
