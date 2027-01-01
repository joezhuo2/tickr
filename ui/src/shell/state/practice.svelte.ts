import { invoke } from "@tauri-apps/api/core";
import { keepDraft, readDraft } from "../../lib/backtest/draft.svelte";
import { importText } from "../../lib/chart/tickImport";
import * as Practice from "../../lib/paper/practice";
import { dropBars, keepBars, PRACTICE_KEY, restoreRun, type Session as PracticeSession } from "../../lib/paper/practiceDraft";
import * as Quiz from "../../lib/paper/quiz";
import * as Replay from "../../lib/paper/replay";
import { detectChartPatterns } from "../../lib/studies/chartPatterns";
import type { Analysis, Candle, Chart, Pattern } from "../../lib/types";
import type { Workspace } from "./workspace.svelte";

export function createPractice(app: Workspace) {
  let practice = $state.raw<Practice.Exercise | null>(null);
  let practiceSetup = $state<Practice.Setup>({ ...Practice.DEFAULT_SETUP });
  let practiceOpen = $state(false);
  let practiceBusy = $state(false);
  let practiceError = $state<string | null>(null);
  let practiceImports = $state.raw<Practice.ImportedSeries[]>([]);
  let practiceNotice = $state<string | null>(null);
  let practiceSeq = 0;
  let practiceRuns = $state.raw<Practice.SavedRun[]>([]);
  let practiceRunId = $state<number | null>(null);
  let practiceSaving = $state(false);
  let practiceWrite: Promise<unknown> = Promise.resolve();
  let practiceMode = $state<Quiz.PracticeMode>("trade");
  let quiz = $state.raw<Quiz.Question | null>(null);
  let quizGuess = $state<string | null>(null);
  let quizScore = $state<Quiz.Score>(Quiz.EMPTY_SCORE);
  const practiceKept = app.win.persist ? (readDraft(PRACTICE_KEY) as Partial<PracticeSession>) : {};
  let practiceRestored = $state(false);
  let practiceAt = 0;

  function keepSession() {
    if (app.win.persist)
      keepDraft(PRACTICE_KEY, () => {
        if (!practiceRestored) return practiceKept;
        const running = practice && app.replay.state && !practice.ended && quizGuess == null;
        const run = running ? { at: practiceAt, chart: app.nav.symbol, exercise: practice, cursor: app.replay.state!.cursor, total: app.replay.state!.total, quiz, drawings: app.drawings.temp[practice!.symbol.toUpperCase()] ?? [] } : null;
        return { setup: practiceSetup, mode: practiceMode, score: quizScore, run };
      });
  }

  function restorePractice() {
    if (!app.win.persist || practiceRestored) return;
    const { setup, mode: kind, score } = practiceKept;
    if (setup && typeof setup === "object") practiceSetup = { ...Practice.DEFAULT_SETUP, ...setup };
    if (kind && Object.hasOwn(Quiz.MODE_LABELS, kind)) practiceMode = kind;
    if (score && [score.correct, score.total, score.streak].every(Number.isFinite)) quizScore = score;
    const kept = restoreRun(practiceKept.run, app.nav.symbol);
    if (kept) {
      showExercise(kept.run.exercise, kept.base, kept.state);
      quiz = kept.run.quiz;
      app.drawings.temp = { [kept.run.exercise.symbol.toUpperCase()]: kept.run.drawings };
      void loadPracticeImports();
    } else dropBars();
    practiceRestored = true;
  }

  const quizOutcome = $derived(quiz && quizGuess != null ? Quiz.outcome(app.replay.bars, quiz.end) : null);
  const quizHighlight = $derived(quiz && app.replay.bars[quiz.start] && app.replay.bars[quiz.end] ? { from: app.replay.bars[quiz.start].t, to: app.replay.bars[quiz.end].t } : null);
  const practiceImported = $derived(Practice.importedSymbols(practiceImports, practiceSetup.interval));
  const practiceCount = $derived(Practice.scopeSymbols(practiceSetup.scope, app.watch.symbols, app.watch.groups, practiceImported).length);
  const practiceResult = $derived(practice?.trade && app.replay.state ? Practice.evaluate(practice.trade, app.replay.bars, app.replay.state.cursor) : null);
  const practiceSummary = $derived(practice?.ended && practice.trade ? Practice.summarize(practice.trade, app.replay.bars) : null);
  const practiceCanDecide = $derived(!!practice && !!app.replay.state && !practice.trade && !practice.ended && !Replay.isAtEnd(app.replay.state));
  const practiceCanClose = $derived(!!practice?.trade && !!app.replay.state && !practice.ended && Practice.canClose(practice.trade, app.replay.state.cursor));

  function togglePractice() {
    if (practice) app.replay.exit();
    else if (practiceOpen) cancelPractice();
    else {
      app.replay.exit();
      practiceSetup = Practice.validSetup(practiceSetup, app.watch.groups, practiceImports);
      practiceError = null;
      practiceOpen = true;
      void loadPracticeImports();
    }
  }

  async function loadPracticeImports() {
    try {
      practiceImports = await invoke<Practice.ImportedSeries[]>("list_bar_imports");
    } catch (e) {
      console.warn("list imports", e);
    }
  }

  async function importPracticeBars(files: File[]) {
    if (practiceBusy || !files.length) return;
    practiceBusy = true;
    practiceError = null;
    practiceNotice = null;
    const done: string[] = [];
    let interval: string | null = null;
    try {
      for (const file of files) {
        try {
          const r = await invoke<{ symbol: string; interval: string; bars: number }>("import_bars", { name: file.name, text: await importText(file) });
          done.push(`${r.symbol} ${r.interval} (${r.bars.toLocaleString()} bars)`);
          interval = r.interval;
        } catch (e) {
          practiceError = `${file.name}: ${e}`;
        }
      }
      await loadPracticeImports();
      if (done.length) {
        practiceNotice = `Imported ${done.join(", ")}`;
        const keep = Practice.importedSymbols(practiceImports, practiceSetup.interval).length > 0;
        const next = keep || !Practice.isInterval(interval) ? practiceSetup.interval : interval;
        practiceSetup = Practice.validSetup({ ...practiceSetup, scope: Practice.IMPORTED, interval: next }, app.watch.groups, practiceImports);
      }
    } finally {
      practiceBusy = false;
    }
  }

  function cancelPractice() {
    practiceSeq++;
    practiceBusy = false;
    practiceError = null;
    practiceNotice = null;
    practiceOpen = false;
  }

  function changePractice() {
    app.replay.exit();
    practiceSetup = Practice.validSetup(practiceSetup, app.watch.groups, practiceImports);
    practiceOpen = true;
  }

  async function startPractice() {
    if (practiceBusy) return;
    const setup = Practice.validSetup(practiceSetup, app.watch.groups, practiceImports);
    practiceSetup = setup;
    const pool = Practice.scopeSymbols(setup.scope, app.watch.symbols, app.watch.groups, Practice.importedSymbols(practiceImports, setup.interval));
    if (!pool.length) {
      practiceError = "No symbols to practice on";
      return;
    }
    const mine = ++practiceSeq;
    practiceBusy = true;
    practiceError = null;
    const rng: Practice.Rng = Math.random;
    const w = Practice.fetchWindow(setup, Math.floor(Date.now() / 1000));
    const misses: string[] = [];
    try {
      for (let n = 0; n < Practice.MAX_TRIES && pool.length; n++) {
        const pick = pool.splice(Practice.randomInt(rng, pool.length), 1)[0];
        let c: Chart;
        try {
          c = await invoke<Chart>("get_history", { symbol: pick, interval: setup.interval, start: w.start, end: w.end, pick: rng() });
        } catch (e) {
          if (mine !== practiceSeq) return;
          misses.push(`${pick}: ${e}`);
          continue;
        }
        if (mine !== practiceSeq) return;
        if (practiceMode === "chart") {
          const built = Quiz.buildChart(detectChartPatterns(c.candles), c.candles, w.from, rng);
          if (!built) {
            misses.push(`${pick}: no chart patterns found`);
            continue;
          }
          beginQuiz(setup, pick, c, built);
          return;
        }
        if (practiceMode !== "trade") {
          let found: Pattern[];
          try {
            found = (await invoke<Analysis>("analyze", { symbol: c.meta.symbol || pick, range: Practice.PERIOD_RANGE, interval: setup.interval, extended: false, candles: c.candles })).patterns;
          } catch (e) {
            if (mine !== practiceSeq) return;
            misses.push(`${pick}: ${e}`);
            continue;
          }
          if (mine !== practiceSeq) return;
          const built = Quiz.build(found, c.candles, w.from, practiceMode, rng);
          if (!built) {
            misses.push(`${pick}: no patterns found`);
            continue;
          }
          beginQuiz(setup, pick, c, built);
          return;
        }
        const start = Practice.pickStart(c.candles, w.from, rng);
        if (!start) {
          misses.push(`${pick}: not enough history`);
          continue;
        }
        beginPractice(setup, pick, c, start);
        return;
      }
      practiceError = `No usable setup found${misses.length ? ` (${misses.slice(0, 3).join("; ")})` : ""}`;
    } finally {
      if (mine === practiceSeq) practiceBusy = false;
    }
  }

  function beginPractice(setup: Practice.Setup, pick: string, c: Chart, start: Practice.Candidate) {
    const w = Practice.exerciseBars(c.candles, start.index);
    const next = Replay.startAt(w.bars, w.bars[w.start].t, Practice.CONTEXT);
    if (!next || next.start !== w.start) {
      practiceError = "Could not start the setup";
      return;
    }
    const base: Chart = { ...c, range: Practice.displayRange(setup.interval), meta: { ...c.meta, prev_close: null }, candles: w.bars, last_bar_time: w.bars[w.bars.length - 1].t };
    showExercise({ setup, symbol: c.meta.symbol || pick, name: c.meta.name, start: w.start, volatile: start.volatile, trade: null, ended: false }, base, next);
  }

  function beginQuiz(setup: Practice.Setup, pick: string, c: Chart, built: { bars: Candle[]; question: Quiz.Question }) {
    const { bars, question } = built;
    const next = Replay.startAt(bars, bars[question.end].t, Replay.MIN_CONTEXT);
    if (!next || next.start !== question.end) {
      practiceError = "Could not start the question";
      return;
    }
    const base: Chart = { ...c, range: Practice.displayRange(setup.interval), meta: { ...c.meta, prev_close: null }, candles: bars, last_bar_time: bars[bars.length - 1].t };
    showExercise({ setup, symbol: c.meta.symbol || pick, name: c.meta.name, start: question.end, volatile: false, trade: null, ended: false }, base, { ...next, total: next.start + 1 });
    quiz = question;
    quizGuess = null;
  }

  function answerQuiz(guess: string) {
    if (!quiz || quizGuess != null || !app.replay.state) return;
    quizGuess = guess;
    quizScore = Quiz.record(quizScore, Quiz.grade(quiz, guess, app.replay.bars));
    app.replay.state = { ...app.replay.state, total: app.replay.bars.length, cursor: quiz.mode === "move" ? quiz.end + Quiz.NEXT_BARS : app.replay.state.cursor };
  }

  function showExercise(exercise: Practice.Exercise, base: Chart, next: Replay.ReplayState) {
    app.replay.exit();
    practiceSeq++;
    practiceOpen = false;
    practiceBusy = false;
    practiceError = null;
    practice = exercise;
    app.replay.begin(base, next, false);
    if (app.win.persist && !exercise.ended) practiceAt = keepBars(base);
  }

  function openPracticeRun(run: Practice.SavedRun) {
    const r = Practice.reopen(run);
    showExercise(r.exercise, r.base, r.state);
    app.drawings.temp = { [run.symbol.toUpperCase()]: run.drawings };
    practiceRunId = run.id;
  }

  function writePracticeRuns(command: string, args: Record<string, unknown>, failure: string): Promise<boolean> {
    const write = practiceWrite.then(() => invoke(command, args)).then(
      (runs) => {
        practiceRuns = Practice.sortRuns(runs);
        return true;
      },
      (e) => {
        practiceError = `${failure}: ${e}`;
        return false;
      },
    );
    practiceWrite = write;
    return write;
  }

  async function savePracticeRun() {
    if (!practice?.ended || !app.replay.base || practiceRunId != null || practiceSaving) return;
    const key = app.replay.base.meta.symbol.toUpperCase();
    const drawn = app.drawings.temp[key] ?? [];
    const run = Practice.savedRun(practice, app.replay.base, drawn, Math.floor(Date.now() / 1000));
    if (!run) return;
    const session = app.replay.session;
    const before = new Set(practiceRuns.map((r) => r.id));
    practiceSaving = true;
    practiceError = null;
    const ok = await writePracticeRuns("save_practice_run", { run }, "Could not save the run");
    practiceSaving = false;
    const id = practiceRuns.find((r) => !before.has(r.id))?.id;
    if (!ok || session !== app.replay.session || id == null) return;
    practiceRunId = id;
    const now = app.drawings.temp[key] ?? [];
    if (now !== drawn) void app.drawings.saveTemp(key, now);
  }

  function annotatePracticeRun(id: number, note: string, tags: string[]): Promise<boolean> {
    const run = practiceRuns.find((r) => r.id === id);
    if (!run) return Promise.resolve(false);
    practiceError = null;
    return writePracticeRuns("save_practice_run", { run: { ...run, note, tags } }, "Could not save the note");
  }

  function deletePracticeRun(id: number) {
    practiceError = null;
    void writePracticeRuns("delete_practice_run", { id }, "Could not delete the run");
  }

  function practiceDecide(decision: Practice.Decision) {
    if (!practice || !app.replay.state || practice.trade || practice.ended) return;
    if (decision !== "skip" && Replay.isAtEnd(app.replay.state)) return;
    practice = { ...practice, trade: Practice.decide(decision, app.replay.state.cursor) };
    if (decision === "skip") endPractice();
  }

  function practiceClose() {
    if (!practice?.trade || !app.replay.state || practice.ended || !Practice.canClose(practice.trade, app.replay.state.cursor)) return;
    practice = { ...practice, trade: Practice.close(practice.trade, app.replay.state.cursor) };
    endPractice();
  }

  function endPractice() {
    if (!practice || !app.replay.state || practice.ended) return;
    const trade = Practice.finish(practice.trade ?? Practice.decide("skip", app.replay.state.cursor), app.replay.state.cursor);
    practice = { ...practice, trade, ended: true };
    app.replay.state = { ...Replay.pause(app.replay.state), cursor: app.replay.state.total - 1 };
  }

  return {
    get exercise() { return practice; },
    set exercise(next) { practice = next; },
    get setup() { return practiceSetup; },
    set setup(next) { practiceSetup = next; },
    get open() { return practiceOpen; },
    get busy() { return practiceBusy; },
    set busy(next) { practiceBusy = next; },
    get error() { return practiceError; },
    get imports() { return practiceImports; },
    get notice() { return practiceNotice; },
    get seq() { return practiceSeq; },
    set seq(next) { practiceSeq = next; },
    get runs() { return practiceRuns; },
    set runs(next) { practiceRuns = next; },
    get runId() { return practiceRunId; },
    set runId(next) { practiceRunId = next; },
    get saving() { return practiceSaving; },
    get mode() { return practiceMode; },
    set mode(next) { practiceMode = next; },
    get quiz() { return quiz; },
    set quiz(next) { quiz = next; },
    get quizGuess() { return quizGuess; },
    set quizGuess(next) { quizGuess = next; },
    get quizScore() { return quizScore; },
    restore: restorePractice,
    get quizOutcome() { return quizOutcome; },
    get quizHighlight() { return quizHighlight; },
    get count() { return practiceCount; },
    get result() { return practiceResult; },
    get summary() { return practiceSummary; },
    get canDecide() { return practiceCanDecide; },
    get canClose() { return practiceCanClose; },
    toggle: togglePractice,
    importBars: importPracticeBars,
    cancel: cancelPractice,
    change: changePractice,
    start: startPractice,
    answer: answerQuiz,
    openRun: openPracticeRun,
    writeRuns: writePracticeRuns,
    saveRun: savePracticeRun,
    annotateRun: annotatePracticeRun,
    deleteRun: deletePracticeRun,
    decide: practiceDecide,
    close: practiceClose,
    end: endPractice,
    keepSession,
  };
}
