<script lang="ts">
  import { direction, isoDay, num } from "../lib/format";
  import { BASE_SCENARIO, MULTIPLIER, pnlGrid, whatIf, type Leg, type Market, type Scenario } from "../lib/options/payoff";

  let {
    scenario = $bindable(),
    maxDays,
    legs,
    market,
  }: { scenario: Scenario; maxDays: number; legs?: Leg[]; market?: Market } = $props();

  const STEP = 0.025;
  const TIP = `Black-Scholes with each leg's implied volatility scaled by the IV change, priced the chosen number of days forward at the chosen rate, no dividends. Greeks are net for the position (contracts × ${MULTIPLIER}); theta per day, vega per 1 vol point.`;

  const days = $derived(Math.min(scenario.days, maxDays));
  const point = $derived(legs && market ? whatIf(legs, market, { ...scenario, days }) : null);
  const cols = $derived([...new Set([0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * maxDays)))]);
  const rows = $derived(point ? [4, 3, 2, 1, 0, -1, -2, -3, -4].map((i) => point.price * (1 + i * STEP)) : []);
  const grid = $derived(legs && market && point ? pnlGrid(legs, market, scenario, rows, cols) : []);

  const usd = (v: number) => `${v < 0 ? "−" : ""}$${num(Math.abs(v), 2)}`;
  const greek = (v: number, digits: number) => `${v < 0 ? "−" : ""}${num(Math.abs(v), digits)}`;
  const pct = (v: number) => `${v > 0 ? "+" : ""}${+(v * 100).toFixed(2)}%`;
  const dayLabel = (d: number) => (market?.now ?? Date.now() / 1000) + d * 86400;

  function set(key: keyof Scenario, v: number) {
    scenario = { ...scenario, [key]: v };
  }
</script>

<section class="whatif" aria-label="What-if scenario">
  <div class="controls">
    <label>
      <span>Days forward <b>T+{days}</b></span>
      <input type="range" min="0" max={maxDays} step="1" value={days} oninput={(e) => set("days", +e.currentTarget.value)} />
    </label>
    <label>
      <span>IV change <b>{pct(scenario.iv)}</b></span>
      <input type="range" min="-50" max="100" step="5" value={scenario.iv * 100} oninput={(e) => set("iv", +e.currentTarget.value / 100)} />
    </label>
    <label>
      <span>Price change <b>{pct(scenario.move)}</b></span>
      <input type="range" min="-30" max="30" step="1" value={scenario.move * 100} oninput={(e) => set("move", +e.currentTarget.value / 100)} />
    </label>
    <label>
      <span>Rate <b>{+(scenario.rate * 100).toFixed(2)}%</b></span>
      <input type="range" min="0" max="10" step="0.25" value={scenario.rate * 100} oninput={(e) => set("rate", +e.currentTarget.value / 100)} />
    </label>
    <button class="chip" onclick={() => (scenario = { ...BASE_SCENARIO })}>Reset</button>
  </div>

  {#if point}
    <dl class="point" title={TIP}>
      <div><dt>At price</dt><dd>{num(point.price, 2)}</dd></div>
      <div><dt>P/L</dt><dd class={direction(point.pnl)}>{usd(point.pnl)}</dd></div>
      <div><dt>Delta</dt><dd>{greek(point.delta, 2)}</dd></div>
      <div><dt>Gamma</dt><dd>{greek(point.gamma, 3)}</dd></div>
      <div><dt>Theta /day</dt><dd class={direction(point.theta)}>{usd(point.theta)}</dd></div>
      <div><dt>Vega /vol pt</dt><dd>{usd(point.vega)}</dd></div>
    </dl>
    <div class="scroll">
      <table class="grid" aria-label="What-if profit and loss by price and date">
        <thead>
          <tr>
            <th scope="col">Price</th>
            {#each cols as d (d)}<th scope="col" title={isoDay(dayLabel(d))}>T+{d}</th>{/each}
          </tr>
        </thead>
        <tbody>
          {#each rows as p, i (i)}
            <tr class:at={i === 4}>
              <th scope="row">{num(p, 2)}</th>
              {#each grid[i] ?? [] as v, j (j)}<td class={v == null ? "" : direction(v)}>{v == null ? "—" : usd(v)}</td>{/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<style>
  .whatif {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 12px;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 6px 14px;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: var(--muted);
    min-width: 130px;
  }
  label b {
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }
  input[type="range"] {
    accent-color: var(--accent);
  }
  .chip {
    border: 1px solid var(--faint);
    background: var(--surface);
    color: inherit;
    font: inherit;
    font-size: 12px;
    border-radius: 6px;
    padding: 3px 8px;
    cursor: pointer;
  }
  .point {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(90px, 1fr));
    gap: 6px;
    margin: 0;
  }
  .point div {
    border: 1px solid var(--faint);
    background: var(--surface);
    border-radius: 8px;
    padding: 4px 8px;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 2px 0 0;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  .scroll {
    overflow-x: auto;
  }
  .grid {
    border-collapse: collapse;
    width: 100%;
    font-variant-numeric: tabular-nums;
  }
  .grid th,
  .grid td {
    padding: 3px 6px;
    text-align: right;
    white-space: nowrap;
  }
  .grid thead th {
    color: var(--muted);
    font-weight: 600;
  }
  .grid tbody tr {
    border-top: 1px solid var(--faint);
  }
  .grid tr.at {
    background: var(--surface);
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
</style>
