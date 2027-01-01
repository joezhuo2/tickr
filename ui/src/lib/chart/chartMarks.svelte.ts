import type { Article, EarningsReport, Pattern, RatingChange } from "../types";
import { ZONE_KINDS } from "../studies/chartPatterns";
import { candleAt } from "../format";
import { orSignals } from "../studies/indicators";
import { valueAt } from "./paint/canvas";
import type { Scene } from "./paint/scene";

export function createChartMarks(scene: Scene) {
  /** Scored patterns by chart index, for markers and the tooltip. */
  const patternsAt = $derived.by(() => {
    const m = new Map<number, Pattern[]>();
    if (!scene.analysis) return m;
    for (const p of scene.analysis.patterns) {
      if (!p.context_ok) continue;
      const i = scene.indexOf.get(p.t);
      if (i == null) continue;
      m.set(i, [...(m.get(i) ?? []), p]);
    }
    return m;
  });
  const placedPatterns = $derived(scene.show?.chart_patterns ? scene.chartPatterns.flatMap((p) => {
    const xs = p.points.map((q) => scene.indexOf.get(q.t));
    if (xs.some((i) => i == null)) return [];
    const [z0, z1] = p.lines;
    const zone = z0 && z1 ? [z0[0], z0[1], z1[1], z1[0]] : [];
    const zi = zone.map((q) => scene.indexOf.get(q.t));
    return [{
      p,
      xs: xs as number[],
      zone: ZONE_KINDS.has(p.kind) && zi.every((i) => i != null) ? zone.map((q, k) => ({ i: zi[k]!, price: q.price })) : [],
      lines: p.lines.flatMap(([a, b]) => {
        const [i, j] = [scene.indexOf.get(a.t), scene.indexOf.get(b.t)];
        return i == null || j == null ? [] : [{ i, j, a: a.price, b: b.price }];
      }),
    }];
  }) : []);
  const earningsAt = $derived.by(() => {
    const times = scene.candles.map((c) => c.t);
    const m = new Map<number, EarningsReport>();
    for (const e of scene.earnings) {
      const i = candleAt(times, e.reported);
      if (i >= 0) m.set(i, e);
    }
    return m;
  });
  const ratingsAt = $derived.by(() => {
    const times = scene.candles.map((c) => c.t);
    const m = new Map<number, RatingChange[]>();
    for (const r of scene.ratings) {
      const i = candleAt(times, r.date);
      if (i >= 0) m.set(i, [...(m.get(i) ?? []), r]);
    }
    return m;
  });
  const newsAt = $derived.by(() => {
    const times = scene.candles.map((c) => c.t);
    const m = new Map<number, Article[]>();
    for (const a of scene.news) {
      const i = candleAt(times, a.published);
      if (i >= 0) m.set(i, [...(m.get(i) ?? []), a]);
    }
    return m;
  });
  const fillMarks = $derived.by(() => {
    const times = scene.candles.map((c) => c.t);
    return scene.fills.flatMap((f) => {
      const i = candleAt(times, f.t);
      return i >= 0 ? [{ i, buy: f.side === "buy", price: f.price }] : [];
    });
  });
  const dividendsAt = $derived.by(() => {
    const times = scene.candles.map((c) => c.t);
    const m = new Map<number, number>();
    for (const d of scene.chart?.dividends ?? []) {
      const i = candleAt(times, d.t);
      if (i >= 0) m.set(i, d.amount);
    }
    return m;
  });
  const splitsAt = $derived.by(() => {
    const times = scene.candles.map((c) => c.t);
    const m = new Map<number, string>();
    for (const s of scene.chart?.splits ?? []) {
      const i = candleAt(times, s.t);
      if (i >= 0) m.set(i, s.ratio);
    }
    return m;
  });
  const targetLevels = $derived.by(() => {
    if (!scene.analysis || !scene.show?.targets) return [];
    const t = scene.analysis.targets;
    const out = [
      { label: "Upside", price: t.upside.price, color: "--up", dash: [6, 3] },
      { label: "Downside", price: t.downside.price, color: "--down", dash: [6, 3] },
    ];
    if (t.invalidation) out.push({ label: "Invalidation", price: t.invalidation.price, color: "--muted", dash: [2, 3] });
    return out;
  });

  const orMarks = $derived.by(() => {
    const [hi, lo] = scene.show?.opening_range && scene.analysis ? scene.analysis.series.opening_range : [];
    if (!hi || !lo) return [];
    return orSignals(scene.candles, scene.candles.map((_, i) => valueAt(scene.align, hi, i)), scene.candles.map((_, i) => valueAt(scene.align, lo, i)));
  });

  return {
    get targetLevels() { return targetLevels; },
    get fillMarks() { return fillMarks; },
    get earningsAt() { return earningsAt; },
    get ratingsAt() { return ratingsAt; },
    get newsAt() { return newsAt; },
    get dividendsAt() { return dividendsAt; },
    get splitsAt() { return splitsAt; },
    get orMarks() { return orMarks; },
    get patternsAt() { return patternsAt; },
    get placedPatterns() { return placedPatterns; },
  };
}
