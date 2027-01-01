<script lang="ts">
  import { tick, untrack } from "svelte";
  import Icon from "../ui/Icon.svelte";
  import { duration } from "../lib/ui/motion";
  import { num, price, signed } from "../lib/format";
  import { buildCondition, check, DEFAULT_CLOCK, type Condition, type Operand, type SessionClock } from "../lib/options/strategy";
  import { prefs, setPref } from "../lib/ui/prefsStore.svelte";
  import { PREF_OPTIONS } from "../lib/ui/prefs";
  import { DEFAULT_SIZING, grid, MAX_RUNS, MAX_SYMBOLS, monthlyReturns, monthScale, monthShade, parameters, parseSymbols, sizingError, symbolRows, thin, toRow, tradesCsv, withParam, type ExitReason, type Param, type PositionSizing, type Range, type Report, type Rules, type SweepRow } from "../lib/backtest/backtest";
  import { cashError, costsError, DEFAULT_COSTS, DEFAULT_STARTING_CASH, LIMITS, type Costs } from "../lib/paper/paper";
  import { checkPine, pineInputs, pineKind, runPine, type PineContext, type PineInputs } from "../lib/pine/pine";
  import { pineContextFor, pineLibraries } from "../lib/pine/pineData";
  import { record } from "../lib/pine/pineStyle";
  import { axisText, axisValue, defaultRange, pineAxes, ruleAxes, spread, type Axis } from "../lib/backtest/sweepTune";
  import { FULL, keepDraft, put, readDraft, unsaved } from "../lib/backtest/draft.svelte";
  import { keepSweep, keptSweep, setupSig, type Sweep } from "../lib/backtest/backtestKeep";
  import { pendingLoad, saveStrategy, strategies } from "../lib/backtest/strategyLib.svelte";
  import type { SavedStrategy } from "../lib/backtest/strategyLib";
  import BestConfig from "./BestConfig.svelte";
  import SweepHeatmap from "./SweepHeatmap.svelte";
  import SavedVariants from "./SavedVariants.svelte";
  import PineSettings from "../pine/PineSettings.svelte";
  import AiAsk from "../shell/AiAsk.svelte";
  import DateInput from "../ui/DateInput.svelte";
  import Strategist from "./Strategist.svelte";
  import PythonStrategy from "./PythonStrategy.svelte";
  import type { StrategyCard } from "../lib/backtest/strategist";
  import Filters from "./Filters.svelte";
  import { applyFilters, filtered, filtersError, restoreFilters, withFilterParam, type Filter } from "../lib/backtest/filters";
  import WalkForward from "./WalkForward.svelte";
  import MoreMetrics from "./MoreMetrics.svelte";
  import MonteCarlo from "./MonteCarlo.svelte";
  import AiOptimizer from "./AiOptimizer.svelte";
  import Futures from "./Futures.svelte";
  import { futuresRules, readSetup, setupError } from "../lib/futures";
  import { parseStrategy, strategyPrompt, type AiStrategy } from "../lib/aiAssist";
  import { addPineScript, pineScripts } from "../lib/pine/pineStore.svelte";
  import type { Candle } from "../lib/types";
  import RunTable from "./RunTable.svelte";
  import { hashSource, paramsInputs, paramsFutures, paramsRules, pineParams, rulesParams, type RunEntry, type RunParams } from "../lib/backtest/runLog";
  import { recordRun } from "../lib/backtest/runLog.svelte";
  import Audit from "./Audit.svelte";
  import Workflow from "./Workflow.svelte";
  import FoldSection from "../ui/FoldSection.svelte";
  import { getVersion } from "@tauri-apps/api/app";
  import { INTRABAR_HINT, INTRABAR_TFS, intrabarLine, intrabarOptions, restoreIntrabar, type IntrabarData, type IntrabarSetting } from "../lib/chart/intrabar";
  import { symbolClock } from "../lib/watchlist/symbolMeta";
  import { multiSheets, reportHtml, reportSheets, settingRows, strategyTitle, type ReportInfo } from "../lib/backtest/report";
  import { xlsx } from "../lib/xlsx";
  import { markOptimized, recordGrade, trackStrategy } from "../lib/backtest/workflow.svelte";
  import { ENGINES, runRules, type Engine } from "../lib/backtest/vectorBacktest";

  let {
    report,
    candles,
    busy = false,
    running = false,
    error = null,
    ctx,
    clock = DEFAULT_CLOCK,
    currency,
    when,
    symbol = "",
    watchlist = [],
    loadBars,
    onrun,
    unfiltered = null,
    intrabar = null,
    loadIntrabar,
  }: {
    report: Report | null;
    candles: readonly Candle[];
    busy?: boolean;
    running?: boolean;
    error?: string | null;
    ctx?: PineContext;
    clock?: SessionClock;
    currency: string;
    when: (t: number) => string;
    symbol?: string;
    watchlist?: readonly string[];
    loadBars?: (symbol: string, from: string, to: string) => Promise<Candle[]>;
    onrun: (run: { rules: Rules | string; inputs: PineInputs; from: string; to: string; base: Rules | null; intrabar?: IntrabarSetting }) => void;
    unfiltered?: number | null;
    intrabar?: IntrabarData | null;
    loadIntrabar?: (symbol: string, candles: readonly Candle[], setting: IntrabarSetting) => Promise<IntrabarData | null>;
  } = $props();
  const bars = $derived(candles.length);

  const STORAGE_KEY = "tickr.backtest";
  const KINDS: { id: Operand["kind"]; label: string; period?: number }[] = [
    { id: "close", label: "Close" },
    { id: "open", label: "Open" },
    { id: "high", label: "High" },
    { id: "low", label: "Low" },
    { id: "volume", label: "Volume" },
    { id: "sma", label: "SMA", period: 50 },
    { id: "ema", label: "EMA", period: 20 },
    { id: "rsi", label: "RSI", period: 14 },
    { id: "atr", label: "ATR", period: 14 },
    { id: "wma", label: "WMA", period: 20 },
    { id: "hma", label: "Hull MA", period: 20 },
    { id: "vwma", label: "VWMA", period: 20 },
    { id: "macd", label: "MACD (fast)", period: 12 },
    { id: "macd_signal", label: "MACD signal (fast)", period: 12 },
    { id: "macd_hist", label: "MACD histogram (fast)", period: 12 },
    { id: "bb_upper", label: "Bollinger upper", period: 20 },
    { id: "bb_mid", label: "Bollinger middle", period: 20 },
    { id: "bb_lower", label: "Bollinger lower", period: 20 },
    { id: "stoch_k", label: "Stochastic %K", period: 14 },
    { id: "stoch_d", label: "Stochastic %D", period: 14 },
    { id: "stochrsi", label: "Stoch RSI", period: 14 },
    { id: "cci", label: "CCI", period: 20 },
    { id: "mfi", label: "MFI", period: 14 },
    { id: "willr", label: "Williams %R", period: 14 },
    { id: "adx", label: "ADX", period: 14 },
    { id: "aroon_up", label: "Aroon up", period: 25 },
    { id: "aroon_down", label: "Aroon down", period: 25 },
    { id: "cmf", label: "CMF", period: 20 },
    { id: "roc", label: "ROC", period: 9 },
    { id: "supertrend", label: "Supertrend (ATR period)", period: 10 },
    { id: "donchian_high", label: "Donchian high", period: 20 },
    { id: "donchian_low", label: "Donchian low", period: 20 },
    { id: "or_high", label: "Opening range high (min)", period: 15 },
    { id: "or_low", label: "Opening range low (min)", period: 15 },
    { id: "vwap", label: "VWAP" },
    { id: "time", label: "Time (HHMM)" },
    { id: "day_high", label: "Day high so far" },
    { id: "day_low", label: "Day low so far" },
    { id: "prev_high", label: "Prior day high" },
    { id: "prev_low", label: "Prior day low" },
    { id: "prev_close", label: "Prior day close" },
    { id: "value", label: "Value", period: 30 },
  ];
  const CONDITIONS: { id: Condition; label: string }[] = [
    { id: ">", label: ">" },
    { id: "<", label: "<" },
    { id: ">=", label: "≥" },
    { id: "<=", label: "≤" },
    { id: "crosses_above", label: "crosses above" },
    { id: "crosses_below", label: "crosses below" },
  ];
  const REASONS: Record<ExitReason, string> = { signal: "Exit signal", stop: "Stop-loss", target: "Take-profit", end: "Open at end" };
  const PINE_EXAMPLE = `//@version=5
strategy("SMA cross", overlay=true)
fastLen = input.int(20, "Fast length")
slowLen = input.int(50, "Slow length")
fast = ta.sma(close, fastLen)
slow = ta.sma(close, slowLen)
if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
if ta.crossunder(fast, slow)
    strategy.close("Long")
`;

  const drafted = readDraft(STORAGE_KEY);
  const saved = drafted as Partial<Rules> & { mode?: unknown; pine?: unknown; inputs?: unknown; from?: unknown; to?: unknown; symbols?: unknown; filters?: unknown; engine?: unknown };
  let entry = $state(typeof saved.entry === "string" ? saved.entry : "crosses_above(ema(20), sma(50))");
  let exit = $state(typeof saved.exit === "string" ? saved.exit : "crosses_below(ema(20), sma(50))");
  let entryStop = $state(typeof saved.entry_stop === "string" ? saved.entry_stop : "");
  let stop = $state<number | null>(typeof saved.stop_pct === "number" ? saved.stop_pct : null);
  let target = $state<number | null>(typeof saved.target_pct === "number" ? saved.target_pct : null);
  let side = $state<NonNullable<Rules["side"]>>(saved.side === "short" || saved.side === "both" ? saved.side : "long");
  let shortEntry = $state(typeof saved.short_entry === "string" ? saved.short_entry : "");
  let shortExit = $state(typeof saved.short_exit === "string" ? saved.short_exit : "");
  let capital = $state<number>(typeof saved.capital === "number" && !cashError(saved.capital) ? saved.capital : DEFAULT_STARTING_CASH);
  let costs = $state<Costs>(saved.costs && typeof saved.costs === "object" && !costsError({ ...DEFAULT_COSTS, ...saved.costs }) ? { ...DEFAULT_COSTS, ...saved.costs } : { ...DEFAULT_COSTS });
  let sizing = $state<PositionSizing>(saved.sizing && ["percent", "cash", "qty"].includes(saved.sizing.mode) && !sizingError(saved.sizing) ? { ...saved.sizing } : { ...DEFAULT_SIZING });
  let filters = $state<Filter[]>(restoreFilters(saved.filters));
  let ran = $state.raw<Rules | null>(null);
  let symbolText = $state(typeof saved.symbols === "string" ? saved.symbols : "");
  let fut = $state(readSetup((saved as Record<string, unknown>).futures));
  let mode = $state<"rules" | "pine">(saved.mode === "pine" ? "pine" : "rules");
  let script = $state(typeof saved.pine === "string" ? saved.pine : PINE_EXAMPLE);
  let inputs = $state.raw<PineInputs>(record(saved.inputs) as PineInputs);
  let from = $state(typeof saved.from === "string" ? saved.from : "");
  let to = $state(typeof saved.to === "string" ? saved.to : "");
  let intrabarSetting = $state<IntrabarSetting>(restoreIntrabar((saved as Record<string, unknown>).intrabar));
  let engine = $state<Engine>(saved.engine === "bar" ? "bar" : "vector");
  let ranIntrabar = $state(false);
  const lowerOptions = $derived(intrabarOptions(ctx?.interval));
  const lowerBars = $derived(ranIntrabar && intrabar ? intrabar.bars : undefined);
  let fetched = $state.raw<{ base: PineContext | undefined; ctx: PineContext } | null>(null);
  $effect(() => {
    const [src, inp, base, bars] = [script, $state.snapshot(inputs), ctx, candles];
    if (!pine) return;
    let live = true;
    void pineContextFor(src, inp, base ?? {}, bars).then((c) => live && (fetched = { base, ctx: c }));
    return () => (live = false);
  });
  const dataCtx = $derived(fetched && fetched.base === ctx ? fetched.ctx : ctx);
  const pineCtx = $derived(lowerBars ? { ...dataCtx, intrabar: lowerBars } : dataCtx);
  const intrabarText = $derived(intrabarLine(report?.intrabar, intrabar?.tf ?? null));
  let settings = $state(false);
  let savedAs = $state("");
  const built = (drafted.builder ?? {}) as { left?: Operand; op?: Condition; right?: Operand };
  const readOperand = (o: Operand | undefined, fallback: Operand): Operand => (KINDS.some((k) => k.id === o?.kind) ? { kind: o!.kind, n: Number(o!.n) || 0 } : fallback);
  let left = $state<Operand>(readOperand(built.left, { kind: "close", n: 0 }));
  let op = $state<Condition>(CONDITIONS.find((c) => c.id === built.op)?.id ?? ">");
  let right = $state<Operand>(readOperand(built.right, { kind: "sma", n: 50 }));
  let formError = $state<string | null>(null);

  const entryError = $derived(check(entry));
  const exitError = $derived(exit.trim() ? check(exit) : null);
  const stopError = $derived(entryStop.trim() ? check(entryStop, "num") : null);
  const shortEntryError = $derived(side === "both" ? check(shortEntry) : null);
  const shortExitError = $derived(side === "both" && shortExit.trim() ? check(shortExit) : null);
  const condition = $derived(buildCondition(left, op, right));
  const pine = $derived(mode === "pine");
  const scriptError = $derived(pine ? checkPine(script, "strategy", { libraries: pineLibraries() }) : null);

  let saveName = $state(typeof drafted.name === "string" ? drafted.name : "");
  let justSaved = $state(false);
  let saveIcon = $state<SVGSVGElement>();
  const workflowForm = () => ({ symbol, mode, rules: pine ? null : applyFilters(current(), filters), pine: pine ? script : "", inputs: pine ? inputs : {}, from, to });

  function saveNamed() {
    const name = saveName.trim();
    if (!name) return;
    trackStrategy(saveStrategy({ ...workflowForm(), name, stage: "build", grade: "", active: false }));
    saveName = "";
    justSaved = true;
    saveIcon?.animate([{ scale: 0.7, opacity: 0.4 }, { scale: 1, opacity: 1 }], { duration: duration("base"), easing: "ease-out" });
    setTimeout(() => (justSaved = false), 1200);
  }

  function pick(o: Operand, kind: Operand["kind"]): Operand {
    return { kind, n: KINDS.find((k) => k.id === kind)?.period ?? o.n };
  }

  function use(which: "entry" | "exit", join: boolean) {
    const cur = (which === "entry" ? entry : exit).trim();
    const next = join && cur ? `${/\bor\b/i.test(cur) ? `(${cur})` : cur} and ${condition}` : condition;
    if (which === "entry") entry = next;
    else exit = next;
  }

  function fillFromAi(s: AiStrategy) {
    entry = s.entry;
    exit = s.exit;
    entryStop = s.entry_stop;
    side = s.side;
    shortEntry = s.short_entry;
    shortExit = s.short_exit;
    stop = s.stop_pct;
    target = s.target_pct;
    formError = null;
  }

  function runCard(c: StrategyCard): string | null {
    mode = "rules";
    fillFromAi(c);
    sizing = { ...c.sizing };
    formError = rulesError();
    if (!formError) runNow();
    return formError;
  }

  function pctOk(v: number | null): boolean {
    return v == null || (Number.isFinite(v) && v > 0 && v < 100);
  }

  function runScript(e: SubmitEvent) {
    e.preventDefault();
    formError = scriptError;
    if (!formError) runNow();
  }

  function run(e: SubmitEvent) {
    e.preventDefault();
    formError = rulesError();
    if (!formError) runNow();
  }

  function runNow(stay = false) {
    commit(current());
    if (!stay) go("report");
  }

  function runHere() {
    formError = pine ? scriptError : rulesError();
    if (formError) go("strategy");
    else runNow(true);
  }

  function rulesError(): string | null {
    if (entryError) return `Entry: ${entryError}`;
    if (stopError) return `Entry stop price: ${stopError}`;
    if (exitError) return `Exit: ${exitError}`;
    if (shortEntryError) return `Short entry: ${shortEntryError}`;
    if (shortExitError) return `Short exit: ${shortExitError}`;
    if (filtersError(filters)) return filtersError(filters);
    const futError = setupError(fut, symbol);
    if (futError) return futError;
    if (!pctOk(stop)) return "Stop-loss must be between 0 and 100%";
    if (!pctOk(target)) return "Take-profit must be between 0 and 100%";
    return cashError(Number(capital)) ?? sizingError({ ...sizing, value: Number(sizing.value) }) ?? costsError(numericCosts());
  }

  function numericCosts(): Costs {
    return { commission: Number(costs.commission) || 0, commission_bps: Number(costs.commission_bps) || 0, slippage_bps: Number(costs.slippage_bps) || 0 };
  }

  function current(): Rules {
    return {
      entry: entry.trim(),
      entry_stop: entryStop.trim(),
      exit: exit.trim(),
      stop_pct: stop ?? null,
      target_pct: target ?? null,
      side,
      ...(side === "both" ? { short_entry: shortEntry.trim(), short_exit: shortExit.trim() } : {}),
      capital: Number(capital),
      costs: numericCosts(),
      sizing: { mode: sizing.mode, value: Number(sizing.value) },
      ...futuresRules(fut, symbol),
    };
  }

  let snapshot: { title: string; rules: Rules | null; inputs: PineInputs } | null = null;

  keepDraft(STORAGE_KEY, () => ({ ...current(), short_entry: shortEntry, short_exit: shortExit, mode, pine: script, inputs, from, to, symbols: symbolText, filters, futures: fut, stop_pct: stop ?? null, target_pct: target ?? null, sizing, intrabar: intrabarSetting, engine, name: saveName, builder: { left, op, right }, tab, sweep: { pickA, pickB, rangeA, rangeB } }));

  const RAN_KEY = "tickr.backtestRan";
  let settled = false;

  function planned(rules: Rules) {
    const lower: IntrabarSetting = { on: intrabarSetting.on && lowerOptions.length > 0, tf: lowerOptions.some((o) => o.id === intrabarSetting.tf) ? intrabarSetting.tf : "auto" };
    return { rules: pine ? script : { ...applyFilters(rules, filters), engine }, inputs, from, to, base: !pine && filtered(rules, filters) ? { ...rules, engine } : null, intrabar: lower };
  }

  function commit(rules: Rules, again = false) {
    settled = true;
    const applied = applyFilters(rules, filters);
    const run = planned(rules);
    if (!again) put(RAN_KEY, { sig: setupSig(run) });
    ranIntrabar = run.intrabar.on;
    snapshot = { title: strategyTitle(pine, script), rules: pine ? null : applied, inputs };
    pendingRun = again ? null : { mode, params: pine ? pineParams(script, inputs, pineLibraries()) : rulesParams(applied), prev: report };
    ran = run.base && rules;
    tradeRows = TRADE_ROWS;
    painting = true;
    onrun(run);
    setTimeout(() => (painting = false), 250);
  }

  let pendingRun: { mode: "rules" | "pine"; params: RunParams; prev: Report | null } | null = null;
  $effect(() => {
    if (!report || busy || !pendingRun || report === pendingRun.prev) return;
    const entry = { symbol, report, candles, mode: pendingRun.mode, params: pendingRun.params };
    pendingRun = null;
    setTimeout(() => recordRun(entry), 50);
  });

  function loadRun(r: RunEntry) {
    go("strategy");
    mode = r.mode;
    if (r.mode === "pine") return void (inputs = paramsInputs(script, r.params, pineLibraries()));
    const x = paramsRules(r.params);
    filters = filters.map((f) => ({ ...f, on: false }));
    (entry = x.entry), (exit = x.exit), (entryStop = x.entry_stop ?? ""), (side = x.side ?? "long"), (shortEntry = x.short_entry ?? ""), (shortExit = x.short_exit ?? "");
    (stop = x.stop_pct), (target = x.target_pct), (capital = x.capital ?? capital), (sizing = x.sizing ?? sizing), (costs = x.costs ?? costs);
    const futures = paramsFutures(r.params);
    fut = futures ?? { ...fut, on: false };
  }

  let painting = $state(false);
  let auditor = $state<ReturnType<typeof Audit>>();
  const skeleton = $derived(painting || busy);
  let elapsed = $state(0);
  $effect(() => {
    if (!skeleton) return;
    elapsed = 0;
    const t = setInterval(() => elapsed++, 1000);
    return () => clearInterval(t);
  });

  function tone(v: number): string {
    return v > 0 ? "up" : v < 0 ? "down" : "";
  }

  const W = 600;
  const EH = 110;
  const DH = 36;
  let hover = $state<number | null>(null);
  const curve = $derived(thin(report?.curve ?? [], 1200).points);
  const shape = $derived.by(() => {
    const n = curve.length;
    if (n < 2) return null;
    const lo = Math.min(1, ...curve.map((p) => p.equity));
    const hi = Math.max(1, ...curve.map((p) => p.equity));
    const maxDd = Math.max(...curve.map((p) => p.drawdown), 1e-9);
    const x = (i: number) => (i / (n - 1)) * W;
    const y = (e: number) => 4 + (1 - (e - lo) / (hi - lo || 1)) * (EH - 8);
    const line = curve.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.equity).toFixed(1)}`).join("");
    const area = `M0 0${curve.map((p, i) => `L${x(i).toFixed(1)} ${((p.drawdown / maxDd) * DH).toFixed(1)}`).join("")}L${W} 0Z`;
    return { x, line, area, base: y(1) };
  });
  const point = $derived(curve[hover ?? curve.length - 1]);
  const months = $derived(report ? monthlyReturns(report.curve, clock) : []);
  const monthMax = $derived(monthScale(months));
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function download(data: BlobPart, name: string, type = "text/csv") {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([data], { type }));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function exportTrades() {
    if (report) download(tradesCsv([{ symbol: symbol || "symbol", report }]), `tickr-backtest-${symbol || "trades"}-${new Date().toISOString().slice(0, 10)}.csv`);
  }

  const stampDay = () => new Date().toISOString().slice(0, 10);

  async function reportInfo(line: string | null): Promise<ReportInfo> {
    const version = await getVersion().catch(() => "");
    const snap = snapshot ?? { title: strategyTitle(pine, script), rules: pine ? null : applyFilters(current(), filters), inputs };
    return { title: snap.title, symbol: symbol || "symbol", interval: ctx?.interval ?? "", clock, currency, version, generated: new Date(), settings: settingRows(snap.rules, snap.inputs, line), intrabar: line };
  }

  async function exportXlsx() {
    if (!report) return;
    try {
      const info = await reportInfo(intrabarText);
      download(xlsx(reportSheets(report, info)), `tickr-backtest-${symbol || "report"}-${stampDay()}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    } catch (e) {
      formError = e instanceof Error ? e.message : String(e);
    }
  }

  async function shareReport() {
    if (!report) return;
    try {
      const info = await reportInfo(intrabarText);
      download(reportHtml(report, info), `tickr-report-${symbol || "report"}-${stampDay()}.html`, "text/html");
    } catch (e) {
      formError = e instanceof Error ? e.message : String(e);
    }
  }

  async function exportMultiXlsx() {
    if (!multi || !multiTable) return;
    try {
      const info = await reportInfo(multiLine);
      download(xlsx(multiSheets(multi, multiTable, info)), `tickr-backtest-symbols-${stampDay()}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    } catch (e) {
      formError = e instanceof Error ? e.message : String(e);
    }
  }

  type MultiRun = { symbol: string; report: Report | null; error: string | null; clock?: SessionClock };
  let multi = $state.raw<MultiRun[] | null>(null);
  let multiBusy = $state(false);
  let multiLine: string | null = null;
  let multiDone = $state(0);
  const multiSymbols = $derived(parseSymbols(symbolText));
  const multiTable = $derived(multi ? symbolRows(multi) : null);

  const market = $derived(`${symbol}|${ctx?.interval ?? ""}`);
  $effect(() => {
    void market;
    untrack(() => (swept = keptSweep(market, sweepSig)));
  });

  async function runMulti() {
    if (!loadBars) return;
    formError = pine ? scriptError : rulesError();
    if (formError || !multiSymbols.length) return;
    const rules = { ...applyFilters(current(), filters), engine };
    const [source, inp, isPine, base, chartClock] = [script, inputs, pine, ctx, clock];
    commit(current());
    multiBusy = true;
    multiDone = 0;
    const out: MultiRun[] = [];
    let tfSeen: string | null = null;
    for (const sym of multiSymbols) {
      try {
        const bars = await loadBars(sym, from, to);
        const lower = ranIntrabar && bars.length && loadIntrabar ? await loadIntrabar(sym, bars, { on: true, tf: lowerOptions.some((o) => o.id === intrabarSetting.tf) ? intrabarSetting.tf : "auto" }) : null;
        if (lower && !tfSeen) tfSeen = lower.tf;
        if (!bars.length) out.push({ symbol: sym, report: null, error: "No candles in that range" });
        else {
          const at = sym === base?.symbol ? chartClock : await symbolClock(sym, isPine ? source : rules, chartClock);
          out.push({ symbol: sym, report: isPine ? runPine(bars, source, inp, await pineContextFor(source, inp, { ...base, symbol: sym, timezone: at.timezone ?? undefined, intrabar: lower?.bars }, bars)) : runRules(bars, rules, at, lower?.bars), error: null, clock: at });
        }
      } catch (e) {
        out.push({ symbol: sym, report: null, error: e instanceof Error ? e.message : String(e) });
      }
      multiDone = out.length;
      multi = out.slice();
    }
    const covers = out.flatMap((r) => (r.report?.intrabar ? [r.report.intrabar] : []));
    multiLine = intrabarLine(covers.length ? { covered: covers.reduce((n, c) => n + c.covered, 0), total: covers.reduce((n, c) => n + c.total, 0) } : undefined, tfSeen);
    multiBusy = false;
  }

  function exportMulti() {
    const runs = (multi ?? []).flatMap((r) => (r.report ? [{ symbol: r.symbol, report: r.report }] : []));
    if (runs.length) download(tradesCsv(runs), `tickr-backtest-symbols-${new Date().toISOString().slice(0, 10)}.csv`);
  }
  const TABS = [
    { id: "strategy", label: "Strategy" },
    { id: "build", label: "Build" },
    { id: "report", label: "Report" },
    { id: "optimize", label: "Optimize" },
    { id: "sweep", label: "Sweep" },
    { id: "robust", label: "Robustness" },
    { id: "audit", label: "Audit" },
    { id: "runs", label: "Runs" },
  ] as const;
  type Tab = (typeof TABS)[number]["id"];
  let tab = $state<Tab>(TABS.find((t) => t.id === drafted.tab)?.id ?? "strategy");
  let opened = $state<Record<Tab, boolean>>({ strategy: true, build: false, report: false, optimize: false, sweep: false, robust: false, audit: false, runs: false, [untrack(() => tab)]: true });
  const TRADE_ROWS = 200;
  let tradeRows = $state(TRADE_ROWS);

  function go(id: Tab) {
    opened[id] = true;
    tab = id;
  }

  function navKey(e: KeyboardEvent) {
    const i = TABS.findIndex((t) => t.id === tab);
    const moves: Record<string, number> = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 };
    const next = moves[e.key];
    if (next == null) return;
    e.preventDefault();
    const id = TABS[(next + TABS.length) % TABS.length].id;
    go(id);
    void tick().then(() => document.getElementById(`bt-tab-${id}`)?.focus());
  }
  const mixed = $derived(!!report?.trades.some((t) => t.side));
  const runner = $derived.by(() => {
    const rules = applyFilters(current(), filters);
    const [source, inp, isPine, axes, eng] = [script, inputs, pine, params, engine];
    const tuned = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([id, v]) => [id, axisValue(axes.find((a) => a.id === id) ?? { id, label: id, value: v }, v)]));
    return (bars: readonly Candle[], o: Record<string, number> = {}): Report =>
      isPine ? runPine(bars, source, { ...inp, ...tuned(o) }, pineCtx) : runRules(bars, { ...Object.entries(o).reduce((acc, [id, v]) => withParam(acc, id, v), rules), engine: eng }, clock, lowerBars);
  });
  const aiParams = $derived.by(() => {
    const rules = applyFilters(current(), filters);
    const [source, inp, isPine, axes, libraries] = [script, inputs, pine, params, pineLibraries()];
    const tuned = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([id, v]) => [id, axisValue(axes.find((a) => a.id === id) ?? { id, label: id, value: v }, v)]));
    return (o: Record<string, number>): RunParams => (isPine ? pineParams(source, { ...inp, ...tuned(o) }, libraries) : rulesParams(Object.entries(o).reduce((acc, [id, v]) => withParam(acc, id, v), rules)));
  });

  function track(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    hover = Math.min(curve.length - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (curve.length - 1))));
  }

  const METRICS = [
    { key: "total_return", label: "Total return" },
    { key: "profit_factor", label: "Profit factor" },
    { key: "sharpe", label: "Sharpe" },
    { key: "max_drawdown", label: "Drawdown" },
    { key: "win_rate", label: "Win rate" },
    { key: "count", label: "Trades" },
  ] as const;
  type Metric = (typeof METRICS)[number]["key"];

  const params = $derived(pine ? pineAxes(pineInputs(script, "strategy", { libraries: pineLibraries() }), inputs) : ruleAxes(parameters(applyFilters(current(), filters))));
  const picked = record(drafted.sweep);
  const readRange = (v: unknown): Range => {
    const r = record(v);
    const n = (x: unknown, or: number) => (typeof x === "number" ? x : or);
    return { from: n(r.from, 0), to: n(r.to, 0), step: n(r.step, 1) };
  };
  let pickA = $state(typeof picked.pickA === "string" ? picked.pickA : "");
  let pickB = $state(typeof picked.pickB === "string" ? picked.pickB : "");
  let rangeA = $state<Range>(readRange(picked.rangeA));
  let rangeB = $state<Range>(readRange(picked.rangeB));
  let swept = $state.raw<Sweep | null>(null);
  let sweeping = $state(false);
  let sweepDone = $state(0);
  let sortKey = $state<Metric>("total_return");
  let sortDesc = $state(true);

  const chosen = $derived([pickA, pickB].filter((id, i, all) => id && all.indexOf(id) === i && params.some((p) => p.id === id)));
  const plan = $derived(grid(chosen.map((id) => (id === pickA ? rangeA : rangeB)), prefs.sweep_runs));
  const sorted = $derived.by(() => {
    const rows = swept?.rows ?? [];
    const rank = (v: number | null) => (v == null ? null : Number.isNaN(v) ? null : v);
    return [...rows].sort((a, b) => {
      const x = rank(a[sortKey]);
      const y = rank(b[sortKey]);
      return x == null || y == null ? (x == null ? 1 : 0) - (y == null ? 1 : 0) : sortDesc ? y - x : x - y;
    });
  });
  function pickParam(which: "A" | "B", id: string) {
    const axis = params.find((p) => p.id === id);
    const range = axis ? defaultRange(axis) : { from: 0, to: 0, step: 1 };
    if (which === "A") (pickA = id), (rangeA = range);
    else (pickB = id), (rangeB = range);
  }

  function sweepSig(ids: string[]): string {
    const run = planned(current());
    const rules = typeof run.rules === "string" ? run.rules : ids.reduce<Rules>((acc, id) => withParam(acc, id, 0), run.rules);
    return setupSig({ ...run, base: null, rules, inputs: Object.fromEntries(Object.entries(inputs).filter(([id]) => !ids.includes(id))) });
  }

  async function sweep() {
    const base = { ...applyFilters(current(), filters), engine };
    const source = pine ? script : null;
    const [bars, inp, pctx, at, lower, from] = [candles, inputs, pineCtx, clock, lowerBars, market];
    const ids = chosen;
    const sig = sweepSig(ids);
    const used = params.filter((p) => ids.includes(p.id));
    const ordered = ids.map((id) => used.find((p) => p.id === id)!);
    sweeping = true;
    sweepDone = 0;
    swept = { params: ordered, rows: [], skipped: 0 };
    const rows: SweepRow[] = [];
    let skipped = 0;
    let paused = performance.now();
    for (const [i, values] of plan.points.entries()) {
      try {
        rows.push(source == null ? toRow(runRules(bars, { ...ids.reduce<Rules>((acc, id, k) => withParam(acc, id, values[k]), base), engine }, at, lower), values) : toRow(runPine(bars, source, { ...inp, ...Object.fromEntries(ordered.map((p, k) => [p.id, axisValue(p, values[k])])) }, pctx), values));
      } catch {
        skipped++;
      }
      if (performance.now() - paused > 40) {
        sweepDone = i + 1;
        await new Promise((r) => setTimeout(r));
        paused = performance.now();
      }
    }
    const result = { params: ordered, rows, skipped };
    keepSweep(from, sig, result);
    swept = market === from ? result : null;
    sweeping = false;
  }

  const raise = $derived(PREF_OPTIONS.sweep_runs.find((n) => n >= plan.total && n > prefs.sweep_runs));

  function spread32() {
    const a = params.find((p) => p.id === pickA);
    const b = params.find((p) => p.id === pickB);
    if (a) rangeA = spread(rangeA, 32, a);
    if (b) rangeB = spread(rangeB, 32, b);
  }

  function sortBy(key: Metric) {
    if (key === sortKey) sortDesc = !sortDesc;
    else (sortKey = key), (sortDesc = true);
  }

  function applyRow(row: SweepRow, axes = swept?.params) {
    if (!axes) return;
    markOptimized();
    if (pine) {
      inputs = tunedInputs(row, axes);
      return commit(current());
    }
    const next = axes.reduce((acc, p, i) => withFilterParam(acc.rules, acc.filters, p.id, row.values[i]), { rules: current(), filters });
    const rules = next.rules;
    filters = next.filters;
    entry = rules.entry;
    entryStop = rules.entry_stop ?? "";
    exit = rules.exit;
    if (rules.contract) fut = { ...fut, stop_ticks: rules.stop_ticks ?? null, target_ticks: rules.target_ticks ?? null };
    else (stop = rules.stop_pct), (target = rules.target_pct);
    commit(rules);
  }

  function tunedInputs(row: SweepRow, axes = swept?.params ?? []): PineInputs {
    return { ...inputs, ...Object.fromEntries(axes.map((p, i) => [p.id, axisValue(p, row.values[i])])) };
  }

  function tunedRules(row: SweepRow): Rules {
    return (swept?.params ?? []).reduce((acc, p, i) => withParam(acc, p.id, row.values[i]), applyFilters(current(), filters));
  }

  function saveVariant(name: string, row: SweepRow): string {
    const id = saveStrategy({ name, symbol, mode, rules: pine ? null : tunedRules(row), pine: pine ? script : "", inputs: pine ? tunedInputs(row) : {}, from, to, stage: "optimize", stats: { total_return: row.total_return, sharpe: row.sharpe, max_drawdown: row.max_drawdown, count: row.count } });
    return strategies.list.find((s) => s.id === id)?.name ?? name;
  }

  function loadVariant(s: SavedStrategy) {
    go("strategy");
    trackStrategy(s.id);
    mode = s.mode;
    from = s.from;
    to = s.to;
    swept = null;
    formError = null;
    if (s.mode !== "pine") filters = filters.map((f) => ({ ...f, on: false }));
    if (s.mode === "pine") {
      script = s.pine;
      inputs = { ...s.inputs };
      return;
    }
    const r = s.rules;
    if (!r) return;
    fillFromAi({ entry: r.entry, exit: r.exit, entry_stop: r.entry_stop ?? "", side: r.side ?? "long", short_entry: r.short_entry ?? "", short_exit: r.short_exit ?? "", stop_pct: r.stop_pct, target_pct: r.target_pct });
    if (r.capital != null) capital = r.capital;
    if (r.costs) costs = { ...r.costs };
    const counted = r.sizing?.mode === "contracts" || r.sizing?.mode === "risk";
    if (r.sizing && !counted) sizing = { ...r.sizing };
    fut = r.contract ? { on: true, tick: r.contract.tick, point: r.contract.point, stop_ticks: r.stop_ticks ?? null, target_ticks: r.target_ticks ?? null, sizing: r.sizing?.mode === "risk" ? "risk" : "contracts", size: counted ? r.sizing!.value : fut.size } : { ...fut, on: false };
  }

  $effect(() => {
    const s = pendingLoad.strategy;
    if (!s) return;
    pendingLoad.strategy = null;
    untrack(() => loadVariant(s));
  });

  $effect(() => {
    if (!ctx) return;
    untrack(() => {
      if (settled) return;
      settled = true;
      if (readDraft(RAN_KEY).sig === setupSig(planned(current())) && !(pine ? scriptError : rulesError())) commit(current(), true);
    });
  });

  function show(key: Metric, v: number | null | undefined): string {
    if (v == null || Number.isNaN(v)) return "–";
    if (v === Infinity) return "∞";
    if (key === "total_return") return `${signed(v)}%`;
    if (key === "max_drawdown") return `${v > 0 ? "−" : ""}${num(v, 2)}%`;
    if (key === "win_rate") return `${num(v, 1)}%`;
    return num(v, key === "count" ? 0 : 2);
  }
</script>

<div class="backtest" aria-label="Strategy backtest">
  <div class="title">
    <h2>Strategy backtest</h2>
    <span class="muted" role="status">
      {#if running}Running backtest…{:else if busy}Loading candles…{:else if bars}{num(bars, 0)} candles, {when(candles[0].t)} to {when(candles[bars - 1].t)}{:else}No candles in that range{/if}
    </span>
  </div>
  <div class="head">
    <select aria-label="Strategy type" title="Strategy type" bind:value={mode} onchange={() => ((formError = null), (swept = null))}><option value="rules">Rules</option><option value="pine">Pine Script</option></select>
    <SavedVariants onload={loadVariant} />
    <span class="save" role="group" aria-label="Save strategy">
      <input aria-label="Strategy name" title={saveName.trim() || "Name for the saved strategy"} placeholder="Strategy name" maxlength="80" bind:value={saveName} onkeydown={(e) => e.key === "Enter" && saveNamed()} />
      <button type="button" class="btn icon" aria-label="Save strategy" title={justSaved ? "Saved" : "Save strategy (Enter)"} disabled={!saveName.trim()} onclick={saveNamed}><svg bind:this={saveIcon} class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={justSaved ? "M5 12.5l4.5 4.5L19 7.5" : "M5 4a1 1 0 0 1 1-1h10l4 4v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM8 3v5h7V3M8 20v-6h8v6"} /></svg></button>
    </span>
    <span class="dates">
      <label title="First day to test, in exchange time. Empty starts at the first candle on the chart."><DateInput aria-label="From" bind:value={from} max={to || undefined} /></label>
      <label title="Last day to test, in exchange time. Empty ends at the last candle on the chart.">To <DateInput bind:value={to} min={from || undefined} /></label>
      {#if from || to}<button type="button" class="link" onclick={() => (from = to = "")}>Use chart candles</button>{/if}
    </span>
  </div>
  <Workflow {report} form={workflowForm} onbacktest={() => { formError = pine ? scriptError : rulesError(); if (!formError) runNow(); }} onaudit={() => { go("audit"); void tick().then(() => auditor?.run()); }} onsweep={() => go("sweep")} onstage={(st) => go(st === "backtest" ? "report" : st === "ready" ? "audit" : st)} />
  {#if formError ?? error}<p class="error" role="alert">{formError ?? error}</p>{/if}
  {#if unsaved.keys.length}<p class="error" role="alert">{FULL}</p>{/if}
  <div class="body">
  <div class="cats" role="tablist" tabindex="-1" aria-label="Backtest sections" aria-orientation="vertical" onkeydown={navKey}>
    {#each TABS as t (t.id)}<button type="button" role="tab" id="bt-tab-{t.id}" class="cat" aria-selected={tab === t.id} tabindex={tab === t.id ? 0 : -1} onclick={() => go(t.id)}>{t.label}</button>{/each}
  </div>
  <div class="panels">

  <div role="tabpanel" aria-label="Strategy" hidden={tab !== "strategy"}>
  <p class="note">
    {#if from || to}Dates outside the chart load candles at the chart's interval from imported CSVs, cached history and the data provider when you run.{:else}With no dates the test follows the candles on the chart, including history you scroll back to. Pick dates to test any span, such as years of imported CSV candles.{/if}
    {#if pine}Orders fill at the next bar's open; stop and limit orders fill inside the bar, the stop first.{:else}Long, short, or both with separate short rules. Signals fill at the next bar's open, or at the entry stop price when one is set. Slippage moves signal, stop and end fills against you; take-profits fill at their price.{/if}
  </p>
  <div class="sweep" role="group" aria-label="Intrabar fills">
    <label title="Decide stop, limit, target and trailing fills inside each bar by walking lower-timeframe candles in time order. Signals and indicators still use the chart bars; bars with no lower-timeframe candles keep the chart-bar rules."><input type="checkbox" bind:checked={intrabarSetting.on} disabled={!lowerOptions.length} /> Intrabar fills</label>
    <label>Lower timeframe
      <select aria-label="Lower timeframe" bind:value={intrabarSetting.tf} disabled={!intrabarSetting.on || !lowerOptions.length}>
        <option value="auto">Auto</option>
        {#each lowerOptions as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
      </select>
    </label>
    <span class="muted">{lowerOptions.length ? "Auto picks the finest timeframe whose history covers the dates." : `The ${ctx?.interval ?? "chart"} interval has no lower timeframe (${INTRABAR_TFS.map((t) => t.label).join(", ")}).`}</span>
  </div>
  {#if !pine}
  <div class="sweep" role="group" aria-label="Backtest engine">
    <label title="Vectorized computes each indicator once over the whole series and reuses it across sweeps, walk-forward and the optimizer; bar by bar walks the candles one at a time. Both give identical results; intrabar fills always run bar by bar.">Engine
      <select aria-label="Backtest engine" bind:value={engine}>{#each ENGINES as e (e.id)}<option value={e.id}>{e.label}</option>{/each}</select>
    </label>
  </div>
  {/if}

  {#if pine}
  <form class="pine" onsubmit={runScript} aria-label="Pine Script strategy">
    <textarea aria-label="Pine Script" class:bad={!!scriptError} bind:value={script} rows="14" spellcheck="false" autocapitalize="off" autocomplete="off" aria-invalid={!!scriptError} aria-describedby="pine-error"></textarea>
    <button type="submit" class="btn primary" disabled={busy || !!scriptError}>Run backtest</button>
    <div class="btn-group">
      <button type="button" class="btn icon" disabled={!!scriptError} title={`Script settings${Object.keys(inputs).length ? ` (${Object.keys(inputs).length} changed)` : ""}`} aria-label={`Script settings${Object.keys(inputs).length ? `, ${Object.keys(inputs).length} changed` : ""}`} aria-pressed={Object.keys(inputs).length ? true : undefined} onclick={() => (settings = true)}><Icon name="settings" /></button>
      <button type="button" class="btn icon" disabled={!!scriptError} title="Add this strategy to the saved Pine scripts" aria-label="Save to the Pine scripts" onclick={() => { const id = addPineScript({ source: script, inputs }); savedAs = pineScripts.list.find((s) => s.id === id)?.name ?? ""; }}><Icon name="save" /></button>
    </div>
    <button type="button" class="btn" onclick={() => { script = PINE_EXAMPLE; inputs = {}; }}>Load example</button>
    <select aria-label="Load a saved Pine script" value="" onchange={(e) => { const s = pineScripts.list.find((x) => x.id === Number(e.currentTarget.value)); if (s) { script = s.source; inputs = { ...s.inputs }; savedAs = ""; } e.currentTarget.value = ""; }}>
      <option value="">Load saved script…</option>
      {#each pineScripts.list.filter((s) => pineKind(s.source) === "strategy") as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
    </select>
    {#if savedAs}<span class="note" role="status">Saved as {savedAs}</span>{/if}
  </form>
  <p id="pine-error" class="error" role="status">{scriptError ?? ""}</p>
  {#if filters.some((f) => f.on)}<p class="note">Entry filters apply to rule strategies only; they do not gate Pine strategy.entry calls.</p>{/if}
  <p class="note">Pine v5 and v6: if / else, for, while and switch, your own functions, tuples, arrays, strings, var, the history operator x[n], every input.* type (open Settings for them as fields and toggles), time, session and timeframe values, request.security on this symbol at a higher timeframe, and the ta.*, math.*, str.*, array.* and color.* libraries. Strategies: strategy.entry, order, exit, close, close_all and cancel with market, stop, limit and trailing orders, quantities, pyramiding, commission and slippage. With no default_qty_type each order commits the full equity. Indent blocks with four spaces. Labels, lines, boxes, tables and alerts are accepted but draw nothing; types, methods, enums, libraries, matrices, maps and other symbols in request.security are reported with their line.</p>
  {:else}
  <AiAsk label="Describe a strategy" placeholder="e.g. buy when RSI drops under 30, sell above 70, 5% stop" system={strategyPrompt()} parse={parseStrategy} onfill={fillFromAi} />
  <div class="builder" role="group" aria-label="Condition builder">
    {@render operand(left, (o) => (left = o), "Left")}
    <select aria-label="Condition" bind:value={op}>
      {#each CONDITIONS as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
    </select>
    {@render operand(right, (o) => (right = o), "Right")}
    <code>{condition}</code>
    <div class="btn-group">
      <button type="button" class="btn" onclick={() => use("entry", false)}>Set entry</button>
      <button type="button" class="btn" onclick={() => use("entry", true)}>And entry</button>
    </div>
    <div class="btn-group">
      <button type="button" class="btn" onclick={() => use("exit", false)}>Set exit</button>
      <button type="button" class="btn" onclick={() => use("exit", true)}>And exit</button>
    </div>
  </div>

  <form onsubmit={run} aria-label="Strategy rules">
    <label class="expr">Entry <input class:bad={!!entryError} bind:value={entry} spellcheck="false" aria-invalid={!!entryError} /></label>
    <label>Direction <select aria-label="Direction" bind:value={side}><option value="long">Long</option><option value="short">Short</option><option value="both">Long and short</option></select></label>
    <label class="expr" title="Optional. While the entry condition holds, buy when the next bar trades up through this price, at that price or the open if it gaps above. Short: sell when it trades down through it.">Entry stop price <input class:bad={!!stopError} bind:value={entryStop} spellcheck="false" placeholder="optional, e.g. or_high(15)" aria-invalid={!!stopError} /></label>
    <label class="expr">Exit <input class:bad={!!exitError} bind:value={exit} spellcheck="false" placeholder="optional" aria-invalid={!!exitError} /></label>
    {#if side === "both"}
      <label class="expr" title="Opens a short at the next bar's open; while long, it closes the long and reverses">Short entry <input class:bad={!!shortEntryError} bind:value={shortEntry} spellcheck="false" aria-invalid={!!shortEntryError} /></label>
      <label class="expr">Short exit <input class:bad={!!shortExitError} bind:value={shortExit} spellcheck="false" placeholder="optional" aria-invalid={!!shortExitError} /></label>
    {/if}
    <Filters bind:filters {ran} {report} {unfiltered} />
    <label>Stop-loss % <input type="number" min="0" max="100" step="any" placeholder="none" bind:value={stop} /></label>
    <label>Take-profit % <input type="number" min="0" max="100" step="any" placeholder="none" bind:value={target} /></label>
    <div class="account" role="group" aria-label="Account, sizing and costs">
      <label>Capital <input type="number" min={LIMITS.minCash} max={LIMITS.maxCash} step="any" bind:value={capital} /></label>
      <label>
        Size
        <select aria-label="Position sizing" bind:value={sizing.mode}><option value="percent">% of equity</option><option value="cash">Cash per trade</option><option value="qty">Shares per trade</option></select>
        <input type="number" min="0" step="any" aria-label="Position size" bind:value={sizing.value} />
      </label>
      <label>Commission <input type="number" min="0" max={LIMITS.maxCommission} step="any" bind:value={costs.commission} /></label>
      <label title="Commission in basis points of the traded value">bps <input type="number" min="0" max={LIMITS.maxBps} step="any" bind:value={costs.commission_bps} /></label>
      <label>Slippage bps <input type="number" min="0" max={LIMITS.maxBps} step="any" bind:value={costs.slippage_bps} /></label>
    </div>
    <button type="submit" class="btn primary" disabled={busy}>Run backtest</button>
  </form>
  <Futures bind:setup={fut} {symbol} />
  {#if side === "both" && entryStop.trim()}<p class="note">With long and short, the entry stop price applies to long entries only.</p>{/if}
  {#if shortEntryError}<p class="note">Short entry: {shortEntryError}</p>{/if}
  {#if entryError}<p class="note">Entry: {entryError}</p>{/if}
  {#if stopError}<p class="note">Entry stop price: {stopError}</p>{/if}
  {#if exitError}<p class="note">Exit: {exitError}</p>{/if}
  <p class="note">
    Opening range breakout:
    <button type="button" class="link" onclick={() => { entry = "time >= 945 and time < 1100"; entryStop = "or_high(15)"; exit = "close < or_low(15) or time >= 1555"; }}>use ORB example</button>
  </p>
  <p class="note">Use close, open, high, low, volume, sma(n), ema(n), rsi(n), atr(n), wma(n), hma(n), vwma(n), macd(fast, slow, signal), macd_signal(…), macd_hist(…), bb_upper(n, k), bb_mid(n, k), bb_lower(n, k), stoch_k(n, smooth, d), stoch_d(…), stochrsi(rsi, stoch, k, d), cci(n), mfi(n), willr(n), adx(n), aroon_up(n), aroon_down(n), cmf(n), roc(n), supertrend(n, multiplier), donchian_high(n), donchian_low(n), volume_sma(n) (left-out numbers use the study defaults, so macd() is 12, 26, 9), vwap, time (exchange HHMM, 945 = 9:45), or_high(minutes), or_low(minutes), day_high, day_low, prev_high, prev_low, prev_close, crosses_above(a, b), crosses_below(a, b), + − * /, &gt; &lt; &gt;= &lt;= ==, and, or, not.</p>
  {/if}
  </div>

  {#if opened.build}
  <div role="tabpanel" aria-label="Build" hidden={tab !== "build"}>
    {#if pine}<p class="note">The strategy builder writes rule strategies; running a card switches the strategy type to Rules.</p>{/if}
    <Strategist {symbol} interval={ctx?.interval} {busy} onrun={runCard} />
    <PythonStrategy rules={current} {clock} />
  </div>
  {/if}

  {#if opened.report}
  <div role="tabpanel" aria-label="Report" class="report" hidden={tab !== "report"}>
  <div class="btn-group" role="group" aria-label="Report actions">
    <button type="button" class="btn icon" aria-label="Export XLSX" disabled={!report || skeleton} title={report && !skeleton ? "Export XLSX: summary, trades and equity as an Excel workbook" : "Run a backtest first"} onclick={exportXlsx}><Icon name="download" /></button>
    <button type="button" class="btn icon" aria-label="Share report" disabled={!report || skeleton} title={report && !skeleton ? "Share report: save it as one self-contained HTML file; nothing is uploaded" : "Run a backtest first"} onclick={shareReport}><Icon name="share" /></button>
  </div>
  {#if skeleton}
    <div class="skeleton" aria-busy="true" aria-label="Running backtest">
      <p class="muted working" role="status"><progress aria-label="Backtest progress"></progress> {busy && !running ? "Loading candles" : "Running backtest"}… {elapsed}s</p>
      <div class="stats">
        {#each { length: 8 }, i (i)}<div><span class="sk label"></span><span class="sk value"></span></div>{/each}
      </div>
      <span class="sk curve"></span>
      {#each { length: 4 }, i (i)}<span class="sk row"></span>{/each}
    </div>
  {:else if report}
    <div class="stats" role="group" aria-label="Backtest results">
      <div><span>Total return</span><strong class={tone(report.total_return)}>{signed(report.total_return)}%</strong></div>
      <div><span>Buy and hold</span><strong class={tone(report.buy_hold)}>{signed(report.buy_hold)}%</strong></div>
      <div><span>Trades</span><strong>{num(report.count, 0)}</strong></div>
      <div><span>Win rate</span><strong>{report.win_rate != null ? `${num(report.win_rate, 1)}%` : "—"}</strong></div>
      <div><span>Average trade</span><strong class={tone(report.avg_trade ?? 0)}>{report.avg_trade != null ? `${signed(report.avg_trade)}%` : "—"}</strong></div>
      <div><span>Max drawdown</span><strong class={report.max_drawdown > 0 ? "down" : ""}>{report.max_drawdown > 0 ? "−" : ""}{num(report.max_drawdown, 2)}%</strong></div>
      <div><span>Profit factor</span><strong>{show("profit_factor", report.profit_factor)}</strong></div>
      <div><span title="Mean over standard deviation of per-bar equity returns, annualized by the chart's bars per calendar year; no risk-free rate">Sharpe (per-bar, annualized)</span><strong>{show("sharpe", report.sharpe)}</strong></div>
    </div>
    <p class="note">{report.side === "short" ? "Short: entries sell and exits buy back, the stop-loss sits above the entry and the take-profit below, and a trade gains when the price falls. " : ""}{pine ? "Returns compound each trade at full size. " : "Trade returns are on each position's cost after commission and slippage; the curve is account equity. "}Buy and hold runs from the first close to the last close. Sharpe uses per-bar returns of the marked-to-market equity curve, annualized from the bars per year on the chart, with no risk-free rate.</p>
    {#if intrabarText}<p class="note" role="status">{intrabarText}{#if report.intrabar?.covered === 0}. {INTRABAR_HINT}{/if}</p>{/if}
    {#if report.ms != null}<p class="note engine">{report.engine === "vector" ? "Vectorized engine" : report.engine === "bar" ? `Bar-by-bar engine${engine === "vector" && report.intrabar ? " (intrabar fills)" : ""}` : "Pine engine"} · {num(report.ms, 0)} ms</p>{/if}
    <MoreMetrics {report} {currency} />
    {#if shape && point}
      <section aria-label="Equity curve">
        <h3>Equity curve</h3>
        <p class="readout">
          {when(point.t)} · Equity <strong class={tone(point.equity - 1)}>{signed((point.equity - 1) * 100)}%</strong> · Drawdown <strong class={point.drawdown > 0 ? "down" : ""}>{point.drawdown > 0 ? "−" : ""}{num(point.drawdown * 100, 2)}%</strong>
        </p>
        <div class="curve" role="presentation" onpointermove={track} onpointerleave={() => (hover = null)}>
          <svg viewBox="0 0 {W} {EH}" preserveAspectRatio="none" role="img" aria-label="Equity curve, starting at 100%">
            <line class="base" x1="0" x2={W} y1={shape.base} y2={shape.base} />
            <path class="eq" d={shape.line} />
            {#if hover != null}<line class="cursor" x1={shape.x(hover)} x2={shape.x(hover)} y1="0" y2={EH} />{/if}
          </svg>
          <svg class="dd" viewBox="0 0 {W} {DH}" preserveAspectRatio="none" role="img" aria-label="Drawdown from the equity peak">
            <path class="under" d={shape.area} />
            {#if hover != null}<line class="cursor" x1={shape.x(hover)} x2={shape.x(hover)} y1="0" y2={DH} />{/if}
          </svg>
        </div>
      </section>
    {/if}
    {#if months.length}
      <section aria-label="Monthly returns">
        <h3>Monthly returns</h3>
        <table class="months">
          <thead><tr><th>Year</th>{#each MONTHS as m (m)}<th>{m}</th>{/each}<th>Year</th></tr></thead>
          <tbody>
            {#each months as row (row.year)}
              <tr>
                <th>{row.year}</th>
                {#each row.months as v, i (i)}<td style={monthShade(v, monthMax)}>{v != null ? `${signed(v)}%` : ""}</td>{/each}
                <td class={tone(row.total)}><strong>{signed(row.total)}%</strong></td>
              </tr>
            {/each}
          </tbody>
        </table>
      </section>
    {/if}
    <section aria-label="Backtest trades">
      {#if report.trades.length}
        <FoldSection id="backtest-trades" label="Trades" count={report.trades.length} storageKey="tickr.backtestTradesOpen">
        <button type="button" class="btn icon" title="Export trades as CSV" aria-label="Export trades as CSV" onclick={exportTrades}><Icon name="download" /></button>
        <table>
          <thead><tr>{#if mixed}<th>Side</th>{/if}<th>{report.side === "short" ? "Sell" : "Entry"}</th><th>Price</th><th>{report.side === "short" ? "Buy back" : "Exit"}</th><th>Price</th><th>Return</th><th>Reason</th></tr></thead>
          <tbody>
            {#each report.trades.slice(0, tradeRows) as t, i (i)}
              <tr>
                {#if mixed}<td>{t.side === "short" ? "Short" : "Long"}</td>{/if}
                <td>{when(t.entry_time)}</td>
                <td>{price(t.entry_price, currency)}</td>
                <td>{when(t.exit_time)}</td>
                <td>{price(t.exit_price, currency)}</td>
                <td class={tone(t.return_pct)}>{signed(t.return_pct)}%</td>
                <td>{REASONS[t.reason]}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        {#if report.trades.length > tradeRows}<button type="button" class="link" onclick={() => (tradeRows = Infinity)}>Show all {num(report.trades.length, 0)} trades</button>{/if}
        </FoldSection>
      {:else}
        <h3>Trades</h3>
        <p class="muted">No trades: the entry condition never fired.</p>
      {/if}
    </section>
  {:else}
    {@render blank()}
  {/if}
  </div>
  {/if}

  {#if opened.optimize}
  <div role="tabpanel" aria-label="Optimize" hidden={tab !== "optimize"}>
  {#if report}
    <section aria-label="AI optimizer">
      <h3>AI optimizer</h3>
      <AiOptimizer {params} {runner} {candles} metrics={METRICS} {show} onapply={applyRow} {symbol} {mode} paramsOf={aiParams} />
    </section>
  {:else}
    {@render blank()}
  {/if}
  </div>
  {/if}

  {#if opened.sweep}
  <div role="tabpanel" aria-label="Sweep" hidden={tab !== "sweep"}>
  {#if report}
    <section aria-label="Parameter sweep">
      <h3>Parameter sweep</h3>
      {#if params.length}
        <div class="sweep">
          {@render picker("A", pickA, rangeA, (r) => (rangeA = r))}
          {@render picker("B", pickB, rangeB, (r) => (rangeB = r))}
          <button type="button" class="btn primary" disabled={sweeping || !plan.points.length || !bars} onclick={sweep}>{sweeping ? `Sweeping ${num(sweepDone, 0)} of ${num(plan.points.length, 0)}…` : `Run sweep${plan.points.length ? ` (${num(plan.points.length, 0)})` : ""}`}</button>
          {#if chosen.length === 2}<button type="button" class="link" disabled={sweeping} title="Spread each numeric range over 32 values: 1,024 combinations for two numeric parameters" onclick={spread32}>32 × 32 grid</button>{/if}
        </div>
        {#if plan.capped}<p class="error" role="alert">That grid is {num(plan.total, 0)} runs; the limit is {num(prefs.sweep_runs, 0)}. Narrow a range, raise a step, or raise the limit{#if raise}: <button type="button" class="link" onclick={() => setPref("sweep_runs", raise)}>raise it to {num(raise, 0)}</button>{:else}{" "}in Settings{/if}.</p>{/if}
        {#if swept && !sweeping}
          {#if swept.skipped}<p class="note">{swept.skipped} of {swept.rows.length + swept.skipped} runs were skipped because the rules failed with those values.</p>{/if}
          <BestConfig params={swept.params} rows={swept.rows} skipped={swept.skipped} onapply={applyRow} onsave={saveVariant} />
          {#if swept.params.length === 2 && swept.rows.length}<SweepHeatmap params={swept.params} rows={swept.rows} metrics={METRICS} {show} onapply={applyRow} />{/if}
          <table aria-label="Sweep results">
            <thead>
              <tr>
                {#each swept.params as p (p.id)}<th>{p.label}</th>{/each}
                {#each METRICS as m (m.key)}
                  <th aria-sort={sortKey === m.key ? (sortDesc ? "descending" : "ascending") : "none"}>
                    <button type="button" class="link" onclick={() => sortBy(m.key)}>{m.label}{sortKey === m.key ? (sortDesc ? " ↓" : " ↑") : ""}</button>
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each sorted as row, i (i)}
                <tr class="pick" tabindex="0" title="Apply these parameters" onclick={() => applyRow(row)} onkeydown={(e) => e.key === "Enter" && applyRow(row)}>
                  {#each row.values as v, j (j)}<td>{axisText(swept.params[j], v)}</td>{/each}
                  {#each METRICS as m (m.key)}<td class={m.key === "total_return" ? tone(row.total_return) : ""}>{show(m.key, row[m.key])}</td>{/each}
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
      {:else}
        <p class="muted">{pine ? "The script has no numeric, true/false or options input to sweep." : "The rules contain no numbers to sweep."}</p>
      {/if}
    </section>
  {:else}
    {@render blank()}
  {/if}
  </div>
  {/if}

  {#if opened.robust}
  <div role="tabpanel" aria-label="Robustness" hidden={tab !== "robust"}>
  {#if report}
    <MonteCarlo {report} />
    <section aria-label="Out-of-sample">
      <h3>Out-of-sample</h3>
      <WalkForward {candles} run={runner} {when} sweep={{ params: chosen.map((id) => params.find((p) => p.id === id)!), points: plan.points, total: plan.total }} />
    </section>
  {:else}
    {@render blank()}
  {/if}
  </div>
  {/if}

  {#if opened.audit}
  <div role="tabpanel" aria-label="Audit" hidden={tab !== "audit"}>
  {#if report}
    <Audit bind:this={auditor} {report} {candles} {runner} costs={pine ? null : numericCosts()} pine={pine ? script : null} sweep={swept && !sweeping ? swept.rows : null} ongrade={recordGrade} />
  {:else}
    {@render blank()}
  {/if}
  </div>
  {/if}

  {#if opened.runs}
  <div role="tabpanel" aria-label="Runs" hidden={tab !== "runs"}>
  <RunTable scriptHash={hashSource(script)} onload={loadRun} />

  {#if loadBars}
    <section aria-label="Multi-symbol backtest">
      <h3>Run on several symbols</h3>
      <div class="sweep">
        <label class="expr">Symbols <input bind:value={symbolText} spellcheck="false" autocapitalize="characters" placeholder="AAPL, MSFT, NVDA" /></label>
        {#if watchlist.length}<button type="button" class="btn" onclick={() => (symbolText = watchlist.slice(0, MAX_SYMBOLS).join(", "))}>Use watchlist</button>{/if}
        <button type="button" class="btn primary" disabled={multiBusy || busy || !multiSymbols.length} onclick={runMulti}>{multiBusy ? `Running ${multiDone + 1} of ${multiSymbols.length}…` : `Run on ${multiSymbols.length} symbol${multiSymbols.length === 1 ? "" : "s"}`}</button>
        {#if multi?.some((r) => r.report?.trades.length) && !multiBusy}<button type="button" class="btn" onclick={exportMulti}>Export trades CSV</button>{/if}
        {#if multi?.some((r) => r.report) && !multiBusy}<button type="button" class="btn" onclick={exportMultiXlsx}>Export XLSX</button>{/if}
      </div>
      <p class="note">Each symbol loads candles at the chart's interval for the same dates (or the chart's span with no dates) and runs the strategy above with its own capital. The total averages the symbols' returns as equal slices and pools their trades; its drawdown is the worst symbol's. Up to {MAX_SYMBOLS} symbols.</p>
      {#if multiTable}
        <table aria-label="Results per symbol">
          <thead><tr><th>Symbol</th>{#each METRICS as m (m.key)}<th>{m.label}</th>{/each}</tr></thead>
          <tbody>
            {#each multiTable.rows as row (row.symbol)}
              <tr>
                <td>{row.symbol}</td>
                {#if row.error}<td colspan={METRICS.length} class="muted">{row.error}</td>{:else}{#each METRICS as m (m.key)}<td class={m.key === "total_return" ? tone(row.total_return) : ""}>{show(m.key, row[m.key])}</td>{/each}{/if}
              </tr>
            {/each}
            <tr class="total">
              <td><strong>{multiTable.total.symbol}</strong></td>
              {#each METRICS as m (m.key)}<td class={m.key === "total_return" ? tone(multiTable.total.total_return) : ""}><strong>{show(m.key, multiTable.total[m.key])}</strong></td>{/each}
            </tr>
          </tbody>
        </table>
      {/if}
    </section>
  {/if}
  </div>
  {/if}
  </div>
  </div>
</div>

{#if settings}
  <PineSettings title="Strategy" {script} kind="strategy" {inputs} onapply={(next) => { inputs = next; settings = false; swept = null; if (!scriptError) runNow(); }} onclose={() => (settings = false)} />
{/if}

{#snippet blank()}
  <p class="muted" role="status">{#if busy}{running ? "Running backtest…" : "Loading candles…"}{:else}No report yet. <button type="button" class="link" onclick={runHere}>Run backtest</button> on the current strategy, or <button type="button" class="link" onclick={() => go("strategy")}>edit it</button> first.{/if}</p>
{/snippet}

{#snippet picker(name: "A" | "B", id: string, range: Range, set: (r: Range) => void)}
  <div class="pickrow">
    <select aria-label={`Sweep parameter ${name}`} value={id} onchange={(e) => pickParam(name, e.currentTarget.value)}>
      <option value="">{name === "A" ? "Parameter A" : "Parameter B (optional)"}</option>
      {#each params as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
    </select>
    {#if id}
      <label>From <input class="n" type="number" step="any" value={range.from} oninput={(e) => set({ ...range, from: e.currentTarget.valueAsNumber })} /></label>
      <label>To <input class="n" type="number" step="any" value={range.to} oninput={(e) => set({ ...range, to: e.currentTarget.valueAsNumber })} /></label>
      <label>Step <input class="n" type="number" step="any" min="0" value={range.step} oninput={(e) => set({ ...range, step: e.currentTarget.valueAsNumber })} /></label>
    {/if}
  </div>
{/snippet}

{#snippet operand(o: Operand, set: (o: Operand) => void, name: string)}
  <select aria-label={`${name} operand`} value={o.kind} onchange={(e) => set(pick(o, e.currentTarget.value as Operand["kind"]))}>
    {#each KINDS as k (k.id)}<option value={k.id}>{k.label}</option>{/each}
  </select>
  {#if KINDS.find((k) => k.id === o.kind)?.period != null}
    <input
      class="n"
      type="number"
      aria-label={`${name} ${o.kind === "value" ? "value" : "period"}`}
      min={o.kind === "value" ? undefined : 1}
      step={o.kind === "value" ? "any" : 1}
      value={o.n}
      oninput={(e) => set({ ...o, n: Number(e.currentTarget.value) || 0 })}
    />
  {/if}
{/snippet}

<style>
  .backtest {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    border-top: 1px solid var(--faint);
    padding: 8px 4px 2px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    container-type: inline-size;
  }
  .title {
    display: flex;
    align-items: baseline;
    gap: 12px;
    margin-bottom: 8px;
  }
  .title .muted {
    margin-left: auto;
  }
  .head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 12px;
    padding: 5px 10px;
    border: 1px solid var(--faint);
    border-radius: 9px;
    background: var(--surface);
  }
  .head > :global(* + *) {
    padding-left: 12px;
    border-left: 1px solid var(--faint);
  }
  .head :global(select),
  .head :global(input) {
    background-color: var(--bg);
  }
  .save {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .save input {
    width: 140px;
    text-overflow: ellipsis;
  }
  .dates {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 10px;
  }
  h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  .body {
    display: grid;
    grid-template-columns: 110px minmax(0, 1fr);
    gap: 14px;
    margin-top: 10px;
  }
  .cats {
    position: sticky;
    top: 0;
    align-self: start;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .cat {
    text-align: left;
    color: var(--muted);
    border-color: transparent;
    background: none;
    transition:
      background-color var(--motion-fast) var(--ease-out),
      border-color var(--motion-fast) var(--ease-out);
  }
  .cat[aria-selected="true"] {
    color: var(--text);
    background: var(--surface);
    border-color: var(--faint);
  }
  .cat:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  @container (max-width: 560px) {
    .body {
      grid-template-columns: minmax(0, 1fr);
      gap: 6px;
    }
    .cats {
      position: static;
      flex-flow: row wrap;
    }
  }
  h3 {
    margin: 10px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  p {
    margin: 2px 0;
  }
  .muted,
  .note,
  .stats span {
    color: var(--muted);
  }
  .link {
    border: 0;
    padding: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    text-decoration: underline;
    cursor: pointer;
  }
  .builder,
  form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin: 8px 0 0;
  }
  .builder code {
    color: var(--muted);
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
  }
  .expr {
    flex: 1 1 260px;
  }
  .expr input {
    flex: 1;
    width: auto;
    font-family: ui-monospace, monospace;
  }
  .pine textarea {
    flex: 1 1 100%;
    box-sizing: border-box;
    resize: vertical;
    font-family: ui-monospace, monospace;
    tab-size: 4;
    white-space: pre;
  }
  input,
  select,
  textarea,
  button {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  input {
    width: 70px;
  }
  .n {
    width: 56px;
  }
  input.bad,
  textarea.bad {
    border-color: var(--down);
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin: 8px 0 2px;
  }
  .stats div {
    display: flex;
    flex-direction: column;
  }
  .stats strong {
    font-size: 14px;
    font-weight: 600;
  }
  .working {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .working progress {
    width: 120px;
    accent-color: var(--accent);
  }
  .report > :global(:not(.skeleton)) {
    animation: settle var(--motion-base, 180ms) ease-out both;
  }
  [role="tabpanel"]:not(.report, [hidden]) {
    animation: settle var(--motion-base, 180ms) var(--ease-out) backwards;
  }
  @keyframes settle {
    from {
      opacity: 0;
      transform: translateY(4px);
    }
  }
  .skeleton .stats div {
    gap: 4px;
  }
  .skeleton .label {
    width: 70px;
    height: 10px;
  }
  .skeleton .value {
    width: 48px;
    height: 16px;
  }
  .skeleton .curve {
    height: 110px;
    margin: 14px 0 10px;
  }
  .skeleton .row {
    height: 14px;
    margin: 6px 0;
  }
  .error {
    color: var(--down);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    padding: 3px 8px 3px 0;
    text-align: left;
    white-space: nowrap;
  }
  th {
    color: var(--muted);
    font-weight: 500;
    border-bottom: 1px solid var(--faint);
  }
  td {
    border-bottom: 1px solid var(--grid);
  }
  .readout {
    color: var(--muted);
  }
  .readout strong {
    color: inherit;
  }
  .readout .up,
  .readout .down {
    color: var(--up);
  }
  .readout .down {
    color: var(--down);
  }
  .curve {
    cursor: crosshair;
    touch-action: none;
  }
  svg {
    display: block;
    width: 100%;
    height: 110px;
    overflow: visible;
  }
  svg.dd {
    height: 36px;
    margin-top: 2px;
  }
  svg path,
  svg line {
    vector-effect: non-scaling-stroke;
  }
  .base,
  .cursor {
    stroke: var(--faint);
    stroke-width: 1;
  }
  .cursor {
    stroke: var(--muted);
  }
  .eq {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  .under {
    fill: var(--down);
    fill-opacity: 0.35;
  }
  .sweep,
  .pickrow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .sweep {
    margin: 4px 0;
  }
  .pick {
    cursor: pointer;
  }
  .pick:hover,
  .pick:focus-visible {
    background: var(--grid);
  }
  th .link {
    color: var(--muted);
    text-decoration: none;
    font-weight: 500;
  }
  .account {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    flex: 1 1 100%;
  }
  .account input {
    width: 80px;
  }
  .months {
    width: auto;
  }
  .months td {
    padding: 3px 6px;
    text-align: right;
    border: 1px solid var(--bg);
  }
  .months thead th + th {
    padding: 3px 6px;
    text-align: right;
  }
  .months td:last-child {
    border-left-color: var(--faint);
  }
  .total td {
    border-top: 1px solid var(--faint);
  }
</style>
