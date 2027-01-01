import { invoke } from "@tauri-apps/api/core";
import { untrack } from "svelte";
import { fullTime } from "../../lib/format";
import * as Paper from "../../lib/paper/paper";
import * as Practice from "../../lib/paper/practice";
import { dropBars } from "../../lib/paper/practiceDraft";
import * as Replay from "../../lib/paper/replay";
import { displayOffset, isIntraday } from "../../lib/session";
import { shouldAnalyze } from "../../lib/studies/indicators";
import { type Analysis, type Candle, type Chart, intervalLabel } from "../../lib/types";
import type { Workspace } from "./workspace.svelte";

export function createReplay(app: Workspace) {
  let replay = $state<Replay.ReplayState | null>(null);
  let replayBars = $state.raw<Candle[]>([]);
  let replayBase = $state.raw<Chart | null>(null);
  let replaySession = 0;
  let replayAnalysis = $state.raw<Analysis | null>(null);
  let replayAnalyzeOn = $state(false);
  let replayAnalyzing = $state(false);
  let replayAnalysisError = $state<string | null>(null);
  let replayAnalysisBusy = false;
  let replayAnalysisAgain = false;
  let replayIndicatorsChanged = false;
  let replayFiner = $state.raw<Candle[]>([]);
  let replayNote = $state<string | null>(null);
  const replayCursor = $derived(replay?.cursor ?? -1);
  const replaySettled = $derived(replay ? Replay.settled(replay) : -1);
  const replayPlaying = $derived(replay?.playing ?? false);
  const replayCutoff = $derived(replay ? Replay.cutoff(replayBars, replay) : Infinity);
  const replayChart = $derived(replayBase && replayCursor >= 0 ? Replay.chartAt(replayBase, replayCutoff, replayFiner) : null);
  const replayLastTime = $derived(replayChart ? replayChart.candles[replayChart.candles.length - 1].t : -Infinity);
  const shownReplayAnalysis = $derived(replayAnalysis && replayAnalysis.as_of <= replayLastTime ? replayAnalysis : null);
  const replayIntraday = $derived(replayBase ? isIntraday(replayBase.interval) : false);
  const canStartReplay = $derived(!!app.chart.shown && Replay.canReplay(app.chart.shown.candles.length));

  function replayOffset(t: number): number {
    const base = replayBase;
    if (!base) return 0;
    return displayOffset(t, app.settings.timeZone, { timezone: base.meta.timezone, gmtoffset: base.meta.gmtoffset }, base.interval);
  }

  function replayInput(t: number): string {
    return new Date((t + replayOffset(t)) * 1000).toISOString().slice(0, replayIntraday ? 16 : 10);
  }

  function replayWhen(t: number): string {
    return replayBase ? fullTime(t, replayOffset(t), replayBase.interval) : "";
  }

  const replayHeader = $derived.by(() => {
    if (!replayChart) return null;
    const c = replayChart.candles;
    const bar = c[c.length - 1];
    const prev = c.length > 1 ? c[c.length - 2] : null;
    const change = prev ? bar.c - prev.c : null;
    const header = { bar, change, change_pct: prev && change != null && prev.c ? (change / prev.c) * 100 : null, currency: replayChart.meta.currency, when: replayWhen(bar.t) };
    return app.practice.exercise ? { ...header, label: "Practice", name: app.practice.exercise.name, exchange: replayChart.meta.exchange } : header;
  });

  function beginReplay(base: Chart, next: Replay.ReplayState | null, paperSession = true) {
    if (!next) return;
    app.chart.seq++;
    app.chart.loading = false;
    if (app.panels.view !== "chart" && app.panels.view !== "technicals" && app.panels.view !== "paper") app.panels.view = "chart";
    replaySession++;
    replayBars = base.candles;
    replayBase = base;
    replayFiner = [];
    replayNote = null;
    replayAnalysis = null;
    replayAnalysisError = null;
    replayAnalyzing = false;
    replayIndicatorsChanged = false;
    replayAnalyzeOn = shouldAnalyze(!!app.analysis.active, app.analysis.indicators?.keep_analysis ?? false);
    app.layout.syncHover = null;
    app.layout.syncWindow = null;
    app.drawings.temp = {};
    app.practice.runId = null;
    replay = next;
    if (paperSession) app.paper.openBook();
  }

  function enterReplay() {
    const base = app.chart.shown;
    if (replay || !base || !Replay.canReplay(base.candles.length)) return;
    if (app.practice.open) app.practice.cancel();
    const bars = base.candles;
    beginReplay(base, Replay.startAt(bars, bars[Math.max(Replay.MIN_CONTEXT, Math.floor(bars.length / 2))].t));
  }

  function exitReplay() {
    if (!replay) return;
    const wasPractice = !!app.practice.exercise;
    if (wasPractice && app.win.persist) dropBars();
    app.practice.exercise = null;
    app.practice.quiz = null;
    app.practice.quizGuess = null;
    app.practice.busy = false;
    app.practice.seq++;
    replaySession++;
    app.paper.book = null;
    app.paper.error = null;
    app.paper.notice = null;
    replay = null;
    app.drawings.temp = {};
    app.practice.runId = null;
    replayBars = [];
    replayBase = null;
    replayFiner = [];
    replayNote = null;
    replayAnalysis = null;
    replayAnalysisError = null;
    replayAnalyzing = false;
    replayAnalyzeOn = false;
    if (wasPractice && !app.chart.data) void app.chart.load();
    if (replayIndicatorsChanged) {
      replayIndicatorsChanged = false;
      if (app.chart.data && !app.chart.loading && shouldAnalyze(!!app.analysis.result, app.analysis.indicators?.keep_analysis ?? false)) void app.analysis.run(true);
    }
  }

  function toggleReplay() {
    if (replay) exitReplay();
    else enterReplay();
  }

  function restartReplay(value: string) {
    if (!replay || !replayBars.length) return;
    const wall = Date.parse(value.length === 10 ? `${value}T00:00Z` : `${value}Z`) / 1000;
    const next = Replay.startAt(replayBars.map((b) => ({ t: b.t + replayOffset(b.t) })), wall, Replay.MIN_CONTEXT, replay.speed);
    if (next) {
      replay = next;
      replayNote = null;
      app.paper.openBook();
    }
  }

  function retimeReplay(base: Chart) {
    const s = replay;
    if (!s || app.practice.exercise) return;
    const next = Replay.seekTime(base.candles, Replay.cutoff(replayBars, s), s.speed, s.playing);
    if (!next) {
      replayNote = `No ${intervalLabel(base.interval)} candles reach the replay moment`;
      return;
    }
    replayFiner = s.forming != null && replayFiner.length ? replayFiner : (replayChart?.candles ?? []);
    replaySession++;
    replayBars = base.candles;
    replayBase = base;
    replayAnalysis = null;
    replayAnalysisError = null;
    replayNote = null;
    replay = next;
    app.paper.openBook(app.paper.book ? Paper.bookAccount(app.paper.book) : undefined);
    if (replayAnalyzeOn || app.analysis.indicators?.keep_analysis) void runReplayAnalysis(true);
  }

  function replayUpdate(next: (s: Replay.ReplayState) => Replay.ReplayState) {
    if (replay) replay = next(replay);
  }

  function play() {
    if (!replayPlaying) return;
    let last = performance.now();
    const id = setInterval(() => {
      const t = performance.now();
      replayUpdate((s) => Replay.tick(s, t - last));
      last = t;
    }, 40);
    return () => clearInterval(id);
  }

  function analyzeBar() {
    if (replaySettled < 0) return;
    untrack(() => {
      if (replayAnalyzeOn || app.analysis.indicators?.keep_analysis) void runReplayAnalysis(true);
    });
  }

  async function runReplayAnalysis(background = false) {
    if (!replay) return;
    if (!background) replayAnalyzing = true;
    if (replayAnalysisBusy) {
      replayAnalysisAgain = true;
      return;
    }
    replayAnalysisBusy = true;
    const session = replaySession;
    const req = app.practice.exercise
      ? { symbol: app.practice.exercise.symbol, range: Practice.PERIOD_RANGE, interval: app.practice.exercise.setup.interval, extended: false }
      : app.analysis.args(replayBase);
    try {
      let until: number;
      do {
        replayAnalysisAgain = false;
        if (!replay || session !== replaySession) return;
        until = replayBars[Replay.settled(replay)].t;
        try {
          const a = await invoke<Analysis>("analyze", { ...req, until });
          if (!replay || session !== replaySession) return;
          if (a.as_of <= replayBars[Replay.settled(replay)].t) {
            replayAnalysis = { ...a, interval: replayBase?.interval ?? a.interval };
            replayAnalysisError = null;
          }
        } catch (e) {
          if (session === replaySession) replayAnalysisError = String(e);
        }
      } while (replayAnalysisAgain || (replay && session === replaySession && replayBars[Replay.settled(replay)].t !== until));
    } finally {
      replayAnalysisBusy = false;
      if (session === replaySession) replayAnalyzing = false;
      else if (replayAnalysisAgain) void runReplayAnalysis(true);
    }
  }

  return {
    get state() { return replay; },
    set state(next) { replay = next; },
    get bars() { return replayBars; },
    get base() { return replayBase; },
    get session() { return replaySession; },
    get analyzeOn() { return replayAnalyzeOn; },
    set analyzeOn(next) { replayAnalyzeOn = next; },
    get analyzing() { return replayAnalyzing; },
    get analysisError() { return replayAnalysisError; },
    get indicatorsChanged() { return replayIndicatorsChanged; },
    set indicatorsChanged(next) { replayIndicatorsChanged = next; },
    get note() { return replayNote; },
    set note(next) { replayNote = next; },
    get settled() { return replaySettled; },
    get cutoff() { return replayCutoff; },
    get chart() { return replayChart; },
    get shownAnalysis() { return shownReplayAnalysis; },
    get intraday() { return replayIntraday; },
    get canStart() { return canStartReplay; },
    input: replayInput,
    when: replayWhen,
    get header() { return replayHeader; },
    begin: beginReplay,
    enter: enterReplay,
    exit: exitReplay,
    toggle: toggleReplay,
    restart: restartReplay,
    retime: retimeReplay,
    update: replayUpdate,
    analyze: runReplayAnalysis,
    play,
    analyzeBar,
  };
}
