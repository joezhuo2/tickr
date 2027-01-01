<script lang="ts">
  import { breadth, share } from "../lib/market/breadth";
  import { sp500Bars } from "../lib/market/breadthStore.svelte";

  const b = $derived(breadth(sp500Bars.rows));
  const counted = $derived(b.advancers + b.decliners + b.unchanged);
  const loaded = $derived(sp500Bars.rows.filter((r) => !r.error).length);
  const asOf = $derived(sp500Bars.at ? new Date(sp500Bars.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "");
  const pct = (part: number, whole: number) => {
    const s = share(part, whole);
    return s == null ? "—" : `${Math.round(s)}%`;
  };
</script>

<section class="breadth">
  <h2>S&amp;P 500 breadth</h2>
  {#if counted === 0}
    <p class="empty">Run the screener on the S&amp;P 500 to load breadth.</p>
  {:else}
    <div class="ad" role="img" aria-label="{b.advancers} advancing, {b.decliners} declining, {b.unchanged} unchanged">
      <span class="adv" style="flex: {b.advancers}"></span>
      <span class="unch" style="flex: {b.unchanged}"></span>
      <span class="dec" style="flex: {b.decliners}"></span>
    </div>
    <div class="legend">
      <span class="up">{b.advancers} up</span>
      <span class="muted">{b.unchanged} flat</span>
      <span class="down">{b.decliners} down</span>
    </div>
    <dl>
      <dt>Above 50-day SMA</dt>
      <dd>{pct(b.above50, b.with50)}</dd>
      <dt>Above 200-day SMA</dt>
      <dd>{pct(b.above200, b.with200)}</dd>
    </dl>
    <p class="note">{loaded} of {sp500Bars.total} members · as of {asOf}</p>
  {/if}
</section>

<style>
  .breadth {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  h2 {
    margin: 0 0 2px;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .ad {
    display: flex;
    height: 8px;
    border-radius: 4px;
    overflow: hidden;
    background: var(--surface);
  }
  .adv {
    background: var(--up);
  }
  .dec {
    background: var(--down);
  }
  .unch {
    background: var(--flat);
  }
  .legend {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 3px 10px;
    margin: 0;
    font-size: 12px;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
  .muted,
  .empty,
  .note {
    color: var(--muted);
  }
  .empty,
  .note {
    margin: 0;
    font-size: 12px;
  }
</style>
