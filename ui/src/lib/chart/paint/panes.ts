import { AUTOSCALE_STUDIES, CENTERED_STUDIES, HISTOGRAM_STUDIES, LEGEND_DIGITS, type Series, VOLUME_UNIT_STUDIES } from "../../studies/studies";
import { type PaneId, paneName } from "../panes";
import { drawSeasonality } from "../../studies/seasonality";
import { isHidden } from "../../studies/indicatorStore.svelte";
import { legendText } from "../../studies/indicators";
import { panes } from "../paneStore.svelte";
import { shown } from "../../pine/pineStyle";
import { volume } from "../../format";
import { bars, dotRow, plot, valueAt } from "./canvas";
import { drawPine, pineValues } from "./pine";
import { paneDivergence } from "./auto";
import { studyLegend, studyPen, tint } from "./studies";
import type { Geo, Scene } from "./scene";

const legendKey = (scene: Scene, id: PaneId) => scene.outputs.byKey.get(id)?.inst.key ?? (scene.outputs.pineIn(id) ? `pine:${scene.outputs.pineIn(id)!.id}` : id);
const legendName = (scene: Scene, id: PaneId) => (scene.outputs.byKey.has(id) ? studyLegend(scene, scene.outputs.byKey.get(id)!.inst) : (scene.outputs.pineIn(id)?.name ?? paneName(id)));

function paneScale(scene: Scene, id: PaneId, g: Geo, top: number, h: number): { y: (val: number) => number; ticks: [number, string][] } {
  if (id === "macd") {
    let extent = 1e-9;
    const { align } = scene;
    for (const l of scene.analysis?.series.macd ?? []) {
      for (let i = g.i0; i <= g.i1; i++) extent = Math.max(extent, Math.abs(valueAt(align, l, i) ?? 0));
    }
    return { y: (val) => top + h * (0.5 - val / (extent * 2.4)), ticks: [[0, "0"]] };
  }
  const { onBalance } = scene.outputs;
  if (id === "obv" && onBalance) {
    let lo = Infinity, hi = -Infinity;
    for (let i = g.i0; i <= g.i1; i++) { lo = Math.min(lo, onBalance[i]); hi = Math.max(hi, onBalance[i]); }
    const span = hi - lo || 1;
    return { y: (val) => top + h * (0.92 - ((val - lo) / span) * 0.84), ticks: [[hi, volume(hi)], [lo, volume(lo)]] };
  }
  if (id === "seasonality") return { y: () => top + h / 2, ticks: [] };
  const fv = scene.data.fundIn(id);
  if (fv) {
    let lo = Infinity, hi = -Infinity;
    for (let i = g.i0; i <= g.i1; i++) if (fv[i] != null) { lo = Math.min(lo, fv[i]!); hi = Math.max(hi, fv[i]!); }
    if (!Number.isFinite(lo)) [lo, hi] = [0, 1];
    else if (!(hi > lo)) [lo, hi] = [lo - (Math.abs(lo) * 0.1 || 1), hi + (Math.abs(hi) * 0.1 || 1)];
    const label = (t: number): [number, string] => [t, id === "revenue" ? volume(t) : String(+t.toPrecision(4))];
    return { y: (val) => top + h * (0.92 - ((val - lo) / (hi - lo)) * 0.84), ticks: [label(hi), label(lo)] };
  }
  const pp = scene.outputs.pineIn(id);
  if (pp) {
    const pineOut = pp.out;
    const st = pp.styles;
    let lo = Infinity, hi = -Infinity;
    const fit = (val: number | null) => { if (val != null) { lo = Math.min(lo, val); hi = Math.max(hi, val); } };
    pineOut.plots.forEach((p, k) => {
      if (!shown(st, `plot:${k}`) || !(p.linewidth > 0)) return;
      for (let i = Math.max(0, g.i0); i <= g.i1; i++) fit(p.values[i]);
      if (p.bars || p.style === "area") fit(p.histbase);
    });
    pineOut.lines.forEach((l, k) => shown(st, `line:${k}`) && fit(l.price));
    for (const d of pineOut.drawings) if (shown(st, `draw:${d.kind}`) && Math.max(d.x1, d.x2) >= g.i0 && Math.min(d.x1, d.x2) <= g.i1) [d.y1, d.y2].forEach((val) => Number.isFinite(val) && fit(val));
    for (const m of pineOut.marks) if (m.location === "absolute") for (const pt of m.points) if (pt.i >= g.i0 && pt.i <= g.i1) fit(pt.price);
    if (!(hi > lo)) [lo, hi] = Number.isFinite(lo) ? [lo - 1, lo + 1] : [0, 1];
    const label = (t: number): [number, string] => [t, String(+t.toPrecision(4))];
    return { y: (val) => top + h * (0.92 - ((val - lo) / (hi - lo)) * 0.84), ticks: pineOut.lines.length ? pineOut.lines.map((l) => label(l.price)) : [label(hi), label(lo)] };
  }
  const x = scene.outputs.byKey.get(id);
  const study = x?.inst.study;
  if (x && study === "cci") {
    let lo = -100, hi = 100;
    for (let i = g.i0; i <= g.i1; i++) { lo = Math.min(lo, x.r.value[i] ?? lo); hi = Math.max(hi, x.r.value[i] ?? hi); }
    return { y: (val) => top + h * (0.92 - ((val - lo) / (hi - lo)) * 0.84), ticks: [[100, "100"], [0, "0"], [-100, "-100"]] };
  }
  if (x && study === "correl") return { y: (val) => top + h * (0.5 - val / 2.4), ticks: [[1, "1"], [0, "0"], [-1, "-1"]] };
  if (x && study && AUTOSCALE_STUDIES.includes(study)) {
    let lo = Infinity, hi = -Infinity;
    for (const s of Object.values(x.r)) for (let i = g.i0; i <= g.i1; i++) if (s[i] != null) { lo = Math.min(lo, s[i]!); hi = Math.max(hi, s[i]!); }
    if (!(hi > lo)) [lo, hi] = Number.isFinite(lo) ? [lo - 1, lo + 1] : [0, 1];
    const label = (t: number): [number, string] => [t, VOLUME_UNIT_STUDIES.includes(study) ? volume(t) : String(+t.toPrecision(4))];
    return { y: (val) => top + h * (0.92 - ((val - lo) / (hi - lo)) * 0.84), ticks: study === "bbpct" ? [[1, "1"], [0, "0"]] : study === "vortex" || study === "rvol" ? [[1, "1"]] : [label(hi), label(lo)] };
  }
  if (study === "chop") return { y: (val) => top + (1 - val / 100) * h, ticks: [[61.8, "61.8"], [38.2, "38.2"]] };
  if (x && study && CENTERED_STUDIES.includes(study)) {
    let extent = 1e-9;
    for (const s of Object.values(x.r)) for (let i = g.i0; i <= g.i1; i++) extent = Math.max(extent, Math.abs(s[i] ?? 0));
    return { y: (val) => top + h * (0.5 - val / (extent * 2.4)), ticks: [[0, "0"]] };
  }
  if (study === "willr") return { y: (val) => top + (-val / 100) * h, ticks: [[-20, "-20"], [-80, "-80"]] };
  return { y: (val) => top + (1 - val / 100) * h, ticks: (id === "rsi" || study === "rsi_study" ? [30, 50, 70] : [20, 80]).map((t) => [t, String(t)]) };
}

