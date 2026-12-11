<script lang="ts" module>
  let handledWhy = 0;
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { ago, newsDate, sentimentLabel, sentimentTone } from "./lib/format";
  import type { Article, FeedArticle, Group } from "./lib/types";
  import { filterArticles, topics } from "./lib/newsfeed";
  import { AI_OFF_HINT, WHY_MAX_HEADLINES, WHY_SYSTEM, aiReady, cachedWhy, parseWhy, storeWhy, whyUser, type AiConfigLike, type WhyResult } from "./lib/aiAssist";
  import { peek } from "./lib/peek.svelte";
  import ThinkingOrb from "./ThinkingOrb.svelte";
  import NewsFlow from "./NewsFlow.svelte";
  import { loadWirePrefs, saveWirePrefs } from "./lib/newswire";

  // articles: undefined while loading with nothing cached.
  let {
    symbol,
    groups,
    scope = $bindable("symbol"),
    feed,
    emptyScope,
    articles,
    error,
    now,
    onretry,
    changePct = null,
    why = 0,
    watchlist = [],
  }: {
    symbol: string;
    groups: Group[];
    scope: string;
    feed: FeedArticle[] | undefined;
    emptyScope: boolean;
    articles: Article[] | undefined;
    error: string | null;
    /** Unix seconds, for the relative times. */
    now: number;
    onretry: () => void;
    changePct?: number | null;
    why?: number;
    watchlist?: string[];
  } = $props();

  let wire = $state(loadWirePrefs());
  $effect(() => saveWirePrefs(wire));

  let ticker = $state("");
  let publisher = $state("");
  let topic = $state("");
  const isFeed = $derived(scope !== "symbol");
  const loaded = $derived(isFeed ? feed : articles);
  const tickers = $derived([...new Set(feed?.flatMap((a) => a.symbols) ?? [])].sort());
  const publishers = $derived([...new Set(feed?.map((a) => a.publisher).filter(Boolean) ?? [])].sort());
  const allTopics = $derived([...new Set(feed?.flatMap((a) => topics(a.title)) ?? [])].sort());
  const rows = $derived(isFeed ? filterArticles(feed ?? [], ticker, publisher, topic) : (articles ?? []).map((a) => ({ ...a, symbols: [] })));

  function clearFilters() {
    ticker = "";
    publisher = "";
    topic = "";
  }

  $effect(() => {
    scope;
    clearFilters();
  });

  // Headlines show in the viewer's own time zone.
  const offset = -new Date().getTimezoneOffset() * 60;

  function open(a: { link: string }) {
    invoke("open_news", { url: a.link }).catch(console.warn);
  }

  let aiOn = $state<boolean | null>(null);
  let whyFor = $state<string | null>(null);
  let whyResult = $state<WhyResult | null>(null);
  let whyBusy = $state(false);
  let whyError = $state<string | null>(null);
  let whySeq = 0;
  const whyShown = $derived(!isFeed && whyFor === symbol);
  const whyBlock = $derived(aiOn === false ? AI_OFF_HINT : !articles?.length ? "No headlines to summarize" : null);

  $effect(() => {
    invoke<AiConfigLike>("get_ai_config").then((c) => (aiOn = aiReady(c, "why")), () => (aiOn = false));
  });

  $effect(() => {
    if (why > handledWhy) {
      handledWhy = why;
      untrack(() => explain());
    }
  });

  async function explain(force = false) {
    const sym = symbol;
    const heads = (articles ?? []).slice(0, WHY_MAX_HEADLINES).map((a) => ({ title: a.title, publisher: a.publisher, published: a.published, link: a.link }));
    whyFor = sym;
    whyError = null;
    const hit = force ? null : cachedWhy(sym, Date.now() / 1000);
    if (hit) {
      whyResult = hit;
      return;
    }
    whyResult = null;
    if (whyBlock) {
      whyError = whyBlock;
      return;
    }
    const mine = ++whySeq;
    whyBusy = true;
    try {
      const r = await invoke<{ content: string; model: string }>("ai_ask", { feature: "why", system: WHY_SYSTEM, user: whyUser(sym, changePct, heads) });
      const p = parseWhy(r.content, heads);
      if (p.ok) storeWhy(sym, { ...p.value, model: r.model, at: Math.floor(Date.now() / 1000) });
      if (mine !== whySeq) return;
      if (p.ok) whyResult = cachedWhy(sym, Date.now() / 1000);
      else whyError = `AI reply rejected: ${p.error}`;
    } catch (e) {
      if (mine === whySeq) whyError = String(e);
    } finally {
      if (mine === whySeq) whyBusy = false;
    }
  }
