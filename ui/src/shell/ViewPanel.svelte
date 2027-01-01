<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import OrderBook from "../chart/OrderBook.svelte";
  import { isDerivativeMarket } from "../lib/instrument";
  import EventsView from "../market/Events.svelte";
  import MarketView from "../market/Market.svelte";
  import News from "../market/News.svelte";
  import OptionsView from "../options/Options.svelte";
  import PortfolioView from "../paper/Portfolio.svelte";
  import Analysts from "../symbol/Analysts.svelte";
  import EarningsView from "../symbol/Earnings.svelte";
  import FinancialsView from "../symbol/Financials.svelte";
  import OwnershipView from "../symbol/Ownership.svelte";
  import Peers from "../symbol/Peers.svelte";
  import PriceStats from "../symbol/PriceStats.svelte";
  import StatsView from "../symbol/Stats.svelte";
  import Technicals from "../symbol/Technicals.svelte";
  import NotAvailable from "../ui/NotAvailable.svelte";
  import Watchlist from "../watchlist/Watchlist.svelte";
  import type { PriceAlert } from "../lib/types";
  import { PAIR_BLOCKED } from "./state/panels.svelte";
  import type { Workspace } from "./state/workspace.svelte";

  let { app }: { app: Workspace } = $props();
</script>

{#if app.nav.pair && app.panels.view in PAIR_BLOCKED}
  <NotAvailable symbol={app.nav.symbol} what={`${PAIR_BLOCKED[app.panels.view]} (${app.nav.econ ? "economic series" : app.nav.csv ? "imported CSV data" : "spreads and ratios"} chart only)`} />
{:else if app.panels.view === "technicals"}
  <Technicals
    analysis={app.analysis.tech}
    loading={app.replay.state ? app.replay.analyzing || (app.replay.analyzeOn && !app.replay.shownAnalysis && !app.replay.analysisError) : app.analysis.analyzing}
    error={app.replay.state ? app.replay.analysisError : app.analysis.error}
    bars={app.chart.main?.candles.length ?? 0}
    gmtoffset={app.analysis.offset}
    onanalyze={() => app.analysis.run()}
    symbol={app.replay.state || app.practice.exercise ? "" : app.nav.symbol}
    chartPatterns={app.analysis.patterns}
    gapRates={app.analysis.gapRates}
    onpattern={(p) => (app.analysis.patternFocus = { from: p.points[0].t, to: p.lines[0][1].t })}
    onalert={app.replay.state ? undefined : async (l) => {
      app.watch.alerts = await invoke<PriceAlert[]>("add_alert", { symbol: app.nav.symbol, kind: "price", direction: l.direction, level: l.level, recurring: false, cooldownMins: 15, regularOnly: true });
    }}
  />
{:else if app.panels.view === "watchlist"}
  <Watchlist bind:this={app.panels.watchlistView} screenKey={app.settings.keybinds.screener} refreshMode={app.settings.refreshMode} symbols={app.watch.symbols} groups={app.watch.groups} current={app.nav.symbol} sort={app.watch.sort} view={app.watch.view} columns={app.watch.columns} screens={app.watch.screens} screenColumns={app.watch.screenColumns} bind:tab={app.watch.groupTab} onopen={app.nav.openWatched} onstar={app.watch.toggle} onwatchlist={app.watch.save} ongroups={app.watch.saveGroups} onsort={app.watch.saveSort} onview={app.watch.saveView} oncolumns={app.watch.saveColumns} onsavescreen={app.watch.saveScreen} ondeletescreen={app.watch.deleteScreen} onscreencolumns={app.watch.saveScreenColumns} />
{:else if app.panels.view === "analysts" && isDerivativeMarket(app.nav.symbol)}
  <NotAvailable symbol={app.nav.symbol} what="Analyst ratings" />
{:else if app.panels.view === "earnings" && isDerivativeMarket(app.nav.symbol)}
  <NotAvailable symbol={app.nav.symbol} what="Earnings" />
{:else if (app.panels.view === "options" || app.panels.view === "ownership") && isDerivativeMarket(app.nav.symbol)}
  <NotAvailable symbol={app.nav.symbol} what={app.panels.view === "options" ? "Options" : "Ownership data"} />
{:else if app.panels.view === "analysts"}
  <Analysts symbol={app.nav.symbol} quote={app.quote.current} analyst={app.info.analyst} />
{:else if app.panels.view === "earnings"}
  <EarningsView symbol={app.nav.symbol} earnings={app.info.earnings} />
{:else if app.panels.view === "stats"}
  <div class="stats-scroll">
    <StatsView symbol={app.nav.symbol} stats={app.info.stats} />
    <PriceStats symbol={app.nav.symbol} />
    <Peers symbol={app.nav.symbol} onopen={app.nav.openWatched} />
    {#if isDerivativeMarket(app.nav.symbol)}
      <NotAvailable symbol={app.nav.symbol} what="Financials" />
    {:else}
      <FinancialsView symbol={app.nav.symbol} financials={app.info.financials} error={app.info.financialsError} onretry={() => app.info.loadFinancials()} />
    {/if}
  </div>
{:else if app.panels.view === "market"}
  <MarketView market={app.market.overview} error={app.market.error} onretry={() => app.market.load()} onopen={app.nav.openWatched} symbols={app.watch.symbols} groups={app.watch.groups} />
{:else if app.panels.view === "events"}
  <EventsView
    bind:this={app.panels.eventsView}
    report={app.market.shownEvents}
    error={app.market.eventsError}
    loading={app.market.eventsLoading}
    now={app.quote.now}
    tab={app.market.eventsTab}
    week={app.market.eventsRange}
    weekOffset={app.market.eventsWeek}
    today={app.market.today}
    filter={app.market.eventFilter}
    watchDates={app.market.watchCal}
    watchError={app.market.watchCalError}
    watchLoading={app.market.watchCalLoading}
    watchAt={app.market.watchCalAt}
    watchCount={app.watch.symbols.length}
    onrefresh={() => app.market.loadEvents(true)}
    onwatchrefresh={() => app.market.loadWatchCalendar(true)}
    ontab={app.market.showEventsTab}
    onweek={app.market.showEventsWeek}
    onfilter={app.market.saveEventFilter}
    onopensymbol={app.nav.openWatched}
  />
{:else if app.panels.view === "options"}
  <OptionsView symbol={app.nav.symbol} options={app.info.options} error={app.info.optionsError} onretry={() => app.info.loadOptions(app.info.options?.expiry ?? undefined)} onexpiry={app.info.loadOptions} onopen={app.nav.openWatched} bind:side={app.info.optionsSide} />
{:else if app.panels.view === "ownership"}
  <OwnershipView bind:this={app.panels.ownershipView} symbol={app.nav.symbol} />
{:else if app.panels.view === "order_book"}
  <OrderBook symbol={app.nav.symbol} price={app.quote.current?.price} />
{:else if app.panels.view === "portfolio"}
  <PortfolioView bind:this={app.panels.portfolioView} refreshMode={app.settings.refreshMode} onopen={app.nav.openWatched} />
{:else if app.panels.view === "news"}
  <News symbol={app.nav.symbol} groups={app.watch.groups} watchlist={app.watch.symbols} bind:scope={app.news.scope} articles={app.news.articles} feed={app.news.feed}
    emptyScope={app.news.feedSymbols.length === 0} error={app.news.scope === "symbol" ? app.news.error : app.news.feedError}
    now={app.quote.now} onretry={() => app.news.scope === "symbol" ? app.news.load() : app.news.loadFeed()} changePct={app.quote.current?.change_pct ?? null} why={app.news.whyAsk} />
{/if}

<style>
  .stats-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .stats-scroll > :global(*) {
    overflow: visible;
  }
</style>
