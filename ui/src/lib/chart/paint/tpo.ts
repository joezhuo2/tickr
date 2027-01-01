import type { StudyInstance } from "../../studies/studySettings";
import { initialBalance, nakedPocs, singlePrints, tpoProfiles, tpoTick } from "../tpo";
import { isIntraday } from "../../session";
import { num } from "../../format";
import { pivotPeriod } from "../../studies/studies";
import type { Geo, Scene } from "./scene";

export function drawTpo(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
  const { candles, chart, clock, PAD } = scene;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = g.i0; i <= g.i1; i++) {
    lo = Math.min(lo, candles[i].l);
    hi = Math.max(hi, candles[i].h);
  }
  const profiles = tpoProfiles(candles, g.i0, g.i1, chart?.interval ?? "", clock, tpoTick(lo, hi));
  const glyphs = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const p of profiles) {
    const x0 = g.x(p.from) - g.step / 2;
    const x1 = g.x(p.to) + g.step / 2;
    const widest = Math.max(...p.rows.map((r) => r.length));
    const rowH = Math.abs(g.y(p.low * p.tick) - g.y((p.low + 1) * p.tick));
    const colW = Math.min(Math.max(rowH * 0.8, 4), (x1 - x0) / widest);
    const letters = rowH >= 8 && colW >= 6;
    ctx.font = `${Math.floor(Math.min(rowH, colW * 1.4) - 1)}px ${v("--font")}`;
    const yTop = g.y((p.low + p.vaHigh + 1) * p.tick);
    ctx.fillStyle = v("--accent");
    ctx.globalAlpha = 0.08;
    ctx.fillRect(x0, yTop, x1 - x0, g.y((p.low + p.vaLow) * p.tick) - yTop);
    ctx.globalAlpha = 1;
    p.rows.forEach((periods, r) => {
      const y = g.y((p.low + r + 1) * p.tick);
      if (y > PAD.t + g.mainH || y + rowH < PAD.t) return;
      const inVa = r >= p.vaLow && r <= p.vaHigh;
      if (r === p.poc) {
        ctx.fillStyle = v("--accent");
        ctx.globalAlpha = 0.28;
        ctx.fillRect(x0, y, x1 - x0, rowH);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = r === p.poc ? v("--accent") : inVa ? v("--text") : v("--muted");
      periods.forEach((n, k) => {
        const cx = x0 + colW * (k + 0.5);
        if (letters) ctx.fillText(glyphs[n % glyphs.length], cx, y + rowH / 2);
        else ctx.fillRect(x0 + colW * k, y + 0.5, Math.max(1, colW - 1), Math.max(1, rowH - 1));
      });
    });
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

export function drawTpoStudy(scene: Scene, ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, inst: StudyInstance) {
  const { chart, width, PAD, candles, clock } = scene;
  if (!chart) return;
  const right = width - PAD.r;
  ctx.lineWidth = 1;
  ctx.textBaseline = "bottom";
  if (inst.study === "tpo_ib") {
    if (!isIntraday(chart.interval)) return;
    ctx.strokeStyle = ctx.fillStyle = v("--accent");
    for (const b of initialBalance(candles, scene.sessions.map((x) => x === "regular"), pivotPeriod(chart.interval, clock), inst.params.minutes * 60)) {
      if (b.to < g.i0 || b.from > g.i1) continue;
      const [x0, x1] = [g.x(b.from) - g.step / 2, g.x(b.to) + g.step / 2];
      ctx.beginPath();
      for (const price of [b.high, b.low]) {
        ctx.moveTo(x0, Math.round(g.y(price)) + 0.5);
        ctx.lineTo(x1, Math.round(g.y(price)) + 0.5);
      }
      ctx.stroke();
      ctx.fillText("IBH", x0 + 2, g.y(b.high) - 2);
      ctx.fillText("IBL", x0 + 2, g.y(b.low) - 2);
    }
  } else {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = g.i0; i <= g.i1; i++) {
      lo = Math.min(lo, candles[i].l);
      hi = Math.max(hi, candles[i].h);
    }
    const tick = tpoTick(lo, hi);
    const last = candles[candles.length - 1];
    const key = `${candles.length}|${candles[0].t}|${last.t}|${last.h}|${last.l}|${tick}|${chart.interval}`;
    if (scene.ink.tpoMemo?.key !== key) {
      const profiles = tpoProfiles(candles, 0, candles.length - 1, chart.interval, clock, tick);
      scene.ink.tpoMemo = { key, profiles, naked: nakedPocs(profiles, candles) };
    }
    if (inst.study === "tpo_singles") {
      ctx.fillStyle = v("--ma-2");
      ctx.globalAlpha = 0.22;
      for (const p of scene.ink.tpoMemo.profiles) {
        if (p.to < g.i0 || p.from > g.i1) continue;
        const x0 = g.x(p.from) - g.step / 2;
        for (const [a, b] of singlePrints(p)) {
          const top = g.y((p.low + b + 1) * p.tick);
          ctx.fillRect(x0, top, g.x(p.to) + g.step / 2 - x0, g.y((p.low + a) * p.tick) - top);
        }
      }
      ctx.globalAlpha = 1;
    } else {
      ctx.strokeStyle = ctx.fillStyle = v("--accent");
      ctx.setLineDash([4, 3]);
      ctx.textAlign = "right";
      for (const n of scene.ink.tpoMemo.naked) {
        if (n.i > g.i1) continue;
        const y = Math.round(g.y(n.price)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(Math.max(PAD.l, g.x(n.i)), y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillText(`nPOC ${num(n.price)}`, right - 4, y - 2);
      }
      ctx.setLineDash([]);
      ctx.textAlign = "left";
    }
  }
  ctx.textBaseline = "top";
  ctx.lineWidth = 1.2;
}
