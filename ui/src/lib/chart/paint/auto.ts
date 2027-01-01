import type { Series } from "../../studies/studies";
import { candleAt, num } from "../../format";
import { isHidden } from "../../studies/indicatorStore.svelte";
import { legendText } from "../../studies/indicators";
import { studies } from "../../studies/studyStore.svelte";
import { timeToIndex } from "../../drawing/drawing";
import { plot } from "./canvas";
import type { Geo, Legend, Scene } from "./scene";

export function drawAuto(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { width, PAD, candles } = scene;
  const { auto, liquidity } = scene.data;
  const on = (["auto_sr", "liquidity", "liq_draw", "htf_fvg", "auto_trend", "divergence", "em_cone", "gex_levels", "insiders", "auto_avwap"] as const).filter((id) => studies[id]);
  if (g.n === 0 || !on.length) return;
  const right = width - PAD.r;
  const lastI = candles.length - 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD.l, PAD.t, g.plotW, g.mainH);
  ctx.clip();
  ctx.font = `10px ${v("--font")}`;
  const group: Legend[] = [];
  scene.ink.legends.push(group);
  const legend = (text: string | ((at: number) => string), col: string, key: string) => group.push({ text: typeof text === "string" ? () => text : text, col: () => col, key });
  const label = (text: string, x: number, y: number, col: string, align: CanvasTextAlign = "right") => {
    ctx.fillStyle = col;
    ctx.textAlign = align;
    ctx.textBaseline = "bottom";
    ctx.fillText(text, x, y);
  };
  const times = liquidity ? candles.map((c) => c.t) : [];
  const names = { auto_sr: "Auto S/R", liquidity: "Liquidity levels", liq_draw: "Draw on liquidity", htf_fvg: "HTF gaps", auto_trend: "Auto trendlines", divergence: "Divergence", em_cone: "Expected move", gex_levels: "GEX levels", insiders: "Insiders", auto_avwap: "Auto AVWAP" };
  for (const id of on) {
    if (isHidden(id)) { legend(names[id], v("--muted"), id); continue; }
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    if (id === "auto_sr") {
      ctx.setLineDash([6, 4]);
      for (const l of auto.levels) {
        const col = v(l.resistance ? "--down" : "--up");
        const ys = [...new Set([l.hi, l.lo])].map((p) => Math.round(g.y(p)) + 0.5);
        ctx.strokeStyle = col;
        if (ys.length > 1) {
          ctx.save();
          ctx.globalAlpha = 0.1;
          ctx.fillStyle = col;
          ctx.fillRect(PAD.l, ys[0], right - PAD.l, ys[1] - ys[0]);
          ctx.restore();
        }
        ctx.beginPath();
        for (const y of ys) {
          ctx.moveTo(PAD.l, y);
          ctx.lineTo(right, y);
        }
        ctx.stroke();
        label(`${l.resistance ? "R" : "S"} ${ys.length > 1 ? `${num(l.lo)}-${num(l.hi)}` : num(l.price)} ×${l.touches}`, right - 4, ys[0] - 2, col);
      }
      legend(names[id], v("--muted"), id);
    } else if (id === "liquidity") {
      let above = Infinity;
      for (const l of [...(liquidity?.levels ?? [])].sort((a, b) => a.price - b.price)) {
        const col = v(l.state === "untouched" ? (l.high ? "--down" : "--up") : "--muted");
        const y = Math.round(g.y(l.price)) + 0.5;
        ctx.setLineDash(l.state === "untouched" ? [] : [2, 4]);
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(Math.max(PAD.l, g.x(Math.max(0, candleAt(times, l.from)))), y);
        ctx.lineTo(right, y);
        ctx.stroke();
        label(`${l.label} ${num(l.price)}${l.state === "untouched" ? "" : ` ${l.state}`}`, right - 4, (above = Math.min(y - 2, above - 11)), col);
      }
      legend(names[id], v("--muted"), id);
    } else if (id === "liq_draw") {
      const target = liquidity?.draw?.target;
      if (target) {
        const y = Math.round(g.y(target.price)) + 0.5;
        ctx.lineWidth = 2;
        ctx.strokeStyle = v("--accent");
        ctx.beginPath();
        ctx.moveTo(PAD.l, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        label(`Likely target: ${target.label} ${num(target.price)}`, (PAD.l + right) / 2, y - 2, v("--accent"), "center");
      }
      legend(names[id], v(target ? "--accent" : "--muted"), id);
    } else if (id === "htf_fvg") {
      let above = Infinity;
      for (const z of [...(liquidity?.gaps ?? [])].sort((a, b) => a.hi - b.hi)) {
        const col = v(z.bullish ? "--up" : "--down");
        const x = Math.max(PAD.l, g.x(Math.max(0, candleAt(times, z.t))));
        const [top, bottom] = [g.y(z.hi), g.y(z.lo)];
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.12;
        ctx.fillRect(x, top, right - x, bottom - top);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = col;
        ctx.strokeRect(x, top, right - x, bottom - top);
        label(`${z.tf} gap ${num(z.lo)}-${num(z.hi)}`, x + 4, (above = Math.min(top - 2, above - 11)), col, "left");
      }
      legend(names[id], v("--muted"), id);
    } else if (id === "auto_trend") {
      ctx.lineWidth = 1.3;
      for (const t of auto.trends) {
        const slope = (t.b.price - t.a.price) / (t.b.i - t.a.i);
        ctx.strokeStyle = v(t.high ? "--down" : "--up");
        ctx.beginPath();
        ctx.moveTo(g.x(t.a.i), g.y(t.a.price));
        ctx.lineTo(g.x(lastI), g.y(t.a.price + slope * (lastI - t.a.i)));
        ctx.stroke();
      }
      legend(names[id], v("--muted"), id);
    } else if (id === "divergence") {
      ctx.lineWidth = 1.3;
      for (const d of auto.divs) {
        if (d.b < g.from || d.a > g.to) continue;
        const col = v(d.bullish ? "--up" : "--down");
        const py = (i: number) => g.y(d.bullish ? candles[i].l : candles[i].h) + (d.bullish ? 4 : -4);
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(g.x(d.a), py(d.a));
        ctx.lineTo(g.x(d.b), py(d.b));
        ctx.stroke();
        label(d.rsi ? "RSI" : "MACD", g.x(d.b), py(d.b) + (d.bullish ? 12 : -2), col, "center");
      }
      legend(names[id], v("--muted"), id);
    } else if (id === "em_cone") {
      const last = candles[lastI];
      const x0 = g.x(lastI);
      for (const sigma of ["two", "one"] as const) {
        const steps = auto.cone.filter((s) => s[sigma] != null);
        if (!steps.length) continue;
        const pts = steps.map((s) => ({ x: g.x(timeToIndex(times, s.t)), d: s[sigma]! }));
        ctx.fillStyle = v("--accent");
        ctx.globalAlpha = sigma === "one" ? 0.14 : 0.07;
        ctx.beginPath();
        ctx.moveTo(x0, g.y(last.c));
        for (const p of pts) ctx.lineTo(p.x, g.y(last.c + p.d));
        for (const p of [...pts].reverse()) ctx.lineTo(p.x, g.y(last.c - p.d));
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        for (const p of pts) label(`±${num(p.d)}${sigma === "two" ? " 2σ" : ""}`, p.x, g.y(last.c + p.d) - 2, v("--accent"), "center");
      }
      const iv = auto.cone.some((s) => s.two != null);
      legend(auto.cone.length ? `${names[id]}  ${iv ? "1σ / 2σ from IV" : "straddle"}` : names[id], v(auto.cone.length ? "--accent" : "--muted"), id);
    } else if (id === "gex_levels") {
      const gx = auto.gex;
      ctx.setLineDash([2, 3]);
      for (const [text, p, col] of [["Gamma flip", gx?.flip, "--accent"], ["Call wall (GEX)", gx?.callWall, "--down"], ["Put wall (GEX)", gx?.putWall, "--up"]] as const) {
        if (p == null) continue;
        const y = Math.round(g.y(p)) + 0.5;
        ctx.strokeStyle = v(col);
        ctx.beginPath();
        ctx.moveTo(PAD.l, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        label(`${text} ${num(p)}`, right - 4, y - 2, v(col));
      }
      legend(names[id], v(gx ? "--accent" : "--muted"), id);
    } else if (id === "insiders") {
      for (const m of auto.insiders) {
        if (m.i < g.from || m.i > g.to) continue;
        const c = candles[m.i];
        ctx.fillStyle = v(m.buy ? "--up" : "--down");
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.arc(g.x(m.i), m.buy ? g.y(c.l) + 6 + m.r : g.y(c.h) - 6 - m.r, m.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      legend(names[id], v("--muted"), id);
    } else {
      ctx.lineWidth = 1.2;
      const { vwaps } = auto;
      vwaps.forEach((a, k) => {
        ctx.strokeStyle = v(k ? "--ma-2" : "--ma-1");
        plot(ctx, g, a.values, g.y);
      });
      legend((at) => legendText(vwaps.length ? `AVWAP ${vwaps.map((a) => a.label).join(" / ")}` : names[id], vwaps.map((a) => a.values[at])), v(auto.vwaps.length ? "--ma-1" : "--muted"), id);
    }
  }
  ctx.restore();
  ctx.font = `11px ${v("--font")}`;
}

export function paneDivergence(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, key: string, values: Series, y: (val: number) => number) {
  if (!scene.outputs.active.divergence || isHidden("divergence") || (key !== "rsi_study" && key !== "macd_study")) return;
  ctx.lineWidth = 1.3;
  for (const d of scene.data.auto.divs) {
    const [a, b] = [values[d.a], values[d.b]];
    if (d.rsi !== (key === "rsi_study") || a == null || b == null || d.b < g.from || d.a > g.to) continue;
    ctx.strokeStyle = v(d.bullish ? "--up" : "--down");
    ctx.beginPath();
    ctx.moveTo(g.x(d.a), y(a));
    ctx.lineTo(g.x(d.b), y(b));
    ctx.stroke();
  }
}