</script>

<div class="controls">
  <div class="seg" role="tablist" aria-label="News view">
    <button type="button" role="tab" class:on={!wire.open} aria-selected={!wire.open} onclick={() => (wire.open = false)}>Headlines</button>
    <button type="button" role="tab" class:on={wire.open} aria-selected={wire.open} title="Live flow from public Reuters, MarketWatch and WSJ feeds" onclick={() => (wire.open = true)}>Newswire</button>
  </div>
  {#if !wire.open}
  <select aria-label="News scope" bind:value={scope}>
    <option value="symbol">{symbol}</option>
    <option value="watchlist">Watchlist</option>
    {#each groups as group (group.name)}
      <option value={`group:${group.name}`}>{group.name}</option>
    {/each}
  </select>
  {#if !isFeed}
    <button class="retry" title={whyBlock ?? "AI summary of today's move from these headlines"} aria-label="Why is it moving?" disabled={!!whyBlock || (whyBusy && whyShown)} onclick={() => explain()}>Why is it moving?</button>
  {/if}
  {#if isFeed && feed?.length}
    <select aria-label="Ticker" bind:value={ticker}>
      <option value="">All tickers</option>
      {#each tickers as value}<option {value}>{value}</option>{/each}
    </select>
    <select aria-label="Publisher" bind:value={publisher}>
      <option value="">All publishers</option>
      {#each publishers as value}<option {value}>{value}</option>{/each}
    </select>
    <select aria-label="Topic" bind:value={topic}>
      <option value="">All topics</option>
      {#each allTopics as value}<option {value}>{value}</option>{/each}
    </select>
  {/if}
  {/if}
</div>

{#if wire.open}
  <NewsFlow {now} {watchlist} bind:prefs={wire} onopen={open} />
{:else}
{#if whyShown && (whyBusy || whyError || whyResult)}
  <section class="why" aria-label={`Why ${symbol} is moving`} aria-live="polite">
    {#if whyBusy}
      <p class="muted" aria-busy="true"><ThinkingOrb state="listening" label="Reading the headlines" /> Asking AI why {symbol} is moving…</p>
    {:else if whyError}
      <p>Could not summarize: {whyError} <button class="retry" title="Ask again" aria-label="Ask again" onclick={() => explain(true)}>Retry</button></p>
    {:else if whyResult}
      <p class="summary">{whyResult.summary}</p>
      {#if whyResult.used.length}
        <ul class="used" aria-label="Headlines the summary used">
          {#each whyResult.used as h (h.link)}
            <li><button class="link" title={h.link} onclick={() => open(h)}>{h.title}</button> <span class="muted">{h.publisher ? `${h.publisher} · ` : ""}{ago(h.published, now)}</span></li>
          {/each}
        </ul>
      {:else}
        <p class="muted">The AI found no headline that explains the move.</p>
      {/if}
      <p class="muted">
        <small>AI-generated by {whyResult.model}, {ago(whyResult.at, now)}, from the headlines shown here; it can be wrong.</small>
        <button class="retry" title="Ask again" aria-label="Regenerate the summary" onclick={() => explain(true)}>Regenerate</button>
        <button class="retry" title="Hide the summary" aria-label="Hide the summary" onclick={() => (whyFor = null)}>Hide</button>
      </p>
    {/if}
  </section>
{/if}

{#if isFeed && emptyScope}
  <div class="msg">{scope === "watchlist" ? "Your watchlist is empty" : "This group is empty"}</div>
{:else if loaded === undefined && error}
  <div class="msg">
    Could not load news: {error}
    <button class="retry" onclick={onretry}>Retry</button>
  </div>
{:else if loaded === undefined && isFeed}
  <div class="msg" aria-busy="true">Loading news…</div>
{:else if loaded === undefined}
  <div class="list" aria-busy="true" aria-label="Loading news">
    {#each [0, 1, 2, 3, 4, 5] as i (i)}
      <div class="row">
        <span class="sk" style="width: {70 + ((i * 17) % 25)}%; height: 13px"></span>
        <span class="sk" style="width: 160px; height: 10px; margin-top: 6px"></span>
      </div>
    {/each}
  </div>
{:else if loaded.length === 0}
  <div class="msg">No recent news for {isFeed ? (scope === "watchlist" ? "your watchlist" : "this group") : symbol}</div>
{:else if rows.length === 0}
  <div class="msg">
    No headlines match these filters
    <button class="retry" onclick={clearFilters}>Clear filters</button>
  </div>
{:else}
  <ul class="list">
    {#each rows as a (a.link)}
      {@const toneTitle = a.ai_model ? "AI tone from " + a.ai_model + (a.ai_at == null ? "" : ", generated " + ago(a.ai_at, now)) : "Tone guessed from words in the headline"}
      <li>
        <button class="row" title={a.link} onclick={() => open(a)}>
          <span class="title">{a.title}</span>
          <span class="meta">
            {#each a.symbols as ticker}<span class="ticker" use:peek={ticker}>{ticker}</span>{/each}
            {#if a.publisher}<span>{a.publisher}</span> ·{/if}
            <time datetime={new Date(a.published * 1000).toISOString()}>{newsDate(a.published, offset)}</time>
            · <span>{ago(a.published, now)}</span>
            <span class="pill {sentimentTone(a.sentiment)}" title={toneTitle}
              >{sentimentLabel(a.sentiment)}</span
            >
            <small title={toneTitle}>{a.ai_model ? "AI" : "Keyword"}</small>
          </span>
        </button>
      </li>
    {/each}
  </ul>
{/if}
{/if}

<style>
  .seg { display: flex; background: var(--surface); border: 1px solid var(--faint); border-radius: 7px; padding: 2px; }
  .seg button { border: 0; background: none; padding: 2px 10px; border-radius: 5px; cursor: pointer; color: var(--muted); font: inherit; }
  .seg button.on { background: var(--bg); color: var(--text); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15); }
  .seg button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px 0;
  }
  select {
    min-width: 0;
    max-width: 100%;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: inherit;
    font: inherit;
    padding: 3px 6px;
  }
  .ticker {
    display: inline-block;
    margin-right: 6px;
    padding: 0 4px;
    border: 1px solid var(--faint);
    border-radius: 4px;
    font-size: 10.5px;
  }
  .list {
    flex: 1;
    min-height: 0;
    margin: 6px 0 0;
    padding: 0 6px 0 0;
    list-style: none;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .row {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 100%;
    padding: 8px 8px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
  }
  button.row {
    cursor: pointer;
  }
  button.row:hover,
  button.row:focus-visible {
    background: var(--surface);
  }
  li + li {
    border-top: 1px solid var(--faint);
  }
  .title {
    font-weight: 600;
    line-height: 1.3;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .meta {
    font-size: 11.5px;
    color: var(--muted);
  }
  .pill {
    display: inline-block;
    margin-left: 6px;
    padding: 0 7px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 650;
    line-height: 16px;
    vertical-align: 1px;
    color: var(--on-flat);
    background: var(--flat);
  }
  .pill.up {
    color: var(--on-up);
    background: var(--up);
  }
  .pill.down {
    color: var(--on-down);
    background: var(--down);
  }
  .why {
    margin: 4px 0;
    padding: 6px 8px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
  }
  .why p {
    margin: 4px 0;
  }
  .summary {
    line-height: 1.4;
  }
  .used {
    margin: 4px 0;
    padding-left: 16px;
    font-size: 12px;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .muted {
    color: var(--muted);
  }
  .retry:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    gap: 8px;
    color: var(--muted);
    text-align: center;
  }
  .retry {
    justify-self: center;
    border: 1px solid var(--faint);
    background: var(--surface);
    border-radius: 6px;
    padding: 3px 10px;
    cursor: pointer;
  }
</style>
