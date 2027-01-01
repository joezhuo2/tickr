import { COMPARE_COLORS, alignCloses, compareDue, refreshCompare } from "./compare";
import { type Candle, type Insider, type Options, intervalSpec } from "../types";
import type { Gex } from "../options/gex";
import { type HtfHistory, closedBars, htfGaps, liquidityDraw, liquidityLevels, shownLevels } from "../studies/liquidity";
import { type InsiderMark, autoVwaps, expectedMove, insiderMarks, loadChains, loadInsiders } from "./chartContext";
import type { PaneId } from "./panes";
import { SR_HISTORY_SECS, autoTrendlines, divergences, swingLevels } from "../studies/autoLevels";
import { type SeasonFailure, seasonRetryDue, seasonality } from "../studies/seasonality";
import { type Session, classifyBars, isIntraday } from "../session";
import { compare, fetchCandles } from "./compareStore.svelte";
import { dailyChart, hourlyChart } from "./dailyBars";
import { fundamentalSeries } from "../market/fundamentals";
import { isDerivativeMarket } from "../instrument";
import { loadPositioning } from "../studies/positioning";
import { macd as macdSeries, source as priceSource, rsiSeries } from "../studies/studies";
import { prefs } from "../ui/prefsStore.svelte";
import { studySettings as ss, studies } from "../studies/studyStore.svelte";
import { untrack } from "svelte";
import type { Compared, Scene } from "./paint/scene";

