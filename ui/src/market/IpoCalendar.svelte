<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import Icon from "../ui/Icon.svelte";
  import { formatDay } from "../lib/market/calendar";
  import { volume } from "../lib/format";
  import { IPO_STATUSES, matches, monthLabel, monthOf, ROW_LIMIT, shiftMonth, type Ipo } from "../lib/market/marketCalendar";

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

<div class="bar agenda">
  <div class="row-ctl">
    <button class="btn icon" aria-label="Previous month" title="Previous month" disabled={offset <= -REACH} onclick={() => offset--}><Icon name="back" /></button>
    <span class="range">{monthLabel(month)}</span>
    <button class="btn icon" aria-label="Next month" title="Next month" disabled={offset >= REACH} onclick={() => offset++}><Icon name="next" /></button>
    <button class="btn" disabled={offset === 0} onclick={() => (offset = 0)}>This month</button>
  </div>
  <div class="row-ctl">
    <input class="filter" type="search" placeholder="Filter symbol or name" aria-label="Filter symbol or name" bind:value={query} />
    <button class="btn icon" title="Refresh" aria-label="Refresh" aria-busy={loading} disabled={loading} onclick={() => load(month, true)}><Icon name="refresh" /></button>
  </div>
</div>
{#if rows === undefined && error}
  <div class="msg msg-mid agenda">
    Could not load IPOs: {error}
    <button class="btn" onclick={() => load(month)}>Retry</button>
  </div>
{:else if rows === undefined}
  <div class="list agenda" aria-busy="true" aria-label="Loading IPOs">
    {#each [0, 1, 2, 3] as i (i)}
      <div class="item">
        <span class="sk" style="width: {40 + ((i * 17) % 25)}%; height: 13px"></span>
        <span class="sk" style="width: 140px; height: 10px; margin-top: 6px"></span>
      </div>
    {/each}
  </div>
{:else}
  <p class="sub muted agenda">{visible.length} IPOs in {monthLabel(month)} · Nasdaq IPO calendar</p>
  {#if error}<p class="err agenda" role="alert">{error}</p>{/if}
  {#if groups.length === 0}
    <div class="msg msg-mid agenda">{rows.length === 0 ? `No IPOs listed for ${monthLabel(month)}` : "Nothing matches the filter"}</div>
  {:else}
    <div class="list agenda">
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
    flex-wrap: wrap;
  }
  .row-ctl {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .range {
    font-weight: 600;
  }
  .item:focus-visible,
  .filter:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .muted {
    color: var(--muted);
  }
  li + li {
    border-top: 1px solid var(--faint);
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
  .meta > span + span {
    margin-left: 10px;
  }
</style>
