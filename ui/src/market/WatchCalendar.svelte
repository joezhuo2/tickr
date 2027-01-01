<script lang="ts">
  import { ago } from "../lib/format";
  import { filterKind, formatDay, groupByDate, nyDay, watchEntries, failedSymbols, type WatchKindFilter } from "../lib/market/calendar";
  import type { WatchDates } from "../lib/types";

  let {
    dates,
    error,
    loading,
    at,
    count,
    today,
    now,
    kind = $bindable("all"),
    onopen,
    onretry,
  }: {
    dates: WatchDates[] | undefined;
    error: string | null;
    loading: boolean;
    at: number;
    count: number;
    today: string;
    now: number;
    kind?: WatchKindFilter;
    onopen: (symbol: string) => void;
    onretry: () => void;
  } = $props();

  const KINDS: { id: WatchKindFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "earnings", label: "Earnings" },
    { id: "dividend", label: "Ex-dividend" },
  ];

  const entries = $derived(watchEntries(dates ?? [], today, nyDay(now)));
  const days = $derived(groupByDate(filterKind(entries, kind)));
  const failed = $derived(failedSymbols(dates ?? []));
  const dated = $derived(new Set(entries.map((e) => e.symbol)));
  const quiet = $derived((dates ?? []).filter((d) => !d.error && !dated.has(d.symbol)).length);
  const dayLabel = (d: string) => (d === today ? "Today" : formatDay(d, { weekday: "short", month: "short", day: "numeric" }));
</script>

{#if count === 0}
  <div class="msg msg-mid agenda">Star symbols to see their upcoming earnings and ex-dividend dates here</div>
{:else if dates === undefined && error}
  <div class="msg msg-mid agenda">
    Could not load the calendar: {error}
    <button class="btn" onclick={onretry}>Retry</button>
  </div>
{:else if dates === undefined}
  <div class="list agenda" aria-busy="true" aria-label="Loading watchlist calendar">
    {#each [0, 1, 2, 3, 4, 5] as i (i)}
      <div class="row">
        <span class="sk" style="width: {40 + ((i * 17) % 25)}%; height: 13px"></span>
        <span class="sk" style="width: 140px; height: 10px; margin-top: 6px"></span>
      </div>
    {/each}
  </div>
{:else}
  <div class="bar agenda">
    <div class="seg seg-box" role="group" aria-label="Show">
      {#each KINDS as k (k.id)}
        <button class:on={kind === k.id} aria-pressed={kind === k.id} onclick={() => (kind = k.id)}>{k.label}</button>
      {/each}
    </div>
    <span class="muted">{at ? `Updated ${ago(at, now)}` : ""}{loading ? " · refreshing…" : ""}</span>
  </div>
  {#if error}<p class="err agenda" role="alert">{error}</p>{/if}
  {#if days.length === 0}
    <div class="msg msg-mid agenda">
      {entries.length === 0 ? "No upcoming earnings or ex-dividend dates for your watchlist" : "Nothing of this kind coming up"}
    </div>
  {:else}
    <div class="list agenda">
      {#each days as d (d.key)}
        <h3 class="day">{dayLabel(d.key)}</h3>
        <ul>
          {#each d.items as e (e.id)}
            <li>
              <button class="row" onclick={() => onopen(e.symbol)}>
                <span class="title">{e.symbol}</span>
                <span class="meta">
                  <span class="pill {e.kind}">{e.kind === "earnings" ? "Earnings" : "Ex-dividend"}</span>
                  {#if e.estimated}<span>Estimated date</span>{/if}
                  {#if e.eps != null}<span>EPS estimate <b>{e.eps.toFixed(2)}</b></span>{/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/each}
    </div>
  {/if}
  {#if failed.length || quiet}
    <p class="note agenda">
      {#if failed.length}Could not load {failed.length === 1 ? failed[0] : `${failed.length} symbols`}.{/if}
      {#if quiet}{quiet} {quiet === 1 ? "symbol has" : "symbols have"} no upcoming dates.{/if}
    </p>
  {/if}
{/if}

<style>
  .seg button:focus-visible,
  .row:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  li + li {
    border-top: 1px solid var(--faint);
  }
  .title {
    font-weight: 650;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 10px;
  }
  .pill {
    color: var(--on-accent);
    background: var(--accent);
  }
  .pill.dividend {
    color: var(--on-dividend);
    background: var(--dividend);
  }
  .muted {
    color: var(--muted);
  }
  .note {
    margin: 6px 0 0;
    font-size: 11.5px;
    color: var(--muted);
  }
</style>
