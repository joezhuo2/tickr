import { invoke } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import * as Scrollback from "../../lib/chart/scrollback";
import { withoutPatterns } from "../../lib/paper/quiz";
import { displayOffset } from "../../lib/session";
import { hasAnalyzeLines, mergeAnalyze } from "../../lib/studies/templates";
import { detectChartPatterns } from "../../lib/studies/chartPatterns";
import { gapRatesFor } from "../../lib/studies/gapRates";
import { chartPatternKinds, overlayVisibility, patternPicked, shouldAnalyze } from "../../lib/studies/indicators";
import { setStudies, studies, studySettings } from "../../lib/studies/studyStore.svelte";
import { type Analysis, baseFor, type Chart, type IndicatorConfig, type IndicatorPreset, isCustom } from "../../lib/types";
import { prefs } from "../../lib/ui/prefsStore.svelte";
import type { Workspace } from "./workspace.svelte";

export function createAnalysis(app: Workspace) {
  let analysis = $state.raw<Analysis | null>(null);
  /** cacheKey() the analysis belongs to. */
  let analysisKey = $state("");
  let analyzing = $state(false);
  let analysisError = $state<string | null>(null);
  let indicators = $state<IndicatorConfig>();
  let indicatorPresets = $state<IndicatorPreset[]>([]);
  const overlays = $derived(indicators ? overlayVisibility(indicators) : null);
  let analysisSeq = 0;

  const activeAnalysis = $derived(analysis && analysisKey === app.chart.key() ? analysis : null);
  const shownAnalysis = $derived(app.replay.state ? app.replay.shownAnalysis : activeAnalysis);
  const techAnalysis = $derived(shownAnalysis && app.practice.quiz && app.practice.quiz.mode !== "move" && app.practice.quizGuess == null ? withoutPatterns(shownAnalysis) : shownAnalysis);
  const chartAnalysis = $derived(techAnalysis && indicators ? { ...techAnalysis, patterns: techAnalysis.patterns.filter((p) => patternPicked(indicators!, "patterns", p.kind)) } : techAnalysis);
  const chartPatterns = $derived.by(() => {
    const a = techAnalysis;
    if (!a || !indicators || (app.practice.quiz && app.practice.quiz.mode !== "move" && app.practice.quizGuess == null)) return [];
    return detectChartPatterns(app.chart.main?.candles.filter((c) => c.t <= a.as_of) ?? [], chartPatternKinds(indicators), prefs.pattern_min_bars);
  });
  const gapRates = $derived.by(() => {
    const a = techAnalysis;
    if (!a || !indicators || (app.practice.quiz && app.practice.quiz.mode !== "move" && app.practice.quizGuess == null)) return [];
    return gapRatesFor(app.chart.main?.candles.filter((c) => c.t <= a.as_of) ?? [], chartPatternKinds(indicators));
  });
  let patternFocus = $state<{ from: number; to: number } | null>(null);
  const analysisOffset = $derived(
    techAnalysis && app.chart.main
      ? displayOffset(techAnalysis.as_of, app.settings.timeZone, { timezone: app.chart.main.meta.timezone, gmtoffset: app.chart.main.meta.gmtoffset }, techAnalysis.interval)
      : (app.chart.main?.meta.gmtoffset ?? 0),
  );

  function analyzeArgs(shown: Chart | null) {
    const custom = isCustom(app.nav.interval) && shown?.interval === app.nav.interval;
    return { symbol: app.nav.symbol, range: app.nav.range, interval: baseFor(app.nav.interval, app.nav.range) ?? app.nav.interval, extended: app.settings.extended, overnight: app.settings.overnight, candles: custom || app.nav.pair || app.chart.olderKept.has(app.chart.key()) ? shown?.candles : undefined, meta: app.nav.pair ? shown?.meta : undefined };
  }

  /** Runs the local technical analysis on the chart on screen. */
  async function runAnalysis(background = false) {
    if (app.replay.state) {
      app.replay.analyzeOn = true;
      return app.replay.analyze(background);
    }
    if (!app.chart.data || (background && app.chart.loading)) return;
    const mine = ++analysisSeq;
    const key = app.chart.key();
    analyzing = !background;
    analysisError = null;
    try {
      const args = analyzeArgs(app.chart.data);
      const own = args.candles && app.chart.olderOwn.has(key) ? Scrollback.ownCandles(args.candles, app.chart.olderOwn.get(key)) : null;
      let a = await invoke<Analysis>("analyze", own ? { ...args, candles: own } : args);
      if (own) {
        const full = await invoke<Analysis>("analyze", args).catch(() => null);
        if (full) a = Scrollback.withSeries(a, full);
      }
      if (mine !== analysisSeq || key !== app.chart.key()) return;
      analysis = { ...a, interval: app.chart.data?.interval ?? a.interval };
      analysisKey = key;
    } catch (e) {
      if (mine === analysisSeq) analysisError = String(e);
    } finally {
      if (mine === analysisSeq) analyzing = false;
    }
  }

  /** Drops results; the Analyze button shows again. */
  function clearAnalysis() {
    analysisSeq++;
    analysis = null;
    analysisKey = "";
    analyzing = false;
    analysisError = null;
    patternFocus = null;
  }

  async function saveIndicators(config: IndicatorConfig) {
    indicators = await invoke<IndicatorConfig>("set_indicators", { config });
    if (app.replay.state) {
      app.replay.indicatorsChanged = true;
      if (app.replay.analyzeOn || indicators.keep_analysis) void app.replay.analyze(true);
      return;
    }
    if (app.chart.data && !app.chart.loading && shouldAnalyze(!!analysis, indicators.keep_analysis)) void runAnalysis(true);
  }

  async function savePreset(name: string, extra: IndicatorPreset["extra"]) {
    indicatorPresets = await invoke<IndicatorPreset[]>("save_indicator_preset", { name, extra });
  }

  async function deletePreset(name: string) {
    indicatorPresets = await invoke<IndicatorPreset[]>("delete_indicator_preset", { name });
  }

  async function renamePreset(from: string, to: string) {
    indicatorPresets = await invoke<IndicatorPreset[]>("rename_indicator_preset", { from, to });
  }

  let mergingAnalyze = false;
  function mergeLines() {
    const c = indicators;
    if (!c || !hasAnalyzeLines(c) || mergingAnalyze) return;
    untrack(() => {
      mergingAnalyze = true;
      const m = mergeAnalyze(c, $state.snapshot(studies), $state.snapshot(studySettings));
      setStudies(m.on, m.settings);
      saveIndicators(m.config).catch(console.warn).finally(() => (mergingAnalyze = false));
    });
  }

  return {
    get result() { return analysis; },
    get analyzing() { return analyzing; },
    get error() { return analysisError; },
    get indicators() { return indicators; },
    set indicators(next) { indicators = next; },
    get presets() { return indicatorPresets; },
    set presets(next) { indicatorPresets = next; },
    get overlays() { return overlays; },
    run: runAnalysis,
    clear: clearAnalysis,
    args: analyzeArgs,
    saveIndicators,
    savePreset,
    deletePreset,
    renamePreset,
    get active() { return activeAnalysis; },
    get tech() { return techAnalysis; },
    get onChart() { return chartAnalysis; },
    get patterns() { return chartPatterns; },
    get gapRates() { return gapRates; },
    get patternFocus() { return patternFocus; },
    set patternFocus(next) { patternFocus = next; },
    get offset() { return analysisOffset; },
    mergeLines,
  };
}
