<script module lang="ts">
  let clipboard: import("../lib/types").Drawing | null = null;
</script>

<script lang="ts">
  import { type Analysis, type Article, type Candle, type Chart, type ChartMode, type ChartScale, type ChartTimeZone, type Drawing, type EarningsReport, type Keybinds, type Overlays, type Quote, type RatingChange, intervalSpec } from "../lib/types";
  import { displayCandles, isOhlc, isReshaped } from "../lib/chart/charttypes";
  import { type ChartHotkey, keyTip } from "../lib/ui/keybinds";
  import type { ChartPattern } from "../lib/studies/chartPatterns";
  import { type Clock, type Session, candleCountdown, classifyBars, displayOffset, fromDisplay, futureTimes, isExtendedSession, isIntraday } from "../lib/session";
  import { type Pixel, intervalClass } from "../lib/drawing/drawing";
  import DateInput from "../ui/DateInput.svelte";
  import ChartTip from "./ChartTip.svelte";
  import DrawingBar from "./DrawingBar.svelte";
  import DrawingStrip from "./DrawingStrip.svelte";
  import LiquidityNote from "./LiquidityNote.svelte";
  import NoteEditor from "./NoteEditor.svelte";
  import PaneControls from "./PaneControls.svelte";
  import PriceMenu from "./PriceMenu.svelte";
  import { type FootCache, coveredFrom, footSeconds, footprintReason } from "../lib/chart/footprint";
  import { type FootFeed, followFootprint } from "../lib/chart/footprintFeed";
  import type { Fundamental } from "../lib/market/fundamentals";
  import type { GotoResult } from "../lib/chart/scrollback";
  import { LEFT_SCALES, type PaneId, type Slot, visibleGroups, withPanes } from "../lib/chart/panes";
  import { MAX_FUTURE, MIN_BARS, type View, atLatest, center, clamp, firstAtOrAfter, follow, full, isFull, latest, lerpView, pan, reveal, visible, zoom } from "../lib/chart/viewport";
  import { noteBar, noteTitle } from "../lib/chart/notes";
  import { type PriceAction, roundPrice } from "../lib/chart/priceMenu";
  import { type TimeWindow, barAt, viewWindow, windowView } from "../lib/chart/chartsync";
  import type { Tool } from "../lib/drawing/drawTools";
  import { addCompare, compare, removeCompare } from "../lib/chart/compareStore.svelte";
  import { adjustCandles, canAdjust } from "../lib/chart/adjust";
  import { alignTimes, axisTime, candlesCsv, digitsFor, fullTime, price } from "../lib/format";
  import { coinbaseQuote, saneBidAsk, tradeVenue } from "../lib/chart/ticks";
  import { cubicOut } from "svelte/easing";
  import { dividendHistory, wantDividends } from "../lib/chart/dividendStore.svelte";
  import { duration, fadeIn } from "../lib/ui/motion";
  import { fetchJson } from "../lib/webFetch";
  import { isDerivativeMarket, priceDigits } from "../lib/instrument";
  import { isFutures } from "../lib/futures";
  import { isHidden } from "../lib/studies/indicatorStore.svelte";
  import { panes, setPanes } from "../lib/chart/paneStore.svelte";
  import { placeable, visibleExtremes } from "../lib/chart/scale";
  import { prefs } from "../lib/ui/prefsStore.svelte";
  import { rr } from "../lib/drawing/drawingDefaults.svelte";
  import { saveBlob } from "../lib/ui/download";
  import { typeSettings } from "../lib/chart/typeStore.svelte";
  import { untrack } from "svelte";
  import { FOOT_CELLS } from "../lib/chart/paint/footprint";
  import { axisTag } from "../lib/chart/paint/canvas";
  import { chartGeometry } from "../lib/chart/paint/geometry";
  import { drawAuto } from "../lib/chart/paint/auto";
  import { drawBackdrop } from "../lib/chart/paint/backdrop";
  import { drawBidAsk, drawEvents, drawFills, drawOrderLines } from "../lib/chart/paint/marks";
  import { drawCompare, drawStudies } from "../lib/chart/paint/studies";
  import { drawDrawings } from "../lib/chart/paint/drawings";
  import { drawHoverLayer } from "../lib/chart/paint/hover";
  import { drawOverlays } from "../lib/chart/paint/overlays";
  import { drawPanes } from "../lib/chart/paint/panes";
  import { drawPrice } from "../lib/chart/paint/price";
  import { inPlot, onAxis } from "../lib/drawing/drawingHit";
  import type { Ink, LegendHit, Scene } from "../lib/chart/paint/scene";
  import { createStudyOutputs } from "../lib/chart/studyOutputs.svelte";
  import { createOverlayData } from "../lib/chart/overlayData.svelte";
  import { createChartMarks } from "../lib/chart/chartMarks.svelte";
  import { createDrawingTools } from "../lib/drawing/drawingTools.svelte";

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

  let wrap: HTMLDivElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let hoverCanvas: HTMLCanvasElement | undefined = $state();
  let width = $state(0);
  let height = $state(0);
  let hover = $state<number | null>(null);
  let copied = $state<"image" | "csv" | "file" | null>(null);
  let view = $state<View>(full(0));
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

  const ink: Ink = { legends: [], paneLegends: [], patternLabels: [], labelSpots: null, legendHits: [], widthFont: "", widths: new Map(), tpoMemo: null };
  const scene: Scene = {
    get chart() { return chart; },
    get candles() { return candles; },
    get lower() { return lower; },
    get intervalCls() { return intervalCls; },
    get frame() { return frame; },
    get clock() { return clock; },
    get fundamentals() { return fundamentals; },
    get replay() { return replay; },
    get earningsDates() { return earningsDates; },
    get analysis() { return analysis; },
    get indexOf() { return indexOf; },
    get show() { return show; },
    get chartPatterns() { return chartPatterns; },
    get earnings() { return earnings; },
    get ratings() { return ratings; },
    get news() { return news; },
    get fills() { return fills; },
    get align() { return align; },
    get width() { return width; },
    get PAD() { return PAD; },
    get height() { return height; },
    get shownPanes() { return shownPanes; },
    get maxPane() { return maxPane; },
    get view() { return view; },
    set view(v) { view = v; },
    get ohlc() { return ohlc; },
    get prevClose() { return prevClose; },
    get times() { return times; },
    get orderLines() { return orderLines; },
    get scale() { return scale; },
    get manual() { return manual; },
    set manual(v) { manual = v; },
    get highlight() { return highlight; },
    get shadeSessions() { return shadeSessions; },
    get hasExtended() { return hasExtended; },
    get sessions() { return sessions; },
    get axisTimes() { return axisTimes; },
    get zone() { return zone; },
    get mode() { return mode; },
    get trendUp() { return trendUp; },
    get hover() { return hover; },
    set hover(v) { hover = v; },
    get linkedIndex() { return linkedIndex; },
    get geo() { return geo; },
    get footFrom() { return footFrom; },
    get footSecs() { return footSecs; },
    get footTrades() { return footTrades; },
    get footCache() { return footCache; },
    get drawingBusy() { return drawingBusy; },
    get drawings() { return drawings; },
    get wrap() { return wrap; },
    get saveDrawings() { return saveDrawings; },
    get showNote() { return showNote; },
    get canvas() { return canvas; },
    get priceMenu() { return priceMenu; },
    set priceMenu(v) { priceMenu = v; },
    get onmoveorder() { return onmoveorder; },
    get plusY() { return plusY; },
    set plusY(v) { plusY = v; },
    get onolder() { return onolder; },
    get emitWindow() { return emitWindow; },
    get legendHover() { return legendHover; },
    set legendHover(v) { legendHover = v; },
    get tools() { return tools; },
    get outputs() { return outputs; },
    get data() { return data; },
    get marks() { return marks; },
    ink,
  };
  const tools = createDrawingTools(scene);
  const outputs = createStudyOutputs(scene);
  const data = createOverlayData(scene);
  const marks = createChartMarks(scene);
  const layout = $derived(withPanes(panes, [...outputs.byKey.keys(), ...outputs.pineOuts.map((p) => p.pane)] as PaneId[]));
  let cssVar: (name: string) => string = () => "";
  let legendHover = $state<LegendHit | null>(null);

  let compareInput = $state("");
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
  const paneOn = (id: PaneId) => (/^pine(-\d+)?$/.test(id) ? !!outputs.pineIn(id) : id === "obv" ? !!outputs.onBalance : id === "seasonality" ? !!data.seasonStats || data.seasonDown : id === "revenue" || id === "eps" || id === "pe" ? !!data.fundIn(id) : outputs.byKey.has(id));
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
  const geo = $derived(chartGeometry(scene));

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
    const g = geo;
    ctx.font = `11px ${v("--font")}`;
    drawBackdrop(scene, ctx, g, v);
    drawPrice(scene, ctx, g, v, dpr);

    ink.legends = [];
    ink.paneLegends = [];
    ink.patternLabels = [];
    ink.labelSpots = null;
    if (show && analysis) drawOverlays(scene, ctx, g, v);
    drawStudies(scene, ctx, g, v);
    drawAuto(scene, ctx, g, v);
    drawCompare(scene, ctx, g, v);
    drawEvents(scene, ctx, g, v);
    if (marks.fillMarks.length) drawFills(scene, ctx, g, v);
    drawDrawings(scene, ctx, v);
    drawOrderLines(scene, ctx, g, v);

    if (prefs.hilo_labels && !g.hidePrice) {
      const ext = visibleExtremes(candles, g.i0, g.i1, ohlc);
      if (ext) for (const e of [ext.hi, ext.lo]) axisTag(scene, ctx, Math.round(g.y(e.price)) + 0.5, g.label(e.price), v("--muted"), v("--bg"));
    }
    if (bidAsk && !g.hidePrice) drawBidAsk(scene, ctx, g, v, bidAsk);

    drawPanes(scene, ctx, g, v);

    untrack(drawHover);
  }

  function drawHover() {
    if (!canvas || !hoverCanvas || width === 0 || height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const [w, h] = pixelSize(dpr);
    if (canvas.width !== w || canvas.height !== h) return draw();
    const ctx = blank(hoverCanvas, dpr);
    drawHoverLayer(scene, ctx, geo, cssVar);
  }

  function paneHead(p: Pixel) {
    return geo.slots.find((s) => p.x >= PAD.l && p.x <= width - PAD.r && p.y >= s.top && p.y <= s.top + 14);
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
    setPanes({ ...layout, left: LEFT_SCALES[(LEFT_SCALES.indexOf(panes.left) + 1) % LEFT_SCALES.length] });
  }

  const LEFT_LABELS = { off: "Off", same: "Same as right", percent: "Percent from the first visible bar" };

  let hidden = $state(document.hidden);
  $effect(() => {
    const sync = () => (hidden = document.hidden);
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  });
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
    void [rr.reward, outputs.computed, outputs.pineOuts, outputs.onBalance, data.fund, outputs.pivotLevels, outputs.sessionKeys, redrawKey, tools.list, tools.preview, tools.selected, tools.tool, tools.groupIds, tools.marquee, tools.groupMoved, tools.erasing, tools.hideDrawings, orderLines, tools.orderDrag, candles, mode, width, height, geo, sessions, shadeSessions, zone, prefs.session_breaks, prefs.hilo_labels, bidAsk, prefs.bidask_lines, prefs.bidask_labels, prefs.clock, prefs.date_order, prefs.grid, prefs.watermark, analysis, show && { ...show }, marks.earningsAt, marks.ratingsAt, marks.newsAt, marks.dividendsAt, marks.splitsAt, marks.fillMarks, highlight, data.auto, data.liquidity, footTrades];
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
      tools.cancelDrawing();
      tools.selected = null;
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
    tools.onMove(e);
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
  let treeOpen = $state(false);
  let priceMenu = $state<{ x: number; y: number; t: number; price: number } | null>(null);
  let plusY = $state<number | null>(null);

  function openPriceMenu(p: Pixel) {
    const at = tools.anchor(p, false);
    if (!placeable(at.price, geo.scale)) return;
    priceMenu = { x: p.x, y: p.y, t: at.t, price: roundPrice(at.price, priceDigits(chart?.meta.symbol, at.price)) };
    plusY = null;
    hover = null;
  }

  export function showNote(id: number) {
    const d = tools.list.find((x) => x.id === id);
    const i = d ? noteBar(axisTimes, d.points[0].t) : null;
    if (i == null) return;
    if (geo.hidePrice) maxPane = null;
    view = reveal(view, geo.n, i);
    emitWindow();
  }
  const times = $derived(candles.map((c) => c.t));
  const axisTimes = $derived([...times, ...futureTimes(times, chart?.interval ?? "", clock, MAX_FUTURE)]);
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
    void tools.drawingSymbol;
    untrack(() => {
      tools.history = { past: [], present: tools.list, future: [] };
      tools.cancelDrawing();
      tools.selected = null;
    });
  });

  export function drawTool(next: Tool) {
    if (!chart) return;
    tools.chooseTool(tools.tool === next ? "cursor" : next);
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
    else if (action === "magnet") tools.toggleMagnet();
    else if (action === "stay_in_tool") tools.toggleStayInTool();
    else if (action === "hide_drawings") tools.toggleHideDrawings();
    else treeOpen = !treeOpen;
  }

  export function drawingsHidden() {
    return tools.hideDrawings;
  }

  export function setDrawingsHidden(on: boolean) {
    if (tools.hideDrawings !== on) tools.toggleHideDrawings();
  }

  function focusInput(input: HTMLInputElement) { input.focus(); }

  function onKey(e: KeyboardEvent) {
    if ((e.target as Element).closest("input, textarea, select, [contenteditable]")) return;
    if (!chart) return;
    if (replay && (["ArrowLeft", "ArrowRight", " "].includes(e.key) || (e.key === "Escape" && tools.tool === "cursor" && tools.selected == null))) return;
    let handled = true;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === "z") { tools.cancelDrawing(); void tools.changeDrawings(e.shiftKey ? "redo" : "undo"); }
    else if (mod && !e.shiftKey && key === "c" && tools.selectedDrawing) clipboard = tools.selectedDrawing;
    else if (mod && !e.shiftKey && key === "v" && clipboard) tools.pasteDrawing(clipboard);
    else if (mod && !e.shiftKey && key === "d" && tools.selectedDrawing) tools.pasteDrawing(tools.selectedDrawing);
    else if ((e.key === "Delete" || e.key === "Backspace") && tools.selected != null) tools.removeDrawing();
    else if (e.key === "Enter" && tools.tool === "polyline" && tools.preview) tools.finishPolyline();
    else if (e.key === "Escape" && priceMenu) priceMenu = null;
    else if (e.key === "Escape" && (tools.tool !== "cursor" || tools.selected != null)) { tools.cancelDrawing(); tools.selected = null; hover = null; }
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

