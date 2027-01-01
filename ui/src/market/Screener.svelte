<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { untrack } from "svelte";
  import AiAsk from "../shell/AiAsk.svelte";
  import ScreenFieldPicker from "./ScreenFieldPicker.svelte";
  import { parseScreen, screenPrompt } from "../lib/aiAssist";
  import { direction } from "../lib/format";
  import { publishSp500 } from "../lib/market/breadthStore.svelte";
  import { dailyChart } from "../lib/chart/dailyBars";
  import { parseBound } from "../lib/market/assetScreeners";
  import { fetchJson } from "../lib/webFetch";
  import { MARKET_UNIVERSES, isMarketUniverse, loadMarketUniverse, type MarketRow, type MarketUniverse } from "../lib/market/marketUniverse";
  import {
    DEFAULT_OPTIONS,
    OPTIONS_KEY,
    REFRESHES,
    TIMEFRAMES,
    UNIVERSES,
    cleanScreenOptions,
    matchAlert,
    needsBars,
    newMatches,
    withChartPatterns,
    type ScreenOptions,
    type Universe,
  } from "../lib/market/screenExtras";
  import { MAX_NAME, MAX_RULES, fieldOf, migrateRule, needsFundamentals, sameRules } from "../lib/market/screener";
  import {
    MAX_COLUMNS,
    STAGE2_CAP,
    UI_OP_LABEL,
    cleanFieldColumns,
    defaultRule,
    enumOptions,
    fieldById,
    filterItems,
    formatValue,
    needsDaily,
    rankForBars,
    ruleOk,
    sortByField,
    splitRules,
    toRule,
    uiOpOf,
    uiOps,
    type Item,
    type ScreenField,
    type SortDir,
    type UiOp,
  } from "../lib/market/screenFields";
  import type { Candle, SavedScreen, ScreenFundamentals, ScreenRow, ScreenRule } from "../lib/types";
  import { peek } from "../lib/watchlist/peek.svelte";

  let {
    symbols,
    screens,
    columns,
    starred,
    onopen,
    onstar,
    onsave,
    ondelete,
    oncolumns,
  }: {
    symbols: string[];
    screens: SavedScreen[];
    columns: string[];
    starred: string[];
    onopen: (symbol: string) => void;
    onstar: (symbol: string) => void;
    onsave: (name: string, rules: ScreenRule[]) => Promise<string | undefined>;
    ondelete: (name: string) => void;
    oncolumns: (columns: string[]) => void;
  } = $props();

  interface Draft {
    id: number;
    kind: string;
    op: UiOp;
    text: string;
    text2: string;
    values: string[];
  }

  const BATCH = 25;
  const ROW_LIMIT = 300;
  const DAILY_PARALLEL = 6;
  const UNIVERSE_KEY = "tickr.screenUniverse";

  function storedOptions(): ScreenOptions {
    try {
      return cleanScreenOptions(JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? "null"), localStorage.getItem(UNIVERSE_KEY));
    } catch {
      return { ...DEFAULT_OPTIONS };
    }
  }

  let nextId = 0;
  let options = $state<ScreenOptions>(storedOptions());
  const universe = $derived(options.universe === "watchlist" && !symbols.length ? "sp500" : options.universe);
  const builtIn = $derived(!isMarketUniverse(universe));
  let lists = $state<Partial<Record<Universe, string[]>>>({});
  let market = $state.raw<Partial<Record<MarketUniverse, { rows: MarketRow[]; total: number }>>>({});
  let lastMatches: Set<string> | null = null;
  let matchKey = "";
  let done = $state(0);
  let fundDone = $state(0);
  let fundTotal = $state(0);
  let cancelled = $state(false);
  let drafts = $state<Draft[]>([]);
  let name = $state("");
  let saveError = $state<string | null>(null);
  let rows = $state.raw<MarketRow[]>([]);
  let loading = $state(false);
  let loadError = $state<string | null>(null);
  let funds = $state(new Map<string, ScreenFundamentals>());
  let fundLoading = $state(false);
  let daily = $state(new Map<string, readonly Candle[]>());
  let dailyFailed = $state(new Set<string>());
  let dailyLoading = $state(false);
  let dailyDone = $state(0);
  let dailyTotal = $state(0);
  let sortKey = $state<string | null>(null);
  let sortDir = $state<SortDir>("desc");
  let limit = $state(ROW_LIMIT);
  let seq = 0;
  let fundSeq = 0;
  let dailySeq = 0;

  function toDraft(raw: ScreenRule): Draft {
    const rule = migrateRule(raw);
    return {
      id: nextId++,
      kind: rule.kind,
      op: uiOpOf(rule, fieldById(rule.kind)),
      text: String(rule.value),
      text2: rule.value2 == null ? "" : String(rule.value2),
      values: [...(rule.values ?? [])],
    };
  }

  const rules = $derived<ScreenRule[]>(drafts.map((d) => toRule(d.kind, d.op, parseBound(d.text), parseBound(d.text2), d.values)));
  const colIds = $derived(cleanFieldColumns(columns));
  const cols = $derived(colIds.flatMap((k) => fieldById(k) ?? []));
  const bySymbol = $derived(new Map(rows.map((r) => [r.symbol, r])));
  const pool = $derived(isMarketUniverse(universe) ? (market[universe]?.rows.map((r) => r.symbol) ?? []) : universe === "watchlist" ? symbols : (lists[universe] ?? []));
  const listPending = $derived(isMarketUniverse(universe) ? !market[universe] : universe !== "watchlist" && !lists[universe]);
  const wantsBars = $derived(builtIn && needsBars(rules));
  const frame = $derived(TIMEFRAMES.find((t) => t.id === options.interval) ?? TIMEFRAMES[0]);
  const loaded = $derived(pool.flatMap((s) => bySymbol.get(s) ?? []));
  const items = $derived<Item[]>(loaded.map((r) => ({ ...funds.get(r.symbol), ...r, daily: daily.get(r.symbol) })));
  const failed = $derived(loaded.filter((r) => r.error));
  const split = $derived(splitRules(rules, builtIn));
  const early = $derived(filterItems(items, split.pre));
  const dailyIds = $derived([...new Set([...split.post.map((r) => migrateRule(r).kind), ...colIds, ...(sortKey ? [sortKey] : [])])].filter((id) => {
    const f = fieldById(id);
    return !!f && needsDaily(f, builtIn);
  }));
  const targets = $derived(dailyIds.length ? rankForBars(early, STAGE2_CAP).map((r) => r.symbol) : []);
  const targetSet = $derived(new Set(targets));
  const targetKey = $derived(targets.join(","));
  const cut = $derived(dailyIds.length ? Math.max(0, early.length - STAGE2_CAP) : 0);
  const matches = $derived(split.post.length ? filterItems(early.filter((r) => targetSet.has(r.symbol) && r.daily), split.post) : early);
  const shown = $derived(sortByField(matches, sortKey, sortDir));
  const savable = $derived(name.trim().length >= 1 && name.trim().length <= MAX_NAME && rules.length >= 1 && rules.length <= MAX_RULES && rules.every(ruleOk));
  const wantsFunds = $derived(builtIn && needsFundamentals(colIds, rules));
  const fundFailed = $derived(pool.filter((s) => funds.get(s)?.error).length);
  const marketInfo = $derived(isMarketUniverse(universe) ? market[universe] : undefined);
  const dailyMissing = $derived(targets.filter((s) => dailyFailed.has(s)).length);

  function add(kind: string) {
    const f = fieldById(kind);
    if (!f || drafts.length >= MAX_RULES) return;
    drafts.push(toDraft(defaultRule(f)));
  }

  function remove(id: number) {
    drafts = drafts.filter((d) => d.id !== id);
  }

  function setOp(d: Draft, op: UiOp) {
    d.op = op;
    if (op === "is") d.values = d.values.slice(0, 1);
  }

  function apply(screen: SavedScreen) {
    drafts = screen.rules.map(toDraft);
    name = screen.name;
    saveError = null;
  }

  async function save() {
    if (!savable) return;
    saveError = (await onsave(name.trim(), rules)) ?? null;
  }

  function toggleColumn(key: string) {
    if (colIds.includes(key)) oncolumns(colIds.filter((k) => k !== key));
    else if (colIds.length < MAX_COLUMNS) oncolumns([...colIds, key]);
  }

  function sortBy(key: string) {
    const first: SortDir = key === "symbol" ? "asc" : "desc";
    if (sortKey !== key) {
      sortKey = key;
      sortDir = first;
    } else if (sortDir === first) {
      sortDir = first === "asc" ? "desc" : "asc";
    } else {
      sortKey = null;
    }
  }

  const ariaSort = (key: string) => (sortKey !== key ? "none" : sortDir === "asc" ? "ascending" : "descending");
  const arrow = (key: string) => (sortKey !== key ? "" : sortDir === "asc" ? " ▲" : " ▼");

  function cell(def: ScreenField, r: Item): string {
    if (fieldOf(def.id)?.fund && fundLoading && !funds.has(r.symbol)) return "…";
    if (dailyLoading && !r.daily && targetSet.has(r.symbol) && needsDaily(def, builtIn)) return "…";
    return formatValue(def, r);
  }

  function tone(def: ScreenField, r: Item): string {
    const v = def.get(r);
    return def.signed && typeof v === "number" ? direction(v) : "";
  }

  function setOption(patch: Partial<ScreenOptions>) {
    const next = { ...options, ...patch };
    if (next.universe !== options.universe || next.interval !== options.interval) rows = [];
    if (next.universe !== options.universe) {
      dailySeq++;
      daily = new Map();
      dailyFailed = new Set();
      dailyLoading = false;
    }
    options = next;
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  }

  function checkNewMatches() {
    if (wantsFunds && pool.some((s) => !funds.has(s))) return;
    if (split.post.length && targets.some((s) => !daily.has(s) && !dailyFailed.has(s))) return;
    const current = matches.map((r) => r.symbol);
    const k = `${key}|${JSON.stringify(rules)}`;
    if (k !== matchKey) {
      matchKey = k;
      lastMatches = null;
    }
    const added = newMatches(lastMatches, current);
    lastMatches = new Set(current);
    if (options.alert && drafts.length && added.length) invoke("send_notification", matchAlert(added, name)).catch(console.warn);
  }

  function retry() {
    funds = new Map([...funds].filter(([, f]) => !f.error));
    dailyFailed = new Set();
    load();
    if (wantsFunds) loadFunds();
  }

  function cancel() {
    seq++;
    fundSeq++;
    dailySeq++;
    cancelled = true;
    loading = false;
    fundLoading = false;
    dailyLoading = false;
  }

  async function batches<T>(list: string[], mine: () => boolean, fetch: (chunk: string[]) => Promise<T[]>, take: (got: T[], done: number) => void) {
    for (let i = 0; i < list.length; i += BATCH) {
      const got = await fetch(list.slice(i, i + BATCH));
      if (!mine()) return;
      take(got, Math.min(list.length, i + BATCH));
    }
  }

  async function loadMarket(id: MarketUniverse, mine: number) {
    loading = true;
    loadError = null;
    try {
      const got = await loadMarketUniverse(id, fetchJson, (region, offset) => invoke("get_region_universe", { region, offset }), () => mine === seq);
      if (mine !== seq) return;
      market = { ...market, [id]: got };
      rows = got.rows;
      checkNewMatches();
    } catch (e) {
      if (mine === seq) loadError = String(e);
    } finally {
      if (mine === seq) loading = false;
    }
  }

  async function load(fresh = false) {
    const mine = ++seq;
    cancelled = false;
    loading = false;
    loadError = null;
    const u = universe;
    if (isMarketUniverse(u)) {
      if (fresh || !market[u]) return loadMarket(u, mine);
      rows = market[u]!.rows;
      return;
    }
    if (u !== "watchlist" && !lists[u]) {
      try {
        const got = await invoke<string[]>("get_universe_symbols", { universe: u });
        lists = { ...lists, [u]: got };
      } catch (e) {
        if (mine === seq) loadError = String(e);
      }
      return;
    }
    const list = [...pool];
    const interval = options.interval;
    const bars = wantsBars;
    if (!list.length) {
      rows = [];
      loading = false;
      return;
    }
    loading = true;
    loadError = null;
    done = 0;
    try {
      await batches(
        list,
        () => mine === seq,
        (chunk) => invoke<ScreenRow[]>("get_screener_data", { symbols: chunk, universe: u, interval, fresh, bars }),
        (got, n) => {
          const incoming = got.map(withChartPatterns);
          const seen = new Set(incoming.map((r) => r.symbol));
          rows = [...incoming, ...rows.filter((r) => !seen.has(r.symbol))];
          done = n;
          if (u === "sp500" && interval === "1d") publishSp500(rows, list.length);
        },
      );
      if (mine === seq) checkNewMatches();
    } catch (e) {
      if (mine === seq) loadError = String(e);
    } finally {
      if (mine === seq) loading = false;
    }
  }

  async function loadFunds() {
    const mine = ++fundSeq;
    const want = pool.filter((s) => !funds.has(s));
    if (!want.length) {
      fundLoading = false;
      return;
    }
    fundLoading = true;
    fundDone = 0;
    fundTotal = want.length;
    try {
      await batches(
        want,
        () => mine === fundSeq,
        (chunk) => invoke<ScreenFundamentals[]>("get_screener_fundamentals", { symbols: chunk, universe }),
        (got, n) => {
          funds = new Map([...funds, ...got.map((f): [string, ScreenFundamentals] => [f.symbol, f])]);
          fundDone = n;
        },
      );
    } catch (e) {
      const blank = { market_cap: null, pe: null, eps: null, dividend_yield: null, revenue_growth: null, profit_margin: null, beta: null, sector: null, error: String(e) };
      if (mine === fundSeq) funds = new Map([...want.map((symbol): [string, ScreenFundamentals] => [symbol, { symbol, ...blank }]), ...funds]);
    } finally {
      if (mine === fundSeq) fundLoading = false;
    }
  }

  async function loadDaily(list: string[]) {
    const mine = ++dailySeq;
    const want = list.filter((s) => !daily.has(s) && !dailyFailed.has(s));
    if (!want.length) {
      dailyLoading = false;
      return;
    }
    dailyLoading = true;
    dailyDone = 0;
    dailyTotal = want.length;
    const got = new Map<string, readonly Candle[]>();
    const bad = new Set<string>();
    const flush = () => {
      if (got.size) daily = new Map([...daily, ...got]);
      if (bad.size) dailyFailed = new Set([...dailyFailed, ...bad]);
      got.clear();
      bad.clear();
    };
    let next = 0;
    const worker = async () => {
      while (next < want.length && mine === dailySeq) {
        const s = want[next++];
        try {
          const candles = (await dailyChart(s)).candles;
          if (candles.length) got.set(s, candles);
          else bad.add(s);
        } catch {
          bad.add(s);
        }
        if (mine === dailySeq) dailyDone++;
        if (got.size + bad.size >= 10) flush();
      }
    };
    await Promise.all(Array.from({ length: DAILY_PARALLEL }, worker));
    flush();
    if (mine === dailySeq) dailyLoading = false;
  }

  const key = $derived(`${universe}:${options.interval}:${[...pool].sort().join(",")}`);
  $effect(() => {
    key;
    wantsBars;
    untrack(() => load());
  });
  $effect(() => {
    if (!options.refresh) return;
    const timer = setInterval(() => {
      if (!loading) untrack(() => load(true));
    }, options.refresh * 1000);
    return () => clearInterval(timer);
  });
  $effect(() => {
    key;
    if (wantsFunds) untrack(loadFunds);
  });
  $effect(() => {
    const list = targetKey ? targetKey.split(",") : [];
    if (loading || fundLoading || cancelled) return;
    const timer = setTimeout(() => untrack(() => loadDaily(list)), 400);
    return () => clearTimeout(timer);
  });
