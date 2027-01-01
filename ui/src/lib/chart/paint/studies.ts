import { DEFAULT_LOOK, SETTING_LABELS, type StudyInstance, paramText } from "../../studies/studySettings";
import { type Series, studyTimeframe } from "../../studies/studies";
import { isHidden } from "../../studies/indicatorStore.svelte";
import { legendText } from "../../studies/indicators";
import { lineDash } from "../../studies/chartPatternStyles";
import { num } from "../../format";
import { studySettings as ss } from "../../studies/studyStore.svelte";
import { dotRow, fillBand, plot } from "./canvas";
import { drawPine, pineValues } from "./pine";
import { drawProfile } from "./profile";
import { drawTpoStudy } from "./tpo";
import type { Geo, Legend, Scene } from "./scene";

export const studyLegend = (scene: Scene, inst: StudyInstance) => `${[SETTING_LABELS[inst.study], paramText(inst)].filter(Boolean).join(" ")}${inst.tf !== "chart" && studyTimeframe(inst.tf, scene.chart?.interval) ? ` ${inst.tf}` : ""}`;
const TINTS = ["--ma-1", "--ma-2", "--accent", "--rsi"];

export function studyPen(ctx: CanvasRenderingContext2D, v: (name: string) => string, inst: StudyInstance, fallback: string): string {
  const look = ss.styles[inst.key] ?? DEFAULT_LOOK;
  if (look.width > 1) ctx.lineWidth = look.width;
  ctx.setLineDash(lineDash(look.line, look.width));
  return look.color || v(fallback);
}

export const tint = (inst: StudyInstance, base: number) => TINTS[(base + Math.max(0, Number(inst.key.split("-")[1] ?? 1) - 1)) % TINTS.length];