export function createOverlayData(scene: Scene) {
  let compareData = $state.raw<Record<string, Candle[]>>({});
  let compareFor = "";
  let compareAt = 0;
  const comparePending = new Set<string>();
  $effect(() => {
    const c = scene.chart;
    const symbols = compare.symbols;
    if (!c) return;
    const key = `${c.range}|${c.interval}|${c.extended ?? false}`;
    untrack(() => {
      if (key !== compareFor) { compareFor = key; compareData = {}; comparePending.clear(); compareAt = Date.now(); }
      const stale = compareDue(compareAt, Date.now(), c.interval, prefs.refresh_secs);
      if (stale) compareAt = Date.now();
      for (const s of symbols) {
        if (comparePending.has(s) || (s in compareData && !stale)) continue;
        comparePending.add(s);
        fetchCandles(s, c.range, c.interval, c.extended ?? false)
          .catch((): Candle[] => [])
          .then((cs) => {
            if (key !== compareFor) return;
            comparePending.delete(s);
            compareData = { ...compareData, [s]: refreshCompare(compareData[s], cs) };
          });
      }
    });
  });
  const compareAligned: Compared[] = $derived.by(() => {
    const times = scene.candles.map((c) => c.t);
    return compare.symbols.map((symbol, k) => ({ symbol, color: COMPARE_COLORS[k % COMPARE_COLORS.length], aligned: compareData[symbol] ? alignCloses(times, compareData[symbol]) : null }));
  });
  let seasonData = $state.raw<{ symbol: string; candles: Candle[] } | null>(null);
  let seasonPending = "";
  let seasonFailed = $state.raw<SeasonFailure | null>(null);
  $effect(() => {
    const sym = scene.chart?.meta.symbol;
    if (!scene.outputs.active.seasonality || !sym) return;
    untrack(() => {
      if (seasonData?.symbol === sym || seasonPending === sym || !seasonRetryDue(seasonFailed, sym, Date.now())) return;
      seasonPending = sym;
      fetchCandles(sym, "max", "1mo", false).then(
        (cs) => { if (seasonPending === sym) { seasonPending = ""; seasonFailed = null; seasonData = { symbol: sym, candles: cs }; } },
        () => { if (seasonPending === sym) { seasonPending = ""; seasonFailed = { symbol: sym, at: Date.now() }; } },
      );
    });
  });
  const fund = $derived(scene.outputs.active.revenue || scene.outputs.active.eps || scene.outputs.active.pe ? fundamentalSeries(scene.candles, scene.fundamentals) : null);
  const fundIn = (id: PaneId) => (fund && (id === "revenue" || id === "eps" || id === "pe") && studies[id] && fund[id].some((x) => x != null) ? fund[id] : null);
  const seasonStats = $derived(scene.outputs.active.seasonality && seasonData && scene.chart && seasonData.symbol === scene.chart.meta.symbol ? seasonality(seasonData.candles, scene.clock) : null);
  const seasonDown = $derived(!!scene.outputs.active.seasonality && !!scene.chart && seasonFailed?.symbol === scene.chart.meta.symbol);
  let chainData = $state.raw<{ symbol: string; chains: Options[] } | null>(null);
  let insiderData = $state.raw<{ symbol: string; list: Insider[] } | null>(null);
  let gexData = $state.raw<{ symbol: string; g: Gex | null } | null>(null);
  const autoPending = { chains: "", insiders: "", gex: "", sr: "", htf: "" };
  const autoFailed: Partial<Record<keyof typeof autoPending, SeasonFailure>> = {};
  const autoDue = (key: keyof typeof autoPending, sym: string) => autoPending[key] !== sym && seasonRetryDue(autoFailed[key] ?? null, sym, Date.now(), 60_000);
  function autoFail(key: keyof typeof autoPending, sym: string) {
    if (autoPending[key] !== sym) return;
    autoPending[key] = "";
    autoFailed[key] = { symbol: sym, at: Date.now() };
  }
  $effect(() => {
    const sym = scene.chart?.meta.symbol;
    if (!sym || scene.replay) return;
    const want = { chains: scene.outputs.active.em_cone && chainData?.symbol !== sym, insiders: scene.outputs.active.insiders && insiderData?.symbol !== sym, gex: scene.outputs.active.gex_levels && gexData?.symbol !== sym };
    untrack(() => {
      if (want.chains && autoDue("chains", sym)) {
        autoPending.chains = sym;
        loadChains(sym).then((chains) => { if (autoPending.chains === sym) chainData = { symbol: sym, chains }; }, () => autoFail("chains", sym));
      }
      if (want.insiders && autoDue("insiders", sym)) {
        autoPending.insiders = sym;
        loadInsiders(sym).then((list) => { if (autoPending.insiders === sym) insiderData = { symbol: sym, list }; }, () => autoFail("insiders", sym));
      }
      if (want.gex && autoPending.gex !== sym) {
        autoPending.gex = sym;
        loadPositioning(sym).then((g) => { if (autoPending.gex === sym) gexData = { symbol: sym, g }; });
      }
    });
  });
  let srHistory = $state.raw<{ symbol: string; candles: Candle[] } | null>(null);
  $effect(() => {
    const sym = scene.chart?.meta.symbol;
    if (!scene.outputs.active.auto_sr || !sym || !isIntraday(scene.chart!.interval)) return;
    untrack(() => {
      if (srHistory?.symbol === sym || !autoDue("sr", sym)) return;
      autoPending.sr = sym;
      hourlyChart(sym).then((c) => { if (autoPending.sr === sym) srHistory = { symbol: sym, candles: c.candles }; }, () => autoFail("sr", sym));
    });
  });
  const srLevels = $derived.by(() => {
    const last = scene.candles[scene.candles.length - 1];
    if (!scene.outputs.active.auto_sr || !last || !scene.chart) return [];
    const merge = ss.srMergeUnit === "%" ? (last.c * ss.srMerge) / 100 : ss.srMerge;
    const first = scene.candles[0].t;
    const history = isIntraday(scene.chart.interval) && srHistory?.symbol === scene.chart.meta.symbol ? srHistory.candles.filter((c) => c.t >= first - SR_HISTORY_SECS) : [];
    return swingLevels(scene.candles, ss.srMax, undefined, merge, history, ss.srDays, ss.srSort, ss.srMin);
  });
  const HTF_TTL_MS = 3_600_000;
  let htfHistory = $state.raw<(HtfHistory & { symbol: string }) | null>(null);
  $effect(() => {
    const sym = scene.chart?.meta.symbol;
    if (!(scene.outputs.active.liquidity || scene.outputs.active.liq_draw || scene.outputs.active.htf_fvg) || !sym || !isIntraday(scene.chart!.interval)) return;
    void scene.candles;
    untrack(() => {
      if ((htfHistory?.symbol === sym && Date.now() - htfHistory.at * 1000 < HTF_TTL_MS) || !autoDue("htf", sym)) return;
      autoPending.htf = sym;
      const at = Date.now() / 1000;
      Promise.all([hourlyChart(sym), dailyChart(sym)]).then(
        ([h, d]) => {
          if (autoPending.htf !== sym) return;
          autoPending.htf = "";
          htfHistory = { symbol: sym, hourly: h.candles, daily: d.candles, at };
        },
        () => autoFail("htf", sym),
      );
    });
  });
  const liquidity = $derived.by(() => {
    if (!(scene.outputs.active.liquidity || scene.outputs.active.liq_draw || scene.outputs.active.htf_fvg) || !scene.chart || !scene.frame || !isIntraday(scene.chart.interval) || htfHistory?.symbol !== scene.chart.meta.symbol) return null;
    const bars = scene.chart.candles;
    const last = bars[bars.length - 1];
    if (!last) return null;
    const kinds = isDerivativeMarket(scene.chart.meta.symbol) ? bars.map((): Session => "regular") : classifyBars(bars.map((c) => c.t), scene.clock, scene.chart.meta.periods, scene.chart.interval);
    const seconds = intervalSpec(scene.chart.interval)?.seconds ?? 0;
    const htf = closedBars(bars, kinds, seconds, htfHistory, scene.frame);
    const levels = scene.outputs.active.liquidity || scene.outputs.active.liq_draw ? liquidityLevels(bars, kinds, htf, scene.clock) : [];
    return {
      levels: scene.outputs.active.liquidity ? shownLevels(levels, last.c) : [],
      gaps: scene.outputs.active.htf_fvg ? htfGaps(bars, htf, seconds, scene.clock, { hour: ss.fvgHour, day: ss.fvgDay }) : [],
      draw: scene.outputs.active.liq_draw ? liquidityDraw(bars, levels, htfGaps(bars, htf, seconds, scene.clock, { hour: true, day: true }), htf, scene.clock) : null,
    };
  });
  const auto = $derived.by(() => {
    const sym = scene.chart?.meta.symbol;
    const last = scene.candles[scene.candles.length - 1];
    const rsiStudy = scene.outputs.byKey.get("rsi_study" as PaneId);
    const macdStudy = scene.outputs.byKey.get("macd_study" as PaneId);
    const rsiValues = rsiStudy?.r.value ?? (scene.outputs.active.divergence ? rsiSeries(scene.candles, ss.rsi_study.length, priceSource(scene.candles, ss.rsi_study.source)) : []);
    const macdValues = macdStudy?.r.line ?? (scene.outputs.active.divergence ? macdSeries(scene.candles, ss.macd_study.fast, ss.macd_study.slow, ss.macd_study.signal, priceSource(scene.candles, ss.macd_study.source)).line : []);
    const insiders = scene.outputs.active.insiders && !scene.replay && insiderData?.symbol === sym ? insiderMarks(insiderData!.list, scene.candles.map((c) => c.t)) : [];
    const insidersAt = new Map<number, InsiderMark[]>();
    for (const m of insiders) insidersAt.set(m.i, [...(insidersAt.get(m.i) ?? []), m]);
    return {
      levels: srLevels,
      trends: scene.outputs.active.auto_trend ? autoTrendlines(scene.candles) : [],
      divs: scene.outputs.active.divergence ? [...divergences(scene.candles, rsiValues).map((d) => ({ ...d, rsi: true })), ...divergences(scene.candles, macdValues).map((d) => ({ ...d, rsi: false }))] : [],
      cone: scene.outputs.active.em_cone && !scene.replay && last && chainData?.symbol === sym ? expectedMove(chainData!.chains, last.t, last.c) : [],
      gex: scene.outputs.active.gex_levels && !scene.replay && gexData?.symbol === sym ? gexData!.g : null,
      insiders,
      insidersAt,
      vwaps: scene.outputs.active.auto_avwap ? autoVwaps(scene.candles, scene.earningsDates) : [],
    };
  });

  return {
    get compareAligned() { return compareAligned; },
    get seasonStats() { return seasonStats; },
    get seasonDown() { return seasonDown; },
    get liquidity() { return liquidity; },
    get auto() { return auto; },
    get fund() { return fund; },
    get compareData() { return compareData; },
    fundIn,
  };
}
