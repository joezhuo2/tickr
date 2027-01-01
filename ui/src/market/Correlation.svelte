<script module lang="ts">
  import type { Closes } from "../lib/market/correlation";

  const TTL_MS = 15 * 60 * 1000;
  const cache = new Map<string, { at: number; closes: Closes }>();
</script>

<script lang="ts">
  import { fetchChart } from "../lib/chart/chartFetch";
  import { corrMatrix, CORR_MAX, CORR_WINDOWS, dailyCloses } from "../lib/market/correlation";
  import { heatColor } from "../lib/market/heatmap";

  let { symbols, onopen }: { symbols: string[]; onopen: (symbol: string) => void } = $props();

  const BATCH = 4;
  let windowDays = $state<number>(120);
  let series = $state.raw<Map<string, Closes | null>>(new Map());
  let loading = $state(false);
  let seq = 0;

  const shown = $derived(symbols.slice(0, CORR_MAX));
  const matrix = $derived(corrMatrix(shown.map((s) => series.get(s) ?? null), windowDays));
  const failed = $derived(shown.filter((s) => series.has(s) && series.get(s) === null));

  async function closesFor(symbol: string): Promise<Closes | null> {
    const hit = cache.get(symbol);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.closes;
    try {
      const chart = await fetchChart(symbol, { range: "2y", interval: "1d", extended: false, secondary: true });
      const closes = dailyCloses(chart.candles);
      cache.set(symbol, { at: Date.now(), closes });
      return closes;
    } catch {
      return null;
    }
  }

  async function load(list: string[]) {
    const mine = ++seq;
    loading = true;
    for (let i = 0; i < list.length; i += BATCH) {
      const chunk = list.slice(i, i + BATCH);
      const got = await Promise.all(chunk.map(closesFor));
      if (mine !== seq) return;
      const next = new Map(series);
      chunk.forEach((s, k) => next.set(s, got[k]));
      series = next;
    }
    loading = false;
  }

  $effect(() => {
    void load([...shown]);
  });

  const label = (r: number | null) => (r == null ? "—" : r.toFixed(2));
</script>

<div class="corr">
  <div class="bar">
    <div class="seg" role="group" aria-label="Correlation window">
      {#each CORR_WINDOWS as w (w)}
        <button class:on={windowDays === w} aria-pressed={windowDays === w} title="Daily returns over the last {w} trading days" onclick={() => (windowDays = w)}>{w}d</button>
      {/each}
    </div>
    <div class="legend" aria-hidden="true">
      <span>−1</span>
      <span class="ramp" style="background: linear-gradient(to right, {heatColor(-1, 1)}, {heatColor(0, 1)}, {heatColor(1, 1)})"></span>
      <span>+1</span>
    </div>
    {#if loading}<span class="muted">Loading…</span>{/if}
  </div>
  {#if shown.length < 2}
    <div class="msg">Star at least two symbols to compare how their daily returns move together.</div>
  {:else}
    <p class="note muted">
      Pearson correlation of daily returns over {windowDays} trading days.{#if symbols.length > CORR_MAX}{" "}Showing the first {CORR_MAX} of {symbols.length} watchlist symbols.{/if}{#if failed.length}{" "}No history for {failed.join(", ")}.{/if}
    </p>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th></th>
            {#each shown as s (s)}
              <th scope="col"><button class="sym" title="Open {s}" aria-label="Open {s}" onclick={() => onopen(s)}>{s}</button></th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each shown as a, i (a)}
            <tr>
              <th scope="row"><button class="sym" title="Open {a}" aria-label="Open {a}" onclick={() => onopen(a)}>{a}</button></th>
              {#each shown as b, j (b)}
                {@const r = matrix[i]?.[j] ?? null}
                <td style="background: {heatColor(r, 1)}" title="{a} vs {b}: {label(r)}">{label(r)}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>

<style>
  .corr {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 10px 8px 4px;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    font-size: 12px;
  }
  .seg {
    display: flex;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 7px;
    padding: 2px;
  }
  .seg button {
    border: 0;
    background: none;
    padding: 3px 10px;
    border-radius: 5px;
    cursor: pointer;
    color: var(--muted);
  }
  .seg button.on {
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }
  .legend {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
  }
  .ramp {
    width: 120px;
    height: 8px;
    border-radius: 4px;
    border: 1px solid var(--faint);
  }
  .note {
    margin: 0;
    font-size: 12px;
  }
  .muted {
    color: var(--muted);
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
  }
  table {
    border-collapse: separate;
    border-spacing: 2px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  td {
    min-width: 44px;
    height: 26px;
    padding: 0 4px;
    border-radius: 4px;
    text-align: center;
    color: var(--text);
  }
  th {
    font-weight: 650;
    white-space: nowrap;
  }
  thead th {
    position: sticky;
    top: 0;
    background: var(--bg);
  }
  .sym {
    border: 0;
    background: none;
    padding: 2px 4px;
    border-radius: 4px;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .sym:hover,
  .sym:focus-visible {
    background: var(--surface);
  }
  .msg {
    flex: 1;
    display: grid;
    place-content: center;
    color: var(--muted);
    text-align: center;
  }
</style>
