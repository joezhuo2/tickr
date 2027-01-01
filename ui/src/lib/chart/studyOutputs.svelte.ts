import { PANE_STUDIES, instanceOutputs, lowerDelta, obv, pivotPeriod, pivots, studyTimeframe } from "../studies/studies";
import type { PaneId } from "./panes";
import { activeStudies, studyShown } from "../studies/studyVisibility";
import { intervalSpec } from "../types";
import { onPineData, pineContextNow } from "../pine/pineData";
import { paneOf } from "../pine/pineScripts";
import { pineScripts } from "../pine/pineStore.svelte";
import { runIndicator } from "../pine/pine";
import { studySettings as ss, studies } from "../studies/studyStore.svelte";
import { studyInstances } from "../studies/studySettings";
import { tickDelta } from "./ticks";
import type { Scene } from "./paint/scene";

export function createStudyOutputs(scene: Scene) {
  const realDelta = $derived(scene.chart && scene.chart.candles.length === scene.candles.length ? tickDelta(scene.chart.candles) : null);
  const delta = $derived(realDelta ?? (scene.lower?.length && scene.chart ? lowerDelta(scene.candles, scene.lower, intervalSpec(scene.chart.interval)?.seconds ?? 86400) : null));
  const computed = $derived.by(() => instanceOutputs(studyInstances(active, ss).filter((x) => studyShown(x.key, ss, scene.intervalCls)), scene.candles, scene.chart?.interval, scene.frame, scene.data.compareAligned.map((x) => x.aligned), delta).map((x) => ({ ...x, htf: !x.parent && !!studyTimeframe(x.inst.tf, scene.chart?.interval) })));
  const byKey = $derived(new Map(computed.filter((x) => !x.parent && PANE_STUDIES.includes(x.inst.study)).map((x) => [x.inst.key, x])));
  const overlayStudies = $derived(computed.filter((x) => !PANE_STUDIES.includes(x.parent?.study ?? x.inst.study)));
  let pineData = $state(0);
  $effect(() => onPineData(() => pineData++));
  const pineOuts = $derived.by(() => {
    if (!scene.candles.length) return [];
    void pineData;
    const ctx = { symbol: scene.chart?.meta.symbol, interval: scene.chart?.interval, timezone: scene.chart?.meta.timezone };
    return pineScripts.list.filter((s) => s.on && studyShown(`pine:${s.id}`, ss, scene.intervalCls)).flatMap((s) => {
      try { return [{ id: s.id, pane: paneOf(s.id) as PaneId, name: s.name, styles: s.styles, out: runIndicator(scene.candles, s.source, s.inputs, pineContextNow(s.source, s.inputs, ctx, scene.candles, scene.chart?.extended)) }]; } catch { return []; }
    });
  });
  const pineIn = (id: PaneId) => pineOuts.find((p) => p.pane === id && !p.out.overlay);
  const active = $derived(activeStudies(studies, ss, scene.intervalCls));
  const onBalance = $derived(active.obv ? obv(scene.candles) : null);
  const pivotLevels = $derived(active.pivots && scene.chart ? pivots(scene.candles, pivotPeriod(scene.chart.interval, scene.clock), ss.pivotType) : null);
  const sessionKeys = $derived.by(() => {
    if (!active.svp || !scene.chart) return null;
    const period = pivotPeriod(scene.chart.interval, scene.clock);
    return scene.candles.map((c) => period(c.t));
  });

  return {
    get byKey() { return byKey; },
    get pineOuts() { return pineOuts; },
    get active() { return active; },
    get onBalance() { return onBalance; },
    get overlayStudies() { return overlayStudies; },
    get pivotLevels() { return pivotLevels; },
    get sessionKeys() { return sessionKeys; },
    get computed() { return computed; },
    pineIn,
  };
}