</script>

<div class="screener">
  <div class="universe" role="group" aria-label="Universe">
    {#each UNIVERSES as u (u.id)}
      <button class:on={universe === u.id} aria-pressed={universe === u.id} disabled={u.id === "watchlist" && !symbols.length} title={u.id === "watchlist" && !symbols.length ? "Star a stock to screen your watchlist" : undefined} onclick={() => setOption({ universe: u.id })}>{u.label}</button>
    {/each}
    <select class="more" class:on={!builtIn} aria-label="US market and global universes" value={builtIn ? "" : universe} onchange={(e) => e.currentTarget.value && setOption({ universe: e.currentTarget.value as MarketUniverse })}>
      <option value="">More universes…</option>
      {#each ["US market", "Global"] as g (g)}
        <optgroup label={g}>
          {#each MARKET_UNIVERSES.filter((m) => m.group === g) as m (m.id)}
            <option value={m.id}>{m.label}</option>
          {/each}
        </optgroup>
      {/each}
    </select>
  </div>
  <div class="universe" role="group" aria-label="Timeframe">
    {#if builtIn}
      {#each TIMEFRAMES as t (t.id)}
        <button class:on={options.interval === t.id} aria-pressed={options.interval === t.id} aria-label={`Evaluate rules on ${t.bars}`} onclick={() => setOption({ interval: t.id })}>{t.label}</button>
      {/each}
    {/if}
    <label class="opt">
      Refresh
      <select aria-label="Auto-refresh" value={options.refresh} onchange={(e) => setOption({ refresh: Number(e.currentTarget.value) })}>
        {#each REFRESHES as r (r.secs)}
          <option value={r.secs}>{r.label}</option>
        {/each}
      </select>
    </label>
    <label class="opt" title="Notify when a refresh finds a symbol that newly matches">
      <input type="checkbox" checked={options.alert} onchange={(e) => setOption({ alert: e.currentTarget.checked })} />
      Alert on new match
    </label>
  </div>

  {#if screens.length}
    <div class="saved" role="group" aria-label="Saved filters">
      {#each screens as s (s.name)}
        <span class="chip" class:on={sameRules(rules, s.rules)}>
          <button class="pick" onclick={() => apply(s)}>{s.name}</button>
          <button class="del" aria-label={`Delete filter ${s.name}`} title="Delete" onclick={() => ondelete(s.name)}>×</button>
        </span>
      {/each}
    </div>
  {/if}

  <AiAsk label="Describe a screen" placeholder="e.g. large caps down 3% on high volume" system={screenPrompt()} parse={parseScreen} onfill={(list) => { drafts = list.map(toDraft); saveError = null; }} />

  <div class="rules">
    {#each drafts as d, i (d.id)}
      {@const ok = ruleOk(rules[i])}
      {@const def = fieldById(d.kind)}
      <div class="rule">
        <span class="field" title={def?.group}>{def?.label ?? d.kind}</span>
        {#if def}
          <select aria-label="Condition" value={d.op} onchange={(e) => setOp(d, e.currentTarget.value as UiOp)}>
            {#each uiOps(def) as op (op)}
              <option value={op}>{UI_OP_LABEL[op]}</option>
            {/each}
          </select>
          {#if def.type === "enum" && d.op === "any"}
            <select
              multiple
              size="4"
              aria-label={`${def.label} values`}
              aria-invalid={!ok}
              class:bad={!ok}
              onchange={(e) => (d.values = [...e.currentTarget.selectedOptions].map((o) => o.value))}
            >
              {#each enumOptions(def, items) as s (s.value)}
                <option value={s.value} selected={d.values.includes(s.value)}>{s.label}</option>
              {/each}
            </select>
          {:else if def.type === "enum"}
            <select aria-label={def.label} aria-invalid={!ok} class:bad={!ok} value={d.values[0] ?? ""} onchange={(e) => (d.values = e.currentTarget.value ? [e.currentTarget.value] : [])}>
              <option value="">Choose…</option>
              {#each enumOptions(def, items) as s (s.value)}
                <option value={s.value}>{s.label}</option>
              {/each}
            </select>
          {:else if def.type !== "boolean"}
            <input class:bad={!ok} aria-label="Value" aria-invalid={!ok} inputmode="decimal" maxlength="12" bind:value={d.text} />
            {#if d.op === "between"}
              <span class="unit">and</span>
              <input class:bad={!ok} aria-label="Upper value" aria-invalid={!ok} inputmode="decimal" maxlength="12" bind:value={d.text2} />
            {/if}
            {#if def.unit}<span class="unit">{def.unit}</span>{/if}
          {/if}
          {#if needsDaily(def, builtIn)}<span class="unit" title={`Computed from daily bars for the top ${STAGE2_CAP} by market cap that pass the other filters`}>daily bars</span>{/if}
        {/if}
        <button class="x" aria-label="Remove filter" title="Remove" onclick={() => remove(d.id)}>×</button>
      </div>
    {/each}
    <div class="adds">
      {#if drafts.length < MAX_RULES}
        <ScreenFieldPicker label="Add filter" onpick={add} />
      {/if}
      <ScreenFieldPicker label={`Columns (${colIds.length}/${MAX_COLUMNS})`} chosen={colIds} onpick={toggleColumn} keepOpen />
    </div>
  </div>

  {#if drafts.length}
    <form
      class="save"
      onsubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <input placeholder="Name this filter" aria-label="Filter name" maxlength={MAX_NAME} bind:value={name} oninput={() => (saveError = null)} />
      <button type="submit" disabled={!savable}>Save</button>
    </form>
    {#if saveError}<p class="error" role="alert">{saveError}</p>{/if}
  {/if}

  <p class="status" aria-live="polite">
    {#if loading && !loaded.length}
      {builtIn ? `Loading ${frame.bars}… ${done} of ${pool.length}` : "Loading listings…"}
      <button class="link" onclick={cancel}>Cancel</button>
    {:else if loadError}
      Could not load: {loadError}
      <button class="link" onclick={retry}>Retry</button>
    {:else}
      {matches.length} of {loaded.length - failed.length} match{drafts.length ? "" : " (no filters yet)"}{#if loading && builtIn}{" "}· loading {done} of {pool.length}…{/if}
      {#if fundLoading} · loading fundamentals {fundDone} of {fundTotal}…{/if}
      {#if dailyLoading} · daily bars {dailyDone} of {dailyTotal}…{/if}
      {#if loading || fundLoading || dailyLoading}<button class="link" onclick={cancel}>Cancel</button>{/if}
      {#if cancelled && !loading} · cancelled{/if}
      {#if failed.length}
        · <span title={failed.map((r) => `${r.symbol}: ${r.error}`).join("\n")}>{failed.length} unavailable</span>
      {/if}
      {#if dailyMissing && !dailyLoading} · {dailyMissing} without daily bars{/if}
      {#if (failed.length || cancelled || dailyMissing || fundFailed) && !loading && !dailyLoading && !fundLoading}
        <button class="link" onclick={retry}>Retry</button>
      {/if}
      {#if fundFailed && !fundLoading}
        · <span title="Yahoo returned no fundamentals for these symbols">{fundFailed} without fundamentals</span>
      {/if}
    {/if}
  </p>
  {#if !builtIn || dailyIds.length}
    <p class="limits">
      {#if marketInfo && universe.startsWith("region_")}Yahoo listings, largest {marketInfo.rows.length.toLocaleString()} of {marketInfo.total.toLocaleString()} by market cap, delayed quotes.{:else if !builtIn}Nasdaq listings of every US stock, delayed quotes.{/if}
      {#if dailyIds.length}Daily-bar fields cover the top {STAGE2_CAP} by market cap after the other filters{#if cut}; {cut.toLocaleString()} not checked{/if}.{/if}
    </p>
  {/if}

  <div class="wrap">
    <table>
      <thead>
        <tr>
          <th scope="col" aria-sort={ariaSort("symbol")}><button onclick={() => sortBy("symbol")}>Symbol{arrow("symbol")}</button></th>
          {#each cols as c (c.id)}
            <th scope="col" aria-sort={ariaSort(c.id)}><button onclick={() => sortBy(c.id)}>{c.label}{arrow(c.id)}</button></th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each shown.slice(0, limit) as r (r.symbol)}
          <tr>
            <th scope="row">
              <button class="star" class:on={starred.includes(r.symbol)} aria-pressed={starred.includes(r.symbol)} aria-label={`${starred.includes(r.symbol) ? "Unstar" : "Star"} ${r.symbol}`} title={starred.includes(r.symbol) ? "Remove from watchlist" : "Add to watchlist"} onclick={() => onstar(r.symbol)}>{starred.includes(r.symbol) ? "★" : "☆"}</button>
              <button onclick={() => onopen(r.symbol)} use:peek={r.symbol}>{r.symbol}</button>
            </th>
            {#each cols as c (c.id)}
              <td class:text={c.type === "enum"} class={tone(c, r)}>{cell(c, r)}</td>
            {/each}
          </tr>
        {:else}
          {#if (loading && !loaded.length) || (!loadError && listPending)}
            {#each [0, 1, 2, 3, 4, 5, 6, 7] as i (i)}
              <tr class="skrow" aria-hidden="true">
                <th scope="row"><span class="sk" style:width="{44 + ((i * 17) % 24)}px"></span></th>
                {#each cols as c (c.id)}
                  <td><span class="sk"></span></td>
                {/each}
              </tr>
            {/each}
          {/if}
        {/each}
      </tbody>
    </table>
  </div>
  {#if shown.length > limit}<div><button class="link" onclick={() => (limit += ROW_LIMIT)}>Show {Math.min(ROW_LIMIT, shown.length - limit)} more</button></div>{/if}
</div>

<style>
  .screener {
    flex: 1;
    min-height: 0;
    margin-top: 6px;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .universe {
    display: flex;
    gap: 4px;
  }
  .universe button,
  .link {
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    padding: 2px 8px;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 600;
  }
  .universe button.on,
  .universe select.more.on {
    border-color: var(--accent);
    color: var(--text);
  }
  .field {
    font-weight: 600;
  }
  .limits {
    margin: 0;
    color: var(--muted);
    font-size: 11px;
  }
  .link {
    margin-left: 4px;
  }
  .universe {
    flex-wrap: wrap;
    align-items: center;
  }
  .opt {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: 6px;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
  }
  .skrow .sk {
    display: inline-block;
    width: 40px;
    height: 10px;
    border-radius: 3px;
  }
  .skrow:hover {
    background: none;
  }
  .universe button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .universe button:hover:not(:disabled),
  .link:hover {
    color: var(--text);
  }
  tbody th .star {
    margin-right: 4px;
    color: var(--muted);
    font-size: 12px;
  }
  tbody th .star.on {
    color: var(--accent);
  }
  .saved {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
  }
  .chip.on {
    border-color: var(--accent);
  }
  .chip button {
    border: 0;
    background: none;
    color: var(--muted);
    cursor: pointer;
    font-size: 11px;
    font-weight: 600;
  }
  .chip .pick {
    padding: 2px 4px 2px 8px;
  }
  .chip .del {
    padding: 2px 6px 2px 2px;
  }
  .chip button:hover {
    color: var(--text);
  }
  .chip .del:hover {
    color: var(--down);
  }
  .rules {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .rule,
  .adds,
  .save {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
  }
  .rule,
  .adds {
    flex-wrap: wrap;
  }
  .unit {
    color: var(--muted);
  }
  select,
  input:not([type="checkbox"]) {
    padding: 2px 6px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }
  input:not([type="checkbox"]) {
    width: 70px;
    font-variant-numeric: tabular-nums;
  }
  .save input {
    flex: 1;
    min-width: 0;
    width: auto;
  }
  select.bad,
  input.bad {
    border-color: var(--down);
  }
  .x {
    margin-left: auto;
  }
  .rule button,
  .save button {
    border: 0;
    border-radius: 6px;
    background: none;
    padding: 2px 8px;
    color: var(--muted);
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 600;
  }
  .save button {
    background: var(--surface);
  }
  .rule button:hover,
  .save button:hover:not(:disabled) {
    color: var(--text);
  }
  .save button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .adds {
    align-items: flex-start;
  }
  .error {
    margin: 0;
    color: var(--down);
    font-size: 12px;
  }
  .status {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }
  .wrap {
    overflow-x: auto;
    padding-bottom: 2px;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 4px 8px;
    text-align: right;
    white-space: nowrap;
  }
  thead th {
    color: var(--muted);
    font-weight: 600;
  }
  thead th:first-child,
  tbody th {
    text-align: left;
  }
  td.text {
    text-align: left;
  }
  thead button,
  tbody th button {
    border: 0;
    background: none;
    padding: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  thead button:hover {
    color: var(--text);
  }
  tbody th button {
    font-weight: 750;
    font-size: 13px;
  }
  tbody tr {
    border-top: 1px solid var(--faint);
  }
  tbody tr:hover {
    background: var(--surface);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
</style>
