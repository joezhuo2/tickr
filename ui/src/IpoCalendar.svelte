<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { formatDay } from "./lib/calendar";
  import { volume } from "./lib/format";
  import { IPO_STATUSES, matches, monthLabel, monthOf, ROW_LIMIT, shiftMonth, type Ipo } from "./lib/marketCalendar";

  let { today, onopen }: { today: string; onopen: (symbol: string) => void } = $props();

  const REACH = 12;
  let offset = $state(0);
  let query = $state("");
  let rows = $state.raw<Ipo[] | undefined>(undefined);
  let error = $state<string | null>(null);
  let loading = $state(false);
  let seq = 0;

  const month = $derived(shiftMonth(monthOf(today), offset));
  const visible = $derived((rows ?? []).filter((r) => matches(r, query)));
  const groups = $derived(IPO_STATUSES.map((s) => ({ ...s, items: visible.filter((r) => r.status === s.id).slice(0, ROW_LIMIT) })).filter((g) => g.items.length));

  async function load(m: string, force = false) {
    const mine = ++seq;
    loading = true;
    error = null;
    if (!force) rows = undefined;
    try {
      const got = await invoke<Ipo[]>("get_ipo_calendar", { month: m, force });
      if (mine === seq) rows = got;
    } catch (e) {
      if (mine === seq) error = String(e);
    } finally {
      if (mine === seq) loading = false;
    }
  }

  $effect(() => {
    void load(month);
  });
</script>

<div class="bar">
  <div class="row-ctl">
    <button class="btn icon" aria-label="Previous month" title="Previous month" disabled={offset <= -REACH} onclick={() => offset--}>‹</button>
    <span class="range">{monthLabel(month)}</span>
    <button class="btn icon" aria-label="Next month" title="Next month" disabled={offset >= REACH} onclick={() => offset++}>›</button>
    <button class="btn" disabled={offset === 0} onclick={() => (offset = 0)}>This month</button>
  </div>
  <div class="row-ctl">
    <input class="filter" type="search" placeholder="Filter symbol or name" aria-label="Filter symbol or name" bind:value={query} />
    <button class="btn" disabled={loading} onclick={() => load(month, true)}>{loading ? "Refreshing…" : "Refresh"}</button>
  </div>
</div>
{#if rows === undefined && error}
  <div class="msg">
    Could not load IPOs: {error}
    <button class="btn" onclick={() => load(month)}>Retry</button>
  </div>
{:else if rows === undefined}
  <div class="list" aria-busy="true" aria-label="Loading IPOs">
    {#each [0, 1, 2, 3] as i (i)}
      <div class="item">
        <span class="sk" style="width: {40 + ((i * 17) % 25)}%; height: 13px"></span>
        <span class="sk" style="width: 140px; height: 10px; margin-top: 6px"></span>
      </div>
    {/each}
  </div>
{:else}
  <p class="sub muted">{visible.length} IPOs in {monthLabel(month)} · Nasdaq IPO calendar</p>
  {#if error}<p class="err" role="alert">{error}</p>{/if}
  {#if groups.length === 0}
    <div class="msg">{rows.length === 0 ? `No IPOs listed for ${monthLabel(month)}` : "Nothing matches the filter"}</div>
  {:else}
    <div class="list">
      {#each groups as g (g.id)}
        <h3 class="day">{g.label}</h3>
        <ul>
          {#each g.items as r, i (i)}
            <li>
              {#snippet body()}
                <span class="title">{r.symbol || "No ticker yet"} <span class="muted name">{r.name}</span></span>
                <span class="meta">
                  {#if r.date}<span>{g.id === "filed" ? "Filed" : g.id === "priced" ? "Priced" : "Expected"} {formatDay(r.date, { month: "short", day: "numeric" })}</span>{/if}
                  {#if r.exchange}<span>{r.exchange}</span>{/if}
                  {#if r.price}<span>Price <b>{r.price}</b></span>{/if}
                  {#if r.shares != null}<span>Shares <b>{volume(r.shares)}</b></span>{/if}
                  {#if r.value != null}<span>Deal <b>${volume(r.value)}</b></span>{/if}
                </span>
              {/snippet}
              {#if r.symbol}
                <button class="item" title="Open {r.symbol}" onclick={() => onopen(r.symbol)}>{@render body()}</button>
              {:else}
                <div class="item">{@render body()}</div>
              {/if}
            </li>
          {/each}
        </ul>
      {/each}
    </div>
  {/if}
{/if}

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 6px;
    font-size: 11.5px;
  }
  .row-ctl {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .range {
    min-width: 120px;
    text-align: center;
    font-weight: 600;
  }
  .btn {
    border: 1px solid var(--faint);
    background: var(--surface);
    border-radius: 6px;
    padding: 3px 10px;
    cursor: pointer;
  }
  .btn:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .btn.icon {
    padding: 0 9px;
    font-size: 15px;
    line-height: 20px;
  }
  .filter {
    width: 160px;
    padding: 3px 8px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
    font: inherit;
  }
  .btn:focus-visible,
  .item:focus-visible,
  .filter:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .sub {
    margin: 4px 0 0;
    font-size: 11.5px;
  }
  .muted {
    color: var(--muted);
  }
  .name {
    font-weight: 400;
  }
  .list {
    flex: 1;
    min-height: 0;
    margin: 6px 0 0;
    padding: 0 6px 0 0;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .list ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li + li {
    border-top: 1px solid var(--faint);
  }
  h3.day {
    position: sticky;
    top: 0;
    z-index: 1;
    margin: 0;
    padding: 8px 8px 4px;
    background: var(--bg);
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .item {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 100%;
    padding: 8px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
  }
  button.item {
    cursor: pointer;
  }
  button.item:hover,
  button.item:focus-visible {
    background: var(--surface);
  }
  .title {
    font-weight: 600;
  }
  .meta {
    font-size: 11.5px;
    color: var(--muted);
  }
  .meta > span + span {
    margin-left: 10px;
  }
  .meta b {
    color: var(--text);
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  .err {
    margin: 4px 0;
    color: var(--down);
  }
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    gap: 8px;
    color: var(--muted);
    text-align: center;
  }
  .msg .btn {
    justify-self: center;
  }
</style>
