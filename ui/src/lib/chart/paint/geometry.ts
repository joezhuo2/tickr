import { drawingFlag } from "../../drawing/drawGroupStore.svelte";
import { fitScale, fromY, scaleLabel, toY } from "../scale";
import { paneRects } from "../panes";
import { panes } from "../paneStore.svelte";
import { positionPoints, timeToIndex, visibleOn } from "../../drawing/drawing";
import { prefs } from "../../ui/prefsStore.svelte";
import { priceDigits } from "../../instrument";
import { rebase } from "../compare";
import { rr } from "../../drawing/drawingDefaults.svelte";
import { visible } from "../viewport";
import { valueAt } from "./canvas";
import type { Geo, Scene } from "./scene";

// Geometry shared by drawing and hit-testing.
export function chartGeometry(scene: Scene): Geo {
  const { candles, width, PAD, height, ohlc, view, scale, prevClose, analysis, show, align, tools, times } = scene;
  const n = candles.length;
  const plotW = Math.max(1, width - PAD.l - PAD.r);
  const plotH = Math.max(1, height - PAD.t - PAD.b);
  const lay = paneRects(plotH, scene.shownPanes, scene.maxPane, panes.heights);
  const { priceH, volH } = lay;
  const volTop = PAD.t + lay.volTop;
  const [i0, i1] = visible(view, n);
  const prices: number[] = [];
  const fitValues: number[] = [];
  let vmax = 0;
  for (let i = i0; i <= i1; i++) {
    const c = candles[i];
    if (ohlc) prices.push(c.l, c.h, c.o, c.c);
    else prices.push(c.c);
    vmax = Math.max(vmax, c.v);
  }
  if (prevClose != null) {
    fitValues.push(prevClose);
  }
  // Keep overlays in view.
  if (analysis && show) {
    const fit = [
      ...(show.bollinger ? analysis.series.bollinger : []),
      ...(show.vwap ? [analysis.series.vwap] : []),
      ...(show.opening_range ? analysis.series.opening_range.slice(0, 2) : []),
    ];
    for (const line of fit.filter((l) => l.visible)) {
      for (let i = i0; i <= i1; i++) {
        const v = valueAt(align, line, i);
        if (v != null) {
          fitValues.push(v);
        }
      }
    }
  }
  for (const t of scene.marks.targetLevels) fitValues.push(t.price);
  if (!tools.hideDrawings) {
    const minBars = 90 / (plotW / Math.max(view.count, 1));
    for (const d of tools.list) {
      if (d.kind !== "position" || drawingFlag(tools.drawingSymbol, d, "hidden") || !visibleOn(d, scene.intervalCls)) continue;
      const [ia, ib] = d.points.map((p) => timeToIndex(times, p.t));
      if (Math.max(ia, ib, Math.min(ia, ib) + minBars) < i0 || Math.min(ia, ib) > i1) continue;
      const [entry, stop, target] = positionPoints(d.points, rr.reward).map((p) => p.price);
      fitValues.push(entry, stop, target);
    }
  }
  for (const l of scene.orderLines) fitValues.push(l.price);
  const base = candles[i0]?.c ?? 0;
  const cmp = scale === "percent" || scale === "indexed" ? scene.data.compareAligned.map((x) => ({ ...x, ...(x.aligned ? rebase(x.aligned, i0, i1, base) : { values: [], first: null }) })) : [];
  for (const x of cmp) for (let i = i0; i <= i1; i++) if (x.values[i] != null) fitValues.push(x.values[i]!);
  const fit = fitScale(prices, fitValues, scale, base);
  const activeScale = fit.scale;
  const { lo, hi } = scene.manual ?? fit;
  const step = plotW / Math.max(view.count, 1);
  const start = view.start;
  const invert = prefs.invert_scale;
  const { l: left, t: topPad } = PAD;
  return {
    n,
    i0,
    i1,
    j1: Math.max(i1, Math.ceil(start + view.count) - 1),
    from: Math.max(0, i0 - 1),
    to: Math.min(n - 1, i1 + 1),
    step,
    lo,
    hi,
    vmax,
    scale: activeScale,
    cmp: activeScale === "percent" || activeScale === "indexed" ? cmp : [],
    base,
    label: (v: number) => scaleLabel(v, activeScale, base, priceDigits(scene.chart?.meta.symbol, v)),
    plotW,
    priceH,
    mainH: lay.volTop + volH,
    volTop,
    volH,
    hidePrice: lay.hidePrice,
    overlays: lay.overlays,
    slots: lay.slots.map((r) => ({ ...r, top: PAD.t + r.top })),
    sizes: lay.sizes,
    x: (i: number) => left + step * (i - start + 0.5),
    y: (v: number) => topPad + toY(v, lo, hi, activeScale, invert) * priceH,
    price: (y: number) => fromY((y - PAD.t) / priceH, lo, hi, activeScale, invert),
    vy: (v: number) => volTop + volH - (vmax > 0 ? (v / vmax) * volH : 0),
  };
}
