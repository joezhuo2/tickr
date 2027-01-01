<script lang="ts">
  import { direction, niceTicks, num } from "../lib/format";
  import {
    MAX_SAVED,
    PRESETS,
    SLOT_COLORS,
    analyze,
    cleanLegs,
    isBaseScenario,
    makeLeg,
    payoffCurve,
    presetLegs,
    priceRange,
    probabilityOfProfit,
    saveStrategy,
    scenarioMarket,
    t0Curve,
    whatIf,
    type Leg,
    type PresetId,
    type PriceMode,
    type SavedStrategy,
    type Scenario,
  } from "../lib/options/payoff";
  import type { Options } from "../lib/types";
  import WhatIf from "./WhatIf.svelte";

  let {
    options,
    legs,
    mode,
    saved = $bindable(),
    scenario = $bindable(),
    maxDays,
  }: {
    options: Options;
    legs: Leg[];
    mode: PriceMode;
    saved: SavedStrategy[];
    scenario: Scenario;
    maxDays: number;
  } = $props();

  const PAD = { l: 52, r: 10, t: 10, b: 22 };
  const POP_TIP = "Chance of profit at the nearest expiry, lognormal price with at-the-money IV, 4% drift, no dividends.";

  let name = $state("");
  let preset = $state("");

  const spot = $derived(options.price);
  const chain = $derived({ calls: options.calls, puts: options.puts });
  const market = $derived({ spot, chain, expiry: options.expiry });
  const current = $derived(cleanLegs(legs));
  const full = $derived(saved.length >= MAX_SAVED);
  const label = $derived(isBaseScenario({ ...scenario, move: 0 }) ? "Today (T+0)" : `What-if (T+${scenario.days})`);

  const model = $derived.by(() => {
    const range = priceRange(saved.map((s) => s.legs), spot);
    if (!range || saved.length === 0) return null;
    const sm = scenarioMarket(market, scenario);
    const sets = saved.map((s) => ({
      s,
      color: SLOT_COLORS[s.slot],
      expiry: payoffCurve(s.legs, range.lo, range.hi),
      what: t0Curve(s.legs, range.lo, range.hi, sm, 80),
    }));
    const ys = [0, ...sets.flatMap((c) => [...c.expiry, ...(c.what ?? [])].map((p) => p.y))];
    let lo = Math.min(...ys);
    let hi = Math.max(...ys);
    if (hi - lo < 1e-9) {
      lo -= 1;
      hi += 1;
    }
    const pad = (hi - lo) * 0.08;
    return { range, sets, lo: lo - pad, hi: hi + pad };
  });

  function frame(w: number, h: number) {
    const m = model!;
    const sx = (v: number) => PAD.l + ((v - m.range.lo) / (m.range.hi - m.range.lo)) * (w - PAD.l - PAD.r);
    const sy = (v: number) => PAD.t + ((m.hi - v) / (m.hi - m.lo)) * (h - PAD.t - PAD.b);
    const path = (pts: { x: number; y: number }[] | null) =>
      (pts ?? []).map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)} ${sy(p.y).toFixed(1)}`).join(" ");
    return {
      sx,
      sy,
      path,
      xTicks: niceTicks(m.range.lo, m.range.hi, 4),
      yTicks: niceTicks(m.lo, m.hi, 3),
      spot: spot != null && spot >= m.range.lo && spot <= m.range.hi ? sx(spot) : null,
    };
  }

  const usd = (v: number) => `${v < 0 ? "−" : ""}$${num(Math.abs(v), 2)}`;
  const tick = (v: number) => {
    const a = Math.abs(v);
    return `${v < 0 ? "−" : ""}$${a >= 1000 ? `${+(a / 1000).toFixed(1)}K` : String(+a.toFixed(2))}`;
  };
  const profitText = (v: number) => (!Number.isFinite(v) ? "Unlimited" : v <= 0 ? "None" : usd(v));
  const lossText = (v: number) => (!Number.isFinite(v) ? "Unlimited" : v >= 0 ? "None" : usd(v));

  function addCurrent() {
    saved = saveStrategy(saved, name, current) ?? saved;
    name = "";
  }

  function addPreset() {
    const p = PRESETS.find((x) => x.id === preset);
    const made = p && presetLegs(p.id as PresetId, chain, spot, mode);
    preset = "";
    if (!p || !made) return;
    saved = saveStrategy(saved, p.label, made.map((l) => makeLeg({ ...l, expiry: options.expiry }))) ?? saved;
  }
</script>

{#snippet chart(w: number, h: number, list: NonNullable<typeof model>["sets"], title: string)}
  {@const f = frame(w, h)}
  <svg viewBox="0 0 {w} {h}" role="img" aria-label={title}>
    {#each f.yTicks as t (t)}
      <line class="grid" x1={PAD.l} x2={w - PAD.r} y1={f.sy(t)} y2={f.sy(t)} />
      <text class="tick" x={PAD.l - 5} y={f.sy(t)} text-anchor="end" dominant-baseline="middle">{tick(t)}</text>
    {/each}
    {#each f.xTicks as t (t)}
      <text class="tick" x={f.sx(t)} y={h - 6} text-anchor="middle">{+t.toFixed(2)}</text>
    {/each}
    <line class="zero" x1={PAD.l} x2={w - PAD.r} y1={f.sy(0)} y2={f.sy(0)} />
    {#if f.spot != null}<line class="spot" x1={f.spot} x2={f.spot} y1={PAD.t} y2={h - PAD.b} />{/if}
    {#each list as c (c.s.slot)}
      <path class="line" d={f.path(c.expiry)} stroke={c.color}><title>{c.s.name} at expiry</title></path>
      {#if c.what}<path class="line dash" d={f.path(c.what)} stroke={c.color}><title>{c.s.name} {label}</title></path>{/if}
    {/each}
  </svg>
{/snippet}

<section class="compare" aria-label="Compare strategies">
  <div class="row">
    <input type="text" placeholder="Name (optional)" aria-label="Strategy name" bind:value={name} maxlength="40" />
    <button class="chip" disabled={current.length === 0 || full} onclick={addCurrent}>Add current legs</button>
    <select aria-label="Add a preset strategy" bind:value={preset} onchange={addPreset} disabled={full}>
      <option value="">Add preset…</option>
      {#each PRESETS as p (p.id)}<option value={p.id} disabled={!presetLegs(p.id, chain, spot, mode)}>{p.label}</option>{/each}
    </select>
    <span class="note">{saved.length} of {MAX_SAVED} in the tray</span>
  </div>

  {#if model}
    <WhatIf bind:scenario {maxDays} />
    <div class="legend">
      {#each model.sets as c (c.s.slot)}<span class="key"><i style="background: {c.color}"></i>{c.s.name}</span>{/each}
      <span class="key"><i class="solid"></i>At expiry</span>
      <span class="key"><i class="dashed"></i>{label}</span>
    </div>
    <div class="multiples">
      {#each model.sets as c (c.s.slot)}
        <figure>
          <figcaption><span class="key"><i style="background: {c.color}"></i>{c.s.name}</span></figcaption>
          {@render chart(280, 150, [c], `${c.s.name}: profit and loss by underlying price`)}
        </figure>
      {/each}
    </div>
    <figure>
      <figcaption>All strategies</figcaption>
      {@render chart(560, 260, model.sets, "All compared strategies: profit and loss by underlying price")}
    </figure>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col" class="l">Strategy</th>
            <th scope="col">Cost / credit</th>
            <th scope="col">Max profit</th>
            <th scope="col">Max loss</th>
            <th scope="col">Break-even</th>
            <th scope="col" title={POP_TIP}>Prob. profit</th>
            <th scope="col">{label} P/L</th>
            <th scope="col">Delta</th>
            <th scope="col">Theta /day</th>
            <th scope="col">Vega /vol pt</th>
            <th scope="col" aria-label="Actions"></th>
          </tr>
        </thead>
        <tbody>
          {#each saved as s (s.slot)}
            {@const a = analyze(s.legs)}
            {@const pop = probabilityOfProfit(s.legs, market)}
            {@const w = whatIf(s.legs, market, scenario)}
            <tr>
              <th scope="row" class="l"><span class="key"><i style="background: {SLOT_COLORS[s.slot]}"></i>{s.name}</span></th>
              <td>{a.netCost < 0 ? "Credit " : a.netCost > 0 ? "Debit " : ""}{usd(Math.abs(a.netCost))}</td>
              <td class:up={a.maxProfit > 0}>{profitText(a.maxProfit)}</td>
              <td class:down={a.maxLoss < 0}>{lossText(a.maxLoss)}</td>
              <td>{a.breakEvens.length ? a.breakEvens.map((v) => num(v, 2)).join(", ") : "—"}</td>
              <td>{pop == null ? "—" : `${num(pop * 100, 1)}%`}</td>
              <td class={w ? direction(w.pnl) : ""}>{w ? usd(w.pnl) : "—"}</td>
              <td>{w ? num(w.delta, 2) : "—"}</td>
              <td>{w ? usd(w.theta) : "—"}</td>
              <td>{w ? usd(w.vega) : "—"}</td>
              <td><button class="x" onclick={() => (saved = saved.filter((x) => x.slot !== s.slot))} aria-label="Remove {s.name}" title="Remove {s.name}">×</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <p class="note">Add the current legs or a preset to compare up to {MAX_SAVED} strategies on one price axis. The tray is kept per symbol.</p>
  {/if}
</section>

<style>
  .compare {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 8px 4px;
    overflow: auto;
    overscroll-behavior: contain;
    font-size: 12px;
  }
  .row,
  .legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
  }
  .chip,
  select,
  input[type="text"] {
    border: 1px solid var(--faint);
    background: var(--surface);
    color: inherit;
    font: inherit;
    font-size: 12px;
    border-radius: 6px;
    padding: 3px 8px;
  }
  .chip {
    cursor: pointer;
  }
  .chip:disabled {
    opacity: 0.45;
    cursor: default;
  }
  input[type="text"] {
    width: 150px;
  }
  .note {
    margin: 0;
    color: var(--muted);
  }
  .key {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .key i {
    width: 8px;
    height: 8px;
    border-radius: 2px;
  }
  .key i.solid,
  .key i.dashed {
    width: 12px;
    height: 0;
    border-radius: 0;
    border-top: 2px solid var(--muted);
  }
  .key i.dashed {
    border-top-style: dashed;
  }
  .multiples {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 10px;
  }
  figure {
    margin: 0;
  }
  figcaption {
    color: var(--muted);
    margin-bottom: 2px;
  }
  svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .grid {
    stroke: var(--grid);
  }
  .zero {
    stroke: var(--muted);
  }
  .spot {
    stroke: var(--crosshair);
    stroke-dasharray: 4 3;
  }
  .tick {
    fill: var(--muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .line {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
  }
  .line.dash {
    stroke-width: 1.5;
    stroke-dasharray: 5 4;
  }
  .scroll {
    overflow-x: auto;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 4px 6px;
    text-align: right;
    white-space: nowrap;
  }
  thead th {
    color: var(--muted);
    font-weight: 600;
  }
  tbody tr {
    border-top: 1px solid var(--faint);
  }
  .l {
    text-align: left;
  }
  .x {
    border: 0;
    background: none;
    color: var(--muted);
    cursor: pointer;
    font-size: 16px;
    line-height: 1;
    padding: 2px 6px;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
</style>
