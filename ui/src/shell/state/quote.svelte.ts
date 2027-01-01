import { invoke } from "@tauri-apps/api/core";
import { comboQuote } from "../../lib/chart/combo";
import { chartNote, chartSegment, chartTime, classifyChart, classifyQuote, delayLabel, localOffset, quoteNote, quoteSegment, quoteStatus, quoteTime, sourceName } from "../../lib/freshness";
import { watchLive } from "../../lib/live";
import type { DataProvider, Quote, QuoteState } from "../../lib/types";
import type { Workspace } from "./workspace.svelte";

export function createQuote(app: Workspace) {
  let dataProvider = $state<DataProvider>({ provider: "yahoo", feed: "iex", has_keys: false, stream: { kind: "off" } });
  let qs = $state<QuoteState>({ quote: null, error: null, updated_at: 0 });
  let now = $state(Date.now() / 1000);

  async function ownQuote(next: string): Promise<QuoteState> {
    polledAt = Date.now();
    return invoke<QuoteState>("chart_quote", { symbol: next });
  }

  let liveAt = 0;
  let polledAt = 0;

  async function pollOwn() {
    if (app.nav.csv) return;
    const sym = app.nav.symbol;
    try {
      const next = await ownQuote(sym);
      if (sym === app.nav.symbol) {
        setQuote(next);
        app.chart.refresh();
      }
      app.refresh.finishQuote?.();
    } catch (e) {
      if (sym === app.nav.symbol) qs = { ...qs, error: String(e) };
      app.refresh.finishQuote?.(String(e));
    }
  }
  const quote = $derived(app.nav.pair ? (app.chart.data && app.chart.data.meta.symbol === app.nav.symbol ? comboQuote(app.chart.data) : null) : qs.quote && qs.quote.symbol === app.nav.symbol ? qs.quote : null);
  const offset = $derived(localOffset(now));
  const quoteReading = $derived(quote ? classifyQuote({ symbol: quote.symbol, time: quoteTime(quote), session: quote.session, now, delay: quote.delay_secs }) : null);
  const chartReading = $derived(
    app.chart.shown && quote
      ? classifyChart({ symbol: quote.symbol, time: chartTime(app.chart.shown), interval: app.chart.shown.interval, session: quote.session, now, delay: app.chart.shown.delay_secs })
      : null,
  );
  const status = $derived(
    quoteStatus({ hasQuote: !!quote, error: app.nav.pair ? null : qs.error, reading: quoteReading, session: quote?.session ?? null, delay: quote?.delay_secs, now, offset }),
  );
  const quoteStale = $derived(
    quote ? quoteNote(quoteReading, now, offset, { source: quote.source, error: app.nav.pair ? null : qs.error, stream: dataProvider.stream.kind, delay: quote.delay_secs }) : null,
  );
  const chartStale = $derived(
    app.chart.shown
      ? chartNote(chartReading, app.chart.shown.interval, now, offset, {
          source: app.chart.shown.source,
          error: app.nav.pair ? null : qs.error,
          stream: dataProvider.stream.kind,
          lowPower: app.settings.refreshMode === "low_power",
          delay: app.chart.shown.delay_secs,
        }) ?? app.chart.shown.overnight_note ?? null
      : null,
  );
  const quoteLabel = $derived(quoteSegment(quoteReading, now, offset));
  const chartLabel = $derived(
    app.chart.shown && quote
      ? chartSegment(chartReading, app.chart.shown.interval, now, offset, app.chart.shown.source !== quote.source ? sourceName(app.chart.shown.source) : null)
      : null,
  );
  const delayText = $derived(quote ? delayLabel(quote.delay_secs) : null);

  function setQuote(next: QuoteState) {
    const back = !!qs.error && !next.error && !!next.quote;
    qs = next;
    if (!back) return;
    if (app.chart.error && !app.chart.loading) void app.chart.load();
    if (app.news.error) void app.news.load();
    if (app.info.missed !== app.nav.symbol || app.nav.pair) return;
    app.info.missed = "";
    void app.info.loadLogo();
    void app.info.loadAnalyst();
    void app.info.loadEarnings();
    void app.info.loadRatingChanges();
    void app.info.loadStats();
  }
  function takeLive(quotes: Quote[]) {
    liveAt = Date.now();
    setQuote({ quote: quotes[quotes.length - 1], error: null, updated_at: Math.floor(Date.now() / 1000) });
    app.chart.tick();
    app.chart.refresh();
  }
  function followLive() {
    return app.nav.pair ? undefined : watchLive("chart", [app.nav.symbol], app.win.persist ? undefined : takeLive);
  }

  return {
    get dataProvider() { return dataProvider; },
    set dataProvider(next) { dataProvider = next; },
    get state() { return qs; },
    set state(next) { qs = next; },
    get now() { return now; },
    set now(next) { now = next; },
    get current() { return quote; },
    get liveAt() { return liveAt; },
    set liveAt(next) { liveAt = next; },
    get polledAt() { return polledAt; },
    ownQuote,
    poll: pollOwn,
    set: setQuote,
    get reading() { return quoteReading; },
    get status() { return status; },
    get stale() { return quoteStale; },
    get chartStale() { return chartStale; },
    get label() { return quoteLabel; },
    get chartLabel() { return chartLabel; },
    get delayText() { return delayText; },
    followLive,
  };
}