function drawPane(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, id: PaneId, top: number, h: number, row: number, legendTop: number | null, axis: "right" | "left" | null) {
  const { width, PAD } = scene;
  const right = width - PAD.r;
  const { y, ticks } = paneScale(scene, id, g, top, h);
  const x = scene.outputs.byKey.get(id);
  const study = x?.inst.study;
  ctx.font = `10px ${v("--font")}`;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  if (axis) {
    ctx.fillStyle = v("--muted");
    ctx.textBaseline = "middle";
    ctx.textAlign = axis === "right" ? "left" : "right";
    for (const [t, label] of ticks) ctx.fillText(label, axis === "right" ? right + 8 : PAD.l - 6, y(t));
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD.l, top, g.plotW, h);
  ctx.clip();
  if (axis === "right" && id !== "obv") {
    for (const [t] of ticks) {
      const solid = id === "macd" || (!!study && CENTERED_STUDIES.includes(study)) || t === 50 || (study === "cci" && t === 0);
      ctx.strokeStyle = v(solid ? "--grid" : "--muted");
      ctx.setLineDash(solid ? [] : [2, 3]);
      ctx.beginPath();
      ctx.moveTo(PAD.l, Math.round(y(t)) + 0.5);
      ctx.lineTo(right, Math.round(y(t)) + 0.5);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  ctx.lineWidth = 1.3;
  let legend: (at: number) => string = () => "";
  let col = v("--rsi");
  const key = legendKey(scene, id);
  if (isHidden(key)) {
    col = v("--muted");
    legend = () => legendName(scene, id);
  } else if (x) {
    const { inst, r, htf } = x;
    const name = studyLegend(scene, inst);
    const line = (values: Series, c: string) => { ctx.strokeStyle = c; plot(ctx, g, values, y, htf); };
    if (r.k || (r.value && r.signal)) {
      const [a, b] = r.k ? [r.k, r.d] : [r.value, r.signal];
      line(a, col);
      line(b, v("--ma-2"));
      legend = (at) => VOLUME_UNIT_STUDIES.includes(inst.study) ? `${name}  ${volume(a[at] ?? 0)}  ${volume(b[at] ?? 0)}` : legendText(name, [a[at], b[at]], LEGEND_DIGITS[inst.study] ?? 1);
    } else if (inst.study === "aroon" || r.plus) {
      const [a, b] = inst.study === "aroon" ? [r.up, r.down] : [r.plus, r.minus];
      col = v("--up");
      line(a, col);
      line(b, v("--down"));
      legend = (at) => legendText(name, [a[at], b[at]], inst.study === "vortex" ? 3 : (LEGEND_DIGITS[inst.study] ?? 1));
    } else if (HISTOGRAM_STUDIES.includes(inst.study)) {
      for (const rising of [true, false]) {
        ctx.fillStyle = v(rising ? "--up" : "--down");
        bars(ctx, g, y, (i) => {
          const value = r.value[i];
          return value == null || (value >= (inst.study === "vdelta" ? 0 : (r.value[i - 1] ?? value))) !== rising ? null : value;
        });
      }
      for (const [dots, c] of [[r.on, "--down"], [r.off, "--up"]] as const) {
        if (!dots) continue;
        ctx.fillStyle = v(c);
        dotRow(ctx, g, dots, () => y(0));
      }
      legend = (at) => inst.study === "vdelta" ? `${name}  ${volume(r.value[at] ?? 0)}` : legendText(name, [r.value[at]], LEGEND_DIGITS[inst.study] ?? 2);
    } else if (r.hist) {
      ctx.globalAlpha = 0.5;
      for (const rising of [true, false]) {
        ctx.fillStyle = v(rising ? "--up" : "--down");
        bars(ctx, g, y, (i) => {
          const value = r.hist![i];
          return value == null || value >= 0 !== rising ? null : value;
        });
      }
      ctx.globalAlpha = 1;
      line(r.line, col);
      line(r.signal, v("--ma-2"));
      legend = (at) => legendText(name, [r.line[at], r.signal[at], r.hist[at]], 2);
    } else {
      col = v(inst.study === "cci" || inst.study === "roc" ? "--ma-1" : inst.study === "willr" ? "--ma-2" : inst.study === "rsi_study" ? "--rsi" : "--accent");
      line(r.value, col);
      legend = (at) => VOLUME_UNIT_STUDIES.includes(inst.study) ? `${name}  ${volume(r.value[at] ?? 0)}` : legendText(name, [r.value[at]], LEGEND_DIGITS[inst.study] ?? (inst.study === "cmf" || inst.study === "bbpct" || inst.study === "trix" || inst.study === "correl" ? 3 : inst.study === "roc" || inst.study === "atr" || inst.study === "bbw" || inst.study === "hv" ? 2 : 1));
    }
    paneDivergence(scene, ctx, g, v, inst.key, r.line ?? r.value, y);
    for (const c of scene.outputs.computed) {
      if (c.parent?.key !== inst.key) continue;
      ctx.save();
      line(c.r.value, studyPen(ctx, v, c.inst, tint(c.inst, 1)));
      ctx.restore();
      const before = legend;
      legend = (at) => `${before(at)}  ${legendText(studyLegend(scene, c.inst), [c.r.value[at]], 2)}`;
    }
  } else if (scene.outputs.pineIn(id)) {
    const p = scene.outputs.pineIn(id)!;
    col = drawPine(scene, ctx, g, v, p.out, y, top, h, p.styles);
    legend = (at) => legendText(p.name, pineValues(p.out, at, p.styles), 2);
  } else if (scene.data.fundIn(id)) {
    const fv = scene.data.fundIn(id)!;
    col = v("--accent");
    ctx.strokeStyle = col;
    plot(ctx, g, fv, y, true);
    legend = (at) => id === "revenue" ? `Revenue (quarterly)  ${fv[at] == null ? "—" : volume(fv[at]!)}` : legendText(id === "eps" ? "EPS (quarterly)" : "P/E (trailing 12-month EPS)", [fv[at]], 2);
  } else if (id === "obv" && scene.outputs.onBalance) {
    col = v("--accent");
    ctx.strokeStyle = col;
    plot(ctx, g, scene.outputs.onBalance, y);
    legend = (at) => `OBV  ${volume(scene.outputs.onBalance![at] ?? 0)}`;
  } else if (id === "seasonality" && scene.data.seasonStats) {
    col = v("--accent");
    drawSeasonality(ctx, scene.data.seasonStats, { left: PAD.l, width: g.plotW, top, h }, { up: v("--up"), down: v("--down"), text: v("--muted"), grid: v("--grid") });
    legend = () => `Seasonality  average return and % of years up by month · ${Math.max(...scene.data.seasonStats!.map((s) => s.years))} years`;
  } else if (id === "seasonality" && scene.data.seasonDown) {
    legend = () => "Seasonality  could not load, trying again on the next refresh";
  }
  ctx.restore();
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  scene.ink.paneLegends.push({ text: legend, col: () => col, key, row, top: legendTop });
}

export function drawPanes(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { PAD, width, height } = scene;
  if (g.hidePrice) ctx.clearRect(0, PAD.t, width, height - PAD.t - PAD.b);
  else g.overlays.forEach((id, k) => drawPane(scene, ctx, g, v, id, PAD.t, g.priceH, k, null, k === 0 && panes.left === "off" ? "left" : null));
  for (const slot of g.slots) {
    ctx.strokeStyle = v("--grid");
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(PAD.l, Math.round(slot.top) + 0.5);
    ctx.lineTo(width - PAD.r, Math.round(slot.top) + 0.5);
    ctx.stroke();
    slot.ids.forEach((id, k) => drawPane(scene, ctx, g, v, id, slot.top, slot.h, k, slot.top + 2, k === 0 ? "right" : k === 1 ? "left" : null));
  }
  ctx.font = `11px ${v("--font")}`;
}
