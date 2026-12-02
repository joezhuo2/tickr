<script lang="ts">
  import { price } from "../lib/format";
  import { contractFor, futuresOn, specFor, tickValue, type FuturesSetup } from "../lib/futures";

  let { setup = $bindable(), symbol }: { setup: FuturesSetup; symbol: string } = $props();
  const found = $derived(contractFor(symbol));
  const on = $derived(futuresOn(setup, symbol));
  const spec = $derived(specFor(setup, symbol));
  const fmt = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 10 });
</script>

<section class="futures" aria-label="Futures contract">
  <label><input type="checkbox" checked={on} onchange={(e) => (setup.on = e.currentTarget.checked)} /> Treat as futures contract</label>
  {#if on}
    {#if found}<span class="muted">{found.name} ({found.root})</span>{/if}
    <label title="Smallest price step. Leave empty to use the detected contract.">Tick size <input type="number" min="0" step="any" placeholder={found ? fmt(found.tick) : "required"} bind:value={setup.tick} /></label>
    <label title="Dollars per 1.00 price move for one contract. Leave empty to use the detected contract.">Point value <input type="number" min="0" step="any" placeholder={found ? fmt(found.point) : "required"} bind:value={setup.point} /></label>
    {#if spec}<span class="muted">Tick {fmt(spec.tick)} = {price(tickValue(spec))} per contract</span>{/if}
    <label>Stop-loss ticks <input type="number" min="0" step="1" placeholder="none" bind:value={setup.stop_ticks} /></label>
    <label>Take-profit ticks <input type="number" min="0" step="1" placeholder="none" bind:value={setup.target_ticks} /></label>
    <label>
      Size
      <select aria-label="Contract sizing" bind:value={setup.sizing}><option value="contracts">Contracts</option><option value="risk">Risk % of equity</option></select>
      <input type="number" min="0" step="any" aria-label={setup.sizing === "risk" ? "Risk percent of equity per trade" : "Contracts per trade"} bind:value={setup.size} />
    </label>
    <p class="note">These replace Stop-loss %, Take-profit % and Size above. Stops and targets sit whole ticks from the entry, profit is point value × price move × contracts, and Commission is charged per contract on each side. Risk sizing trades as many whole contracts as lose at most that share of equity at the stop, and skips a trade when even one would lose more.</p>
  {/if}
</section>

<style>
  .futures {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin: 8px 0 0;
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
  }
  .muted,
  .note {
    color: var(--muted);
  }
  .note {
    flex: 1 1 100%;
    margin: 2px 0;
  }
  input[type="number"],
  select {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  input[type="number"] {
    width: 80px;
  }
</style>
