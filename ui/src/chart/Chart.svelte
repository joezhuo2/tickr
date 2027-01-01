<script module lang="ts">
  let clipboard: import("../lib/types").Drawing | null = null;
</script>

<script lang="ts">
  import Icon from "../ui/Icon.svelte";
  import { digitsFor, alignTimes, axisTime, candleAt, candlesCsv, fullTime, netSentiment, num, price, quarterLabel, volume } from "../lib/format";
  import { candleCountdown, classifyBars, displayOffset, fromDisplay, futureTimes, isExtendedSession, isIntraday, sessionBreaks, zoneLabel, type Clock, type Session } from "../lib/session";
  import { isFutures } from "../lib/futures";
  import { isDerivativeMarket, hasVolume, priceDigits } from "../lib/instrument";
  import type { Analysis, Article, Candle, Chart, ChartMode, ChartScale, ChartTimeZone, EarningsReport, Keybinds, Line, Overlays, Pattern, RatingChange } from "../lib/types";
  import { fitScale, fromY, placeable, scaleLabel, scaleTicks, shiftRange, stretchRange, toY, visibleExtremes } from "../lib/chart/scale";
  import type { Drawing, DrawingIcon, DrawingPoint } from "../lib/types";
  import { DRAWING_COLORS, POINT_COUNT, arrowHead, channelLines, measuredMoveEnd, fibExtLevels, pitchforkLines, snapPrice, anchoredVwap, fibLevels, hitBox, positionLevels, positionPoints, positionR, pressAction, clickSelects, rayEnd, timeToIndex, indexToTime, hitTest, hitPolyline, pathBounds, segmentDistance, simplifyPath, rebaseHistory, undoReducer, rulerMeasurement, type History, type Pixel } from "../lib/drawing/drawing";
  import { MAX_TEMPLATES, SHAPE_LABELS, calloutGeometry, patternRatios, hitCallout, inBounds, markerPath, necklineEnds, pointLabel, saveTemplate, shapeSegments, type DrawingStyle } from "../lib/drawing/drawing";
  import { INTERVAL_CLASSES, WIDTHS, clampWidth, copyDrawing, intervalClass, nextDrawingId, toggleVisible, visibleOn } from "../lib/drawing/drawing";
  import { ICONS, PEN_MAX_POINTS, brushWidth, dropRepeats, fibFanRays, fibTimeZones, gannFanRays, hitBrush, hitEllipse, iconBounds, iconShape } from "../lib/drawing/drawing";
  import { drawingStyles, setDrawingStyles } from "../lib/drawing/drawingStyleStore.svelte";
  import { SHAPE_KINDS, barsPatternPoints, drawingShape, hitShape, type ShapeView } from "../lib/drawing/drawShapes";
  import { marqueeIds, moveGroup, rectBetween, removeIds, replaceDrawings, toggleId } from "../lib/drawing/drawSelect";
  import DrawingTree from "./DrawingTree.svelte";
  import { drawingFlag } from "../lib/drawing/drawGroupStore.svelte";
  import DateInput from "../ui/DateInput.svelte";
  import { rr } from "../lib/drawing/rrStore.svelte";
  import { legendText, orSignals, valueArea, volumeProfile } from "../lib/studies/indicators";
  import { boxPen, columnBoxes, columnPen, columns } from "../lib/chart/decimate";
  import { LEFT_SCALES, mergeUp, movePane, paneName, paneRects, resizePanes, unmerge, visibleGroups, withPanes, type PaneId, type PaneSizes, type Slot } from "../lib/chart/panes";
  import { panes, setPanes } from "../lib/chart/paneStore.svelte";
  import { untrack } from "svelte";
  import { COMPARE_COLORS, alignCloses, compareDue, rebase, refreshCompare } from "../lib/chart/compare";
  import { prefs } from "../lib/ui/prefsStore.svelte";
  import { addCompare, compare, fetchCandles, removeCompare } from "../lib/chart/compareStore.svelte";
  import { drawSeasonality, seasonRetryDue, seasonality, type SeasonFailure } from "../lib/studies/seasonality";
  import { axisRange, type GotoResult } from "../lib/chart/scrollback";
  import { clamp } from "../lib/chart/viewport";
  import { AUTOSCALE_STUDIES, CENTERED_STUDIES, HISTOGRAM_STUDIES, LEGEND_DIGITS, PANE_STUDIES, VOLUME_UNIT_STUDIES, instanceOutputs, lowerDelta, obv, pivotPeriod, pivots, studyTimeframe, type Series } from "../lib/studies/studies";
  import { removeInstance, studies, studySettings as ss } from "../lib/studies/studyStore.svelte";
  import { runIndicator, type PineFill, type PineIndicator } from "../lib/pine/pine";
  import { onPineData, pineContextNow } from "../lib/pine/pineData";
  import { drawPineTables } from "../lib/pine/pineTable";
  import { shown, tint as pineTint, type PineStyles } from "../lib/pine/pineStyle";
  import { openPineEditor, pineScripts, updatePineScript } from "../lib/pine/pineStore.svelte";
  import { chartPatternStyles, isHidden, openIndicators, patternMarkers, setHidden } from "../lib/studies/indicatorStore.svelte";
  import { chartStyle, lineDash } from "../lib/studies/chartPatternStyles";
  import { paneOf } from "../lib/pine/pineScripts";
  import { DEFAULT_LOOK, SETTING_LABELS, paramText, studyInstances, type StudyInstance } from "../lib/studies/studySettings";
  import { displayCandles, isOhlc, isReshaped, type Brick } from "../lib/chart/charttypes";
  import { compactSize, coveredFrom, footSeconds, footprint, footprintReason, type FootBar, type FootCache } from "../lib/chart/footprint";
  import { followFootprint, type FootFeed } from "../lib/chart/footprintFeed";
  import { initialBalance, nakedPocs, singlePrints, tpoProfiles, tpoTick, type TpoProfile } from "../lib/chart/tpo";
  import { typeSettings } from "../lib/chart/typeStore.svelte";
  import { duration, fadeIn } from "../lib/ui/motion";
  import { cubicOut } from "svelte/easing";
  import type { Tool } from "../lib/drawing/drawTools";
  import DrawingStrip from "./DrawingStrip.svelte";
  import { patternInfo } from "../lib/studies/patternInfo";
  import { placeLabels, type LabelIn } from "../lib/chart/labelPlace";
  import { MARKER_GAP, markerGeometry, markerHeight, markerStyle } from "../lib/studies/patternMarkers";
  import { SWING_KINDS, ZONE_KINDS, type ChartPattern } from "../lib/studies/chartPatterns";
  import ColorPicker from "../ui/ColorPicker.svelte";
  import { MAIN_PRESETS } from "../lib/ui/display";
  import { NOTE_MAX, noteBar, noteTitle, snapNoteTime } from "../lib/chart/notes";
  import { atLatest, center, firstAtOrAfter, follow, full, isFull, latest, lerpView, MAX_FUTURE, MIN_BARS, pan, reveal, visible, zoom, type View } from "../lib/chart/viewport";
  import { barAt, viewWindow, windowView, type TimeWindow } from "../lib/chart/chartsync";
  import { saveBlob } from "../lib/ui/download";
  import { fundamentalSeries, type Fundamental } from "../lib/market/fundamentals";
  import { priceActions, roundPrice, type PriceAction } from "../lib/chart/priceMenu";
  import { SR_HISTORY_SECS, autoTrendlines, divergences, swingLevels } from "../lib/studies/autoLevels";
  import { dailyChart, hourlyChart } from "../lib/chart/dailyBars";
  import { closedBars, htfGaps, liquidityDraw, liquidityLevels, shownLevels, type HtfHistory } from "../lib/studies/liquidity";
  import { autoVwaps, expectedMove, insiderMarks, loadChains, loadInsiders, type InsiderMark } from "../lib/chart/chartContext";
  import { loadPositioning } from "../lib/studies/positioning";
  import type { Gex } from "../lib/options/gex";
  import { macd as macdSeries, rsiSeries, source as priceSource } from "../lib/studies/studies";
  import { keyTip, type ChartHotkey } from "../lib/ui/keybinds";
  import type { Insider, Options } from "../lib/types";
  import { adjustCandles, canAdjust } from "../lib/chart/adjust";
  import { dividendHistory, wantDividends } from "../lib/chart/dividendStore.svelte";
  import { activeStudies, studyShown } from "../lib/studies/studyVisibility";
  import { intervalLabel, intervalSpec, type Quote } from "../lib/types";
  import { coinbaseQuote, saneBidAsk, tickDelta, tradeVenue } from "../lib/chart/ticks";
  import { fetchJson } from "../lib/webFetch";

  let {
    chart,
    redrawKey = 0,
    drawings,
    drawingBusy,
    saveDrawings,
    mode,
    scale = "linear",
    shadeSessions = true,
    timeZone = "exchange",
    analysis = null,
    overlays = null,
    earnings = [],
    ratings = [],
    news = [],
    staleNote = null,
    linkedTime = null,
    onhovertime,
    linkedWindow = null,
    onwindow,
    replay = false,
    fills = [],
    highlight = null,
    chartPatterns = [],
    lower = null,
    quote = null,
    orderLines = [],
    onmoveorder,
    fundamentals = [],
    earningsDates = [],
    onpriceaction,
    onolder,
    loadTo,
    loadingOlder = false,
    compareOpen = $bindable(false),
    gotoOpen = $bindable(false),
    barControls = false,
    keybinds = null,
  }: {
    keybinds?: Keybinds | null;
    compareOpen?: boolean;
    gotoOpen?: boolean;
    barControls?: boolean;
    onolder?: () => void;
    loadTo?: (t: number, alive: () => boolean) => Promise<GotoResult>;
    loadingOlder?: boolean;
    chart: Chart | null;
    redrawKey?: number;
    drawings: Record<string, Drawing[]>;
    drawingBusy: boolean;
    saveDrawings: (symbol: string, drawings: Drawing[]) => Promise<boolean>;
    mode: ChartMode;
    scale?: ChartScale;
    shadeSessions?: boolean;
    timeZone?: ChartTimeZone;
    analysis?: Analysis | null;
    overlays?: Overlays | null;
    earnings?: EarningsReport[];
    ratings?: RatingChange[];
    news?: Article[];
    staleNote?: string | null;
    linkedTime?: number | null;
    onhovertime?: (t: number | null) => void;
    linkedWindow?: TimeWindow | null;
    onwindow?: (w: TimeWindow) => void;
    replay?: boolean;
    fills?: { t: number; side: "buy" | "sell"; price: number }[];
    highlight?: { from: number; to: number } | null;
    chartPatterns?: ChartPattern[];
    lower?: Candle[] | null;
    quote?: Quote | null;
    orderLines?:{ id: string; price: number; side: "buy" | "sell"; label: string }[];
    onmoveorder?: (id: string, price: number) => void;
    fundamentals?: Fundamental[];
    earningsDates?: number[];
    onpriceaction?: (action: PriceAction, price: number) => void;
  } = $props();

  let orderDrag = $state<{ id: string; price: number } | null>(null);

  let wrap: HTMLDivElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let hoverCanvas: HTMLCanvasElement | undefined = $state();
  let width = $state(0);
  let height = $state(0);
  let hover = $state<number | null>(null);
  let copied = $state<"image" | "csv" | "file" | null>(null);
  let view = $state<View>(full(0));
  let dragX = $state<number | null>(null);
  let dragY = 0;
  let axisY: number | null = null;
  let manual = $state<{ lo: number; hi: number } | null>(null);

  const PAD = $derived.by(() => ({ l: (leftAxis ? 62 : 6) + (barControls ? 0 : 32), r: 62 + 6 * Math.max(0, digitsFor(candles.at(-1)?.c ?? 1) - 6), t: 38, b: 22 }));

  let nowSec = $state(Date.now() / 1000);
  const lastBar = $derived(chart?.candles[chart.candles.length - 1]?.t);
  const barSecs = $derived(chart && !replay && isIntraday(chart.interval) ? intervalSpec(chart.interval)?.seconds : undefined);
  const countdown = $derived(chart && !replay ? candleCountdown(chart.interval, lastBar, nowSec) : null);
  $effect(() => {
    if (lastBar == null || !barSecs) return;
    const closes = lastBar + barSecs;
    let timer: ReturnType<typeof setInterval> | undefined;
    const tick = () => {
      if (document.hidden) return;
      nowSec = Date.now() / 1000;
      if (nowSec > closes) clearInterval(timer);
    };
    timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  });

  const intervalCls = $derived(intervalClass(chart?.interval ?? ""));
  const adjusted = $derived(prefs.adjusted && !!chart && canAdjust(chart.source, chart.meta.symbol));
  $effect(() => { if (adjusted && chart) wantDividends(chart.meta.symbol); });
  const candles = $derived(displayCandles(adjusted && chart ? adjustCandles(chart.candles, [...chart.dividends, ...(dividendHistory[chart.meta.symbol] ?? [])]) : (chart?.candles ?? []), mode, typeSettings));
  const ohlc = $derived(isOhlc(mode));
  const isDay = $derived(chart?.range === "1d");
  const prevClose = $derived(isDay ? (chart?.meta.prev_close ?? null) : null);
  const clock = $derived<Clock>({ timezone: chart?.meta.timezone, gmtoffset: chart?.meta.gmtoffset ?? 0, futures: isFutures(chart?.meta.symbol) });
  const zone = $derived(prefs.axis_zone || timeZone);
  const sessions = $derived(chart ? isDerivativeMarket(chart.meta.symbol) ? candles.map((): Session => "regular") : classifyBars(candles.map((c) => c.t), clock, chart.meta.periods, chart.interval) : []);
  const hasExtended = $derived(sessions.some(isExtendedSession));

  // Analysis overlays: only when there is an analysis and a toggle set.
  const show = $derived(analysis && overlays ? overlays : null);
  const frame = $derived(chart ? { clock, periods: chart.meta.periods, extended: chart.extended } : undefined);
  const realDelta = $derived(chart && chart.candles.length === candles.length ? tickDelta(chart.candles) : null);
  const delta = $derived(realDelta ?? (lower?.length && chart ? lowerDelta(candles, lower, intervalSpec(chart.interval)?.seconds ?? 86400) : null));
  const chartSymbol = $derived(chart?.meta.symbol ?? "");
  let coinbaseBook = $state<{ bid: number; ask: number } | null>(null);
  $effect(() => {
    const sym = chartSymbol;
    if (replay || tradeVenue(sym) !== "coinbase" || !(prefs.bidask_labels || prefs.bidask_lines)) return;
    let alive = true;
    const poll = () => {
      if (document.hidden) return;
      fetchJson(`https://api.exchange.coinbase.com/products/${encodeURIComponent(sym)}/ticker`)
        .then((v) => alive && (coinbaseBook = coinbaseQuote(v)))
        .catch(() => alive && (coinbaseBook = null));
    };
    poll();
    const timer = setInterval(poll, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
      coinbaseBook = null;
    };
  });
  const bidAsk = $derived(prefs.bidask_labels || prefs.bidask_lines ? saneBidAsk(coinbaseBook ?? (quote && quote.session !== "closed" && quote.symbol === chartSymbol ? quote : null), chart?.candles[chart.candles.length - 1]?.c) : null);
  const computed = $derived.by(() => instanceOutputs(studyInstances(active, ss).filter((x) => studyShown(x.key, ss, intervalCls)), candles, chart?.interval, frame, compareAligned.map((x) => x.aligned), delta).map((x) => ({ ...x, htf: !x.parent && !!studyTimeframe(x.inst.tf, chart?.interval) })));
  const byKey = $derived(new Map(computed.filter((x) => !x.parent && PANE_STUDIES.includes(x.inst.study)).map((x) => [x.inst.key, x])));
  const overlayStudies = $derived(computed.filter((x) => !PANE_STUDIES.includes(x.parent?.study ?? x.inst.study)));
  let pineData = $state(0);
  $effect(() => onPineData(() => pineData++));
  const pineOuts = $derived.by(() => {
    if (!candles.length) return [];
    void pineData;
    const ctx = { symbol: chart?.meta.symbol, interval: chart?.interval, timezone: chart?.meta.timezone };
    return pineScripts.list.filter((s) => s.on && studyShown(`pine:${s.id}`, ss, intervalCls)).flatMap((s) => {
      try { return [{ id: s.id, pane: paneOf(s.id) as PaneId, name: s.name, styles: s.styles, out: runIndicator(candles, s.source, s.inputs, pineContextNow(s.source, s.inputs, ctx, candles, chart?.extended)) }]; } catch { return []; }
    });
  });
  const pineIn = (id: PaneId) => pineOuts.find((p) => p.pane === id && !p.out.overlay);
  const layout = $derived(withPanes(panes, [...byKey.keys(), ...pineOuts.map((p) => p.pane)] as PaneId[]));
  const studyLegend = (inst: StudyInstance) => `${[SETTING_LABELS[inst.study], paramText(inst)].filter(Boolean).join(" ")}${inst.tf !== "chart" && studyTimeframe(inst.tf, chart?.interval) ? ` ${inst.tf}` : ""}`;
  const TINTS = ["--ma-1", "--ma-2", "--accent", "--rsi"];
  function studyPen(ctx: CanvasRenderingContext2D, v: (name: string) => string, inst: StudyInstance, fallback: string): string {
    const look = ss.styles[inst.key] ?? DEFAULT_LOOK;
    if (look.width > 1) ctx.lineWidth = look.width;
    ctx.setLineDash(lineDash(look.line, look.width));
    return look.color || v(fallback);
  }
  const tint = (inst: StudyInstance, base: number) => TINTS[(base + Math.max(0, Number(inst.key.split("-")[1] ?? 1) - 1)) % TINTS.length];
  const active = $derived(activeStudies(studies, ss, intervalCls));
  const onBalance = $derived(active.obv ? obv(candles) : null);
  const pivotLevels = $derived(active.pivots && chart ? pivots(candles, pivotPeriod(chart.interval, clock), ss.pivotType) : null);
  const sessionKeys = $derived.by(() => {
    if (!active.svp || !chart) return null;
    const period = pivotPeriod(chart.interval, clock);
    return candles.map((c) => period(c.t));
  });
  type Legend = { text: (at: number) => string; col: (at: number) => string; key?: string };
  type PaneLegend = Legend & { row: number; top: number | null };
  let legends: Legend[][] = [];
  let paneLegends: PaneLegend[] = [];
  let patternLabels: (Omit<LabelIn, "rank"> & { text: string; col: string; first: number; last: number })[] = [];
  let labelSpots: { key: string; spots: ReturnType<typeof placeLabels> } | null = null;
  let cssVar: (name: string) => string = () => "";
  let legendHits: { key: string; x: number; y: number; w: number }[] = [];
  let legendHover = $state<{ key: string; x: number; y: number; w: number } | null>(null);
  const legendKey = (id: PaneId) => byKey.get(id)?.inst.key ?? (pineIn(id) ? `pine:${pineIn(id)!.id}` : id);
  const legendName = (id: PaneId) => (byKey.has(id) ? studyLegend(byKey.get(id)!.inst) : (pineIn(id)?.name ?? paneName(id)));

  function legendEdit(key: string) {
    legendHover = null;
    if (key.startsWith("pine:")) openPineEditor(Number(key.slice(5)));
    else openIndicators(`study:${key.split("-")[0]}`, key);
  }

  function legendRemove(key: string) {
    legendHover = null;
    setHidden(key, false);
    if (key.startsWith("pine:")) updatePineScript(Number(key.slice(5)), { on: false });
    else removeInstance(key);
  }
  let compareInput = $state("");
  let compareData = $state.raw<Record<string, Candle[]>>({});
  let compareFor = "";
  let compareAt = 0;
  const comparePending = new Set<string>();
  $effect(() => {
    const c = chart;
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
  const compareAligned = $derived.by(() => {
    const times = candles.map((c) => c.t);
    return compare.symbols.map((symbol, k) => ({ symbol, color: COMPARE_COLORS[k % COMPARE_COLORS.length], aligned: compareData[symbol] ? alignCloses(times, compareData[symbol]) : null }));
  });
  let seasonData = $state.raw<{ symbol: string; candles: Candle[] } | null>(null);
  let seasonPending = "";
  let seasonFailed = $state.raw<SeasonFailure | null>(null);
  $effect(() => {
    const sym = chart?.meta.symbol;
    if (!active.seasonality || !sym) return;
    untrack(() => {
      if (seasonData?.symbol === sym || seasonPending === sym || !seasonRetryDue(seasonFailed, sym, Date.now())) return;
      seasonPending = sym;
      fetchCandles(sym, "max", "1mo", false).then(
        (cs) => { if (seasonPending === sym) { seasonPending = ""; seasonFailed = null; seasonData = { symbol: sym, candles: cs }; } },
        () => { if (seasonPending === sym) { seasonPending = ""; seasonFailed = { symbol: sym, at: Date.now() }; } },
      );
    });
  });
  const fund = $derived(active.revenue || active.eps || active.pe ? fundamentalSeries(candles, fundamentals) : null);
  const fundIn = (id: PaneId) => (fund && (id === "revenue" || id === "eps" || id === "pe") && studies[id] && fund[id].some((x) => x != null) ? fund[id] : null);
  const seasonStats = $derived(active.seasonality && seasonData && chart && seasonData.symbol === chart.meta.symbol ? seasonality(seasonData.candles, clock) : null);
  const seasonDown = $derived(!!active.seasonality && !!chart && seasonFailed?.symbol === chart.meta.symbol);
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
    const sym = chart?.meta.symbol;
    if (!sym || replay) return;
    const want = { chains: active.em_cone && chainData?.symbol !== sym, insiders: active.insiders && insiderData?.symbol !== sym, gex: active.gex_levels && gexData?.symbol !== sym };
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
    const sym = chart?.meta.symbol;
    if (!active.auto_sr || !sym || !isIntraday(chart!.interval)) return;
    untrack(() => {
      if (srHistory?.symbol === sym || !autoDue("sr", sym)) return;
      autoPending.sr = sym;
      hourlyChart(sym).then((c) => { if (autoPending.sr === sym) srHistory = { symbol: sym, candles: c.candles }; }, () => autoFail("sr", sym));
    });
  });
  const srLevels = $derived.by(() => {
    const last = candles[candles.length - 1];
    if (!active.auto_sr || !last || !chart) return [];
    const merge = ss.srMergeUnit === "%" ? (last.c * ss.srMerge) / 100 : ss.srMerge;
    const first = candles[0].t;
    const history = isIntraday(chart.interval) && srHistory?.symbol === chart.meta.symbol ? srHistory.candles.filter((c) => c.t >= first - SR_HISTORY_SECS) : [];
    return swingLevels(candles, ss.srMax, undefined, merge, history, ss.srDays, ss.srSort, ss.srMin);
  });
  const HTF_TTL_MS = 3_600_000;
  let htfHistory = $state.raw<(HtfHistory & { symbol: string }) | null>(null);
  $effect(() => {
    const sym = chart?.meta.symbol;
    if (!(active.liquidity || active.liq_draw || active.htf_fvg) || !sym || !isIntraday(chart!.interval)) return;
    void candles;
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
    if (!(active.liquidity || active.liq_draw || active.htf_fvg) || !chart || !frame || !isIntraday(chart.interval) || htfHistory?.symbol !== chart.meta.symbol) return null;
    const bars = chart.candles;
    const last = bars[bars.length - 1];
    if (!last) return null;
    const kinds = isDerivativeMarket(chart.meta.symbol) ? bars.map((): Session => "regular") : classifyBars(bars.map((c) => c.t), clock, chart.meta.periods, chart.interval);
    const seconds = intervalSpec(chart.interval)?.seconds ?? 0;
    const htf = closedBars(bars, kinds, seconds, htfHistory, frame);
    const levels = active.liquidity || active.liq_draw ? liquidityLevels(bars, kinds, htf, clock) : [];
    return {
      levels: active.liquidity ? shownLevels(levels, last.c) : [],
      gaps: active.htf_fvg ? htfGaps(bars, htf, seconds, clock, { hour: ss.fvgHour, day: ss.fvgDay }) : [],
      draw: active.liq_draw ? liquidityDraw(bars, levels, htfGaps(bars, htf, seconds, clock, { hour: true, day: true }), htf, clock) : null,
    };
  });
  const auto = $derived.by(() => {
    const sym = chart?.meta.symbol;
    const last = candles[candles.length - 1];
    const rsiStudy = byKey.get("rsi_study" as PaneId);
    const macdStudy = byKey.get("macd_study" as PaneId);
    const rsiValues = rsiStudy?.r.value ?? (active.divergence ? rsiSeries(candles, ss.rsi_study.length, priceSource(candles, ss.rsi_study.source)) : []);
    const macdValues = macdStudy?.r.line ?? (active.divergence ? macdSeries(candles, ss.macd_study.fast, ss.macd_study.slow, ss.macd_study.signal, priceSource(candles, ss.macd_study.source)).line : []);
    const insiders = active.insiders && !replay && insiderData?.symbol === sym ? insiderMarks(insiderData!.list, candles.map((c) => c.t)) : [];
    const insidersAt = new Map<number, InsiderMark[]>();
    for (const m of insiders) insidersAt.set(m.i, [...(insidersAt.get(m.i) ?? []), m]);
    return {
      levels: srLevels,
      trends: active.auto_trend ? autoTrendlines(candles) : [],
      divs: active.divergence ? [...divergences(candles, rsiValues).map((d) => ({ ...d, rsi: true })), ...divergences(candles, macdValues).map((d) => ({ ...d, rsi: false }))] : [],
      cone: active.em_cone && !replay && last && chainData?.symbol === sym ? expectedMove(chainData!.chains, last.t, last.c) : [],
      gex: active.gex_levels && !replay && gexData?.symbol === sym ? gexData!.g : null,
      insiders,
      insidersAt,
      vwaps: active.auto_avwap ? autoVwaps(candles, earningsDates) : [],
    };
  });
  function dateValue(t: number | undefined) {
    if (t == null || !chart) return "";
    return new Date((t + displayOffset(t, zone, clock, chart.interval)) * 1000).toISOString().slice(0, isIntraday(chart.interval) ? 16 : 10);
  }

  let gotoSeq = 0;
  let gotoBusy = $state(false);
  let gotoNote = $state("");

  $effect(() => {
    if (!gotoOpen) {
      gotoSeq++;
      gotoBusy = false;
      gotoNote = "";
    }
  });

  async function goToDate(value: string) {
    const shown = Date.parse(`${value}${value.length === 10 ? "T00:00" : ""}Z`) / 1000;
    if (!Number.isFinite(shown) || !candles.length || !chart) return;
    const t = fromDisplay(shown, zone, clock, chart.interval);
    const mine = ++gotoSeq;
    const id = () => `${chart?.meta.symbol}|${chart?.range}|${chart?.interval}`;
    const start = id();
    let short = false;
    gotoNote = "";
    if (loadTo && t < times[0]) {
      gotoBusy = true;
      const result = await loadTo(t, () => mine === gotoSeq && gotoOpen && id() === start);
      if (mine !== gotoSeq) return;
      gotoBusy = false;
      if (result === "cancelled") return;
      short = result === "exhausted" && t < times[0];
      if (short) gotoNote = `History starts ${dateValue(times[0]).replace("T", " ")}`;
    }
    const i = firstAtOrAfter(times, t);
    view = center(view, candles.length, i);
    hover = i;
    if (!short) gotoOpen = false;
    emitWindow();
    wrap?.focus();
  }

  type Profile = NonNullable<ReturnType<typeof volumeProfile>>;
  type Area = NonNullable<ReturnType<typeof valueArea>>;

  function profileAlpha(k: number, vol: number, peak: number, va: Area | null) {
    if (!va) return vol === peak ? 0.45 : 0.2;
    return k < va.lo || k > va.hi ? 0.12 : k === va.poc ? 0.55 : 0.35;
  }

  function profileLevels(ctx: CanvasRenderingContext2D, g: Geo, profile: Profile, va: Area, xa: number, xb: number, v: (name: string) => string) {
    const at = (k: number) => g.y(profile.lo + k * profile.step);
    ctx.save();
    ctx.strokeStyle = v("--muted");
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xa, at(va.poc + 0.5));
    ctx.lineTo(xb, at(va.poc + 0.5));
    ctx.stroke();
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    for (const k of [va.lo, va.hi + 1]) {
      ctx.moveTo(xa, at(k));
      ctx.lineTo(xb, at(k));
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawProfile(ctx: CanvasRenderingContext2D, g: Geo, i0: number, i1: number, v: (name: string) => string, bins = 24) {
    const profile = volumeProfile(candles, i0, i1, bins);
    if (!profile) return;
    const peak = Math.max(...profile.volumes);
    const va = ss.showPoc ? valueArea(profile.volumes, ss.vpArea) : null;
    const x0 = g.x(i0) - g.step / 2;
    const x1 = g.x(i1) + g.step / 2;
    const maxW = (x1 - x0) * 0.6;
    ctx.save();
    ctx.fillStyle = v("--muted");
    profile.volumes.forEach((vol, k) => {
      const top = g.y(profile.lo + (k + 1) * profile.step);
      const bottom = g.y(profile.lo + k * profile.step);
      ctx.globalAlpha = profileAlpha(k, vol, peak, va);
      ctx.fillRect(x0, top, peak > 0 ? (vol / peak) * maxW : 0, Math.max(1, bottom - top - 1));
    });
    ctx.restore();
    if (va) profileLevels(ctx, g, profile, va, x0, x1, v);
  }
  const paneOn = (id: PaneId) => (/^pine(-\d+)?$/.test(id) ? !!pineIn(id) : id === "obv" ? !!onBalance : id === "seasonality" ? !!seasonStats || seasonDown : id === "revenue" || id === "eps" || id === "pe" ? !!fundIn(id) : byKey.has(id));
  const shownPanes = $derived(visibleGroups(layout.groups, paneOn));
  const leftAxis = $derived(panes.left !== "off" || shownPanes.some((g) => g.length > 1));
  let maxPane = $state<Slot | null>(null);
  /** Series index for each candle on screen (-1 for candles newer than the analysis). */
  const align = $derived(
    analysis ? alignTimes(
        candles.map((c) => c.t),
        analysis.series.t,
      ) : [],
  );
  /** Chart index for a candle time. */
  const indexOf = $derived(new Map(candles.map((c, i) => [c.t, i])));
  /** Scored patterns by chart index, for markers and the tooltip. */
  const patternsAt = $derived.by(() => {
    const m = new Map<number, Pattern[]>();
    if (!analysis) return m;
    for (const p of analysis.patterns) {
      if (!p.context_ok) continue;
      const i = indexOf.get(p.t);
      if (i == null) continue;
      m.set(i, [...(m.get(i) ?? []), p]);
    }
    return m;
  });
  const placedPatterns = $derived(show?.chart_patterns ? chartPatterns.flatMap((p) => {
    const xs = p.points.map((q) => indexOf.get(q.t));
    if (xs.some((i) => i == null)) return [];
    const [z0, z1] = p.lines;
    const zone = z0 && z1 ? [z0[0], z0[1], z1[1], z1[0]] : [];
    const zi = zone.map((q) => indexOf.get(q.t));
    return [{
      p,
      xs: xs as number[],
      zone: ZONE_KINDS.has(p.kind) && zi.every((i) => i != null) ? zone.map((q, k) => ({ i: zi[k]!, price: q.price })) : [],
      lines: p.lines.flatMap(([a, b]) => {
        const [i, j] = [indexOf.get(a.t), indexOf.get(b.t)];
        return i == null || j == null ? [] : [{ i, j, a: a.price, b: b.price }];
      }),
    }];
  }) : []);
  const earningsAt = $derived.by(() => {
    const times = candles.map((c) => c.t);
    const m = new Map<number, EarningsReport>();
    for (const e of earnings) {
      const i = candleAt(times, e.reported);
      if (i >= 0) m.set(i, e);
    }
    return m;
  });
  const ratingsAt = $derived.by(() => {
    const times = candles.map((c) => c.t);
    const m = new Map<number, RatingChange[]>();
    for (const r of ratings) {
      const i = candleAt(times, r.date);
      if (i >= 0) m.set(i, [...(m.get(i) ?? []), r]);
    }
    return m;
  });
  const newsAt = $derived.by(() => {
    const times = candles.map((c) => c.t);
    const m = new Map<number, Article[]>();
    for (const a of news) {
      const i = candleAt(times, a.published);
      if (i >= 0) m.set(i, [...(m.get(i) ?? []), a]);
    }
    return m;
  });
  const fillMarks = $derived.by(() => {
    const times = candles.map((c) => c.t);
    return fills.flatMap((f) => {
      const i = candleAt(times, f.t);
      return i >= 0 ? [{ i, buy: f.side === "buy", price: f.price }] : [];
    });
  });
  const dividendsAt = $derived.by(() => {
    const times = candles.map((c) => c.t);
    const m = new Map<number, number>();
    for (const d of chart?.dividends ?? []) {
      const i = candleAt(times, d.t);
      if (i >= 0) m.set(i, d.amount);
    }
    return m;
  });
  const splitsAt = $derived.by(() => {
    const times = candles.map((c) => c.t);
    const m = new Map<number, string>();
    for (const s of chart?.splits ?? []) {
      const i = candleAt(times, s.t);
      if (i >= 0) m.set(i, s.ratio);
    }
    return m;
  });
  const targetLevels = $derived.by(() => {
    if (!analysis || !show?.targets) return [];
    const t = analysis.targets;
    const out = [
      { label: "Upside", price: t.upside.price, color: "--up", dash: [6, 3] },
      { label: "Downside", price: t.downside.price, color: "--down", dash: [6, 3] },
    ];
    if (t.invalidation) out.push({ label: "Invalidation", price: t.invalidation.price, color: "--muted", dash: [2, 3] });
    return out;
  });

  function valueAt(line: Line, i: number): number | null {
    const k = align[i];
    return k == null || k < 0 ? null : (line.values[k] ?? null);
  }

  const orMarks = $derived.by(() => {
    const [hi, lo] = show?.opening_range && analysis ? analysis.series.opening_range : [];
    if (!hi || !lo) return [];
    return orSignals(candles, candles.map((_, i) => valueAt(hi, i)), candles.map((_, i) => valueAt(lo, i)));
  });

  // Geometry shared by drawing and hit-testing.
  const geo = $derived.by(() => {
    const n = candles.length;
    const plotW = Math.max(1, width - PAD.l - PAD.r);
    const plotH = Math.max(1, height - PAD.t - PAD.b);
    const lay = paneRects(plotH, shownPanes, maxPane, panes.heights);
    const { priceH, volH } = lay;
    const volTop = PAD.t + lay.volTop;
    const [i0, i1] = visible(view, n);
    const prices: number[] = [];
    const fitValues: number[] = [];
    let vmax = 0;
    for (let i = i0; i <= i1; i++) {
      const c = candles[i];
      if (ohlc) prices.push(c.l, c.h, c.o, c.c);
      else prices.push(c.c);
      vmax = Math.max(vmax, c.v);
    }
    if (prevClose != null) {
      fitValues.push(prevClose);
    }
    // Keep overlays in view.
    if (analysis && show) {
      const fit = [
        ...(show.bollinger ? analysis.series.bollinger : []),
        ...(show.vwap ? [analysis.series.vwap] : []),
        ...(show.opening_range ? analysis.series.opening_range.slice(0, 2) : []),
      ];
      for (const line of fit.filter((l) => l.visible)) {
        for (let i = i0; i <= i1; i++) {
          const v = valueAt(line, i);
          if (v != null) {
            fitValues.push(v);
          }
        }
      }
    }
    for (const t of targetLevels) fitValues.push(t.price);
    if (!hideDrawings) {
      const minBars = 90 / (plotW / Math.max(view.count, 1));
      for (const d of list) {
        if (d.kind !== "position" || drawingFlag(drawingSymbol, d, "hidden") || !visibleOn(d, intervalCls)) continue;
        const [ia, ib] = d.points.map((p) => timeToIndex(times, p.t));
        if (Math.max(ia, ib, Math.min(ia, ib) + minBars) < i0 || Math.min(ia, ib) > i1) continue;
        const [entry, stop, target] = positionPoints(d.points, rr.reward).map((p) => p.price);
        fitValues.push(entry, stop, target);
      }
    }
    for (const l of orderLines) fitValues.push(l.price);
    const base = candles[i0]?.c ?? 0;
    const cmp = scale === "percent" || scale === "indexed" ? compareAligned.map((x) => ({ ...x, ...(x.aligned ? rebase(x.aligned, i0, i1, base) : { values: [], first: null }) })) : [];
    for (const x of cmp) for (let i = i0; i <= i1; i++) if (x.values[i] != null) fitValues.push(x.values[i]!);
    const fit = fitScale(prices, fitValues, scale, base);
    const activeScale = fit.scale;
    const { lo, hi } = manual ?? fit;
    const step = plotW / Math.max(view.count, 1);
    const start = view.start;
    const invert = prefs.invert_scale;
    const { l: left, t: topPad } = PAD;
    return {
      n,
      i0,
      i1,
      j1: Math.max(i1, Math.ceil(start + view.count) - 1),
      from: Math.max(0, i0 - 1),
      to: Math.min(n - 1, i1 + 1),
      step,
      lo,
      hi,
      vmax,
      scale: activeScale,
      cmp: activeScale === "percent" || activeScale === "indexed" ? cmp : [],
      base,
      label: (v: number) => scaleLabel(v, activeScale, base, priceDigits(chart?.meta.symbol, v)),
      plotW,
      priceH,
      mainH: lay.volTop + volH,
      volTop,
      volH,
      hidePrice: lay.hidePrice,
      overlays: lay.overlays,
      slots: lay.slots.map((r) => ({ ...r, top: PAD.t + r.top })),
      sizes: lay.sizes,
      x: (i: number) => left + step * (i - start + 0.5),
      y: (v: number) => topPad + toY(v, lo, hi, activeScale, invert) * priceH,
      price: (y: number) => fromY((y - PAD.t) / priceH, lo, hi, activeScale, invert),
      vy: (v: number) => volTop + volH - (vmax > 0 ? (v / vmax) * volH : 0),
    };
  });

  const trendUp = $derived.by(() => {
    if (candles.length === 0) return true;
    const base = prevClose ?? candles[0].o;
    return candles[candles.length - 1].c >= base;
  });

  function pixelSize(dpr: number) {
    return [Math.round(width * dpr), Math.round(height * dpr)];
  }

  function blank(el: HTMLCanvasElement, dpr: number) {
    const [w, h] = pixelSize(dpr);
    const ctx = el.getContext("2d")!;
    if (el.width !== w || el.height !== h || !ctx.reset) [el.width, el.height] = [w, h];
    else ctx.reset();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function draw() {
    if (!canvas || width === 0 || height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const ctx = blank(canvas, dpr);
    const css = getComputedStyle(canvas);
    const vars = new Map<string, string>();
    const v = (name: string) => {
      let value = vars.get(name);
      if (value === undefined) vars.set(name, (value = css.getPropertyValue(name).trim()));
      return value;
    };
    cssVar = v;
    const up = v("--up");
    const down = v("--down");
    const g = geo;
    const bottom = height - PAD.b;
    ctx.font = `11px ${v("--font")}`;

    if (prefs.watermark && chart && !g.hidePrice) {
      ctx.save();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = v("--text");
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const size = Math.max(18, Math.min(96, g.plotW / 8, g.priceH / 3));
      const cx = PAD.l + g.plotW / 2;
      const cy = PAD.t + g.priceH / 2;
      ctx.font = `600 ${size}px ${v("--font")}`;
      ctx.fillText(chart.meta.symbol, cx, cy - size * 0.2);
      ctx.font = `${Math.round(size * 0.4)}px ${v("--font")}`;
      ctx.fillText(intervalLabel(chart.interval), cx, cy + size * 0.55);
      ctx.restore();
    }

    if (highlight) {
      const i = indexOf.get(highlight.from);
      const j = indexOf.get(highlight.to);
      if (i != null && j != null) {
        clipPlot(ctx);
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = v("--accent");
        ctx.fillRect(g.x(i) - g.step / 2, PAD.t, g.step * (j - i + 1), bottom - PAD.t);
        ctx.globalAlpha = 1;
        ctx.restore();
      }
    }

    // Extended-hours shading.
    if (shadeSessions && hasExtended) {
      clipPlot(ctx);
      ctx.fillStyle = v("--ext-shade");
      for (let i = g.from; i <= g.to; i++) {
        if (!isExtendedSession(sessions[i])) continue;
        let j = i;
        while (j < g.to && isExtendedSession(sessions[j + 1])) j++;
        ctx.fillRect(g.x(i) - g.step / 2, PAD.t, g.step * (j - i + 1) + 0.5, bottom - PAD.t);
        i = j;
      }
      ctx.restore();
    }

    if (prefs.session_breaks && chart && isIntraday(chart.interval)) {
      clipPlot(ctx);
      ctx.strokeStyle = v("--muted");
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (const i of sessionBreaks(times, clock, g.from, g.to)) {
        const x = Math.round(g.x(i) - g.step / 2) + 0.5;
        ctx.moveTo(x, PAD.t);
        ctx.lineTo(x, bottom);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // Grid and price axis.
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    for (const t of scaleTicks(g.lo, g.hi, g.scale, g.base, 4)) {
      const y = Math.round(g.y(t)) + 0.5;
      if (y < PAD.t || y > g.volTop) continue;
      if (prefs.grid) {
        ctx.strokeStyle = v("--grid");
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PAD.l, y);
        ctx.lineTo(width - PAD.r, y);
        ctx.stroke();
      }
      ctx.fillStyle = v("--muted");
      ctx.fillText(g.label(t), width - PAD.r + 8, y);
      if (panes.left !== "off") {
        ctx.textAlign = "right";
        ctx.fillText(leftLabel(t, g), PAD.l - 6, y);
        ctx.textAlign = "left";
      }
    }

    // Time axis: about one label per 110 px.
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = v("--muted");
    if (g.n > 0 && chart) {
      const labels = axisRange(chart.range, chart.interval, candles[g.i1].t - candles[g.i0].t);
      const every = Math.max(1, Math.ceil(view.count / Math.max(1, Math.floor(g.plotW / 110))));
      const off = Math.floor(every / 2);
      for (let i = off + Math.ceil((g.i0 - off) / every) * every; i <= g.j1; i += every) {
        const x = g.x(i);
        if (x < PAD.l || x > width - PAD.r || axisTimes[i] == null) continue;
        if (prefs.grid) {
          ctx.strokeStyle = v("--grid");
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(Math.round(x) + 0.5, PAD.t);
          ctx.lineTo(Math.round(x) + 0.5, bottom);
          ctx.stroke();
        }
        ctx.fillText(axisTime(axisTimes[i], displayOffset(axisTimes[i], zone, clock, chart.interval), labels, chart.interval), x, height - 6);
      }
    }

    // Volume.
    clipPlot(ctx);
    const bw = Math.max(1, g.step * 0.65);
    const cols = g.step * dpr < 1 ? columns(candles, g.from, g.to, g.x, dpr) : null;
    if (cols) {
      ctx.globalAlpha = 0.28;
      for (const rising of [true, false]) {
        ctx.fillStyle = rising ? up : down;
        for (const c of cols) {
          if (c.c >= c.o !== rising) continue;
          const y = g.vy(c.v);
          ctx.fillRect(c.x - 0.5 / dpr, y, 1 / dpr, g.volTop + g.volH - y);
        }
      }
    } else {
      for (let i = g.from; i <= g.to; i++) {
        const c = candles[i];
        ctx.fillStyle = c.c >= c.o ? up : down;
        ctx.globalAlpha = 0.28;
        const y = g.vy(c.v);
        ctx.fillRect(g.x(i) - bw / 2, y, bw, g.volTop + g.volH - y);
      }
    }
    ctx.globalAlpha = 1;

    if (g.scale === "log") {
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD.l - 4, PAD.t, g.plotW + 8, g.mainH);
      ctx.clip();
    }

    if (g.scale === "percent" || g.scale === "indexed") {
      const y = Math.round(g.y(g.base)) + 0.5;
      ctx.strokeStyle = v("--muted");
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(PAD.l, y);
      ctx.lineTo(width - PAD.r, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Previous close.
    if (prevClose != null) {
      const y = Math.round(g.y(prevClose)) + 0.5;
      ctx.strokeStyle = v("--muted");
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(PAD.l, y);
      ctx.lineTo(width - PAD.r, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (ohlc && cols && mode !== "tpo" && mode !== "hlcarea") {
      ctx.lineWidth = 1 / dpr;
      for (const rising of [true, false]) {
        ctx.beginPath();
        for (const c of cols) {
          if (c.c >= c.o !== rising) continue;
          const top = g.y(c.h);
          ctx.moveTo(c.x, top);
          ctx.lineTo(c.x, Math.max(g.y(c.l), top + 1 / dpr));
        }
        ctx.strokeStyle = rising ? up : down;
        ctx.stroke();
      }
      ctx.lineWidth = 1;
    } else if (mode === "kagi") {
      const stroke = (xa: number, ya: number, xb: number, yb: number, thick: boolean) => {
        ctx.strokeStyle = thick ? up : down;
        ctx.lineWidth = thick ? 3 : 1.2;
        ctx.beginPath();
        ctx.moveTo(xa, ya);
        ctx.lineTo(xb, yb);
        ctx.stroke();
      };
      for (let i = g.from; i <= g.to; i++) {
        const b = candles[i] as Brick;
        const x = g.x(i);
        const y0 = g.y(b.o);
        if (i > 0) stroke(g.x(i - 1), y0, x, y0, !!b.thick);
        if (b.flip === undefined) stroke(x, y0, x, g.y(b.c), !!b.thick);
        else {
          stroke(x, y0, x, g.y(b.flip), !!b.thick);
          stroke(x, g.y(b.flip), x, g.y(b.c), !b.thick);
        }
      }
      ctx.lineWidth = 1;
    } else if (mode === "pointfigure") {
      ctx.lineWidth = 1.2;
      for (let i = g.from; i <= g.to; i++) {
        const b = candles[i] as Brick;
        if (!b.box) continue;
        const x = g.x(i);
        const rising = b.c >= b.o;
        const boxH = Math.abs(g.y(b.l + b.box) - g.y(b.l));
        ctx.strokeStyle = rising ? up : down;
        ctx.beginPath();
        if (boxH < 4) {
          ctx.moveTo(x, g.y(b.h));
          ctx.lineTo(x, g.y(b.l));
        } else {
          const rx = Math.max(1, Math.min(bw / 2, boxH / 2) - 1);
          const ry = boxH / 2 - 1;
          for (let j = 0, n = Math.round((b.h - b.l) / b.box); j < n; j++) {
            const cy = (g.y(b.l + j * b.box) + g.y(b.l + (j + 1) * b.box)) / 2;
            if (cy < PAD.t - boxH || cy > PAD.t + g.mainH + boxH) continue;
            if (rising) {
              ctx.moveTo(x - rx, cy - ry);
              ctx.lineTo(x + rx, cy + ry);
              ctx.moveTo(x + rx, cy - ry);
              ctx.lineTo(x - rx, cy + ry);
            } else {
              ctx.moveTo(x + rx, cy);
              ctx.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2);
            }
          }
        }
        ctx.stroke();
      }
      ctx.lineWidth = 1;
    } else if (mode === "hlcarea") {
      const trace = (pick: (c: Candle) => number) => {
        for (let i = g.from; i <= g.to; i++) ctx.lineTo(g.x(i), g.y(pick(candles[i])));
      };
      const back = (pick: (c: Candle) => number) => {
        for (let i = g.to; i >= g.from; i--) ctx.lineTo(g.x(i), g.y(pick(candles[i])));
      };
      const band = (top: (c: Candle) => number, bottom: (c: Candle) => number, col: string) => {
        ctx.beginPath();
        trace(top);
        back(bottom);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.18;
        ctx.fill();
        ctx.globalAlpha = 1;
      };
      const edge = (pick: (c: Candle) => number, col: string) => {
        ctx.beginPath();
        trace(pick);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.lineJoin = "round";
        ctx.stroke();
      };
      band((c) => c.h, (c) => c.c, up);
      band((c) => c.c, (c) => c.l, down);
      edge((c) => c.h, up);
      edge((c) => c.l, down);
      edge((c) => c.c, v("--accent"));
      ctx.lineWidth = 1;
    } else if (mode === "tpo") {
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
    } else if (ohlc) {
      let volMax = 0;
      const feet = mode === "footprint" ? drawFootprint(ctx, g, v, up, down) : Infinity;
      if (mode === "volcandles") for (let i = g.from; i <= g.to; i++) volMax = Math.max(volMax, candles[i].v);
      for (let i = g.from; i <= g.to; i++) {
        const c = candles[i];
        const x = Math.round(g.x(i)) + 0.5;
        const col = c.c >= c.o ? up : down;
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = mode === "highlow" ? Math.max(1, Math.min(3, bw / 2)) : 1;
        ctx.beginPath();
        ctx.moveTo(x, g.y(c.h));
        ctx.lineTo(x, g.y(c.l));
        ctx.stroke();
        if (mode === "highlow") continue;
        const w = i >= feet ? 3 : mode === "volcandles" && c.v > 0 ? Math.max(1, (g.step * 0.95 * c.v) / volMax) : bw;
        const top = g.y(Math.max(c.o, c.c));
        const h = Math.max(1, g.y(Math.min(c.o, c.c)) - top);
        if (mode === "bars") {
          ctx.beginPath();
          ctx.moveTo(x - bw / 2, Math.round(g.y(c.o)) + 0.5);
          ctx.lineTo(x, Math.round(g.y(c.o)) + 0.5);
          ctx.moveTo(x, Math.round(g.y(c.c)) + 0.5);
          ctx.lineTo(x + bw / 2, Math.round(g.y(c.c)) + 0.5);
          ctx.stroke();
        } else if (mode === "hollow" && c.c >= c.o && bw >= 3) {
          ctx.clearRect(x - bw / 2, top, bw, h);
          ctx.strokeRect(Math.round(x - bw / 2) + 0.5, Math.round(top) + 0.5, Math.max(1, Math.round(bw) - 1), Math.max(1, Math.round(h) - 1));
        } else ctx.fillRect(x - w / 2, top, w, h);
      }
    } else if (mode === "columns") {
      const priceBottom = PAD.t + g.priceH;
      for (let i = g.from; i <= g.to; i++) {
        const c = candles[i];
        ctx.fillStyle = c.c >= (candles[i - 1]?.c ?? c.o) ? up : down;
        const y = g.y(c.c);
        ctx.fillRect(g.x(i) - bw / 2, y, bw, Math.max(1, priceBottom - y));
      }
    } else if (g.n > 0) {
      const priceBottom = PAD.t + g.priceH;
      const baseY = mode === "baseline" ? Math.round(g.y(prevClose ?? g.base)) + 0.5 : priceBottom;
      for (const above of mode === "baseline" ? [true, false] : [true]) {
        const col = mode === "baseline" ? (above ? up : down) : mode === "area" ? v("--accent") : trendUp ? up : down;
        ctx.save();
        if (mode === "baseline") {
          ctx.beginPath();
          ctx.rect(0, above ? 0 : baseY, width, above ? baseY : height - baseY);
          ctx.clip();
        }
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.6;
        ctx.lineJoin = "round";
        traceLine(ctx, g, true, (pen) => {
          for (let i = g.from; i <= g.to; i++) {
            if (mode === "stepline" && i > g.from) pen.to(g.x(i), g.y(candles[i - 1].c));
            pen.to(g.x(i), g.y(candles[i].c));
          }
          pen.lift();
        });
        if (mode === "line" || mode === "stepline" || mode === "markers") {
          const grad = ctx.createLinearGradient(0, PAD.t, 0, priceBottom);
          grad.addColorStop(0, col);
          grad.addColorStop(1, "transparent");
          ctx.fillStyle = grad;
        } else ctx.fillStyle = col;
        ctx.globalAlpha = 0.18;
        if (dense(g)) {
          const boxes = columnBoxes(ctx, dpr);
          for (let i = g.from; i <= g.to; i++) boxes.add(g.x(i), g.y(candles[i].c), baseY);
          boxes.flush();
        } else {
          ctx.lineTo(g.x(g.to), baseY);
          ctx.lineTo(g.x(g.from), baseY);
          ctx.closePath();
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.restore();
      }
      if (mode === "markers" && g.step >= 3) {
        ctx.fillStyle = trendUp ? up : down;
        ctx.beginPath();
        for (let i = g.from; i <= g.to; i++) {
          const x = g.x(i);
          ctx.moveTo(x + 2.5, g.y(candles[i].c));
          ctx.arc(x, g.y(candles[i].c), 2.5, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      if (mode === "baseline") {
        ctx.strokeStyle = v("--muted");
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(PAD.l, baseY);
        ctx.lineTo(width - PAD.r, baseY);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();

    if (g.scale === "log") ctx.restore();

    legends = [];
    paneLegends = [];
    patternLabels = [];
    labelSpots = null;
    if (show && analysis) drawOverlays(ctx, g, v);
    drawStudies(ctx, g, v);
    drawAuto(ctx, g, v);
    drawCompare(ctx, g, v);

    clipPlot(ctx);
    const stacked = new Map<number, number>();
    for (const [color, at] of [
      ["--accent", earningsAt],
      ["--rating", ratingsAt],
      ["--news", newsAt],
      ["--dividend", dividendsAt],
      ["--split", splitsAt],
    ] as const) {
      ctx.fillStyle = v(color);
      for (const i of at.keys()) {
        const k = stacked.get(i) ?? 0;
        stacked.set(i, k + 1);
        ctx.beginPath();
        const y = PAD.t + g.priceH - 5 - 10 * k;
        ctx.arc(g.x(i), y, 4, 0, Math.PI * 2);
        ctx.fill();
        const tone = at === newsAt ? netSentiment(newsAt.get(i)!.map((a) => a.sentiment)) : "neutral";
        if (tone !== "neutral") {
          ctx.fillStyle = v(tone === "positive" ? "--up" : "--down");
          ctx.beginPath();
          ctx.arc(g.x(i), y, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = v(color);
        }
      }
    }
    ctx.restore();

    if (fillMarks.length) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD.l - 4, PAD.t, g.plotW + 8, g.mainH);
      ctx.clip();
      ctx.strokeStyle = v("--bg");
      ctx.lineWidth = 1;
      for (const m of fillMarks) {
        if (m.i < g.i0 || m.i > g.i1) continue;
        const x = g.x(m.i);
        const y = g.y(m.price);
        const dir = m.buy ? 1 : -1;
        ctx.fillStyle = v(m.buy ? "--up" : "--down");
        ctx.beginPath();
        ctx.moveTo(x, y + dir * 2);
        ctx.lineTo(x - 5, y + dir * 10);
        ctx.lineTo(x + 5, y + dir * 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    drawDrawings(ctx, v);

    for (const line of orderLines) {
      const at = orderDrag?.id === line.id ? orderDrag.price : line.price;
      const y = Math.round(g.y(at)) + 0.5;
      if (y < PAD.t || y > PAD.t + g.mainH) continue;
      const col = v(line.side === "buy" ? "--up" : "--down");
      ctx.strokeStyle = col;
      ctx.lineWidth = orderDrag?.id === line.id ? 2 : 1;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(PAD.l, y);
      ctx.lineTo(width - PAD.r, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `10px ${v("--font")}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      const text = `${line.label} @ ${num(at)}`;
      ctx.fillStyle = v("--bg");
      ctx.fillRect(PAD.l + 4, y - 14, ctx.measureText(text).width + 6, 13);
      ctx.fillStyle = col;
      ctx.fillText(text, PAD.l + 7, y - 2);
      ctx.font = `11px ${v("--font")}`;
      axisTag(ctx, y, g.label(at), col, v("--bg"));
    }

    if (prefs.hilo_labels && !g.hidePrice) {
      const ext = visibleExtremes(candles, g.i0, g.i1, ohlc);
      if (ext) for (const e of [ext.hi, ext.lo]) axisTag(ctx, Math.round(g.y(e.price)) + 0.5, g.label(e.price), v("--muted"), v("--bg"));
    }
    if (bidAsk && !g.hidePrice) drawBidAsk(ctx, g, v, bidAsk);

    drawPanes(ctx, g, v);

    untrack(drawHover);
  }

  function drawHover() {
    if (!canvas || !hoverCanvas || width === 0 || height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const [w, h] = pixelSize(dpr);
    if (canvas.width !== w || canvas.height !== h) return draw();
    const ctx = blank(hoverCanvas, dpr);
    const v = cssVar;
    const g = geo;
    const bottom = height - PAD.b;
    drawLegends(ctx, g, v);
    ctx.font = `11px ${v("--font")}`;

    // Crosshair.
    if (hover != null && candles[hover] && (g.scale !== "log" || candles[hover].c > 0)) {
      const c = candles[hover];
      const x = Math.round(g.x(hover)) + 0.5;
      const y = Math.round(g.y(c.c)) + 0.5;
      ctx.strokeStyle = v("--crosshair");
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(x, PAD.t);
      ctx.lineTo(x, bottom);
      if (!g.hidePrice) {
        ctx.moveTo(PAD.l, y);
        ctx.lineTo(width - PAD.r, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (g.hidePrice) return;
      if (!ohlc) {
        ctx.fillStyle = v(trendUp ? "--up" : "--down");
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Price tag on the axis.
      const label = g.label(c.c);
      hoverBox(ctx, v, width - PAD.r + 2, y - 9, PAD.r - 4, 18);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, width - PAD.r + 8, y);
      if (panes.left !== "off") {
        hoverBox(ctx, v, 2, y - 9, PAD.l - 4, 18);
        ctx.textAlign = "right";
        ctx.fillText(leftLabel(c.c, g), PAD.l - 6, y);
      }
    } else if (hover != null && hover >= g.n && chart && axisTimes[hover] != null) {
      const x = Math.round(g.x(hover)) + 0.5;
      ctx.strokeStyle = v("--crosshair");
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(x, PAD.t);
      ctx.lineTo(x, bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      const label = fullTime(axisTimes[hover], displayOffset(axisTimes[hover], zone, clock, chart.interval), chart.interval);
      const w = ctx.measureText(label).width + 10;
      const left = Math.max(PAD.l, Math.min(width - PAD.r - w, x - w / 2));
      hoverBox(ctx, v, left, bottom + 2, w, PAD.b - 4);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, left + w / 2, bottom + PAD.b / 2);
    } else if (hover == null && linkedIndex >= g.i0 && linkedIndex <= g.i1) {
      const x = Math.round(g.x(linkedIndex)) + 0.5;
      ctx.strokeStyle = v("--crosshair");
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(x, PAD.t);
      ctx.lineTo(x, bottom);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawLegends(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
    const at = hover != null && candles[hover] ? hover : g.i1;
    const right = width - PAD.r;
    legendHits = [];
    let y = PAD.t + 2;
    ctx.font = `10px ${v("--font")}`;
    if (!g.hidePrice) {
      const area = { left: PAD.l, right, top: PAD.t, bottom: PAD.t + g.mainH };
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD.l, PAD.t, g.plotW, g.mainH);
      ctx.clip();
      ctx.textBaseline = "top";
      ctx.textAlign = "center";
      const under = patternLabels.map((l) => hover != null && l.first <= hover && hover <= l.last);
      const key = under.flatMap((on, n) => (on ? [n] : [])).join();
      if (labelSpots?.key !== key) labelSpots = { key, spots: placeLabels(patternLabels.map((l, n) => ({ ...l, rank: (under[n] ? candles.length : 0) + l.last })), area) };
      labelSpots.spots.forEach((p, n) => {
        if (!p) return;
        ctx.fillStyle = patternLabels[n].col;
        ctx.fillText(patternLabels[n].text, p.x, p.y);
      });
      ctx.textAlign = "left";
      for (const group of legends) {
        let x = PAD.l + 4;
        for (const l of group) {
          const text = l.text(at);
          const w = ctx.measureText(text).width;
          if (x + w > right && x > PAD.l + 4) { x = PAD.l + 4; y += 12; }
          ctx.fillStyle = l.col(at);
          ctx.fillText(text, x, y);
          if (l.key) legendHits.push({ key: l.key, x, y, w });
          x += w + 10;
        }
        if (group.length) y += 12;
      }
      ctx.restore();
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    for (const l of paneLegends) {
      const text = l.text(at);
      if (!text) continue;
      const ly = (l.top ?? y) + 12 * l.row;
      ctx.fillStyle = l.col(at);
      ctx.fillText(text, PAD.l + 4, ly);
      if (l.key) legendHits.push({ key: l.key, x: PAD.l + 4, y: ly, w: ctx.measureText(text).width });
    }
  }

  type Geo = typeof geo;

  function clipPlot(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.l - 4, 0, geo.plotW + 8, height);
    ctx.clip();
  }

  const dense = (g: Geo) => g.step * (window.devicePixelRatio || 1) < 1;

  function traceLine(ctx: CanvasRenderingContext2D, g: Geo, solid: boolean, trace: (pen: { to(x: number, y: number): void; lift(): void }) => void) {
    const dpr = window.devicePixelRatio || 1;
    if (solid && dense(g)) {
      const fill = ctx.fillStyle;
      ctx.fillStyle = ctx.strokeStyle;
      trace(boxPen(ctx, dpr, ctx.lineWidth));
      ctx.fillStyle = fill;
      return;
    }
    ctx.beginPath();
    trace(columnPen(ctx, dpr));
    ctx.stroke();
  }

  function fillBetween(ctx: CanvasRenderingContext2D, g: Geo, a: (i: number) => number | null, b: (i: number) => number | null) {
    if (dense(g)) {
      const boxes = columnBoxes(ctx, window.devicePixelRatio || 1);
      for (let i = g.from; i <= g.to; i++) {
        const [p, q] = [a(i), b(i)];
        if (p == null || q == null) boxes.flush();
        else boxes.add(g.x(i), g.y(p), g.y(q));
      }
      boxes.flush();
      return;
    }
    let from = g.from;
    for (let i = g.from; i <= g.to + 1; i++) {
      if (i <= g.to && a(i) != null && b(i) != null) continue;
      if (i - from > 1) {
        ctx.beginPath();
        for (let k = from; k < i; k++) ctx.lineTo(g.x(k), g.y(a(k)!));
        for (let k = i - 1; k >= from; k--) ctx.lineTo(g.x(k), g.y(b(k)!));
        ctx.closePath();
        ctx.fill();
      }
      from = i + 1;
    }
  }

  function fillBand(ctx: CanvasRenderingContext2D, g: Geo, a: Series, b: Series, keep: (a: number, b: number) => boolean = () => true) {
    const boxes = dense(g) ? columnBoxes(ctx, window.devicePixelRatio || 1) : null;
    if (!boxes) ctx.beginPath();
    for (let i = Math.max(1, g.i0); i <= Math.min(a.length - 1, g.j1 + 1); i++) {
      const a0 = a[i - 1], a1 = a[i], b0 = b[i - 1], b1 = b[i];
      if (a0 == null || a1 == null || b0 == null || b1 == null || !keep(a1, b1)) continue;
      if (boxes) {
        boxes.add(g.x(i), g.y(a1), g.y(b1));
        continue;
      }
      ctx.moveTo(g.x(i - 1), g.y(a0));
      ctx.lineTo(g.x(i), g.y(a1));
      ctx.lineTo(g.x(i), g.y(b1));
      ctx.lineTo(g.x(i - 1), g.y(b0));
    }
    if (boxes) boxes.flush();
    else ctx.fill();
  }

  function bars(ctx: CanvasRenderingContext2D, g: Geo, y: (v: number) => number, value: (i: number) => number | null) {
    const zero = y(0);
    const w = g.step * 0.6;
    const boxes = w < 1 ? columnBoxes(ctx, window.devicePixelRatio || 1) : null;
    for (let i = g.i0; i <= g.i1; i++) {
      const val = value(i);
      if (val == null) continue;
      const top = y(val);
      if (boxes) boxes.add(g.x(i), top, zero);
      else ctx.fillRect(g.x(i) - g.step * 0.3, Math.min(top, zero), w, Math.abs(top - zero));
    }
    boxes?.flush();
  }

  /** Strokes a series in two parts: dashed during warm-up, solid after. */
  function strokeLine(ctx: CanvasRenderingContext2D, line: Line, y: (v: number) => number, g: Geo) {
    const at = align;
    const { values } = line;
    for (const warm of [true, false]) {
      ctx.setLineDash(warm ? [3, 3] : []);
      traceLine(ctx, g, !warm, (pen) => {
        for (let i = g.from; i <= g.to; i++) {
          const k = at[i];
          const val = k == null || k < 0 ? null : (values[k] ?? null);
          if (val == null || (y === g.y && g.scale === "log" && val <= 0) || (warm ? k > line.full_from : k < line.full_from)) pen.lift();
          else pen.to(g.x(i), y(val));
        }
        pen.lift();
      });
    }
    ctx.setLineDash([]);
  }

  function dotRow(ctx: CanvasRenderingContext2D, g: Geo, values: Series, y: (v: number) => number) {
    const small = dense(g);
    if (!small) ctx.beginPath();
    let last = -Infinity;
    for (let i = Math.max(0, g.i0); i <= g.i1; i++) {
      const val = values[i];
      if (val == null) continue;
      const x = g.x(i);
      if (small) {
        if (x - last < 1) continue;
        last = x;
        ctx.fillRect(x - 1.3, y(val) - 1.3, 2.6, 2.6);
        continue;
      }
      ctx.moveTo(x + 1.5, y(val));
      ctx.arc(x, y(val), 1.5, 0, Math.PI * 2);
    }
    if (!small) ctx.fill();
  }

  let widthFont = "";
  const widths = new Map<string, number>();
  function labelWidth(ctx: CanvasRenderingContext2D, text: string): number {
    let w = widths.get(text);
    if (w === undefined) widths.set(text, (w = ctx.measureText(text).width));
    return w;
  }

  function hoverBox(ctx: CanvasRenderingContext2D, v: (name: string) => string, x: number, y: number, w: number, h: number) {
    ctx.fillStyle = v("--tooltip-bg");
    ctx.strokeStyle = v("--faint");
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = v("--text");
  }

  /** Tag on the price axis, like the crosshair's. */
  function axisTag(ctx: CanvasRenderingContext2D, y: number, text: string, bg: string, fg: string) {
    ctx.fillStyle = bg;
    ctx.fillRect(width - PAD.r + 2, y - 8, PAD.r - 4, 16);
    ctx.fillStyle = fg;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, width - PAD.r + 6, y);
  }

  function drawBidAsk(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, q: { bid: number; ask: number }) {
    const [ya, yb] = [q.ask, q.bid].map((p) => Math.round(g.y(p)) + 0.5);
    if (Math.min(ya, yb) < PAD.t || Math.max(ya, yb) > PAD.t + g.mainH) return;
    const cols = [v("--down"), v("--up")];
    if (prefs.bidask_lines) {
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      [ya, yb].forEach((y, k) => {
        ctx.strokeStyle = cols[k];
        ctx.beginPath();
        ctx.moveTo(PAD.l, y);
        ctx.lineTo(width - PAD.r, y);
        ctx.stroke();
      });
      ctx.setLineDash([]);
    }
    if (!prefs.bidask_labels) return;
    const mid = (ya + yb) / 2;
    const apart = Math.abs(ya - yb) < 16 ? (ya <= yb ? -8 : 8) : null;
    axisTag(ctx, apart == null ? ya : mid + apart, g.label(q.ask), cols[0], v("--bg"));
    axisTag(ctx, apart == null ? yb : mid - apart, g.label(q.bid), cols[1], v("--bg"));
    const text = `spread ${num(q.ask - q.bid)}`;
    ctx.font = `10px ${v("--font")}`;
    const w = ctx.measureText(text).width + 6;
    ctx.fillStyle = v("--bg");
    ctx.fillRect(width - PAD.r - w - 2, mid - 6, w, 12);
    ctx.fillStyle = v("--muted");
    ctx.textAlign = "right";
    ctx.fillText(text, width - PAD.r - 5, mid);
    ctx.font = `11px ${v("--font")}`;
    ctx.textAlign = "left";
  }

  function drawOverlays(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
    const a = analysis!;
    const s = show!;
    const right = width - PAD.r;
    const priceBottom = PAD.t + g.mainH;
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.l, PAD.t, g.plotW, g.mainH);
    ctx.clip();
    ctx.lineWidth = 1;

    // Fibonacci: swing line plus levels from the swing start rightwards.
    if (s.fib && a.fib) {
      const f = a.fib;
      const x0 = indexOf.has(f.from.t) ? g.x(indexOf.get(f.from.t)!) : PAD.l;
      const x1 = indexOf.has(f.to.t) ? g.x(indexOf.get(f.to.t)!) : right;
      ctx.strokeStyle = v("--fib");
      ctx.fillStyle = v("--fib");
      ctx.setLineDash([1, 3]);
      ctx.beginPath();
      ctx.moveTo(x0, g.y(f.from.price));
      ctx.lineTo(x1, g.y(f.to.price));
      ctx.stroke();
      ctx.setLineDash([4, 4]);
      ctx.font = `10px ${v("--font")}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      for (const l of f.levels) {
        const y = Math.round(g.y(l.price)) + 0.5;
        if (y < PAD.t || y > priceBottom) continue;
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillText(`${l.label}${l.kind === "extension" ? " ext" : ""} ${num(l.price)}`, x0 + 3, y - 1);
      }
      ctx.setLineDash([]);
    }

    // Moving averages, bands and VWAP, with a legend.
    ctx.font = `10px ${v("--font")}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const group: Legend[] = [];
    legends.push(group);
    const legend = (label: string, col: string, lines: Line[]) => group.push({ text: (at) => legendText(label, lines.map((l) => (l.visible ? valueAt(l, at) : null))), col: () => col });
    const legendRaw = (text: string, col: string) => group.push({ text: () => text, col: () => col });
    if (s.bollinger) {
      const [up, mid, lo] = a.series.bollinger;
      ctx.fillStyle = up.color ? `${up.color}18` : v("--bb-fill");
      fillBetween(ctx, g, (i) => valueAt(up, i), (i) => valueAt(lo, i));
      ctx.lineWidth = 1;
      ctx.strokeStyle = mid.color || v("--bb");
      for (const line of [up, mid, lo]) strokeLine(ctx, line, g.y, g);
      legend(mid.label, mid.color || v("--bb"), [up, mid, lo]);
    }
    if (s.vwap) {
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = (a.series.vwap.color || v("--vwap"));
      strokeLine(ctx, a.series.vwap, g.y, g);
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.55;
      for (const band of a.series.vwap_bands) if (band.visible) strokeLine(ctx, band, g.y, g);
      ctx.globalAlpha = 1;
      legend(a.series.vwap.label, (a.series.vwap.color || v("--vwap")), [a.series.vwap]);
    }
    if (s.opening_range && a.series.opening_range.some((l) => l.values.some((x) => x != null))) {
      const col = a.series.opening_range[0].color || v("--or");
      const [orHigh, orLow] = a.series.opening_range;
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.08;
      fillBetween(ctx, g, (i) => valueAt(orHigh, i), (i) => valueAt(orLow, i));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = col;
      a.series.opening_range.forEach((line, k) => {
        ctx.lineWidth = k < 2 ? 1.4 : 1;
        ctx.globalAlpha = k < 2 ? 1 : 0.6;
        strokeLine(ctx, line, g.y, g);
      });
      ctx.globalAlpha = 1;
      legend(a.series.opening_range[0].label, col, [orHigh, orLow]);
      ctx.save();
      ctx.font = `bold 11px ${v("--font")}`;
      ctx.textAlign = "center";
      for (const m of orMarks) {
        if (m.i < g.from || m.i > g.to) continue;
        const c = candles[m.i];
        const above = m.side === "up";
        ctx.fillStyle = v((m.kind === "retest") === above ? "--up" : "--down");
        ctx.textBaseline = above ? "bottom" : "top";
        ctx.fillText(m.kind === "failed" ? "✕" : "✓", g.x(m.i), g.y(above ? (ohlc ? c.h : c.c) : (ohlc ? c.l : c.c)) + (above ? -12 : 12));
      }
      ctx.restore();
    }

    const profile = s.volume_profile ? volumeProfile(candles, g.i0, g.i1) : null;
    if (profile) {
      const peak = Math.max(...profile.volumes);
      const va = ss.showPoc ? valueArea(profile.volumes, ss.vpArea) : null;
      ctx.fillStyle = v("--muted");
      profile.volumes.forEach((vol, k) => {
        const top = g.y(profile.lo + (k + 1) * profile.step);
        const bottom = g.y(profile.lo + k * profile.step);
        const w = peak > 0 ? (vol / peak) * g.plotW * 0.25 : 0;
        ctx.globalAlpha = profileAlpha(k, vol, peak, va);
        ctx.fillRect(right - w, top, w, Math.max(1, bottom - top - 1));
      });
      ctx.globalAlpha = 1;
      if (va) {
        profileLevels(ctx, g, profile, va, PAD.l, right, v);
        const price = (k: number) => profile.lo + k * profile.step;
        const [poc, vah, val] = [price(va.poc + 0.5), price(va.hi + 1), price(va.lo)];
        ctx.save();
        ctx.fillStyle = v("--muted");
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText(`POC ${num(poc)}`, right - 3, g.y(poc) - 1);
        ctx.fillText(`VAH ${num(vah)}`, right - 3, g.y(vah) - 1);
        ctx.fillText(`VAL ${num(val)}`, right - 3, g.y(val) - 1);
        ctx.restore();
        legendRaw(`Volume profile  POC ${num(poc)} / VAH ${num(vah)} / VAL ${num(val)}`, v("--muted"));
      }
    }
    if (s.levels) {
      ctx.lineWidth = 1;
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      for (const line of a.series.levels) {
        const col = line.color || v("--levels");
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        strokeLine(ctx, line, g.y, g);
        let at = -1;
        for (let i = g.i1; i >= g.i0 && at < 0; i--) if (valueAt(line, i) != null) at = i;
        if (at < 0) continue;
        const val = valueAt(line, at)!;
        const y = g.y(val);
        if (y >= PAD.t && y <= priceBottom) ctx.fillText(`${line.label} ${num(val)}`, Math.min(g.x(at), right) - 4, y - 2);
      }
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    }

    // Targets: full-width levels, labeled inside the plot.
    ctx.font = `10px ${v("--font")}`;
    for (const t of targetLevels) {
      const y = Math.round(g.y(t.price)) + 0.5;
      ctx.strokeStyle = v(t.color);
      ctx.fillStyle = v(t.color);
      ctx.lineWidth = 1.2;
      ctx.setLineDash(t.dash);
      ctx.beginPath();
      ctx.moveTo(PAD.l, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(t.label, right - 4, y - 2);
    }

    // Pattern markers: ▲ under bullish candles, ▼ over bearish ones.
    if (s.patterns) {
      for (const [i, list] of patternsAt) {
        if (i < g.from || i > g.to) continue;
        const c = candles[i];
        const x = g.x(i);
        for (const up of [true, false]) {
          let y = up ? g.y(ohlc ? c.l : c.c) + 5 : g.y(ohlc ? c.h : c.c) - 5;
          ctx.fillStyle = ctx.strokeStyle = v(up ? "--up" : "--down");
          for (const p of list) {
            if (p.direction !== (up ? "bullish" : "bearish")) continue;
            const m = markerStyle(patternMarkers.map, p.kind);
            const mk = markerGeometry(m.shape, m.size, up, x, y);
            ctx.lineWidth = 1.5 * m.size;
            ctx.beginPath();
            for (const poly of mk.polys) poly.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
            if (mk.stroke) ctx.stroke();
            else ctx.fill();
            y += (up ? 1 : -1) * (markerHeight(m.size) + MARKER_GAP);
          }
        }
      }
      ctx.lineWidth = 1;
    }
    if (s.chart_patterns) {
      ctx.font = `10px ${v("--font")}`;
      if (widthFont !== v("--font") || widths.size > 5000) {
        widths.clear();
        widthFont = v("--font");
      }
      const drawn = dense(g) ? new Set<number>() : null;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      const label = (text: string, col: string, x: number, y: number, dir: 1 | -1, first: number, last: number) =>
        patternLabels.push({ text, col, x, y, w: labelWidth(ctx, text), h: 12, dir, first, last });
      for (const { p, xs, zone, lines } of placedPatterns) {
        if (xs[xs.length - 1] < g.from || xs[0] > g.to) continue;
        const st = chartStyle(chartPatternStyles.map, p.kind);
        const col = st.color || v(p.bias === "bullish" ? "--up" : p.bias === "bearish" ? "--down" : "--muted");
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        if (SWING_KINDS.has(p.kind)) {
          const high = p.kind === "swing_high";
          const x = g.x(xs[0]);
          const y = g.y(p.points[0].price) + (high ? -4 : 4);
          const spot = (Math.round(x / 3) * 8192 + Math.round(y / 3)) * 2 + (high ? 1 : 0);
          if (!drawn?.has(spot)) {
            drawn?.add(spot);
            const mk = markerGeometry("triangle", 0.75, !high, x, y);
            ctx.beginPath();
            for (const poly of mk.polys) poly.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
            ctx.fill();
          }
          const ly = y + (high ? -1 : 1) * (markerHeight(0.75) + 1);
          label(p.label ?? p.name, col, x, high ? ly - 12 : ly, high ? -1 : 1, xs[0], xs[0]);
          continue;
        }
        if (st.shade && zone.length) {
          ctx.save();
          ctx.globalAlpha = 0.18;
          ctx.fillStyle = st.fill || col;
          ctx.beginPath();
          for (const q of zone) ctx.lineTo(g.x(q.i), g.y(q.price));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.lineWidth = st.width + 0.4;
        if (!/fvg$/.test(p.kind)) {
          if (g.step * (xs[xs.length - 1] - xs[0]) < 2) {
            const ys = p.points.map((q) => g.y(q.price));
            const top = Math.min(...ys);
            ctx.fillRect(g.x(xs[0]) - ctx.lineWidth / 2, top, ctx.lineWidth, Math.max(...ys) - top);
          } else {
            ctx.beginPath();
            p.points.forEach((q, k) => ctx.lineTo(g.x(xs[k]), g.y(q.price)));
            ctx.stroke();
          }
        }
        ctx.lineWidth = st.width;
        ctx.setLineDash(lineDash(st.line, st.width));
        for (const l of lines) {
          if (g.step * Math.abs(l.j - l.i) < 1 && Math.abs(g.y(l.a) - g.y(l.b)) < 1) continue;
          ctx.beginPath();
          ctx.moveTo(g.x(l.i), g.y(l.a));
          ctx.lineTo(g.x(l.j), g.y(l.b));
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
        const k = p.points.reduce((best, q, n) => (q.price > p.points[best].price ? n : best), 0);
        label(`${p.name}${p.confirmed ? (p.label ? ` ${p.label}` : "") : "?"}`, col, g.x(xs[k]), g.y(p.points[k].price) - 18, -1, xs[0], xs[xs.length - 1]);
      }
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
    }
    ctx.restore();

    if (s.volume_ma) {
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = a.series.volume_ma.color || v("--vol-ma");
      strokeLine(ctx, a.series.volume_ma, (x) => Math.max(g.vy(x), g.volTop), g);
      ctx.setLineDash([]);
    }

    // Target prices on the axis (outside the clip).
    ctx.font = `11px ${v("--font")}`;
    for (const t of targetLevels) {
      const y = Math.round(g.y(t.price)) + 0.5;
      if (y >= PAD.t && y <= priceBottom) axisTag(ctx, y, g.label(t.price), v(t.color), v("--bg"));
    }
    ctx.font = `11px ${v("--font")}`;
  }

  function plot(ctx: CanvasRenderingContext2D, g: Geo, values: (number | null)[], y: (v: number) => number, step = false) {
    traceLine(ctx, g, !ctx.getLineDash().length, (pen) => {
      let prev: number | null = null;
      for (let i = Math.max(0, g.i0 - 1); i <= Math.min(values.length - 1, g.j1 + 1); i++) {
        const val = values[i];
        if (val == null || !Number.isFinite(val)) { pen.lift(); prev = null; continue; }
        if (step && prev != null && prev !== val) pen.to(g.x(i), y(prev));
        pen.to(g.x(i), y(val));
        prev = val;
      }
      pen.lift();
    });
  }

  function drawCompare(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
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
    legends.push(group);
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

  function drawFootprint(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, up: string, down: string): number {
    const from = Math.max(g.from, footFrom);
    if (!footSecs || from > g.to || g.step < FOOT_CELLS) return Infinity;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = g.i0; i <= g.i1; i++) {
      lo = Math.min(lo, candles[i].l);
      hi = Math.max(hi, candles[i].h);
    }
    const tick = tpoTick(lo, hi, Math.max(4, Math.abs(g.y(lo) - g.y(hi)) / 14));
    const bars: [number, FootBar][] = [];
    let max = 0;
    for (let i = from; i <= g.to; i++) {
      const bar = footprint(footTrades, candles[i].t, Math.min(candles[i].t + footSecs, candles[i + 1]?.t ?? Infinity), tick, footCache);
      if (!bar) continue;
      bars.push([i, bar]);
      max = Math.max(max, bar.max);
    }
    const half = Math.min(g.step * 0.47, 90);
    const floor = PAD.t + g.mainH;
    const accent = v("--accent");
    const text = v("--text");
    ctx.textBaseline = "middle";
    for (const [i, bar] of bars) {
      const x = Math.round(g.x(i)) + 0.5;
      for (let r = 0; r < bar.buy.length; r++) {
        const ya = g.y((bar.low + r) * tick);
        const yb = g.y((bar.low + r + 1) * tick);
        const y = Math.min(ya, yb);
        const h = Math.abs(ya - yb);
        if (y > floor || y + h < PAD.t) continue;
        const size = Math.min(11, h - 3, (half - 7) / 2.6);
        const labels = size >= 8;
        if (labels) ctx.font = `${size}px ${v("--font")}`;
        for (const [vol, side] of [[bar.sell[r], -1], [bar.buy[r], 1]]) {
          if (!vol) continue;
          ctx.fillStyle = side < 0 ? down : up;
          ctx.globalAlpha = 0.06 + 0.44 * Math.sqrt(vol / max);
          ctx.fillRect(side < 0 ? x - half : x + 3, y + 0.5, half - 3, Math.max(1, h - 1));
          ctx.globalAlpha = 1;
          if (!labels) continue;
          ctx.fillStyle = text;
          ctx.textAlign = side < 0 ? "right" : "left";
          ctx.fillText(compactSize(vol), x + side * 6, y + h / 2);
        }
        if (r === bar.poc) {
          ctx.fillStyle = accent;
          ctx.fillRect(x - half, y + 0.5, 2, Math.max(1, h - 1));
          ctx.fillRect(x + half - 2, y + 0.5, 2, Math.max(1, h - 1));
        }
      }
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    return from;
  }

  let tpoMemo: { key: string; profiles: TpoProfile[]; naked: { i: number; price: number }[] } | null = null;

  function drawTpoStudy(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, inst: StudyInstance) {
    if (!chart) return;
    const right = width - PAD.r;
    ctx.lineWidth = 1;
    ctx.textBaseline = "bottom";
    if (inst.study === "tpo_ib") {
      if (!isIntraday(chart.interval)) return;
      ctx.strokeStyle = ctx.fillStyle = v("--accent");
      for (const b of initialBalance(candles, sessions.map((x) => x === "regular"), pivotPeriod(chart.interval, clock), inst.params.minutes * 60)) {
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
      if (tpoMemo?.key !== key) {
        const profiles = tpoProfiles(candles, 0, candles.length - 1, chart.interval, clock, tick);
        tpoMemo = { key, profiles, naked: nakedPocs(profiles, candles) };
      }
      if (inst.study === "tpo_singles") {
        ctx.fillStyle = v("--ma-2");
        ctx.globalAlpha = 0.22;
        for (const p of tpoMemo.profiles) {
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
        for (const n of tpoMemo.naked) {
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

  function drawStudies(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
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
    legends.push(group);
    const legend = (text: string | ((at: number) => string), col: string | ((at: number) => string), key?: string) =>
      group.push({ text: typeof text === "string" ? () => text : text, col: typeof col === "string" ? () => col : col, key });
    if (sessionKeys && !isHidden("svp")) {
      let i = g.i0;
      while (i > 0 && sessionKeys[i - 1] === sessionKeys[i]) i--;
      for (let drawn = 0; i <= g.i1 && drawn < 80; drawn++) {
        let j = i;
        while (j + 1 < g.n && sessionKeys[j + 1] === sessionKeys[i]) j++;
        drawProfile(ctx, g, i, j, v, 16);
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
      const name = studyLegend(inst);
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
        drawTpoStudy(ctx, g, v, inst);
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
      else legend((at) => legendText(p.name, pineValues(p.out, at, p.styles)), drawPine(ctx, g, v, p.out, g.y, PAD.t, g.mainH, p.styles), key);
    }
    ctx.restore();
    ctx.font = `11px ${v("--font")}`;
  }

  function drawAuto(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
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
    legends.push(group);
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

  function paneDivergence(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, key: string, values: Series, y: (val: number) => number) {
    if (!active.divergence || isHidden("divergence") || (key !== "rsi_study" && key !== "macd_study")) return;
    ctx.lineWidth = 1.3;
    for (const d of auto.divs) {
      const [a, b] = [values[d.a], values[d.b]];
      if (d.rsi !== (key === "rsi_study") || a == null || b == null || d.b < g.from || d.a > g.to) continue;
      ctx.strokeStyle = v(d.bullish ? "--up" : "--down");
      ctx.beginPath();
      ctx.moveTo(g.x(d.a), y(a));
      ctx.lineTo(g.x(d.b), y(b));
      ctx.stroke();
    }
  }

  function pineValues(out: PineIndicator, at: number, st: PineStyles): (number | null)[] {
    return out.plots.filter((p, k) => p.linewidth > 0 && shown(st, `plot:${k}`)).map((p) => p.values[at]);
  }

  function pineShape(ctx: CanvasRenderingContext2D, shape: string, x: number, y: number, r: number) {
    ctx.beginPath();
    if (shape === "cross" || shape === "xcross") {
      const d = shape === "cross" ? [[r, 0], [0, r]] : [[r, r], [r, -r]];
      for (const [dx, dy] of d) {
        ctx.moveTo(x - dx, y - dy);
        ctx.lineTo(x + dx, y + dy);
      }
      return ctx.stroke();
    }
    if (shape === "circle") ctx.arc(x, y, r, 0, Math.PI * 2);
    else if (shape === "square" || shape === "flag" || shape.startsWith("label")) ctx.rect(x - r, y - r, r * 2, r * 2);
    else {
      const pts = shape === "diamond" ? [[0, -r], [r, 0], [0, r], [-r, 0]] : shape.endsWith("down") ? [[-r, -r], [r, -r], [0, r]] : [[0, -r], [r, r], [-r, r]];
      pts.forEach(([dx, dy], k) => (k ? ctx.lineTo(x + dx, y + dy) : ctx.moveTo(x + dx, y + dy)));
      ctx.closePath();
    }
    ctx.fill();
  }

  // shortcut: barcolor repaints candle bodies only and opaque fills are softened because they draw over the candles, draw them under the price when exact TradingView layering matters
  function drawPine(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, out: PineIndicator, y: (val: number) => number, top: number, h: number, st: PineStyles): string {
    const a = Math.max(0, g.i0);
    const b = Math.min(candles.length - 1, g.i1);
    const soft = (c: string) => (c.length === 7 ? 0.25 : 1);
    let first: string | null = null;
    ctx.save();
    if (out.bg && shown(st, "bg")) {
      for (let i = a; i <= b; i++) {
        const c = out.bg[i];
        if (!c) continue;
        ctx.globalAlpha = soft(c);
        ctx.fillStyle = c;
        const x0 = Math.round(g.x(i) - g.step / 2);
        ctx.fillRect(x0, top, Math.round(g.x(i) + g.step / 2) - x0, h);
      }
    }
    const band = (p: (i: number) => number | null, q: (i: number) => number | null, color: (i: number) => string | null | undefined) => {
      for (let i = Math.max(1, a); i <= b; i++) {
        const c = color(i);
        const [p0, p1, q0, q1] = [p(i - 1), p(i), q(i - 1), q(i)];
        if (!c || p0 == null || p1 == null || q0 == null || q1 == null) continue;
        ctx.globalAlpha = soft(c);
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(g.x(i - 1), y(p0));
        ctx.lineTo(g.x(i), y(p1));
        ctx.lineTo(g.x(i), y(q1));
        ctx.lineTo(g.x(i - 1), y(q0));
        ctx.fill();
      }
    };
    const side = (r: PineFill["from"]) => ("plot" in r ? (i: number) => out.plots[r.plot]?.values[i] ?? null : () => out.lines[r.line]?.price ?? null);
    out.fills.forEach((f, k) => {
      const set = pineTint(st, `fill:${k}`);
      if (shown(st, `fill:${k}`)) band(side(f.from), side(f.to), (i) => set ?? (f.colors ? f.colors[i] : f.color));
    });
    ctx.globalAlpha = 1;
    out.lines.forEach((l, k) => {
      if (!shown(st, `line:${k}`)) return;
      ctx.setLineDash(l.style === "solid" ? [] : l.style === "dotted" ? [2, 3] : [6, 4]);
      ctx.strokeStyle = pineTint(st, `line:${k}`) ?? l.color ?? v("--muted");
      ctx.beginPath();
      ctx.moveTo(PAD.l, Math.round(y(l.price)) + 0.5);
      ctx.lineTo(width - PAD.r, Math.round(y(l.price)) + 0.5);
      ctx.stroke();
    });
    ctx.setLineDash([]);
    out.plots.forEach((p, k) => {
      const key = `plot:${k}`;
      if (!shown(st, key) || !(p.linewidth > 0)) return;
      const set = pineTint(st, key);
      const base = set ?? p.color ?? v(`--ma-${(k % 5) + 1}`);
      const colors = set ? undefined : p.colors;
      const col = (i: number) => (colors ? colors[i] : base);
      first ??= base;
      if (p.bars || p.style === "circles" || p.style === "cross") {
        const w = p.style === "histogram" ? Math.max(1, Math.min(2, g.step * 0.6)) : Math.max(1, g.step * 0.6);
        ctx.globalAlpha = p.bars ? 0.6 : 1;
        for (let i = a; i <= b; i++) {
          const value = p.values[i];
          const c = col(i);
          if (value == null || !c) continue;
          ctx.fillStyle = ctx.strokeStyle = c;
          if (p.bars) ctx.fillRect(g.x(i) - w / 2, Math.min(y(value), y(p.histbase)), w, Math.abs(y(value) - y(p.histbase)));
          else pineShape(ctx, p.style === "cross" ? "cross" : "circle", g.x(i), y(value), 1 + p.linewidth);
        }
        ctx.globalAlpha = 1;
        return;
      }
      if (p.style === "area") band((i) => p.values[i], () => p.histbase, (i) => { const c = col(i); return c ? c.slice(0, 7) : c; });
      ctx.globalAlpha = 1;
      ctx.lineWidth = p.linewidth;
      const stepped = p.style === "stepline";
      if (!colors) {
        ctx.strokeStyle = base;
        plot(ctx, g, p.values, y, stepped);
      } else {
        const last = Math.min(p.values.length - 1, g.j1 + 1);
        for (let i = Math.max(1, a); i <= last; ) {
          let j = i;
          while (j < last && colors[j + 1] === colors[i]) j++;
          if (colors[i]) {
            ctx.strokeStyle = colors[i]!;
            plot(ctx, { ...g, i0: i, j1: j - 1 }, p.values, y, stepped);
          }
          i = j + 1;
        }
      }
      ctx.lineWidth = 1;
    });
    if (out.barcolors && out.overlay && shown(st, "barcolor")) {
      const bw = Math.max(1, g.step * 0.65);
      for (let i = a; i <= b; i++) {
        const c = out.barcolors[i];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect(g.x(i) - bw / 2, Math.min(y(candles[i].o), y(candles[i].c)), bw, Math.max(1, Math.abs(y(candles[i].o) - y(candles[i].c))));
      }
    }
    ctx.font = `10px ${v("--font")}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    out.marks.forEach((m, k) => {
      const key = `mark:${k}`;
      if (!shown(st, key)) return;
      const r = ({ tiny: 3, small: 4, normal: 5, large: 7, huge: 9 } as Record<string, number>)[m.size] ?? 4;
      for (const pt of m.points) {
        if (pt.i < a || pt.i > b) continue;
        const above = m.kind === "arrow" ? pt.up === false : m.location === "abovebar" || m.location === "top";
        const edge = above ? top + r + 3 : top + h - r - 3;
        const py = m.location === "absolute" ? (pt.price != null ? y(pt.price) : NaN) : !out.overlay || m.location === "top" || m.location === "bottom" ? edge : above ? y(candles[pt.i].h) - r - 4 : y(candles[pt.i].l) + r + 4;
        if (!Number.isFinite(py)) continue;
        ctx.fillStyle = ctx.strokeStyle = pineTint(st, key) ?? pt.color ?? v("--accent");
        if (m.kind === "char") ctx.fillText(m.shape, g.x(pt.i), py);
        else pineShape(ctx, m.kind === "arrow" ? (above ? "triangledown" : "triangleup") : m.shape, g.x(pt.i), py, r);
        if (m.text) ctx.fillText(m.text, g.x(pt.i), py + (above ? -r - 7 : r + 7));
      }
    });
    if (out.drawings.length) pineDrawings(ctx, g, v, out, y, top, h, st);
    if (out.tables.length) drawPineTables(ctx, out.tables, { l: PAD.l, t: top, r: width - PAD.r, b: top + h }, v("--font"), v("--text"));
    ctx.restore();
    return first ?? v("--ma-1");
  }

  function pineDrawings(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, out: PineIndicator, y: (val: number) => number, top: number, h: number, st: PineStyles) {
    const left = PAD.l;
    const right = width - PAD.r;
    const accent = v("--accent");
    const font = (size: string) => ({ tiny: 8, small: 10, large: 14, huge: 18 } as Record<string, number>)[size] ?? 11;
    const dash = (style: string) => ctx.setLineDash(style.endsWith("dashed") ? [6, 4] : style.endsWith("dotted") ? [2, 3] : []);
    const reach = (x1: number, y1: number, x2: number, y2: number, extend: string): [number, number, number, number] => {
      if (x1 === x2 || extend === "none") return [x1, y1, x2, y2];
      const k = (y2 - y1) / (x2 - x1);
      const [ax, ay, bx, by] = x1 < x2 ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
      const l = extend === "left" || extend === "both" ? left : ax;
      const r = extend === "right" || extend === "both" ? right : bx;
      return [l, ay + k * (l - ax), r, by + k * (r - bx)];
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, h);
    ctx.clip();
    for (const d of out.drawings) {
      if (!shown(st, `draw:${d.kind}`) || !Number.isFinite(d.x1) || !Number.isFinite(d.y1)) continue;
      const x1 = g.x(d.x1);
      const y1 = y(d.y1);
      if (d.kind === "line" || d.kind === "box") {
        if (!Number.isFinite(d.x2) || !Number.isFinite(d.y2)) continue;
        const x2 = g.x(d.x2);
        const y2 = y(d.y2);
        ctx.lineWidth = d.width;
        ctx.strokeStyle = d.color ?? accent;
        dash(d.style);
        if (d.kind === "line") {
          if (d.color === "") continue;
          const [ax, ay, bx, by] = reach(x1, y1, x2, y2, d.extend);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
          continue;
        }
        const l = d.extend === "left" || d.extend === "both" ? left : Math.min(x1, x2);
        const r = d.extend === "right" || d.extend === "both" ? right : Math.max(x1, x2);
        const t = Math.min(y1, y2);
        const bh = Math.abs(y2 - y1);
        if (d.bgcolor !== "") {
          ctx.fillStyle = d.bgcolor ?? accent;
          ctx.globalAlpha = d.bgcolor == null ? 0.2 : 1;
          ctx.fillRect(l, t, r - l, bh);
          ctx.globalAlpha = 1;
        }
        if (d.color !== "" && d.width > 0) ctx.strokeRect(l, t, r - l, bh);
        if (d.text) {
          ctx.font = `${font(d.size)}px ${v("--font")}`;
          ctx.fillStyle = d.textcolor || v("--text");
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(d.text, (l + r) / 2, t + bh / 2);
        }
        continue;
      }
      if (x1 < left - 200 || x1 > right + 200) continue;
      const size = font(d.size);
      const style = d.style.replace(/^style_/, "");
      const lines = d.text ? d.text.split("\n") : [];
      ctx.font = `${size}px ${v("--font")}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.setLineDash([]);
      const fill = d.color ?? "#2962FF";
      if (!style.startsWith("label") && style !== "none" && style !== "text_outline") {
        const r = size / 2;
        ctx.fillStyle = ctx.strokeStyle = fill || accent;
        const up = style.endsWith("up");
        const py = d.yloc === "abovebar" ? y1 - r - 4 : d.yloc === "belowbar" ? y1 + r + 4 : y1;
        if (fill) pineShape(ctx, style === "arrowup" ? "triangleup" : style === "arrowdown" ? "triangledown" : style, x1, py, r);
        ctx.fillStyle = d.textcolor || v("--text");
        lines.forEach((s, k) => ctx.fillText(s, x1, up ? py + r + 4 + size * (k + 0.5) : py - r - 4 - size * (lines.length - k - 0.5)));
        continue;
      }
      const lh = size + 2;
      const w = Math.max(0, ...lines.map((s) => ctx.measureText(s).width)) + 8;
      const bh = lines.length * lh + 4;
      const pin = style === "none" || style === "text_outline" || style === "label_center" ? 0 : 5;
      let cx = x1;
      let cy = y1;
      if (style === "label_down") cy = y1 - pin - bh / 2;
      else if (style === "label_up") cy = y1 + pin + bh / 2;
      else if (style === "label_left") cx = x1 + pin + w / 2;
      else if (style === "label_right") cx = x1 - pin - w / 2;
      if (style !== "none" && style !== "text_outline" && fill) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.roundRect(cx - w / 2, cy - bh / 2, w, bh, 3);
        if (pin) {
          const [ex, ey] = style === "label_down" ? [0, bh / 2] : style === "label_up" ? [0, -bh / 2] : style === "label_left" ? [-w / 2, 0] : [w / 2, 0];
          const vertical = ex === 0;
          ctx.moveTo(cx + ex + (vertical ? -pin : 0), cy + ey + (vertical ? 0 : -pin));
          ctx.lineTo(x1, y1);
          ctx.lineTo(cx + ex + (vertical ? pin : 0), cy + ey + (vertical ? 0 : pin));
        }
        ctx.fill();
      }
      ctx.fillStyle = d.textcolor || (style === "none" || style === "text_outline" || !fill ? v("--text") : "#FFFFFF");
      lines.forEach((s, k) => ctx.fillText(s, cx, cy - bh / 2 + 2 + lh * (k + 0.5)));
    }
    ctx.restore();
  }

  function leftLabel(t: number, g: Geo) {
    return panes.left === "percent" ? scaleLabel(t, "percent", g.base) : g.label(t);
  }

  function paneScale(id: PaneId, g: Geo, top: number, h: number): { y: (val: number) => number; ticks: [number, string][] } {
    if (id === "macd") {
      let extent = 1e-9;
      for (const l of analysis?.series.macd ?? []) {
        for (let i = g.i0; i <= g.i1; i++) extent = Math.max(extent, Math.abs(valueAt(l, i) ?? 0));
      }
      return { y: (val) => top + h * (0.5 - val / (extent * 2.4)), ticks: [[0, "0"]] };
    }
    if (id === "obv" && onBalance) {
      let lo = Infinity, hi = -Infinity;
      for (let i = g.i0; i <= g.i1; i++) { lo = Math.min(lo, onBalance[i]); hi = Math.max(hi, onBalance[i]); }
      const span = hi - lo || 1;
      return { y: (val) => top + h * (0.92 - ((val - lo) / span) * 0.84), ticks: [[hi, volume(hi)], [lo, volume(lo)]] };
    }
    if (id === "seasonality") return { y: () => top + h / 2, ticks: [] };
    const fv = fundIn(id);
    if (fv) {
      let lo = Infinity, hi = -Infinity;
      for (let i = g.i0; i <= g.i1; i++) if (fv[i] != null) { lo = Math.min(lo, fv[i]!); hi = Math.max(hi, fv[i]!); }
      if (!Number.isFinite(lo)) [lo, hi] = [0, 1];
      else if (!(hi > lo)) [lo, hi] = [lo - (Math.abs(lo) * 0.1 || 1), hi + (Math.abs(hi) * 0.1 || 1)];
      const label = (t: number): [number, string] => [t, id === "revenue" ? volume(t) : String(+t.toPrecision(4))];
      return { y: (val) => top + h * (0.92 - ((val - lo) / (hi - lo)) * 0.84), ticks: [label(hi), label(lo)] };
    }
    const pp = pineIn(id);
    if (pp) {
      const pineOut = pp.out;
      const st = pp.styles;
      let lo = Infinity, hi = -Infinity;
      const fit = (val: number | null) => { if (val != null) { lo = Math.min(lo, val); hi = Math.max(hi, val); } };
      pineOut.plots.forEach((p, k) => {
        if (!shown(st, `plot:${k}`) || !(p.linewidth > 0)) return;
        for (let i = Math.max(0, g.i0); i <= g.i1; i++) fit(p.values[i]);
        if (p.bars || p.style === "area") fit(p.histbase);
      });
      pineOut.lines.forEach((l, k) => shown(st, `line:${k}`) && fit(l.price));
      for (const d of pineOut.drawings) if (shown(st, `draw:${d.kind}`) && Math.max(d.x1, d.x2) >= g.i0 && Math.min(d.x1, d.x2) <= g.i1) [d.y1, d.y2].forEach((val) => Number.isFinite(val) && fit(val));
      for (const m of pineOut.marks) if (m.location === "absolute") for (const pt of m.points) if (pt.i >= g.i0 && pt.i <= g.i1) fit(pt.price);
      if (!(hi > lo)) [lo, hi] = Number.isFinite(lo) ? [lo - 1, lo + 1] : [0, 1];
      const label = (t: number): [number, string] => [t, String(+t.toPrecision(4))];
      return { y: (val) => top + h * (0.92 - ((val - lo) / (hi - lo)) * 0.84), ticks: pineOut.lines.length ? pineOut.lines.map((l) => label(l.price)) : [label(hi), label(lo)] };
    }
    const x = byKey.get(id);
    const study = x?.inst.study;
    if (x && study === "cci") {
      let lo = -100, hi = 100;
      for (let i = g.i0; i <= g.i1; i++) { lo = Math.min(lo, x.r.value[i] ?? lo); hi = Math.max(hi, x.r.value[i] ?? hi); }
      return { y: (val) => top + h * (0.92 - ((val - lo) / (hi - lo)) * 0.84), ticks: [[100, "100"], [0, "0"], [-100, "-100"]] };
    }
    if (x && study === "correl") return { y: (val) => top + h * (0.5 - val / 2.4), ticks: [[1, "1"], [0, "0"], [-1, "-1"]] };
    if (x && study && AUTOSCALE_STUDIES.includes(study)) {
      let lo = Infinity, hi = -Infinity;
      for (const s of Object.values(x.r)) for (let i = g.i0; i <= g.i1; i++) if (s[i] != null) { lo = Math.min(lo, s[i]!); hi = Math.max(hi, s[i]!); }
      if (!(hi > lo)) [lo, hi] = Number.isFinite(lo) ? [lo - 1, lo + 1] : [0, 1];
      const label = (t: number): [number, string] => [t, VOLUME_UNIT_STUDIES.includes(study) ? volume(t) : String(+t.toPrecision(4))];
      return { y: (val) => top + h * (0.92 - ((val - lo) / (hi - lo)) * 0.84), ticks: study === "bbpct" ? [[1, "1"], [0, "0"]] : study === "vortex" || study === "rvol" ? [[1, "1"]] : [label(hi), label(lo)] };
    }
    if (study === "chop") return { y: (val) => top + (1 - val / 100) * h, ticks: [[61.8, "61.8"], [38.2, "38.2"]] };
    if (x && study && CENTERED_STUDIES.includes(study)) {
      let extent = 1e-9;
      for (const s of Object.values(x.r)) for (let i = g.i0; i <= g.i1; i++) extent = Math.max(extent, Math.abs(s[i] ?? 0));
      return { y: (val) => top + h * (0.5 - val / (extent * 2.4)), ticks: [[0, "0"]] };
    }
    if (study === "willr") return { y: (val) => top + (-val / 100) * h, ticks: [[-20, "-20"], [-80, "-80"]] };
    return { y: (val) => top + (1 - val / 100) * h, ticks: (id === "rsi" || study === "rsi_study" ? [30, 50, 70] : [20, 80]).map((t) => [t, String(t)]) };
  }

  function drawPane(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string, id: PaneId, top: number, h: number, row: number, legendTop: number | null, axis: "right" | "left" | null) {
    const right = width - PAD.r;
    const { y, ticks } = paneScale(id, g, top, h);
    const x = byKey.get(id);
    const study = x?.inst.study;
    ctx.font = `10px ${v("--font")}`;
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    if (axis) {
      ctx.fillStyle = v("--muted");
      ctx.textBaseline = "middle";
      ctx.textAlign = axis === "right" ? "left" : "right";
      for (const [t, label] of ticks) ctx.fillText(label, axis === "right" ? right + 8 : PAD.l - 6, y(t));
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(PAD.l, top, g.plotW, h);
    ctx.clip();
    if (axis === "right" && id !== "obv") {
      for (const [t] of ticks) {
        const solid = id === "macd" || (!!study && CENTERED_STUDIES.includes(study)) || t === 50 || (study === "cci" && t === 0);
        ctx.strokeStyle = v(solid ? "--grid" : "--muted");
        ctx.setLineDash(solid ? [] : [2, 3]);
        ctx.beginPath();
        ctx.moveTo(PAD.l, Math.round(y(t)) + 0.5);
        ctx.lineTo(right, Math.round(y(t)) + 0.5);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    ctx.lineWidth = 1.3;
    let legend: (at: number) => string = () => "";
    let col = v("--rsi");
    const key = legendKey(id);
    if (isHidden(key)) {
      col = v("--muted");
      legend = () => legendName(id);
    } else if (x) {
      const { inst, r, htf } = x;
      const name = studyLegend(inst);
      const line = (values: Series, c: string) => { ctx.strokeStyle = c; plot(ctx, g, values, y, htf); };
      if (r.k || (r.value && r.signal)) {
        const [a, b] = r.k ? [r.k, r.d] : [r.value, r.signal];
        line(a, col);
        line(b, v("--ma-2"));
        legend = (at) => VOLUME_UNIT_STUDIES.includes(inst.study) ? `${name}  ${volume(a[at] ?? 0)}  ${volume(b[at] ?? 0)}` : legendText(name, [a[at], b[at]], LEGEND_DIGITS[inst.study] ?? 1);
      } else if (inst.study === "aroon" || r.plus) {
        const [a, b] = inst.study === "aroon" ? [r.up, r.down] : [r.plus, r.minus];
        col = v("--up");
        line(a, col);
        line(b, v("--down"));
        legend = (at) => legendText(name, [a[at], b[at]], inst.study === "vortex" ? 3 : (LEGEND_DIGITS[inst.study] ?? 1));
      } else if (HISTOGRAM_STUDIES.includes(inst.study)) {
        for (const rising of [true, false]) {
          ctx.fillStyle = v(rising ? "--up" : "--down");
          bars(ctx, g, y, (i) => {
            const value = r.value[i];
            return value == null || (value >= (inst.study === "vdelta" ? 0 : (r.value[i - 1] ?? value))) !== rising ? null : value;
          });
        }
        for (const [dots, c] of [[r.on, "--down"], [r.off, "--up"]] as const) {
          if (!dots) continue;
          ctx.fillStyle = v(c);
          dotRow(ctx, g, dots, () => y(0));
        }
        legend = (at) => inst.study === "vdelta" ? `${name}  ${volume(r.value[at] ?? 0)}` : legendText(name, [r.value[at]], LEGEND_DIGITS[inst.study] ?? 2);
      } else if (r.hist) {
        ctx.globalAlpha = 0.5;
        for (const rising of [true, false]) {
          ctx.fillStyle = v(rising ? "--up" : "--down");
          bars(ctx, g, y, (i) => {
            const value = r.hist![i];
            return value == null || value >= 0 !== rising ? null : value;
          });
        }
        ctx.globalAlpha = 1;
        line(r.line, col);
        line(r.signal, v("--ma-2"));
        legend = (at) => legendText(name, [r.line[at], r.signal[at], r.hist[at]], 2);
      } else {
        col = v(inst.study === "cci" || inst.study === "roc" ? "--ma-1" : inst.study === "willr" ? "--ma-2" : inst.study === "rsi_study" ? "--rsi" : "--accent");
        line(r.value, col);
        legend = (at) => VOLUME_UNIT_STUDIES.includes(inst.study) ? `${name}  ${volume(r.value[at] ?? 0)}` : legendText(name, [r.value[at]], LEGEND_DIGITS[inst.study] ?? (inst.study === "cmf" || inst.study === "bbpct" || inst.study === "trix" || inst.study === "correl" ? 3 : inst.study === "roc" || inst.study === "atr" || inst.study === "bbw" || inst.study === "hv" ? 2 : 1));
      }
      paneDivergence(ctx, g, v, inst.key, r.line ?? r.value, y);
      for (const c of computed) {
        if (c.parent?.key !== inst.key) continue;
        ctx.save();
        line(c.r.value, studyPen(ctx, v, c.inst, tint(c.inst, 1)));
        ctx.restore();
        const before = legend;
        legend = (at) => `${before(at)}  ${legendText(studyLegend(c.inst), [c.r.value[at]], 2)}`;
      }
    } else if (pineIn(id)) {
      const p = pineIn(id)!;
      col = drawPine(ctx, g, v, p.out, y, top, h, p.styles);
      legend = (at) => legendText(p.name, pineValues(p.out, at, p.styles), 2);
    } else if (fundIn(id)) {
      const fv = fundIn(id)!;
      col = v("--accent");
      ctx.strokeStyle = col;
      plot(ctx, g, fv, y, true);
      legend = (at) => id === "revenue" ? `Revenue (quarterly)  ${fv[at] == null ? "—" : volume(fv[at]!)}` : legendText(id === "eps" ? "EPS (quarterly)" : "P/E (trailing 12-month EPS)", [fv[at]], 2);
    } else if (id === "obv" && onBalance) {
      col = v("--accent");
      ctx.strokeStyle = col;
      plot(ctx, g, onBalance, y);
      legend = (at) => `OBV  ${volume(onBalance[at] ?? 0)}`;
    } else if (id === "seasonality" && seasonStats) {
      col = v("--accent");
      drawSeasonality(ctx, seasonStats, { left: PAD.l, width: g.plotW, top, h }, { up: v("--up"), down: v("--down"), text: v("--muted"), grid: v("--grid") });
      legend = () => `Seasonality  average return and % of years up by month · ${Math.max(...seasonStats.map((s) => s.years))} years`;
    } else if (id === "seasonality" && seasonDown) {
      legend = () => "Seasonality  could not load, trying again on the next refresh";
    }
    ctx.restore();
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    paneLegends.push({ text: legend, col: () => col, key, row, top: legendTop });
  }

  function drawPanes(ctx: CanvasRenderingContext2D, g: Geo, v: (name: string) => string) {
    if (g.hidePrice) ctx.clearRect(0, PAD.t, width, height - PAD.t - PAD.b);
    else g.overlays.forEach((id, k) => drawPane(ctx, g, v, id, PAD.t, g.priceH, k, null, k === 0 && panes.left === "off" ? "left" : null));
    for (const slot of g.slots) {
      ctx.strokeStyle = v("--grid");
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(PAD.l, Math.round(slot.top) + 0.5);
      ctx.lineTo(width - PAD.r, Math.round(slot.top) + 0.5);
      ctx.stroke();
      slot.ids.forEach((id, k) => drawPane(ctx, g, v, id, slot.top, slot.h, k, slot.top + 2, k === 0 ? "right" : k === 1 ? "left" : null));
    }
    ctx.font = `11px ${v("--font")}`;
  }

  function paneHead(p: Pixel) {
    return geo.slots.find((s) => p.x >= PAD.l && p.x <= width - PAD.r && p.y >= s.top && p.y <= s.top + 14);
  }

  function layoutPanes(next: typeof panes) {
    if (next !== layout) setPanes(next);
  }

  let paneDrag: { y: number; border: number; sizes: PaneSizes; heights: Record<string, number> } | null = null;

  function borderDown(e: PointerEvent, border: number) {
    e.stopPropagation();
    if (!geo.sizes || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    paneDrag = { y: e.clientY, border, sizes: geo.sizes, heights: panes.heights ?? {} };
  }

  function borderMove(e: PointerEvent) {
    e.stopPropagation();
    if (paneDrag) setPanes({ ...layout, heights: resizePanes(paneDrag.heights, paneDrag.sizes, paneDrag.border, e.clientY - paneDrag.y) });
  }

  function borderUp(e: PointerEvent) {
    e.stopPropagation();
    paneDrag = null;
  }

  function borderKey(e: KeyboardEvent, border: number) {
    if ((e.key !== "ArrowUp" && e.key !== "ArrowDown") || !geo.sizes) return;
    e.preventDefault();
    e.stopPropagation();
    setPanes({ ...layout, heights: resizePanes(panes.heights ?? {}, geo.sizes, border, (e.shiftKey ? 40 : 10) * (e.key === "ArrowUp" ? -1 : 1)) });
  }

  function jumpLatest() {
    hover = null;
    glide(latest(view, geo.n));
    wrap?.focus();
  }

  let glideFrame = 0;
  let glided: View | null = null;
  function glide(to: View) {
    cancelAnimationFrame(glideFrame);
    glided = null;
    const from = view;
    const d = duration("slow");
    const t0 = performance.now();
    const step = (now: number) => {
      if (glided && (view.start !== glided.start || view.count !== glided.count)) return;
      const t = d ? Math.min(1, (now - t0) / d) : 1;
      view = lerpView(from, to, cubicOut(t));
      glided = view;
      emitWindow();
      if (t < 1) glideFrame = requestAnimationFrame(step);
      else glided = null;
    };
    step(t0);
  }

  $effect(() => () => cancelAnimationFrame(glideFrame));

  function cycleLeft() {
    layoutPanes({ ...layout, left: LEFT_SCALES[(LEFT_SCALES.indexOf(panes.left) + 1) % LEFT_SCALES.length] });
  }

  const LEFT_LABELS = { off: "Off", same: "Same as right", percent: "Percent from the first visible bar" };

  const paneTools = $derived([
    ...(geo.hidePrice ? [] : [{ ids: ["price", ...geo.overlays] as Slot[], top: PAD.t }]),
    ...geo.slots.map((s) => ({ ids: s.ids as Slot[], top: s.top })),
  ]);

  let hidden = $state(document.hidden);
  $effect(() => {
    const sync = () => (hidden = document.hidden);
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  });

  const FOOT_CELLS = 16;
  const FOOT_TEXT = 64;
  const footReason = $derived(footprintReason(chartSymbol));
  let foot = $state.raw<(FootFeed & { symbol: string }) | null>(null);
  let footCache: FootCache = new Map();
  let footZoom = "";
  const footSecs = $derived(mode === "footprint" && !replay && !footReason ? footSeconds(chart?.interval ?? "") : null);
  const footTrades = $derived(foot?.symbol === chartSymbol ? foot.trades : []);
  const footFrom = $derived(footSecs ? coveredFrom(candles, footTrades) : Infinity);
  const footNote = $derived.by(() => {
    if (mode !== "footprint" || !chart || !candles.length) return null;
    if (footReason) return `No footprint for ${chartSymbol}. ${footReason}.`;
    if (replay) return "The footprint is off in bar replay";
    if (!footSecs) return "The footprint needs time candles, not tick candles";
    if (foot?.error) return foot.error;
    if (!footTrades.length) return foot?.loading === false ? `No recent trades for ${chartSymbol}` : "Loading trades…";
    const at = (t: number) => {
      const off = displayOffset(t, zone, clock, chart!.interval);
      return isIntraday(chart!.interval) ? axisTime(t, off, "5d", chart!.interval) : fullTime(t, off, chart!.interval);
    };
    if (footFrom >= candles.length) return foot?.loading ? "Loading trades…" : "Loaded trades do not cover a whole candle. Pick a shorter interval.";
    if (geo.step < FOOT_CELLS) return "Zoom in to see buys and sells";
    return `Sells left, buys right, from ${at(candles[footFrom].t)}${foot?.loading ? ". Loading older trades…" : ""}`;
  });

  $effect(() => {
    if (mode !== "footprint") {
      foot = null;
      footZoom = "";
      return;
    }
    const sym = chartSymbol;
    if (replay || hidden || footReason) return;
    footCache = new Map();
    return followFootprint(sym, untrack(() => footTrades), (f) => (foot = { ...f, symbol: sym }), { get: fetchJson });
  });

  $effect(() => {
    if (hidden) return;
    // Redraw when any of these change.
    void [rr.reward, computed, pineOuts, onBalance, fund, pivotLevels, sessionKeys, redrawKey, list, preview, selected, tool, groupIds, marquee, groupMoved, erasing, hideDrawings, orderLines, orderDrag, candles, mode, width, height, geo, sessions, shadeSessions, zone, prefs.session_breaks, prefs.hilo_labels, bidAsk, prefs.bidask_lines, prefs.bidask_labels, prefs.clock, prefs.date_order, prefs.grid, prefs.watermark, analysis, show && { ...show }, earningsAt, ratingsAt, newsAt, dividendsAt, splitsAt, fillMarks, highlight, auto, liquidity, footTrades];
    draw();
  });

  $effect(() => {
    void [hover, linkedIndex];
    untrack(drawHover);
  });

  $effect(() => {
    const h = highlight;
    if (!h) return;
    untrack(() => {
      const i = indexOf.get(h.from);
      const j = indexOf.get(h.to);
      const [i0, i1] = visible(view, candles.length);
      if (i == null || j == null || (i >= i0 && j <= i1)) return;
      view = center(view, candles.length, Math.round((i + j) / 2));
      emitWindow();
    });
  });

  $effect(() => {
    if (!wrap) return;
    const ro = new ResizeObserver(([e]) => {
      width = e.contentRect.width;
      height = e.contentRect.height;
    });
    ro.observe(wrap);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const redraw = () => draw();
    mq.addEventListener("change", redraw);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", redraw);
    };
  });

  let shownMode: ChartMode | null = null;
  $effect(() => {
    if (shownMode && shownMode !== mode) for (const el of [canvas, hoverCanvas]) fadeIn(el);
    shownMode = mode;
  });

  // Reset hover when the data changes.
  $effect(() => {
    void [chart?.meta.symbol, chart?.range, chart?.interval, candles.length, candles[0]?.t];
    hover = null;
  });

  let viewKey = "";
  let viewFirst = 0;
  let viewN = 0;
  let savedView: { key: string; view: View; n: number } | null = null;
  $effect(() => {
    const base = chart ? `${chart.meta.symbol} ${chart.range} ${chart.interval}${isReshaped(mode) ? ` ${mode}` : ""}` : "";
    const key = replay ? `${base} replay` : base;
    const n = candles.length;
    const current = untrack(() => view);
    const first = candles[0]?.t ?? 0;
    const added = key === viewKey && first < viewFirst ? candles.findIndex((c) => c.t >= viewFirst) : 0;
    if (added > 0) view = clamp({ start: current.start + added, count: current.count }, n);
    else if (key === viewKey) view = follow(current, viewN, n);
    else if (replay && viewKey === base) {
      savedView = { key: base, view: current, n: viewN };
      view = full(n);
    } else if (!replay && savedView?.key === key) view = follow(savedView.view, savedView.n, n);
    else view = full(n);
    if (key !== viewKey) manual = null;
    if (!replay) savedView = null;
    viewKey = key;
    viewFirst = first;
    viewN = n;
  });

  $effect(() => {
    const key = `${chartSymbol}|${chart?.range}|${chart?.interval}`;
    if (footFrom >= candles.length || footZoom === key) return;
    untrack(() => {
      footZoom = key;
      if (geo.step < FOOT_TEXT) view = latest({ start: 0, count: Math.max(MIN_BARS, geo.plotW / FOOT_TEXT) }, candles.length);
    });
  });

  $effect(() => {
    if (!replay) return;
    untrack(() => {
      cancelDrawing();
      selected = null;
      hover = null;
    });
  });

  $effect(() => {
    const el = wrap;
    if (!el) return;
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  function onWheel(e: WheelEvent) {
    if (geo.n === 0 || (e.target as Element).closest(".drawing-tools, .note-pop")) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? width : 1;
    const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
    const r = wrap!.getBoundingClientRect();
    const panning = !e.ctrlKey && (e.shiftKey || Math.abs(dx) >= Math.abs(e.deltaY));
    if (panning ? view.start + (dx * unit) / geo.step < 0 : e.deltaY > 0 && isFull(view, geo.n)) onolder?.();
    if (panning) view = pan(view, geo.n, (dx * unit) / geo.step);
    else view = zoom(view, geo.n, Math.exp(e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0015)), (e.clientX - r.left - PAD.l) / geo.plotW);
    emitWindow();
    onMove(e);
  }

  $effect(() => {
    void scale;
    manual = null;
  });

  function resetView() {
    manual = null;
    hover = null;
    glide(full(candles.length));
  }

  function emitWindow() {
    if (!onwindow) return;
    const w = viewWindow(times, view);
    if (w) onwindow(w);
  }

  const multi = (kind: string) => (POINT_COUNT[kind as Drawing["kind"]] ?? 0) >= 2;
  const handles = (kind: string) => (multi(kind) && kind !== "barspattern") || kind === "polyline";
  const stroked = (kind: string) => kind === "pen" || kind === "brush";
  let iconGlyph = $state<DrawingIcon>("check");
  let placed = 0;
  let tool = $state<Tool>("cursor");
  let selected = $state<number | null>(null);
  let hideDrawings = $state(readFlag("tickr.hideDrawings"));
  let stayInTool = $state(readFlag("tickr.stayInTool"));
  let group = $state<number[]>([]);
  let marquee = $state<{ start: Pixel; end: Pixel } | null>(null);
  let pressed: { id: number; start: Pixel } | null = null;
  let groupMoved = $state<Drawing[] | null>(null);
  let erasing = $state<number[] | null>(null);
  let magnet = $state(readMagnet());

  function readFlag(key: string) {
    try { return localStorage.getItem(key) === "1"; } catch { return false; }
  }

  function readMagnet() {
    return readFlag("tickr.magnet");
  }

  function toggleHideDrawings() {
    hideDrawings = !hideDrawings;
    selected = null;
    try { localStorage.setItem("tickr.hideDrawings", hideDrawings ? "1" : "0"); } catch { /* storage unavailable */ }
  }

  function toggleStayInTool() {
    stayInTool = !stayInTool;
    try { localStorage.setItem("tickr.stayInTool", stayInTool ? "1" : "0"); } catch { /* storage unavailable */ }
  }

  function toggleMagnet() {
    magnet = !magnet;
    try { localStorage.setItem("tickr.magnet", magnet ? "1" : "0"); } catch { /* storage unavailable */ }
  }
  let history = $state<History>({ past: [], present: [], future: [] });
  let preview = $state<Drawing | null>(null);
  let editing = $state<{ point: DrawingPoint; x: number; y: number; points?: DrawingPoint[]; id?: number } | null>(null);
  let inputText = $state("");
  let treeOpen = $state(false);
  let priceMenu = $state<{ x: number; y: number; t: number; price: number } | null>(null);
  let plusY = $state<number | null>(null);
  const priceText = (p: number) => num(p, priceDigits(chart?.meta.symbol, p));
  const menuItems = $derived(priceMenu ? priceActions(priceMenu.price, candles.at(-1)?.c ?? null, priceText(priceMenu.price), !!onpriceaction) : []);

  function openPriceMenu(p: Pixel) {
    const at = anchor(p, false);
    if (!placeable(at.price, geo.scale)) return;
    priceMenu = { x: p.x, y: p.y, t: at.t, price: roundPrice(at.price, priceDigits(chart?.meta.symbol, at.price)) };
    plusY = null;
    hover = null;
  }

  function runPriceAction(a: PriceAction) {
    const m = priceMenu;
    priceMenu = null;
    if (!m) return;
    if (a.id === "level") { if (!drawingBusy) addDrawing({ id: 0, kind: "hline", points: [{ t: m.t, price: m.price }], text: "" }); }
    else if (a.id === "copy") navigator.clipboard.writeText(String(m.price)).catch(console.warn);
    else onpriceaction?.(a, m.price);
  }
  let stylesOpen = $state(false);
  let visibleOpen = $state(false);
  let templateName = $state("");
  let noteEdit = $state<{ id: number | null; point: DrawingPoint; text: string; color: string; x: number; y: number } | null>(null);
  let notePicking = $state(false);

  function openNote(d: Drawing, x: number, y: number) {
    cancelDrawing();
    noteEdit = { id: d.id, point: d.points[0], text: d.text, color: d.color ?? "", x, y };
  }

  function saveNote() {
    const e = noteEdit;
    if (!e || drawingBusy) return;
    const text = e.text.trim();
    const now = Date.now();
    if (!text) noteEdit = null;
    else if (e.id == null) addDrawing({ id: 0, kind: "note", points: [e.point], text, color: e.color, created: now, edited: now });
    else { void changeDrawings(list.map((d) => (d.id === e.id ? { ...d, text, color: e.color, edited: now } : d))); noteEdit = null; }
  }

  function deleteNote() {
    const e = noteEdit;
    if (!e || drawingBusy) return;
    if (e.id != null) void changeDrawings(list.filter((d) => d.id !== e.id));
    noteEdit = null;
  }

  export function showNote(id: number) {
    const d = list.find((x) => x.id === id);
    const i = d ? noteBar(axisTimes, d.points[0].t) : null;
    if (i == null) return;
    if (geo.hidePrice) maxPane = null;
    view = reveal(view, geo.n, i);
    emitWindow();
  }
  let gesture: { start: Pixel; original: Drawing | null; endpoint: number; moved: boolean; second: boolean } | null = null;
  const drawingSymbol = $derived(chart?.meta.symbol.toUpperCase() ?? "");
  const list = $derived(drawings[drawingSymbol] ?? []);
  const selectedDrawing = $derived(selected == null ? null : (list.find((d) => d.id === selected) ?? null));
  const groupIds = $derived(selected != null && group.includes(selected) ? group.filter((id) => list.some((d) => d.id === id)) : []);
  const isSelected = (id: number) => id === selected || groupIds.includes(id);
  const times = $derived(candles.map((c) => c.t));
  const axisTimes = $derived([...times, ...futureTimes(times, chart?.interval ?? "", clock, MAX_FUTURE)]);
  const noteMarks = $derived(hideDrawings ? [] : list.flatMap((d) => {
    const i = d.kind === "note" && !drawingFlag(drawingSymbol, d, "hidden") ? noteBar(axisTimes, d.points[0].t) : null;
    if (i == null) return [];
    const at = { x: geo.x(i), y: geo.y(d.points[0].price) };
    return inPlot(at) ? [{ d, ...at }] : [];
  }));
  const linkedIndex = $derived(linkedTime == null ? -1 : barAt(times, linkedTime));
  $effect(() => {
    const t = hover != null ? (candles[hover]?.t ?? null) : null;
    untrack(() => onhovertime?.(t));
  });
  $effect(() => {
    const w = linkedWindow;
    if (!w) return;
    untrack(() => {
      const next = windowView(times, w);
      if (next) view = next;
    });
  });
  $effect(() => {
    void drawings;
    void drawingSymbol;
    untrack(() => {
      history = { past: [], present: list, future: [] };
      cancelDrawing();
      selected = null;
    });
  });

  function cancelDrawing() {
    tool = "cursor";
    preview = null;
    placed = 0;
    editing = null;
    noteEdit = null;
    notePicking = false;
    gesture = null;
    pressed = null;
    dragX = null;
    axisY = null;
    orderDrag = null;
    marquee = null;
    groupMoved = null;
    erasing = null;
  }

  export function drawTool(next: Tool) {
    if (!chart) return;
    chooseTool(tool === next ? "cursor" : next);
  }

  export function goTo(value: string) {
    goToDate(value);
  }

  const hk = (label: string, action: keyof Keybinds) => keyTip(label, keybinds?.[action] ?? "");

  export function hotkey(action: ChartHotkey) {
    if (!chart) return;
    if (action === "go_to_date") gotoOpen = !gotoOpen;
    else if (action === "compare") compareOpen = !compareOpen;
    else if (action === "reset_zoom") resetView();
    else if (action === "auto_scale") manual = null;
    else if (action === "left_scale") cycleLeft();
    else if (action === "save_image") saveImage();
    else if (action === "copy_image") copyImage();
    else if (action === "copy_csv") copyCsv();
    else if (action === "magnet") toggleMagnet();
    else if (action === "stay_in_tool") toggleStayInTool();
    else if (action === "hide_drawings") toggleHideDrawings();
    else treeOpen = !treeOpen;
  }

  export function drawingsHidden() {
    return hideDrawings;
  }

  export function setDrawingsHidden(on: boolean) {
    if (hideDrawings !== on) toggleHideDrawings();
  }

  function chooseTool(next: Tool) {
    cancelDrawing();
    tool = next;
    selected = null;
    hover = null;
    wrap?.focus();
  }

  async function changeDrawings(action: Drawing[] | "undo" | "redo") {
    if (drawingBusy) return;
    const symbol = drawingSymbol;
    const next = undoReducer(rebaseHistory(history, list), action);
    if (next.present === list) return;
    if (await saveDrawings(symbol, next.present) && drawingSymbol === symbol) history = next;
  }

  function restyle(patch: Partial<Drawing>) {
    if (selected == null) return;
    void changeDrawings(list.map((d) => (isSelected(d.id) ? { ...d, ...patch } : d)));
  }

  const isLocked = (d: Drawing) => drawingFlag(drawingSymbol, d, "locked");

  function removeDrawing() {
    if (selected == null || drawingBusy || (selectedDrawing && drawingFlag(drawingSymbol, selectedDrawing, "locked") && !groupIds.length)) return;
    void changeDrawings(removeIds(list, groupIds.length ? groupIds : [selected], isLocked));
    selected = null;
  }

  function addDrawing(d: Drawing) {
    const id = nextDrawingId(list);
    const s = drawingStyles.defaults[d.kind];
    void changeDrawings([...list, { ...d, ...(s && { color: d.color || s.color, width: s.width, dashed: s.dashed }), id }]);
    const keep = stayInTool ? tool : "cursor";
    cancelDrawing();
    tool = keep;
  }

  function pasteDrawing(d: Drawing) {
    if (drawingBusy) return;
    const shift = geo.hi > geo.lo && geo.hi > 0 ? Math.min(0.2, ((geo.hi - geo.lo) * 0.03) / geo.hi) : 0.01;
    const log = geo.scale === "log";
    const copy = copyDrawing(d, list, axisTimes, 3, log ? shift : 0, log ? 0 : (geo.hi - geo.lo) * 0.03);
    cancelDrawing();
    void changeDrawings([...list, copy]);
    selected = copy.id;
  }

  function finishShape(d: Drawing) {
    if (d.kind === "barspattern") {
      const points = barsPatternPoints(candles, axisTimes, d.points[0].t, d.points[1].t);
      if (points.length >= 4) addDrawing({ ...d, points }); else cancelDrawing();
      return;
    }
    if (d.kind === "position") { addDrawing({ ...d, points: positionPoints(d.points, rr.reward) }); return; }
    if (d.kind !== "callout") { addDrawing(d); return; }
    const at = screen(d.points[1]);
    preview = null;
    placed = 0;
    tool = "cursor";
    editing = { point: d.points[0], points: d.points, x: Math.min(at.x, Math.max(PAD.l, width - 220)), y: at.y - 10 };
    inputText = "";
  }

  function editText(d: Drawing) {
    const at = screen(d.points[d.kind === "callout" ? 1 : 0]);
    cancelDrawing();
    editing = { point: d.points[0], id: d.id, x: Math.min(at.x, Math.max(PAD.l, width - 220)), y: at.y - (d.kind === "callout" ? 10 : 16) };
    inputText = d.text;
  }

  function commitText(text: string) {
    const e = editing;
    if (!e) return;
    if (e.id == null) { addDrawing({ id: 0, kind: e.points ? "callout" : "text", points: e.points ?? [e.point], text }); return; }
    void changeDrawings(list.map((d) => (d.id === e.id ? { ...d, text } : d)));
    cancelDrawing();
  }

  function selectDrawing(id: number, all: number[] = []) {
    const d = list.find((x) => x.id === id);
    if (!d) return;
    cancelDrawing();
    showNote(id);
    group = all;
    if (d.kind !== "note") selected = id;
    else { const at = screen(d.points[0]); openNote(d, at.x, at.y); }
  }

  function treeChange(next: Drawing[]) {
    if (!next.some((d) => d.id === selected)) selected = null;
    void changeDrawings(next);
  }

  const styleOf = (d: Drawing): DrawingStyle => ({ color: d.color ?? "", width: d.width || 1, dashed: !!d.dashed });

  function addTemplate(d: Drawing) {
    setDrawingStyles({ ...drawingStyles, templates: saveTemplate(drawingStyles.templates, templateName, styleOf(d)) });
    templateName = "";
  }

  function pixel(e: MouseEvent): Pixel {
    const r = wrap!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function anchor(p: Pixel, snap = magnet): DrawingPoint {
    const at = view.start + (p.x - PAD.l) / geo.step - 0.5;
    const priceAt = geo.price;
    const price = priceAt(p.y);
    return {
      t: Math.round(indexToTime(axisTimes, at)),
      price: snap ? snapPrice(price, candles[Math.round(at)], Math.abs(priceAt(p.y - 12) - price)) : price,
    };
  }

  function screen(p: DrawingPoint): Pixel {
    return { x: geo.x(timeToIndex(axisTimes, p.t)), y: geo.y(p.price) };
  }

  function avwapPath(d: Drawing): Pixel[] {
    return anchoredVwap(candles, d.points[0].t).flatMap((val, i) => (val == null ? [] : [{ x: geo.x(i), y: geo.y(val) }]));
  }

  function positionTargetY(d: Drawing): number {
    return geo.y(positionPoints(d.points, rr.reward)[2].price);
  }

  function positionRight(a: Pixel, b: Pixel): number {
    return Math.max(a.x, b.x, Math.min(a.x, b.x) + 90);
  }

  function onAxis(p: Pixel) {
    return !geo.hidePrice && p.x > width - PAD.r && p.y >= PAD.t && p.y <= PAD.t + geo.priceH;
  }

  function inPlot(p: Pixel) {
    return !geo.hidePrice && p.x >= PAD.l && p.x <= width - PAD.r && p.y >= PAD.t && p.y <= PAD.t + geo.mainH;
  }

  function shapeView(ctx: CanvasRenderingContext2D | null | undefined): ShapeView {
    return { left: PAD.l, right: width - PAD.r, times: axisTimes, measure: (text) => ctx?.measureText(text).width ?? 0 };
  }

  function hitDrawing(p: Pixel, skip: readonly number[] = []) {
    if (hideDrawings) return null;
    const ctx = canvas?.getContext("2d");
    if (ctx) ctx.font = `11px ${getComputedStyle(canvas!).getPropertyValue("--font")}`;
    for (const d of [...list].reverse()) {
      if (drawingFlag(drawingSymbol, d, "hidden") || drawingFlag(drawingSymbol, d, "locked") || !visibleOn(d, intervalCls) || skip.includes(d.id)) continue;
      if (!handles(d.kind) && SHAPE_KINDS.has(d.kind)) {
        if (hitShape(p, drawingShape(d, d.points.map(screen), shapeView(ctx)))) return { drawing: d, endpoint: -1 };
        continue;
      }
      if (stroked(d.kind)) {
        if (d.kind === "brush" ? hitBrush(p, d.points.map(screen), d.width) : hitPolyline(p, d.points.map(screen))) return { drawing: d, endpoint: -1 };
        continue;
      }
      const a = screen(d.points[0]);
      if (d.kind === "hline" && hitTest(p, a)) return { drawing: d, endpoint: -1 };
      if (d.kind === "text" && inPlot(a) && p.x >= a.x - 6 && p.x <= a.x + (ctx?.measureText(d.text).width ?? 0) + 6 && Math.abs(p.y - a.y) <= 12) return { drawing: d, endpoint: -1 };
      if (d.kind === "avwap" && hitPolyline(p, avwapPath(d))) return { drawing: d, endpoint: -1 };
      if (d.kind === "vline" && Math.abs(p.x - a.x) <= 6) return { drawing: d, endpoint: -1 };
      if (d.kind === "hray" && p.x >= a.x - 6 && Math.abs(p.y - a.y) <= 6) return { drawing: d, endpoint: -1 };
      if ((d.kind === "arrowup" || d.kind === "arrowdown") && inBounds(p, pathBounds(markerPath(a, d.kind === "arrowup")), 3)) return { drawing: d, endpoint: -1 };
      if (d.kind === "icon" && inBounds(p, iconBounds(a), 3)) return { drawing: d, endpoint: -1 };
      if (handles(d.kind)) {
        const pts = (d.kind === "position" ? positionPoints(d.points, rr.reward).slice(0, 3) : d.points).map(screen);
        const b = pts[1];
        const c = pts[2] ?? b;
        const right = width - PAD.r;
        if (d.id === selected) {
          for (const [i, point] of pts.entries()) if (segmentDistance(p, point, point) <= 6) return { drawing: d, endpoint: i };
        }
        const left = Math.min(a.x, b.x);
        const hit =
          d.kind === "trend" || d.kind === "arrow" ? hitTest(p, a, b)
          : d.kind === "prange" || d.kind === "drange" || d.kind === "vprofile" ? hitBox(p, a, b)
          : d.kind === "channel" ? channelLines(a, b, c).some(([s, e]) => hitTest(p, s, e))
          : d.kind === "pitchfork" ? pitchforkLines(a, b, c, PAD.l, right).some(([s, e]) => hitTest(p, s, e))
          : d.kind === "measuredmove" ? [[a, b], [b, c], [c, measuredMoveEnd(a, b, c)]].some(([s, e]) => hitTest(p, s, e))
          : d.kind === "fibext" ? p.x >= c.x - 6 && fibExtLevels(d.points[0].price, d.points[1].price, d.points[2].price).some((l) => Math.abs(p.y - geo.y(l.price)) <= 6)
          : SHAPE_LABELS[d.kind] ? shapeSegments(d.kind, pts).some(([s, e]) => hitTest(p, s, e))
          : d.kind === "callout" ? hitCallout(p, a, b, ctx?.measureText(d.text).width ?? 0)
          : d.kind === "ray" ? hitTest(p, a, rayEnd(a, b, PAD.l, right))
          : d.kind === "rect" ? hitBox(p, a, b)
          : d.kind === "gannfan" ? gannFanRays(a, b).some((r) => hitTest(p, a, rayEnd(a, r.through, PAD.l, right)))
          : d.kind === "fibfan" ? fibFanRays(a, b).some((r) => hitTest(p, a, rayEnd(a, r.through, PAD.l, right)))
          : d.kind === "fibtime" ? fibTimeZones(timeToIndex(axisTimes, d.points[0].t), timeToIndex(axisTimes, d.points[1].t)).some((z) => Math.abs(p.x - geo.x(z.index)) <= 6)
          : d.kind === "ellipse" ? hitEllipse(p, a, b)
          : d.kind === "polyline" ? hitPolyline(p, pts)
          : SHAPE_KINDS.has(d.kind) ? hitShape(p, drawingShape(d, pts, shapeView(ctx)))
          : d.kind === "fib" ? p.x >= left - 6 && fibLevels(d.points[0].price, d.points[1].price).some((l) => Math.abs(p.y - geo.y(l.price)) <= 6)
          : p.x >= left - 6 && p.x <= positionRight(a, b) + 6 && p.y >= Math.min(b.y, positionTargetY(d)) - 6 && p.y <= Math.max(b.y, positionTargetY(d)) + 6;
        if (hit) return { drawing: d, endpoint: -1 };
      }
    }
    return null;
  }

  function onDown(e: PointerEvent) {
    priceMenu = null;
    if (e.button !== 0 || geo.n === 0 || (e.target as Element).closest(".exports, .drawing-tools, .note-marker, .note-pop, .pane-tools, .compare-box, input")) return;
    wrap!.focus();
    const p = pixel(e);
    if (!inPlot(p)) {
      if (onAxis(p)) axisY = e.clientY;
      else if (tool === "cursor") { dragX = e.clientX; dragY = e.clientY; }
      else return;
      wrap!.setPointerCapture(e.pointerId);
      return;
    }
    if (drawingBusy) return;
    if (tool === "cursor") {
      wrap!.setPointerCapture(e.pointerId);
      hover = null;
      const line = onmoveorder ? orderLines.find((l) => Math.abs(geo.y(l.price) - p.y) <= 5) : undefined;
      if (line) { orderDrag = { id: line.id, price: line.price }; selected = null; return; }
      const hit = hitDrawing(p);
      if (e.shiftKey) {
        if (hit) {
          group = toggleId(groupIds.length ? groupIds : selected != null ? [selected] : [], hit.drawing.id);
          selected = group.includes(hit.drawing.id) ? hit.drawing.id : (group.at(-1) ?? null);
        } else marquee = { start: p, end: p };
        return;
      }
      const action = pressAction(hit && { id: hit.drawing.id, endpoint: hit.endpoint }, selected, groupIds);
      if (!hit || !groupIds.includes(hit.drawing.id)) group = [];
      if (action === "pan" || !hit) {
        selected = null;
        pressed = hit && { id: hit.drawing.id, start: p };
        dragX = e.clientX; dragY = e.clientY;
      } else if (!hit.drawing.locked) gesture = { start: p, original: hit.drawing, endpoint: hit.endpoint, moved: false, second: false };
      return;
    }
    if (tool === "eraser") {
      wrap!.setPointerCapture(e.pointerId);
      hover = null;
      const hit = hitDrawing(p);
      erasing = hit ? [hit.drawing.id] : [];
      return;
    }
    const point = anchor(p);
    if (!placeable(point.price, geo.scale)) return;
    wrap!.setPointerCapture(e.pointerId);
    hover = null;
    if (tool === "pen" || tool === "brush") {
      preview = { id: 0, kind: tool, points: [point], text: "" };
      gesture = { start: p, original: null, endpoint: -1, moved: false, second: false };
      return;
    }
    if (tool === "hline" || tool === "avwap" || tool === "vline" || tool === "hray" || tool === "arrowup" || tool === "arrowdown" || tool === "pricelabel") { addDrawing({ id: 0, kind: tool, points: [point], text: "" }); return; }
    if (tool === "icon") { addDrawing({ id: 0, kind: "icon", points: [point], text: "", icon: iconGlyph }); return; }
    if (tool === "polyline") {
      preview = preview ? { ...preview, points: [...preview.points.slice(0, -1), point, point] } : { id: 0, kind: "polyline", points: [point, point], text: "" };
      placed = preview.points.length - 1;
      if (preview.points.length > PEN_MAX_POINTS) finishPolyline();
      return;
    }
    if (tool === "note") {
      tool = "cursor";
      noteEdit = { id: null, point: { ...point, t: snapNoteTime(axisTimes, point.t) }, text: "", color: "", x: p.x, y: p.y };
      return;
    }
    if (tool === "text") {
      editing = { point, x: Math.min(p.x, Math.max(PAD.l, width - 220)), y: p.y };
      inputText = "";
      return;
    }
    if (tool === "ruler" || multi(tool)) {
      const kind = tool === "ruler" ? "trend" : (tool as Drawing["kind"]);
      const need = POINT_COUNT[kind] ?? 2;
      if (!preview) {
        preview = { id: 0, kind, points: Array.from({ length: need }, () => point), text: "" };
        placed = 1;
      } else {
        placed = Math.min(placed + 1, need);
        preview = { ...preview, points: preview.points.map((q, i) => (i < placed - 1 ? q : point)) };
      }
      gesture = { start: p, original: null, endpoint: -1, moved: false, second: placed >= need };
      return;
    }
  }

  function extendStroke(p: Pixel) {
    if (!preview || !gesture) return;
    gesture.moved ||= Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) > 3;
    const c = { x: Math.max(PAD.l, Math.min(width - PAD.r, p.x)), y: Math.max(PAD.t, Math.min(PAD.t + geo.mainH, p.y)) };
    const from = screen(preview.points[preview.points.length - 1]);
    if (Math.hypot(c.x - from.x, c.y - from.y) < 1 || preview.points.length >= 2000) return;
    const point = anchor(c);
    if (!placeable(point.price, geo.scale)) return;
    preview = { ...preview, points: [...preview.points, point] };
  }

  function finishStroke() {
    const stroke = preview;
    const moved = gesture?.moved;
    preview = null;
    gesture = null;
    if (!stroke || !moved) return;
    const points = simplifyPath(stroke.points, screen);
    if (points.length < 2) return;
    addDrawing({ ...stroke, points });
    tool = stroke.kind;
  }

  function finishPolyline() {
    if (!preview || preview.kind !== "polyline") return;
    const points = dropRepeats(preview.points.slice(0, -1), screen);
    if (points.length >= 2) addDrawing({ ...preview, points });
    else cancelDrawing();
  }

  function moveDrawing(e: MouseEvent): boolean {
    if (!gesture && !preview) return false;
    const p = pixel(e);
    if (stroked(tool) && preview && !gesture?.original) {
      extendStroke(p);
      hover = null;
      return true;
    }
    const point = anchor(p);
    if (!placeable(point.price, geo.scale)) return true;
    if (gesture) gesture.moved ||= Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) > 3;
    if (gesture?.original) {
      if (!gesture.moved) return true;
      const { original, endpoint, start } = gesture;
      if (endpoint < 0 && groupIds.length > 1 && groupIds.includes(original.id)) {
        const shift = (a: DrawingPoint) => { const old = screen(a); return anchor({ x: old.x + p.x - start.x, y: old.y + p.y - start.y }, false); };
        groupMoved = moveGroup(list, groupIds, shift, isLocked, (price) => placeable(price, geo.scale)) ?? groupMoved;
        hover = null;
        return true;
      }
      const base = original.kind === "position" ? positionPoints(original.points, rr.reward) : original.points;
      const points = base.map((a, i) => {
        if (endpoint >= 0) return i === endpoint ? point : a;
        const old = screen(a);
        return anchor({ x: old.x + p.x - start.x, y: old.y + p.y - start.y }, false);
      });
      if (original.kind === "position" && endpoint >= 0) {
        const t = points[endpoint === 2 ? 2 : 1].t;
        points[1] = { ...points[1], t };
        points[2] = { ...points[2], t };
        if (endpoint === 0) points[3] = { t: point.t, price: base[3].price + point.price - base[0].price };
      }
      if ([...base, ...points].every((a) => placeable(a.price, geo.scale))) preview = { ...original, points };
    } else if (preview) preview = { ...preview, points: preview.points.map((q, i) => (i < placed ? q : point)) };
    hover = null;
    return true;
  }

  function onUp(e: PointerEvent) {
    if (orderDrag) {
      const line = orderLines.find((l) => l.id === orderDrag!.id);
      if (line && Math.abs(geo.y(line.price) - geo.y(orderDrag.price)) > 1) onmoveorder?.(orderDrag.id, orderDrag.price);
      orderDrag = null;
    }
    if (erasing) {
      if (erasing.length) void changeDrawings(removeIds(list, erasing));
      erasing = null;
    }
    if (marquee) {
      const items = hideDrawings ? [] : list.filter((d) => d.kind !== "note" && !drawingFlag(drawingSymbol, d, "hidden") && visibleOn(d, intervalCls)).map((d) => ({ id: d.id, box: pathBounds(d.points.map(screen)) }));
      group = marqueeIds(items, rectBetween(marquee.start, marquee.end));
      selected = group.at(-1) ?? null;
      marquee = null;
    }
    if (gesture) {
      moveDrawing(e);
      if (groupMoved) {
        if (gesture.moved) void changeDrawings(replaceDrawings(list, groupMoved));
        groupMoved = null;
      } else if (gesture.original) {
        if (gesture.moved && preview) void changeDrawings(list.map((d) => d.id === preview!.id ? preview! : d));
        preview = null;
      } else if (stroked(tool)) finishStroke();
      else if (tool === "ruler") cancelDrawing();
      else if (preview && (gesture.second || (gesture.moved && preview.points.length === 2))) finishShape(preview);
      else if (preview && gesture.moved) placed = Math.max(placed, 2);
      gesture = null;
    }
    const click = clickSelects(pressed, pixel(e));
    if (click != null) selected = click;
    pressed = null;
    dragX = null;
    axisY = null;
    if (wrap?.hasPointerCapture(e.pointerId)) wrap.releasePointerCapture(e.pointerId);
  }

  function focusInput(input: HTMLInputElement) { input.focus(); }

  function textKey(e: KeyboardEvent) {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Enter" && editing && inputText.trim() && Array.from(inputText).length <= 200) commitText(inputText);
    else if (e.key === "Escape") cancelDrawing();
    if (!editing) wrap?.focus();
  }

  function drawDrawings(ctx: CanvasRenderingContext2D, v: (name: string) => string) {
    ctx.font = `11px ${v("--font")}`;
    const shown = groupMoved ? replaceDrawings(list, groupMoved) : list;
    const items = [...(hideDrawings ? [] : shown.filter((d) => d.kind !== "note" && !drawingFlag(drawingSymbol, d, "hidden") && visibleOn(d, intervalCls) && !erasing?.includes(d.id) && (!preview || !gesture?.original || d.id !== preview.id))), ...(preview ? [preview] : [])];
    for (const d of items) {
      const a = screen(d.points[0]);
      const two = handles(d.kind);
      const pts = (d.kind === "position" ? positionPoints(d.points, rr.reward).slice(0, 3) : d.points).map(screen);
      const b = two ? pts[1] : a;
      const c = pts[2] ?? b;
      const wide = !["hline", "trend", "rect", "text", "pen", "arrow", "ellipse", "polyline", "brush"].includes(d.kind);
      const path = stroked(d.kind) || d.kind === "polyline" ? pts : null;
      const box = path ? pathBounds(path) : { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
      const bottom = PAD.t + geo.mainH, right = width - PAD.r;
      if (!wide && (box.maxY < PAD.t || box.minY > bottom)) continue;
      if (d.kind !== "hline" && !wide && (box.maxX < PAD.l || box.minX > right)) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD.l, PAD.t, geo.plotW, geo.mainH);
      ctx.clip();
      const sel = isSelected(d.id);
      ctx.strokeStyle = d.color || v(sel ? "--text" : "--muted");
      ctx.fillStyle = d.color || v("--text");
      ctx.lineWidth = (d.width || 1) + (sel ? 1 : 0);
      if (d.dashed) ctx.setLineDash([6, 4]);
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      if (d.kind === "text") {
        ctx.fillText(d.text, a.x, a.y);
        if (sel) ctx.strokeRect(a.x - 2, a.y - 13, ctx.measureText(d.text).width + 4, 16);
      } else if (path && d.kind === "polyline") {
        ctx.lineJoin = "round";
        ctx.beginPath();
        path.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
      } else if (path) {
        if (d.kind === "brush") {
          ctx.globalAlpha = sel ? 0.5 : 0.35;
          ctx.strokeStyle = d.color || v("--accent");
          ctx.lineWidth = brushWidth(d.width);
        }
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(path[0].x, path[0].y);
        for (let i = 1; i < path.length - 1; i++) ctx.quadraticCurveTo(path[i].x, path[i].y, (path[i].x + path[i + 1].x) / 2, (path[i].y + path[i + 1].y) / 2);
        ctx.lineTo(path[path.length - 1].x, path[path.length - 1].y);
        ctx.stroke();
      } else if (d.kind === "avwap") {
        const line = avwapPath(d);
        ctx.strokeStyle = d.color || v("--vwap");
        ctx.beginPath();
        line.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
        if (line.length) ctx.fillText("AVWAP", line[0].x + 3, line[0].y - 3);
      } else if (SHAPE_KINDS.has(d.kind)) {
        const shape = drawingShape(d, pts, shapeView(ctx));
        const trace = (line: Pixel[]) => line.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.globalAlpha = 0.08;
        for (const f of shape.fills) { ctx.beginPath(); trace(f); ctx.fill(); }
        ctx.globalAlpha = 1;
        ctx.lineJoin = "round";
        ctx.beginPath();
        for (const line of shape.lines) trace(line);
        ctx.stroke();
        const fill = ctx.fillStyle;
        for (const b of shape.boxes) {
          ctx.fillStyle = v("--bg");
          ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
          ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
        }
        ctx.fillStyle = fill;
        for (const l of shape.labels) ctx.fillText(l.text, l.x, l.y);
      } else if (d.kind === "rect") {
        ctx.globalAlpha = 0.08;
        ctx.fillRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
        ctx.globalAlpha = 1;
        ctx.strokeRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
      } else if (d.kind === "ellipse") {
        ctx.beginPath();
        ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
        ctx.globalAlpha = 0.08;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.stroke();
      } else if (d.kind === "gannfan" || d.kind === "fibfan") {
        const rays = d.kind === "gannfan" ? gannFanRays(a, b) : fibFanRays(a, b).map((r) => ({ label: String(r.ratio), through: r.through }));
        ctx.beginPath();
        for (const r of rays) {
          const end = rayEnd(a, r.through, PAD.l, right);
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(end.x, end.y);
        }
        ctx.stroke();
        for (const r of rays) ctx.fillText(r.label, r.through.x + 3, r.through.y - 2);
      } else if (d.kind === "fibtime") {
        const zones = fibTimeZones(timeToIndex(axisTimes, d.points[0].t), timeToIndex(axisTimes, d.points[1].t));
        ctx.beginPath();
        for (const z of zones) {
          const x = Math.round(geo.x(z.index)) + 0.5;
          ctx.moveTo(x, PAD.t);
          ctx.lineTo(x, bottom);
        }
        ctx.stroke();
        for (const z of zones) ctx.fillText(String(z.step), geo.x(z.index) + 3, PAD.t + 14);
      } else if (d.kind === "icon") {
        const shape = iconShape(d.icon, a);
        ctx.fillStyle = ctx.strokeStyle = d.color || v("--text");
        ctx.lineWidth = Math.max(2, ctx.lineWidth);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const poly of shape.fill) {
          ctx.beginPath();
          poly.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
          ctx.closePath();
          ctx.fill();
        }
        for (const line of shape.stroke) {
          ctx.beginPath();
          line.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
          ctx.stroke();
        }
        if (shape.text) {
          ctx.font = `bold 15px ${v("--font")}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(shape.text, a.x, a.y + 1);
        }
        if (sel) {
          const box = iconBounds(a);
          ctx.lineWidth = 1;
          ctx.strokeRect(box.minX - 2, box.minY - 2, box.maxX - box.minX + 4, box.maxY - box.minY + 4);
        }
      } else if (d.kind === "fib") {
        for (const l of fibLevels(d.points[0].price, d.points[1].price)) {
          const y = Math.round(geo.y(l.price)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(box.minX, y);
          ctx.lineTo(right, y);
          ctx.stroke();
          ctx.fillText(`${l.ratio} ${num(l.price)}`, box.minX + 3, y - 1);
        }
      } else if (d.kind === "position") {
        const pos = positionLevels(d.points[0].price, d.points[1].price, rr.reward);
        const levels = positionPoints(d.points, rr.reward);
        const r = positionR(levels);
        const targetY = positionTargetY(d);
        const x1 = positionRight(a, b);
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = v("--down");
        ctx.fillRect(box.minX, Math.min(a.y, b.y), x1 - box.minX, Math.abs(a.y - b.y));
        ctx.fillStyle = v("--up");
        ctx.fillRect(box.minX, Math.min(a.y, targetY), x1 - box.minX, Math.abs(a.y - targetY));
        ctx.globalAlpha = 1;
        ctx.fillStyle = v("--text");
        for (const [y, label] of [[a.y, `${pos.long ? "Long" : "Short"} ${num(d.points[0].price)}`], [b.y, `Stop ${num(d.points[1].price)} (${num(pos.riskPct, 2)}%) ${+r.stop.toFixed(2)}R`], [targetY, `${+r.target.toFixed(2)}R ${num(levels[2].price)}`]] as const) {
          ctx.beginPath();
          ctx.moveTo(box.minX, y);
          ctx.lineTo(x1, y);
          ctx.stroke();
          ctx.fillText(label, box.minX + 3, y - 2);
        }
      } else if (d.kind === "vline") {
        ctx.beginPath();
        ctx.moveTo(Math.round(a.x) + 0.5, PAD.t);
        ctx.lineTo(Math.round(a.x) + 0.5, bottom);
        ctx.stroke();
      } else if (d.kind === "hray") {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(right, a.y);
        ctx.stroke();
        ctx.fillText(num(d.points[0].price), a.x + 3, a.y - 2);
      } else if (d.kind === "vprofile") {
        const clampIndex = (t: number) => Math.max(0, Math.min(geo.n - 1, Math.round(timeToIndex(times, t))));
        const [i0, i1] = [clampIndex(Math.min(d.points[0].t, d.points[1].t)), clampIndex(Math.max(d.points[0].t, d.points[1].t))];
        drawProfile(ctx, geo, i0, i1, v);
        ctx.strokeRect(box.minX, box.minY, Math.max(1, box.maxX - box.minX), Math.max(1, box.maxY - box.minY));
      } else if (d.kind === "prange" || d.kind === "drange") {
        const m = rulerMeasurement(d.points[0], d.points[1], axisTimes);
        const x0 = box.minX, x1 = box.maxX;
        const y0 = d.kind === "drange" ? PAD.t : box.minY, y1 = d.kind === "drange" ? bottom : box.maxY;
        const fill = ctx.fillStyle;
        ctx.globalAlpha = 0.1;
        ctx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
        ctx.globalAlpha = 1;
        ctx.beginPath();
        if (d.kind === "prange") {
          ctx.moveTo(x0, a.y); ctx.lineTo(x1, a.y);
          ctx.moveTo(x0, b.y); ctx.lineTo(x1, b.y);
          ctx.moveTo((x0 + x1) / 2, a.y); ctx.lineTo((x0 + x1) / 2, b.y);
        } else {
          ctx.moveTo(a.x, y0); ctx.lineTo(a.x, y1);
          ctx.moveTo(b.x, y0); ctx.lineTo(b.x, y1);
          ctx.moveTo(a.x, (a.y + b.y) / 2); ctx.lineTo(b.x, (a.y + b.y) / 2);
        }
        ctx.stroke();
        ctx.fillStyle = fill;
        const sign = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}`;
        const label = d.kind === "prange" ? `${sign(m.delta)} (${sign(m.percent)}%)` : `${m.bars} bars · ${m.elapsed}`;
        ctx.fillText(label, x0 + 3, d.kind === "prange" ? box.minY - 2 : Math.max(PAD.t + 14, (a.y + b.y) / 2 - 3));
      } else if (d.kind === "channel" || d.kind === "pitchfork") {
        const lines = d.kind === "channel" ? channelLines(a, b, c) : pitchforkLines(a, b, c, PAD.l, right);
        if (d.kind === "channel") {
          ctx.globalAlpha = 0.07;
          ctx.beginPath();
          ctx.moveTo(lines[0][0].x, lines[0][0].y);
          ctx.lineTo(lines[0][1].x, lines[0][1].y);
          ctx.lineTo(lines[1][1].x, lines[1][1].y);
          ctx.lineTo(lines[1][0].x, lines[1][0].y);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.beginPath();
        for (const [s, e] of lines) { ctx.moveTo(s.x, s.y); ctx.lineTo(e.x, e.y); }
        ctx.stroke();
      } else if (d.kind === "measuredmove") {
        const e = measuredMoveEnd(a, b, c);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(e.x, e.y);
        ctx.stroke();
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
        ctx.restore();
        ctx.fillText(num(geo.price(e.y)), e.x + 4, e.y - 3);
      } else if (d.kind === "fibext") {
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
        ctx.restore();
        for (const l of fibExtLevels(d.points[0].price, d.points[1].price, d.points[2].price)) {
          const y = Math.round(geo.y(l.price)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(c.x, y);
          ctx.lineTo(right, y);
          ctx.stroke();
          ctx.fillText(`${l.ratio} ${num(l.price)}`, c.x + 3, y - 1);
        }
      } else if (SHAPE_LABELS[d.kind]) {
        if (d.kind === "xabcd") {
          ctx.globalAlpha = 0.1;
          for (const tri of [pts.slice(0, 3), pts.slice(2, 5)]) {
            ctx.beginPath();
            tri.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
        ctx.beginPath();
        pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        if (d.kind === "headshoulders") {
          const [s, e] = necklineEnds(pts);
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(e.x, e.y);
        }
        ctx.stroke();
        ctx.textAlign = "center";
        const ratios = patternRatios(d.kind, d.points.map((q) => q.price));
        if (ratios.length) {
          ctx.save();
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          for (const r of ratios) { ctx.moveTo(pts[r.from].x, pts[r.from].y); ctx.lineTo(pts[r.to].x, pts[r.to].y); }
          ctx.stroke();
          ctx.restore();
        }
        for (const r of ratios) ctx.fillText(num(r.ratio, 3), (pts[r.from].x + pts[r.to].x) / 2, (pts[r.from].y + pts[r.to].y) / 2 - 2);
        SHAPE_LABELS[d.kind]!.forEach((label, k) => {
          const at = pointLabel(pts, k);
          ctx.textBaseline = at.above ? "bottom" : "top";
          if (label) ctx.fillText(label, at.x, at.y);
        });
      } else if (d.kind === "callout") {
        const { box, tail } = calloutGeometry(a, b, ctx.measureText(d.text).width);
        const fill = ctx.fillStyle;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(tail.x, tail.y);
        ctx.stroke();
        ctx.fillStyle = v("--bg");
        ctx.fillRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
        ctx.strokeRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
        ctx.fillStyle = fill;
        ctx.textBaseline = "middle";
        ctx.fillText(d.text, box.minX + 6, b.y);
      } else if (d.kind === "arrowup" || d.kind === "arrowdown") {
        ctx.fillStyle = d.color || v(d.kind === "arrowup" ? "--up" : "--down");
        ctx.beginPath();
        markerPath(a, d.kind === "arrowup").forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fill();
        if (sel) ctx.stroke();
      } else {
        if (d.kind === "arrow") {
          const [l, r] = arrowHead(a, b);
          ctx.beginPath();
          ctx.moveTo(l.x, l.y);
          ctx.lineTo(b.x, b.y);
          ctx.lineTo(r.x, r.y);
          ctx.stroke();
        }
        const end = d.kind === "ray" ? rayEnd(a, b, PAD.l, right) : b;
        ctx.beginPath();
        ctx.moveTo(d.kind === "hline" ? PAD.l : a.x, a.y);
        ctx.lineTo(d.kind === "hline" ? right : end.x, end.y);
        ctx.stroke();
      }
      if (two && sel) for (const p of pts) { ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill(); }
      if (tool === "ruler" && d === preview) {
        const label = rulerMeasurement(d.points[0], d.points[1], axisTimes).label;
        const x = Math.max(PAD.l + 3, Math.min(b.x, right - ctx.measureText(label).width - 3));
        const y = Math.max(PAD.t + 16, Math.min(b.y - 6, bottom));
        ctx.fillStyle = v("--bg");
        ctx.fillRect(x - 2, y - 14, ctx.measureText(label).width + 4, 16);
        ctx.fillStyle = v("--text");
        ctx.fillText(label, x, y);
      }
      ctx.restore();
      if (d.kind === "hline") axisTag(ctx, a.y, geo.label(d.points[0].price), d.color || v("--muted"), v("--bg"));
    }
    if (marquee) {
      const r = rectBetween(marquee.start, marquee.end);
      ctx.save();
      ctx.strokeStyle = v("--accent");
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY);
      ctx.restore();
    }
  }

  function onMove(e: MouseEvent) {
    const at = pixel(e);
    plusY = tool === "cursor" && axisY == null && !priceMenu && onAxis(at) ? at.y : null;
    if (axisY != null) {
      manual = stretchRange(geo.lo, geo.hi, geo.scale, Math.exp((e.clientY - axisY) * 0.006));
      axisY = e.clientY;
      hover = null;
      return;
    }
    if (orderDrag) {
      const to = anchor(pixel(e), false).price;
      if (Number.isFinite(to) && to > 0) orderDrag = { ...orderDrag, price: to };
      hover = null;
      return;
    }
    if (erasing) {
      const hit = hitDrawing(pixel(e), erasing);
      if (hit) erasing = [...erasing, hit.drawing.id];
      hover = null;
      return;
    }
    if (marquee) {
      marquee = { ...marquee, end: pixel(e) };
      hover = null;
      return;
    }
    if (moveDrawing(e)) return;
    if (tool !== "cursor" || (e.target instanceof Element && e.target.closest(".drawing-tools, .pane-tools, input"))) { hover = null; return; }
    if (dragX != null) {
      if (clickSelects(pressed, at) == null) pressed = null;
      if (view.start + (dragX - e.clientX) / geo.step < 0) onolder?.();
      view = pan(view, geo.n, (dragX - e.clientX) / geo.step);
      if (manual) manual = shiftRange(geo.lo, geo.hi, geo.scale, (prefs.invert_scale ? dragY - e.clientY : e.clientY - dragY) / geo.priceH);
      dragX = e.clientX;
      dragY = e.clientY;
      hover = null;
      emitWindow();
      return;
    }
    const r = wrap!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const ly = e.clientY - r.top;
    if (!(e.target as Element).closest(".legend-tools")) {
      const near = (room: number) => legendHits.find((h) => x >= h.x - 2 && x <= h.x + h.w + room && ly >= h.y - 3 && ly <= h.y + 13);
      legendHover = near(2) ?? near(76) ?? null;
    }
    if (geo.n === 0 || x < PAD.l || x > width - PAD.r) {
      hover = null;
      return;
    }
    hover = Math.max(geo.i0, Math.min(geo.j1, Math.floor(view.start + (x - PAD.l) / geo.step)));
  }

  function onKey(e: KeyboardEvent) {
    if ((e.target as Element).closest("input, textarea, select, [contenteditable]")) return;
    if (!chart) return;
    if (replay && (["ArrowLeft", "ArrowRight", " "].includes(e.key) || (e.key === "Escape" && tool === "cursor" && selected == null))) return;
    let handled = true;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === "z") { cancelDrawing(); void changeDrawings(e.shiftKey ? "redo" : "undo"); }
    else if (mod && !e.shiftKey && key === "c" && selectedDrawing) clipboard = selectedDrawing;
    else if (mod && !e.shiftKey && key === "v" && clipboard) pasteDrawing(clipboard);
    else if (mod && !e.shiftKey && key === "d" && selectedDrawing) pasteDrawing(selectedDrawing);
    else if ((e.key === "Delete" || e.key === "Backspace") && selected != null) removeDrawing();
    else if (e.key === "Enter" && tool === "polyline" && preview) finishPolyline();
    else if (e.key === "Escape" && priceMenu) priceMenu = null;
    else if (e.key === "Escape" && (tool !== "cursor" || selected != null)) { cancelDrawing(); selected = null; hover = null; }
    else if (e.key === "Escape" && maxPane) maxPane = null;
    else handled = false;
    if (handled) { e.preventDefault(); e.stopPropagation(); return; }

    if (geo.n === 0 || e.ctrlKey || e.altKey || e.metaKey) return;
    const anchor = hover == null ? 1 : (hover + 0.5 - view.start) / view.count;
    if (e.key === "ArrowLeft") hover = hover == null ? geo.i1 : Math.max(0, hover - 1);
    else if (e.key === "ArrowRight") hover = hover == null ? geo.i0 : Math.min(axisTimes.length - 1, hover + 1);
    else if (e.key === "Escape") hover = null;
    else if (e.key === "+" || e.key === "=") view = zoom(view, geo.n, 1 / 1.25, anchor);
    else if (e.key === "-") view = zoom(view, geo.n, 1.25, anchor);
    else if (e.key === "0") resetView();
    else if (e.key === "End") { hover = null; glide(latest(view, geo.n)); }
    else return;
    if (hover != null) {
      view = reveal(view, geo.n, hover);
      hover = Math.min(hover, geo.j1);
    }
    emitWindow();
    e.preventDefault();
    if (/^[-+=0]$/.test(e.key)) e.stopPropagation();
  }

  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  function flash(kind: "image" | "csv" | "file") {
    copied = kind;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (copied = null), 900);
  }

  function copyCsv() {
    navigator.clipboard.writeText(candlesCsv(chart?.candles ?? [])).then(() => flash("csv"), console.warn);
  }

  export const railTools = toolRail;

  export function chartPng(): Promise<Blob> | null {
    if (!canvas || !hoverCanvas) return null;
    hover = null;
    draw();
    const out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = getComputedStyle(canvas).getPropertyValue("--bg").trim();
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, 0, 0);
    ctx.drawImage(hoverCanvas, 0, 0);
    return new Promise<Blob>((ok, fail) => out.toBlob((b) => (b ? ok(b) : fail(new Error("toBlob failed")))));
  }

  function copyImage() {
    const png = chartPng();
    if (png) navigator.clipboard.write([new ClipboardItem({ "image/png": png })]).then(() => flash("image"), console.warn);
  }

  export function saveImage(): boolean {
    const png = chartPng();
    if (!png || !candles.length) return false;
    const name = `${(chart?.meta.symbol ?? "chart").replace(/[^\w.^=-]/g, "_")}-${new Date().toISOString().slice(0, 10)}.png`;
    png.then((b) => {
      saveBlob(b, name);
      flash("file");
    }, console.warn);
    return true;
  }

  const tip = $derived.by(() => {
    if (hover == null || !chart || !candles[hover]) return null;
    const c = candles[hover];
    const x = geo.x(hover);
    const left = x > width / 2;
    const pats = show?.patterns ? (patternsAt.get(hover) ?? []) : [];
    const chartPats = show?.chart_patterns ? chartPatterns.filter((p) => p.points[0].t <= c.t && c.t <= p.points[p.points.length - 1].t) : [];
    return { c, x, left, ext: isExtendedSession(sessions[hover]), pats, chartPats, or: orMarks.filter((m) => m.i === hover), earn: earningsAt.get(hover), grades: ratingsAt.get(hover) ?? [], heads: newsAt.get(hover) ?? [], div: dividendsAt.get(hover), split: splitsAt.get(hover), ins: isHidden("insiders") ? [] : (auto.insidersAt.get(hover) ?? []) };
  });
</script>

{#snippet drawActions()}
  <button aria-label="Undo" aria-pressed={false} title="Undo (Ctrl+Z); redo (Ctrl+Shift+Z)" disabled={!history.past.length || drawingBusy} onclick={() => { cancelDrawing(); void changeDrawings("undo"); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg></button>
  <button aria-label="Delete" aria-pressed={false} title="Delete (Delete / Backspace)" disabled={selected == null || drawingBusy || !!selectedDrawing?.locked} onclick={removeDrawing}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>
  <button aria-label="Stay in tool" aria-pressed={stayInTool} title={hk("Stay in tool: keep the drawing tool armed after each drawing", "stay_in_tool")} onclick={toggleStayInTool}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5zM12 15v2" /></svg></button>
  <button aria-label="Magnet" aria-pressed={magnet} title={hk("Magnet: snap new points and dragged endpoints to the open, high, low or close", "magnet")} onclick={toggleMagnet}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4" /></svg></button>
  <button aria-label="Hide drawings" aria-pressed={hideDrawings} title={hk("Hide all drawings", "hide_drawings")} onclick={toggleHideDrawings}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 4l16 16" /></svg></button>
  <button aria-label="Object tree" aria-pressed={treeOpen} title={hk("List, select, show, hide, lock and delete this chart's drawings", "object_tree")} onclick={() => (treeOpen = !treeOpen)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" /></svg></button>
{/snippet}

{#snippet exportButtons()}
  <button title={hk("Copy chart image", "copy_image")} aria-label="Copy chart image" onclick={copyImage}>
    {#if copied === "image"}{@render doneIcon()}{:else}<svg class="swap" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="M21 16l-5-5-8 8" /></svg>{/if}
  </button>
  <button title={hk("Save chart image…", "save_image")} aria-label="Save chart image" onclick={saveImage}>
    {#if copied === "file"}{@render doneIcon()}{:else}<svg class="swap" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>{/if}
  </button>
  <button title={hk("Copy candles as CSV", "copy_csv")} aria-label="Copy candles as CSV" onclick={copyCsv}>
    {#if copied === "csv"}{@render doneIcon()}{:else}<svg class="swap" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h8" /></svg>{/if}
  </button>
  {#snippet doneIcon()}<svg class="swap" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{/snippet}
  {#if !barControls}
    <button title={hk("Go to date", "go_to_date")} aria-label="Go to date" aria-pressed={gotoOpen} onclick={() => (gotoOpen = !gotoOpen)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
    </button>
    <button title={hk("Compare with other symbols", "compare")} aria-label="Compare with other symbols" aria-pressed={compareOpen || compare.symbols.length > 0} onclick={() => (compareOpen = !compareOpen)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l5-6 4 3 8-9M3 21l6-4 5 2 6-5" /></svg>
    </button>
  {/if}
  <button title={hk(`Left price scale: ${LEFT_LABELS[panes.left]} (click to change)`, "left_scale")} aria-label="Left price scale: {LEFT_LABELS[panes.left]}" aria-pressed={panes.left !== "off"} onclick={cycleLeft}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v18M9 7h4M9 12h7M9 17h4" /></svg>
  </button>
  {#if manual}
    <button title={hk("Auto price scale (double-click the price axis)", "auto_scale")} aria-label="Auto price scale" onclick={() => (manual = null)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" /></svg>
    </button>
  {/if}
  {#if !isFull(view, candles.length)}
    <button title={hk("Reset zoom (double-click)", "reset_zoom")} aria-label="Reset zoom" onclick={resetView}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
    </button>
  {/if}
{/snippet}

{#snippet toolRail()}
  {#if chart}
    <DrawingStrip docked {tool} keybinds={keybinds ?? undefined} onpick={chooseTool}>{@render drawActions()}</DrawingStrip>
  {/if}
  {#if candles.length}
    <div class="rail-group" role="group" aria-label="Chart actions">{@render exportButtons()}</div>
  {/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="chart"
  class:dragging={dragX != null}
  bind:this={wrap}
  tabindex="0"
  role="img"
  aria-label={chart ? `${chart.meta.symbol} ${chart.range} chart` : "chart"}
  onpointerdown={onDown}
  onpointermove={onMove}
  onpointerup={onUp}
  onpointercancel={cancelDrawing}
  onpointerleave={() => { hover = null; plusY = null; legendHover = null; }}
  oncontextmenu={(e) => {
    if ((e.target as Element).closest("input, textarea, select, .price-menu")) return;
    e.preventDefault();
    const p = pixel(e);
    if (geo.n > 0 && (inPlot(p) || onAxis(p))) openPriceMenu(p);
  }}
  ondblclick={(e) => {
    if ((e.target as Element).closest(".exports, .drawing-tools, .pane-tools, input")) return;
    if (tool === "polyline" && preview) { finishPolyline(); return; }
    const head = paneHead(pixel(e));
    if (head) maxPane = maxPane && head.ids.includes(maxPane as PaneId) ? null : head.ids[0];
    else if (onAxis(pixel(e))) manual = null;
    else if (tool === "cursor" && (selectedDrawing?.kind === "text" || selectedDrawing?.kind === "callout")) editText(selectedDrawing);
    else if (tool === "cursor" && selected == null) resetView();
  }}
  onkeydown={onKey}
>
  <canvas bind:this={canvas} style:width="{width}px" style:height="{height}px"></canvas>
  <canvas bind:this={hoverCanvas} style:width="{width}px" style:height="{height}px"></canvas>
  {#if chart}
    {#if !barControls}<DrawingStrip {tool} keybinds={keybinds ?? undefined} onpick={chooseTool}>{@render drawActions()}</DrawingStrip>{/if}
    <div class="drawing-bar">
    {#if tool === "icon" || selectedDrawing?.kind === "icon"}
      <div class="drawing-tools drawing-style" role="toolbar" aria-label="Icon">
        {#each ICONS as item}
          <button aria-label={item.label} title={item.label} aria-pressed={(tool === "icon" ? iconGlyph : selectedDrawing?.icon) === item.icon} disabled={tool !== "icon" && (drawingBusy || !!selectedDrawing?.locked)} onclick={() => { if (tool === "icon") iconGlyph = item.icon; else restyle({ icon: item.icon }); }}>{item.glyph}</button>
        {/each}
      </div>
    {/if}
    {#if selectedDrawing}
      {@const d = selectedDrawing}
      {@const def = drawingStyles.defaults[d.kind]}
      <div class="drawing-tools drawing-style" role="toolbar" aria-label="Drawing style">
        {#each DRAWING_COLORS as color}
          <button class="swatch color-box" aria-label={color ? `Color ${color}` : "Default color"} aria-pressed={(d.color ?? "") === color} disabled={drawingBusy} style:--swatch={color || "var(--muted)"} onclick={() => restyle({ color })}></button>
        {/each}
        <select aria-label="Line width" title="Line width" value={d.width || 1} disabled={drawingBusy} onchange={(e) => restyle({ width: clampWidth(Number(e.currentTarget.value)) })}>
          {#each WIDTHS as w}<option value={w}>{w}px</option>{/each}
        </select>
        <button class="btn icon" title="Dashed line" aria-label="Dashed" aria-pressed={!!d.dashed} disabled={drawingBusy} onclick={() => restyle({ dashed: !d.dashed })}><Icon name="dash" /></button>
        <span class="sep" aria-hidden="true"></span>
        <button aria-label="Save as default for this tool" aria-pressed={!!def && def.color === (d.color ?? "") && def.width === (d.width || 1) && def.dashed === !!d.dashed} title="New drawings of this tool start with this style" onclick={() => setDrawingStyles({ ...drawingStyles, defaults: { ...drawingStyles.defaults, [d.kind]: styleOf(d) } })}>Default</button>
        <button aria-label="Style templates" aria-pressed={stylesOpen} aria-expanded={stylesOpen} title="Style templates" onclick={() => (stylesOpen = !stylesOpen)}>Templates</button>
        <button aria-label="Visible on intervals" aria-pressed={!!d.visible?.length} aria-expanded={visibleOpen} title="Choose the candle intervals this drawing shows on" onclick={() => (visibleOpen = !visibleOpen)}>Intervals</button>
        <div class="btn-group">
        {#if d.kind === "text" || d.kind === "callout"}
          <button class="btn icon" aria-label="Edit text" title="Edit text (double-click)" disabled={drawingBusy} onclick={() => editText(d)}><Icon name="edit" /></button>
        {/if}
        <button class="btn icon" aria-label="Clone" title="Clone (Ctrl+D); copy and paste with Ctrl+C and Ctrl+V" disabled={drawingBusy || list.length >= 200} onclick={() => pasteDrawing(d)}><Icon name="copy" /></button>
        <button class="btn icon" aria-label="Lock" aria-pressed={!!d.locked} title="Lock: locked drawings cannot be moved or deleted" disabled={drawingBusy} onclick={() => restyle({ locked: !d.locked })}><Icon name="lock" /></button>
        </div>
      </div>
      {#if visibleOpen}
        <div class="drawing-tools drawing-style" role="group" aria-label="Visible on">
          <span class="label">Visible on</span>
          <button aria-pressed={!d.visible?.length} disabled={drawingBusy} onclick={() => restyle({ visible: undefined })}>All intervals</button>
          {#each INTERVAL_CLASSES as c}
            <button aria-pressed={!!d.visible?.includes(c.cls)} disabled={drawingBusy} onclick={() => restyle({ visible: toggleVisible(d.visible, c.cls) })}>{c.label}</button>
          {/each}
          {#if !visibleOn(d, intervalCls)}<span class="label">Hidden on this interval</span>{/if}
        </div>
      {/if}
      {#if stylesOpen}
        <div class="drawing-tools drawing-style" role="group" aria-label="Style templates">
          {#each drawingStyles.templates as t (t.name)}
            <button class="template" aria-label="Apply template {t.name}" disabled={drawingBusy} style:--swatch={t.color || "var(--muted)"} onclick={() => restyle({ color: t.color, width: t.width, dashed: t.dashed })}>{t.name}</button>
            <button class="btn icon" aria-label="Delete template {t.name}" title="Delete template" onclick={() => setDrawingStyles({ ...drawingStyles, templates: drawingStyles.templates.filter((x) => x.name !== t.name) })}><Icon name="close" /></button>
          {/each}
          <input aria-label="Template name" placeholder="Template name" maxlength="40" bind:value={templateName} onkeydown={(e) => { if (e.key === "Enter") addTemplate(d); }} />
          <button disabled={!templateName.trim() || (drawingStyles.templates.length >= MAX_TEMPLATES && !drawingStyles.templates.some((x) => x.name === templateName.trim()))} title="Save the current style under this name" onclick={() => addTemplate(d)}>Save style</button>
        </div>
      {/if}
    {/if}
    {#if treeOpen}
      <DrawingTree symbol={drawingSymbol} {list} {selected} interval={intervalCls} busy={drawingBusy} onselect={selectDrawing} onchange={treeChange} onclose={() => { treeOpen = false; wrap?.focus(); }} />
    {/if}
    </div>
  {/if}
  {#if candles.length && !geo.hidePrice}
    <div class="axis-grip" style:top="{PAD.t}px" style:width="{PAD.r}px" style:height="{geo.priceH}px"></div>
  {/if}
  {#if candles.length && legendHover}
    {@const h = legendHover}
    {@const off = isHidden(h.key)}
    <div class="pane-tools legend-tools" role="toolbar" aria-label="Indicator" style:left="{h.x + h.w + 4}px" style:top="{h.y - 3}px">
      <button title={off ? "Show" : "Hide"} aria-label={off ? "Show indicator" : "Hide indicator"} aria-pressed={off} onclick={() => setHidden(h.key, !off)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={off ? "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 4l16 16" : "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"} /></svg>
      </button>
      <button title="Settings" aria-label="Indicator settings" onclick={() => legendEdit(h.key)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></svg>
      </button>
      <button title="Remove" aria-label="Remove indicator" onclick={() => legendRemove(h.key)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  {/if}
  {#if candles.length}
    {#each paneTools as p, k (p.ids.join())}
      {@const id = p.ids[0]}
      {@const name = p.ids.map((s) => paneName(s)).join(" + ")}
      {@const maxed = maxPane != null && p.ids.includes(maxPane)}
      <div class="pane-tools" class:maxed role="toolbar" aria-label="{name} pane" style:top="{p.top + 6}px" style:right="{PAD.r + 4}px">
        {#if id !== "price" && !geo.hidePrice}
          <button title="Move {name} up" aria-label="Move {name} pane up" disabled={k <= 1} onclick={() => layoutPanes(movePane(layout, id, -1, paneOn))}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
          </button>
          <button title="Move {name} down" aria-label="Move {name} pane down" disabled={k === paneTools.length - 1} onclick={() => layoutPanes(movePane(layout, id, 1, paneOn))}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </button>
          {#if p.ids.length === 1}
            <button title="Merge {name} into the {k === 1 ? 'price pane' : 'pane above'} on its own scale" aria-label="Merge {name} pane into the {k === 1 ? 'price pane' : 'pane above'}" onclick={() => layoutPanes(mergeUp(layout, id, paneOn))}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16M12 20V9M8 13l4-4 4 4" /></svg>
            </button>
          {/if}
        {/if}
        {#if p.ids.length > 1}
          <button title="Unmerge {name}" aria-label="Unmerge {name}" onclick={() => layoutPanes(unmerge(layout, id))}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M12 3v5M9 6l3 3 3-3M12 21v-5M9 18l3-3 3 3" /></svg>
          </button>
        {/if}
        {#if p.ids.length === 1 && byKey.has(id)}
          <button title="Remove {name}" aria-label="Remove {name} study" onclick={() => removeInstance(id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        {/if}
        <button title={maxed ? "Restore panes (Escape)" : `Maximize ${name} (double-click a lower pane's header)`} aria-label={maxed ? "Restore panes" : `Maximize ${name} pane`} aria-pressed={maxed} onclick={() => (maxPane = maxed ? null : id)}>
          {#if maxed}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" /></svg>
          {:else}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
          {/if}
        </button>
      </div>
    {/each}
  {/if}
  {#if candles.length && geo.sizes}
    {#each geo.slots as s, k (s.ids.join())}
      {@const name = s.ids.map((x) => paneName(x)).join(" + ")}
      <div class="pane-border" role="separator" tabindex="0" aria-orientation="horizontal" aria-label="Resize {name} pane" aria-valuenow={Math.round(geo.sizes.sizes[k + 1])} title="Drag to resize {name}; arrow keys nudge it, double-click resets all pane heights" style:top="{s.top - 3}px" style:left="{PAD.l}px" style:right="{PAD.r}px" onpointerdown={(e) => borderDown(e, k + 1)} onpointermove={borderMove} onpointerup={borderUp} onpointercancel={borderUp} onkeydown={(e) => borderKey(e, k + 1)} ondblclick={(e) => { e.stopPropagation(); setPanes({ ...layout, heights: undefined }); }}></div>
    {/each}
  {/if}
  {#if candles.length && !atLatest(view, candles.length)}
    <button class="jump-latest" title="Jump to latest bar (End)" aria-label="Jump to latest bar" style:right="{PAD.r + 6}px" style:bottom="{PAD.b + 6}px" onpointerdown={(e) => e.stopPropagation()} onclick={jumpLatest}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l6 6-6 6M13 6l6 6-6 6" /></svg>
    </button>
  {/if}
  {#if loadingOlder}
    <div class="older-note" role="status">Loading older candles…</div>
  {/if}
  {#if footNote}
    <div class="older-note foot-note" role="status" style:left="{PAD.l + 8}px" style:right="{PAD.r + 8}px" style:top="{PAD.t + geo.priceH - 26}px"><span>{footNote}</span></div>
  {/if}
  {#if staleNote}
    <div class="stale-note" role="status">{staleNote}</div>
  {/if}
  {#if liquidity?.draw && !isHidden("liq_draw") && !geo.hidePrice}
    {@const d = liquidity.draw}
    <div class="liq-draw" role="group" aria-label="Draw on liquidity" style:left="{PAD.l + 8}px" style:top="{PAD.t + geo.priceH - (staleNote ? 44 : 8)}px">
      <strong class={d.direction === "mixed" ? "" : d.direction}>{d.direction === "up" ? "▲ Likely up" : d.direction === "down" ? "▼ Likely down" : "• Mixed"}</strong>
      {#each d.reasons as r (r.text)}
        <div><span class={r.vote > 0 ? "up" : r.vote < 0 ? "down" : ""}>{r.vote > 0 ? "▲" : r.vote < 0 ? "▼" : "•"}</span> {r.text}</div>
      {/each}
      <div>Above: {d.above.map((l) => `${l.label} ${num(l.price)}`).join(", ") || "none untouched"}</div>
      <div>Below: {d.below.map((l) => `${l.label} ${num(l.price)}`).join(", ") || "none untouched"}</div>
      <div>A guide, not a signal. The call is yours.</div>
    </div>
  {/if}
  {#if countdown}
    <div class="countdown" title="Time until this candle closes">{countdown}</div>
  {/if}
  {#each noteMarks as m (m.d.id)}
    <button class="note-marker" aria-label={`Note: ${noteTitle(m.d.text)}`} title={m.d.text.slice(0, 300)} style:left="{m.x}px" style:top="{m.y}px" style:--note={m.d.color || "var(--accent)"} onclick={() => openNote(m.d, m.x, m.y)}></button>
  {/each}
  {#if noteEdit && !geo.hidePrice}
    <div class="note-pop" role="dialog" aria-label="Note" style:left="{Math.max(4, Math.min(noteEdit.x + 10, width - 244))}px" style:top="{Math.max(4, Math.min(noteEdit.y + 10, height - 170))}px">
      <!-- svelte-ignore a11y_autofocus -->
      <textarea aria-label="Note text" rows="5" maxlength={NOTE_MAX} autofocus bind:value={noteEdit.text} onkeydown={(e) => { if (e.key === "Escape") { e.stopPropagation(); noteEdit = null; } }}></textarea>
      <div class="note-actions">
        <button aria-label="Note color" title="Note color" class="swatch color-box" style:--swatch={noteEdit.color || "var(--accent)"} onclick={() => (notePicking = true)}></button>
        <button class="btn" onclick={saveNote} disabled={drawingBusy || !noteEdit.text.trim()}>Save</button>
        {#if noteEdit.id != null}<button class="btn icon danger" title="Delete note" aria-label="Delete note" onclick={deleteNote} disabled={drawingBusy}><Icon name="trash" /></button>{/if}
        <button class="btn icon end" title="Close (Escape)" aria-label="Close note" onclick={() => (noteEdit = null)}><Icon name="close" /></button>
      </div>
    </div>
    {#if notePicking}
      <ColorPicker label="Note color" value={noteEdit.color} presets={MAIN_PRESETS} onchange={(hex) => { if (noteEdit) noteEdit.color = hex; }} onreset={() => { if (noteEdit) noteEdit.color = ""; notePicking = false; }} onclose={() => (notePicking = false)} />
    {/if}
  {/if}
  {#if plusY != null && geo.n > 0}
    <span class="axis-price" style:left="{width - PAD.r + 2}px" style:top="{plusY - 9}px" style:width="{PAD.r - 4}px">{priceText(geo.price(plusY))}</span>
    <button class="axis-plus" aria-label="Price actions" title="Alert, level, paper order or copy at this price" style:left="{width - PAD.r + 2}px" style:top="{plusY - 9}px" onpointerdown={(e) => e.stopPropagation()} onclick={() => openPriceMenu({ x: width - PAD.r, y: plusY! })}>+</button>
  {/if}
  {#if priceMenu}
    <div class="price-menu" role="menu" tabindex="-1" aria-label="Price actions" style:left="{Math.max(4, Math.min(priceMenu.x, width - 212))}px" style:top="{Math.max(4, Math.min(priceMenu.y, height - 8 - menuItems.length * 24))}px" onpointerdown={(e) => e.stopPropagation()} onpointermove={(e) => e.stopPropagation()}>
      {#each menuItems as item (item.label)}
        <button role="menuitem" disabled={item.action.id === "level" && drawingBusy} onclick={() => runPriceAction(item.action)}>{item.label}</button>
      {/each}
    </div>
  {/if}
  {#if editing}
    <input class="drawing-input" aria-label="Drawing text" maxlength="200" style:left={`${editing.x}px`} style:top={`${editing.y}px`} bind:value={inputText} onkeydown={textKey} use:focusInput />
  {/if}
  {#if candles.length && !barControls}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="exports"
      onpointermove={(e) => {
        e.stopPropagation();
        hover = null;
      }}
    >
      {@render exportButtons()}
    </div>
  {/if}
  {#if compareOpen}
    <div class="compare-box" role="group" aria-label="Compare symbols">
      <input
        aria-label="Compare symbol"
        placeholder="Add symbol"
        maxlength="15"
        bind:value={compareInput}
        onkeydown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") compareOpen = false;
          else if (e.key === "Enter") { addCompare(compareInput); compareInput = ""; }
        }}
        use:focusInput
      />
      {#each compare.symbols as s (s)}
        <button title="Remove {s}" aria-label="Remove {s}" onclick={() => removeCompare(s)}>{s}{compareData[s]?.length === 0 ? " (no data)" : ""} ×</button>
      {/each}
      {#if scale !== "percent"}<span class="muted">Shown on the percent scale (L)</span>{/if}
    </div>
  {/if}
  {#if gotoOpen && chart && candles.length}
    <DateInput
      class="goto"
      type={isIntraday(chart.interval) ? "datetime-local" : "date"}
      aria-label="Go to date"
      iconFirst
      min={loadTo ? undefined : dateValue(candles[0].t)}
      max={dateValue(candles[candles.length - 1].t)}
      onchange={(e) => goToDate(e.currentTarget.value)}
      onkeydown={(e) => { e.stopPropagation(); if (e.key === "Escape") gotoOpen = false; }}
      autofocus
    />
    {#if gotoBusy || gotoNote}
      <div class="older-note goto-note" role="status">{gotoBusy ? "Loading history…" : gotoNote}</div>
    {/if}
  {/if}
  {#if tip && chart}
    <div
      class="tip"
      style:left={tip.left ? "auto" : `${tip.x + 14}px`}
      style:right={tip.left ? `${width - tip.x + 14}px` : "auto"}
    >
      <div class="when">
        {fullTime(tip.c.t, displayOffset(tip.c.t, zone, clock, chart.interval), chart.interval)}{#if zone !== "exchange" && isIntraday(chart.interval)} {zoneLabel(tip.c.t, zone, clock, chart.interval)}{/if}{#if tip.ext}<span class="ext">ext</span>{/if}
      </div>
      <dl>
        {#if mode === "kagi" || mode === "linebreak"}
          <dt>From</dt><dd>{price(tip.c.o, chart.meta.currency, chart.meta.symbol)}</dd>
          <dt>To</dt><dd class={tip.c.c >= tip.c.o ? "up" : "down"}>{tip.c.c > tip.c.o ? "↑" : "↓"} {price(tip.c.c, chart.meta.currency, chart.meta.symbol)}</dd>
        {:else if mode === "pointfigure"}
          <dt>Column</dt><dd class={tip.c.c >= tip.c.o ? "up" : "down"}>{tip.c.c >= tip.c.o ? "X" : "O"} × {Math.round((tip.c.h - tip.c.l) / ((tip.c as Brick).box || 1))}</dd>
          <dt>Low</dt><dd>{price(tip.c.l, chart.meta.currency, chart.meta.symbol)}</dd>
          <dt>High</dt><dd>{price(tip.c.h, chart.meta.currency, chart.meta.symbol)}</dd>
        {:else}
        <dt>Open</dt><dd>{price(tip.c.o, chart.meta.currency, chart.meta.symbol)}</dd>
        <dt>High</dt><dd>{price(tip.c.h, chart.meta.currency, chart.meta.symbol)}</dd>
        <dt>Low</dt><dd>{price(tip.c.l, chart.meta.currency, chart.meta.symbol)}</dd>
        <dt>Close</dt><dd class={tip.c.c >= tip.c.o ? "up" : "down"}>{tip.c.c > tip.c.o ? "↑" : tip.c.c < tip.c.o ? "↓" : "→"} {price(tip.c.c, chart.meta.currency, chart.meta.symbol)}</dd>
        {/if}
        {#if hasVolume(chart.meta.symbol)}<dt>Volume</dt><dd>{volume(tip.c.v)}</dd>{/if}
      </dl>
      {#if tip.earn}
        <div class="earn">
          ● Earnings {quarterLabel(tip.earn.quarter)}{#if tip.earn.eps_actual != null}: EPS {num(tip.earn.eps_actual)}{#if tip.earn.eps_estimate != null}{" "}vs {num(tip.earn.eps_estimate)} est{/if}{/if}
        </div>
      {/if}
      {#each tip.grades as r, k (k)}
        <div class="grade">
          ● {r.firm}: {r.from && r.action !== "init" ? `${r.from} → ${r.to}` : `initiates ${r.to}`}{#if r.target != null}{" "}· PT {price(r.target, chart.meta.currency)}{/if}
        </div>
      {/each}
      {#each tip.heads as a (a.link)}
        <div class="head">● {a.title}</div>
      {/each}
      {#if tip.div != null}<div class="div">● Dividend {price(tip.div, chart.meta.currency)}</div>{/if}
      {#if tip.split}<div class="split">● Split {tip.split}</div>{/if}
      {#each tip.ins as m, k (k)}
        <div class="pat {m.buy ? 'up' : 'down'}">● {m.name} {m.buy ? "bought" : "sold"}{#if m.shares != null} {num(m.shares, 0)} shares{/if}{#if m.value != null}{" "}· ${volume(m.value)}{/if}</div>
      {/each}
      {#each tip.or as m (m.side)}
        <div class="pat {(m.kind === 'retest') === (m.side === 'up') ? 'up' : 'down'}">{m.kind === "failed" ? "✕ Failed breakout of" : "✓ Retest held at"} OR {m.side === "up" ? "high" : "low"}</div>
      {/each}
      {#each tip.pats as p (p.kind)}
        <div class="pat {p.direction === 'bullish' ? 'up' : 'down'}">{p.direction === "bullish" ? "▲" : "▼"} {p.name}</div>
        {@const info = patternInfo(p.kind)}
        {#if info}<div class="pat-info">{info.bias} · {info.text}</div>{/if}
      {/each}
      {#each tip.chartPats as p, k (k)}
        <div class="pat {p.bias === 'bullish' ? 'up' : p.bias === 'bearish' ? 'down' : ''}">{p.bias === "bullish" ? "▲" : p.bias === "bearish" ? "▼" : "•"} {p.name} <span class="pat-info">{p.confirmed ? "confirmed" : "forming"}</span></div>
        <div class="pat-info">{p.bias} · {patternInfo(p.kind)?.text}</div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .chart {
    position: relative;
    flex: 1;
    min-height: 0;
    outline: none;
    cursor: crosshair;
    touch-action: none;
    user-select: none;
  }
  .chart.dragging {
    cursor: grabbing;
  }
  .chart:focus-visible {
    box-shadow: inset 0 0 0 2px var(--accent);
    border-radius: 6px;
  }
  canvas {
    position: absolute;
    inset: 0;
  }
  .axis-grip {
    position: absolute;
    right: 0;
    cursor: ns-resize;
  }
  .drawing-bar {
    position: absolute;
    top: 5px;
    left: 40px;
    right: 96px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    pointer-events: none;
  }
  .drawing-tools {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    cursor: default;
    pointer-events: auto;
    background: var(--bg);
    border-radius: 4px;
  }
  .drawing-tools button {
    border: 0;
    border-radius: 4px;
    padding: 3px 5px;
    font-size: 11px;
    background: var(--bg);
    color: var(--muted);
  }
  .drawing-tools button[aria-pressed="true"] { background: var(--surface); color: var(--text); }
  .drawing-tools button:disabled { opacity: 0.4; }
  .drawing-tools select { font-size: 11px; padding: 2px 4px; }
  .drawing-style { align-items: center; padding: 2px 4px; border: 1px solid var(--faint); border-radius: 7px; }
  .drawing-style .sep { width: 1px; height: 16px; margin: 0 4px; background: var(--faint); }
  .drawing-style .btn-group { margin-left: 6px; }
  .drawing-style .swatch { width: 14px; height: 14px; padding: 0; background: var(--swatch); }
  .drawing-style .swatch[aria-pressed="true"] { background: var(--swatch); box-shadow: 0 0 0 2px var(--text); }
  .drawing-style .template { border-left: 3px solid var(--swatch); color: var(--text); }
  .drawing-style input { width: 110px; font-size: 11px; padding: 1px 4px; }
  .drawing-style .label { font-size: 11px; color: var(--muted); padding: 0 4px; }
  .drawing-input { position: absolute; width: 200px; z-index: 2; }
  .note-marker {
    position: absolute;
    z-index: 2;
    width: 12px;
    height: 12px;
    margin: -6px 0 0 -6px;
    padding: 0;
    border: 1.5px solid var(--bg);
    border-radius: 50% 50% 50% 0;
    background: var(--note);
  }
  .note-pop {
    position: absolute;
    z-index: 3;
    width: 240px;
    padding: 6px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    box-shadow: var(--shadow);
  }
  .note-pop textarea { box-sizing: border-box; width: 100%; resize: none; font: inherit; font-size: 12px; }
  .note-actions { display: flex; align-items: center; gap: 4px; margin-top: 4px; }
  .note-actions .end { margin-left: auto; }
  .note-actions .swatch { width: 16px; height: 16px; padding: 0; border-radius: 50%; background: var(--swatch); }
  .compare-box { position: absolute; top: 34px; right: 8px; z-index: 2; display: flex; flex-wrap: wrap; gap: 4px; align-items: center; max-width: 260px; cursor: default; }
  .compare-box input { width: 100px; }
  .compare-box button { font-size: 11px; padding: 2px 6px; }
  .compare-box .muted { font-size: 11px; color: var(--muted); }
  .chart :global(.goto) { position: absolute; top: 34px; right: 8px; z-index: 2; cursor: default; }
  .price-menu {
    position: absolute;
    z-index: 3;
    display: flex;
    flex-direction: column;
    width: 208px;
    padding: 3px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    box-shadow: var(--shadow);
    cursor: default;
  }
  .price-menu button { height: 24px; padding: 0 8px; border: 0; border-radius: 4px; background: none; color: var(--text); font-size: 12px; text-align: left; cursor: pointer; }
  .price-menu button:hover:not(:disabled), .price-menu button:focus-visible { background: var(--surface); }
  .axis-price { position: absolute; z-index: 2; box-sizing: border-box; height: 18px; padding-left: 20px; border: 1px solid var(--faint); border-radius: 3px; background: var(--tooltip-bg); color: var(--text); font-size: 11px; line-height: 16px; white-space: nowrap; overflow: hidden; pointer-events: none; }
  .axis-plus { position: absolute; z-index: 2; box-sizing: border-box; width: 18px; height: 18px; padding: 0; border: 1px solid var(--faint); border-radius: 3px; background: var(--surface); color: var(--text); font-size: 13px; line-height: 16px; cursor: pointer; }
  .axis-plus:hover, .axis-plus:focus-visible { border-color: var(--accent); color: var(--accent); outline: none; }
  .countdown {
    position: absolute;
    right: 4px;
    bottom: 26px;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--tooltip-bg);
    color: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .older-note.goto-note { left: auto; right: 8px; top: 62px; }
  .older-note.foot-note { padding: 0; background: none; text-align: center; }
  .foot-note span { display: inline-block; padding: 2px 8px; border-radius: 4px; background: var(--tooltip-bg); }
  .older-note {
    position: absolute;
    left: 40px;
    top: 46px;
    padding: 2px 8px;
    border-radius: 4px;
    background: var(--tooltip-bg);
    color: var(--muted);
    font-size: 11px;
    pointer-events: none;
  }
  .liq-draw {
    position: absolute;
    transform: translateY(-100%);
    max-width: min(340px, calc(100% - 120px));
    padding: 6px 9px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--tooltip-bg);
    color: var(--muted);
    font-size: 11px;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }
  .liq-draw strong { color: var(--text); font-size: 12px; }
  .liq-draw .up { color: var(--up); }
  .liq-draw .down { color: var(--down); }
  .stale-note {
    position: absolute;
    left: 40px;
    bottom: 30px;
    max-width: min(420px, calc(100% - 16px));
    padding: 3px 8px;
    border: 1px solid var(--session);
    border-radius: 4px;
    background: var(--tooltip-bg);
    color: var(--muted);
    font-size: 11px;
    line-height: 1.35;
    pointer-events: none;
  }
  .exports {
    position: absolute;
    top: 8px;
    right: 8px;
    display: flex;
    gap: 2px;
    cursor: default;
    opacity: 0;
    transition: opacity var(--motion-fast) var(--ease-out);
  }
  .chart:hover .exports,
  .exports:focus-within {
    opacity: 1;
  }
  .exports button {
    width: 22px;
    height: 22px;
    padding: 3px;
    border: 0;
    border-radius: 5px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .pane-tools {
    position: absolute;
    display: flex;
    gap: 6px;
    z-index: 1;
    cursor: default;
    opacity: 0;
    transition: opacity var(--motion-fast) var(--ease-out);
  }
  .chart:hover .pane-tools,
  .pane-tools:focus-within,
  .pane-tools.maxed {
    opacity: 1;
  }
  .pane-border {
    position: absolute;
    height: 6px;
    z-index: 1;
    cursor: row-resize;
  }
  .pane-border:hover,
  .pane-border:focus-visible {
    background: color-mix(in srgb, var(--accent) 35%, transparent);
    outline: none;
  }
  .jump-latest {
    position: absolute;
    z-index: 1;
    width: 24px;
    height: 24px;
    padding: 4px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    color: var(--muted);
    cursor: pointer;
  }
  .jump-latest:hover {
    color: var(--text);
    background: var(--surface);
  }
  .jump-latest svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
  }
  .pane-tools button {
    position: relative;
    width: 18px;
    height: 18px;
    padding: 2px;
    border: 0;
    border-radius: 4px;
    background: var(--bg);
    color: var(--muted);
    cursor: pointer;
  }
  .pane-tools button::before {
    content: "";
    position: absolute;
    inset: -3px;
  }
  .pane-tools button:hover:not(:disabled) {
    background: var(--surface);
    color: var(--text);
  }
  .pane-tools button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .pane-tools svg {
    display: block;
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  svg.swap {
    animation: icon-swap var(--motion-slow) var(--ease-out);
  }
  @keyframes icon-swap {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
    60% {
      opacity: 1;
      transform: scale(1.15);
    }
  }
  .exports button:hover {
    background: var(--surface);
    color: var(--text);
  }
  .exports button[aria-pressed="true"] {
    color: var(--text);
  }
  .exports svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .tip {
    position: absolute;
    top: 38px;
    pointer-events: none;
    background: var(--tooltip-bg);
    border: 1px solid var(--faint);
    box-shadow: var(--shadow);
    border-radius: 8px;
    padding: 8px 10px;
    font-size: 12px;
    min-width: 150px;
  }
  .when {
    color: var(--muted);
    margin-bottom: 4px;
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .ext {
    font-size: 11px;
    padding: 0 4px;
    border-radius: 3px;
    background: var(--surface);
  }
  dl {
    display: grid;
    grid-template-columns: auto auto;
    gap: 1px 14px;
    margin: 0;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    text-align: right;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .pat {
    margin-top: 3px;
    font-weight: 600;
  }
  .pat-info {
    max-width: 260px;
    white-space: normal;
    color: var(--muted);
  }
  .earn {
    margin-top: 3px;
    font-weight: 600;
    color: var(--accent);
  }
  .grade {
    margin-top: 3px;
    font-weight: 600;
    color: var(--rating);
  }
  .div,
  .split {
    margin-top: 3px;
    font-weight: 600;
    color: var(--dividend);
  }
  .split {
    color: var(--split);
  }
  .head {
    margin-top: 3px;
    max-width: 280px;
    font-weight: 600;
    color: var(--news);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