</script>

{#snippet drawActions()}
  <button aria-label="Undo" aria-pressed={false} title="Undo (Ctrl+Z); redo (Ctrl+Shift+Z)" disabled={!tools.history.past.length || drawingBusy} onclick={() => { tools.cancelDrawing(); void tools.changeDrawings("undo"); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" /></svg></button>
  <button aria-label="Delete" aria-pressed={false} title="Delete (Delete / Backspace)" disabled={tools.selected == null || drawingBusy || !!tools.selectedDrawing?.locked} onclick={tools.removeDrawing}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>
  <button aria-label="Stay in tool" aria-pressed={tools.stayInTool} title={hk("Stay in tool: keep the drawing tool armed after each drawing", "stay_in_tool")} onclick={tools.toggleStayInTool}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5zM12 15v2" /></svg></button>
  <button aria-label="Magnet" aria-pressed={tools.magnet} title={hk("Magnet: snap new points and dragged endpoints to the open, high, low or close", "magnet")} onclick={tools.toggleMagnet}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4" /></svg></button>
  <button aria-label="Hide drawings" aria-pressed={tools.hideDrawings} title={hk("Hide all drawings", "hide_drawings")} onclick={tools.toggleHideDrawings}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 4l16 16" /></svg></button>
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
    <DrawingStrip docked tool={tools.tool} keybinds={keybinds ?? undefined} onpick={tools.chooseTool}>{@render drawActions()}</DrawingStrip>
  {/if}
  {#if candles.length}
    <div class="rail-group" role="group" aria-label="Chart actions">{@render exportButtons()}</div>
  {/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="chart"
  class:dragging={tools.dragX != null}
  bind:this={wrap}
  tabindex="0"
  role="img"
  aria-label={chart ? `${chart.meta.symbol} ${chart.range} chart` : "chart"}
  onpointerdown={tools.onDown}
  onpointermove={tools.onMove}
  onpointerup={tools.onUp}
  onpointercancel={tools.cancelDrawing}
  onpointerleave={() => { hover = null; plusY = null; legendHover = null; }}
  oncontextmenu={(e) => {
    if ((e.target as Element).closest("input, textarea, select, .price-menu")) return;
    e.preventDefault();
    const p = tools.pixel(e);
    if (geo.n > 0 && (inPlot(scene, p) || onAxis(scene, p))) openPriceMenu(p);
  }}
  ondblclick={(e) => {
    if ((e.target as Element).closest(".exports, .drawing-tools, .pane-tools, input")) return;
    if (tools.tool === "polyline" && tools.preview) { tools.finishPolyline(); return; }
    const head = paneHead(tools.pixel(e));
    if (head) maxPane = maxPane && head.ids.includes(maxPane as PaneId) ? null : head.ids[0];
    else if (onAxis(scene, tools.pixel(e))) manual = null;
    else if (tools.tool === "cursor" && (tools.selectedDrawing?.kind === "text" || tools.selectedDrawing?.kind === "callout")) tools.editText(tools.selectedDrawing);
    else if (tools.tool === "cursor" && tools.selected == null) resetView();
  }}
  onkeydown={onKey}
>
  <canvas bind:this={canvas} style:width="{width}px" style:height="{height}px"></canvas>
  <canvas bind:this={hoverCanvas} style:width="{width}px" style:height="{height}px"></canvas>
  {#if chart}
    {#if !barControls}<DrawingStrip tool={tools.tool} keybinds={keybinds ?? undefined} onpick={tools.chooseTool}>{@render drawActions()}</DrawingStrip>{/if}
  {/if}
  <DrawingBar {scene} {tools} bind:treeOpen />

  {#if candles.length && !geo.hidePrice}
    <div class="axis-grip" style:top="{PAD.t}px" style:width="{PAD.r}px" style:height="{geo.priceH}px"></div>
  {/if}

  <PaneControls {scene} {layout} {paneOn} bind:maxPane />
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
  {#if data.liquidity?.draw && !isHidden("liq_draw") && !geo.hidePrice}
    <LiquidityNote draw={data.liquidity.draw} left={PAD.l + 8} top={PAD.t + geo.priceH - (staleNote ? 44 : 8)} />
  {/if}
  {#if countdown}
    <div class="countdown" title="Time until this candle closes">{countdown}</div>
  {/if}
  {#each tools.noteMarks as m (m.d.id)}
    <button class="note-marker" aria-label={`Note: ${noteTitle(m.d.text)}`} title={m.d.text.slice(0, 300)} style:left="{m.x}px" style:top="{m.y}px" style:--note={m.d.color || "var(--accent)"} onclick={() => tools.openNote(m.d, m.x, m.y)}></button>
  {/each}

  {#if tools.noteEdit && !geo.hidePrice}
    <NoteEditor {scene} {tools} note={tools.noteEdit} bind:text={tools.noteEdit.text} bind:color={tools.noteEdit.color} />
  {/if}

  <PriceMenu {scene} onopen={openPriceMenu} {onpriceaction} />
  {#if tools.editing}
    <input class="drawing-input" aria-label="Drawing text" maxlength="200" style:left={`${tools.editing.x}px`} style:top={`${tools.editing.y}px`} bind:value={tools.inputText} onkeydown={tools.textKey} use:focusInput />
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
        <button title="Remove {s}" aria-label="Remove {s}" onclick={() => removeCompare(s)}>{s}{data.compareData[s]?.length === 0 ? " (no data)" : ""} ×</button>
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

  <ChartTip {scene} />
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
  .compare-box { position: absolute; top: 34px; right: 8px; z-index: 2; display: flex; flex-wrap: wrap; gap: 4px; align-items: center; max-width: 260px; cursor: default; }
  .compare-box input { width: 100px; }
  .compare-box button { font-size: 11px; padding: 2px 6px; }
  .compare-box .muted { font-size: 11px; color: var(--muted); }
  .chart :global(.goto) { position: absolute; top: 34px; right: 8px; z-index: 2; cursor: default; }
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
</style>