export function drawCompare(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { PAD } = scene;
  if (!g.cmp.length || g.n === 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD.l, PAD.t, g.plotW, g.mainH);
  ctx.clip();
  ctx.font = `10px ${v("--font")}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.lineWidth = 1.2;
  const group: Legend[] = [];
  scene.ink.legends.push(group);
  for (const x of g.cmp) {
    const col = v(x.color);
    ctx.strokeStyle = col;
    plot(ctx, g, x.values, g.y);
    group.push({
      text: (at) => {
        const val = x.aligned?.[at];
        const change = x.first && val != null ? (val / x.first - 1) * 100 : null;
        return change == null ? `${x.symbol} no data` : `${x.symbol} ${change >= 0 ? "+" : ""}${change.toFixed(1)}%`;
      },
      col: () => col,
    });
  }
  ctx.restore();
  ctx.font = `11px ${v("--font")}`;
}

export function drawStudies(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { width, PAD } = scene;
  const { sessionKeys, pivotLevels, overlayStudies, pineOuts } = scene.outputs;
  if (g.n === 0 || !(overlayStudies.length || pivotLevels || sessionKeys || pineOuts.some((p) => p.out.overlay))) return;
  const right = width - PAD.r;
  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD.l, PAD.t, g.plotW, g.mainH);
  ctx.clip();
  ctx.font = `10px ${v("--font")}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.lineWidth = 1.2;
  const group: Legend[] = [];
  scene.ink.legends.push(group);
  const legend = (text: string | ((at: number) => string), col: string | ((at: number) => string), key?: string) =>
    group.push({ text: typeof text === "string" ? () => text : text, col: typeof col === "string" ? () => col : col, key });
  if (sessionKeys && !isHidden("svp")) {
    let i = g.i0;
    while (i > 0 && sessionKeys[i - 1] === sessionKeys[i]) i--;
    for (let drawn = 0; i <= g.i1 && drawn < 80; drawn++) {
      let j = i;
      while (j + 1 < g.n && sessionKeys[j + 1] === sessionKeys[i]) j++;
      drawProfile(scene, ctx, g, i, j, v, 16);
      i = j + 1;
    }
  }
  if (pivotLevels && isHidden("pivots")) legend("Pivots", v("--muted"), "pivots");
  else if (pivotLevels) {
    const names = ["p", "r1", "r2", "s1", "s2"] as const;
    ctx.lineWidth = 1;
    for (const name of names) {
      ctx.strokeStyle = v(name === "p" ? "--muted" : name[0] === "r" ? "--down" : "--up");
      ctx.beginPath();
      for (let i = g.i0; i <= g.i1; i++) {
        const level = pivotLevels[i];
        if (!level) continue;
        const y = Math.round(g.y(level[name])) + 0.5;
        ctx.moveTo(g.x(i) - g.step / 2, y);
        ctx.lineTo(g.x(i) + g.step / 2, y);
      }
      ctx.stroke();
      const last = pivotLevels[g.i1];
      if (last) {
        ctx.fillStyle = ctx.strokeStyle;
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText(`${name.toUpperCase()} ${num(last[name])}`, right - 4, g.y(last[name]) - 2);
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
      }
    }
    legend(`Pivots ${ss.pivotType}`, v("--muted"), "pivots");
  }
  for (const { inst, r, htf } of overlayStudies) {
    const name = studyLegend(scene, inst);
    if (isHidden(inst.key)) {
      legend(name, v("--muted"), inst.key);
      continue;
    }
    const line = (values: Series, col: string) => { ctx.strokeStyle = v(col); plot(ctx, g, values, g.y, htf); };
    ctx.lineWidth = 1.2;
    if (inst.study === "ichimoku") {
      ctx.globalAlpha = 0.1;
      for (const rising of [true, false]) {
        ctx.fillStyle = v(rising ? "--up" : "--down");
        fillBand(ctx, g, r.spanA, r.spanB, (a, b) => a >= b === rising);
      }
      ctx.globalAlpha = 1;
      for (const [values, col] of [[r.tenkan, "--ma-1"], [r.kijun, "--ma-2"], [r.spanA, "--up"], [r.spanB, "--down"], [r.chikou, "--muted"]] as const) line(values, col);
      legend((at) => legendText(name, [r.tenkan[at], r.kijun[at], r.spanA[at], r.spanB[at]]), v("--ma-1"), inst.key);
    } else if (inst.study === "tpo_ib" || inst.study === "tpo_singles" || inst.study === "tpo_npoc") {
      drawTpoStudy(scene, ctx, g, v, inst);
      legend(name, v("--accent"), inst.key);
    } else if (inst.study === "vwap_study") {
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle = ss.styles[inst.key]?.color || v("--vwap");
      ctx.lineWidth = 1;
      for (const n of [1, 2, 3]) {
        const upper = r[`upper${n}`];
        const lower = r[`lower${n}`];
        if (!upper) continue;
        ctx.globalAlpha = 0.05;
        fillBand(ctx, g, upper, lower);
        ctx.globalAlpha = 0.6;
        plot(ctx, g, upper, g.y);
        plot(ctx, g, lower, g.y);
        ctx.globalAlpha = 1;
      }
      ctx.lineWidth = 1.2;
      const col = studyPen(ctx, v, inst, "--vwap");
      plot(ctx, g, r.value, g.y);
      ctx.restore();
      legend((at) => legendText(name, [r.value, r.upper1, r.lower1, r.upper2, r.lower2, r.upper3, r.lower3].filter(Boolean).map((s) => s[at])), col, inst.key);
    } else if (inst.study === "ribbon") {
      Object.values(r).forEach((values, k) => line(values, TINTS[k % TINTS.length]));
      legend(name, v(TINTS[0]), inst.key);
    } else if (inst.study === "supertrend" || inst.study === "chandelier" || inst.study === "atr_stop") {
      line(r.up, "--up");
      line(r.down, "--down");
      legend((at) => legendText(name, [r.value[at]]), (at) => v(r.up[at] != null ? "--up" : "--down"), inst.key);
    } else if (inst.study === "keltner" || inst.study === "donchian" || inst.study === "linreg" || inst.study === "envelope") {
      ctx.lineWidth = 1;
      const [edge, mid, low] = inst.study === "keltner" || inst.study === "envelope" ? ["--ma-2", "--ma-1", "--ma-2"] : inst.study === "donchian" ? ["--up", "--muted", "--down"] : ["--down", "--muted", "--up"];
      line(r.upper, edge);
      line(r.mid, mid);
      line(r.lower, low);
      legend((at) => legendText(name, [r.upper[at], r.mid[at], r.lower[at]]), v(inst.study === "keltner" || inst.study === "envelope" ? edge : mid), inst.key);
    } else if (inst.study === "psar") {
      for (const rising of [true, false]) {
        const dots = rising ? r.up : r.down;
        ctx.fillStyle = v(rising ? "--up" : "--down");
        dotRow(ctx, g, dots, g.y);
      }
      legend((at) => legendText(name, [r.value[at]]), (at) => v(r.up[at] != null ? "--up" : "--down"), inst.key);
    } else if (inst.study === "alligator") {
      for (const [values, col] of [[r.jaw, "--accent"], [r.teeth, "--down"], [r.lips, "--up"]] as const) line(values, col);
      legend((at) => legendText(name, [r.jaw[at], r.teeth[at], r.lips[at]]), v("--accent"), inst.key);
    } else if (inst.study === "fractals") {
      for (const high of [true, false]) {
        const marks = high ? r.up : r.down;
        ctx.fillStyle = v(high ? "--down" : "--up");
        ctx.beginPath();
        for (let i = Math.max(0, g.i0); i <= g.i1; i++) {
          const val = marks[i];
          if (val == null) continue;
          const y = g.y(val) + (high ? -4 : 4);
          ctx.moveTo(g.x(i) - 3, y);
          ctx.lineTo(g.x(i) + 3, y);
          ctx.lineTo(g.x(i), y + (high ? -5 : 5));
        }
        ctx.fill();
      }
      legend(name, v("--muted"), inst.key);
    } else if (inst.study === "zigzag") {
      ctx.strokeStyle = v("--accent");
      ctx.beginPath();
      let started = false;
      r.value.forEach((val, i) => {
        if (val == null) return;
        if (started) ctx.lineTo(g.x(i), g.y(val));
        else ctx.moveTo(g.x(i), g.y(val));
        started = true;
      });
      ctx.stroke();
      legend(`${name}%`, v("--accent"), inst.key);
    } else {
      ctx.save();
      const col = studyPen(ctx, v, inst, tint(inst, Math.max(0, ["wma", "hma", "vwma", "sma", "ema"].indexOf(inst.study))));
      ctx.strokeStyle = col;
      plot(ctx, g, r.value, g.y, htf);
      ctx.restore();
      legend((at) => legendText(name, [r.value[at]]), col, inst.key);
    }
  }
  for (const p of pineOuts) {
    if (!p.out.overlay) continue;
    const key = `pine:${p.id}`;
    if (isHidden(key)) legend(p.name, v("--muted"), key);
    else legend((at) => legendText(p.name, pineValues(p.out, at, p.styles)), drawPine(scene, ctx, g, v, p.out, g.y, PAD.t, g.mainH, p.styles), key);
  }
  ctx.restore();
  ctx.font = `11px ${v("--font")}`;
}
