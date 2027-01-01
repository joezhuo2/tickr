<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "../ui/Icon.svelte";
  import { amount, num, signed } from "../lib/format";
  import { backtest, thin, type CurvePoint } from "../lib/backtest/backtest";
  import { DEFAULT_CLOCK, type SessionClock } from "../lib/options/strategy";
  import { runPine, type PineContext } from "../lib/pine/pine";
  import { pineContextFor } from "../lib/pine/pineData";
  import { capitalOf, portfolio, strategyPnl, type StrategyPnl } from "../lib/backtest/dashboard";
  import { deleteStrategy, patchStrategy, pendingLoad, strategies } from "../lib/backtest/strategyLib.svelte";
  import type { SavedStrategy } from "../lib/backtest/strategyLib";
  import { symbolClock } from "../lib/watchlist/symbolMeta";
  import type { Candle } from "../lib/types";

  let {
    loadBars,
    ctx,
    clock = DEFAULT_CLOCK,
    currency,
    when,
    onbacktest,
  }: {
    loadBars: (symbol: string, from: string, to: string) => Promise<Candle[]>;
    ctx?: PineContext;
    clock?: SessionClock;
    currency: string;
    when: (t: number) => string;
    onbacktest: () => void;
  } = $props();

  type Result = { pnl: StrategyPnl; curve: CurvePoint[]; capital: number } | { error: string };
  let results = $state.raw<Record<number, Result>>({});
  let busy = $state(false);
  let done = $state(0);
  let total = $state(0);
  let ranAt = $state<Date | null>(null);
  let confirmId = $state<number | null>(null);

  const active = $derived(strategies.list.filter((s) => s.active));
  const ok = (r: Result | undefined) => (r && "pnl" in r ? r : null);
  const book = $derived.by(() => {
    const runs = active.flatMap((s) => {
      const r = ok(results[s.id]);
      return r ? [{ capital: r.capital, curve: r.curve }] : [];
    });
    return runs.length ? portfolio(runs) : null;
  });

  async function runOne(s: SavedStrategy): Promise<Result> {
    try {
      const sym = s.symbol || ctx?.symbol || "";
      const bars = await loadBars(sym, s.from, s.to);
      if (!bars.length) return { error: "No candles in that range" };
      if (s.mode === "rules" && !s.rules) return { error: "No rules saved" };
      const at = sym === ctx?.symbol ? clock : await symbolClock(sym, s.mode === "pine" ? s.pine : s.rules!, clock);
      const report = s.mode === "pine" ? runPine(bars, s.pine, s.inputs, await pineContextFor(s.pine, s.inputs, { ...ctx, symbol: sym, timezone: at.timezone ?? undefined }, bars)) : backtest(bars, s.rules!, at);
      const capital = capitalOf(s);
      return { pnl: strategyPnl(report, capital), curve: report.curve, capital };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }

  async function run(list: SavedStrategy[]) {
    if (busy || !list.length) return;
    busy = true;
    done = 0;
    total = list.length;
    for (const s of list) {
      const r = await runOne(s);
      results = { ...results, [s.id]: r };
      done++;
      await new Promise((r) => setTimeout(r));
    }
    ranAt = new Date();
    busy = false;
    void run(active.filter((s) => !results[s.id]));
  }

  $effect(() => {
    untrack(() => void run(active));
  });

  function setActive(s: SavedStrategy, on: boolean) {
    patchStrategy(s.id, { active: on });
    if (on && !results[s.id]) void run([s]);
  }

  function open(s: SavedStrategy) {
    pendingLoad.strategy = s;
    onbacktest();
  }

  function remove(s: SavedStrategy) {
    if (confirmId !== s.id) return void (confirmId = s.id);
    confirmId = null;
    deleteStrategy(s.id);
  }

  const tone = (v: number | null | undefined) => (v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "");
  const money = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${amount(Math.abs(v), currency)}`);
  const dd = (v: number) => `${v > 0 ? "−" : ""}${num(v, 2)}%`;

  const W = 600;
  const EH = 110;
  const DH = 36;
  let hover = $state<number | null>(null);
  const curve = $derived(thin(book?.curve ?? [], 1200).points);
  const shape = $derived.by(() => {
    const n = curve.length;
    if (n < 2) return null;
    const lo = Math.min(1, ...curve.map((p) => p.equity));
    const hi = Math.max(1, ...curve.map((p) => p.equity));
    const maxDd = Math.max(...curve.map((p) => p.drawdown), 1e-9);
    const x = (i: number) => (i / (n - 1)) * W;
    const y = (e: number) => 4 + (1 - (e - lo) / (hi - lo || 1)) * (EH - 8);
    const line = curve.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.equity).toFixed(1)}`).join("");
    const area = `M0 0${curve.map((p, i) => `L${x(i).toFixed(1)} ${((p.drawdown / maxDd) * DH).toFixed(1)}`).join("")}L${W} 0Z`;
    return { x, line, area, base: y(1) };
  });
  const point = $derived(curve[hover ?? curve.length - 1]);

  function track(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    hover = Math.min(curve.length - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (curve.length - 1))));
  }

  function spark(points: CurvePoint[]): string {
    if (points.length < 2) return "";
    const lo = Math.min(...points.map((p) => p.equity));
    const hi = Math.max(...points.map((p) => p.equity));
    return points.map((p, i) => `${i ? "L" : "M"}${((i / (points.length - 1)) * 60).toFixed(1)} ${(1 + (1 - (p.equity - lo) / (hi - lo || 1)) * 14).toFixed(1)}`).join("");
  }
</script>

<div class="dashboard" aria-label="Strategy dashboard">
  <div class="head">
    <h2>Strategy dashboard</h2>
    <button type="button" class="btn icon" title="Refresh" aria-label="Refresh" aria-busy={busy} disabled={busy || !active.length} onclick={() => run(active)}><Icon name="refresh" /></button>
    {#if busy}<span class="muted" role="status">Running {Math.min(done + 1, total)} of {total}…</span>{/if}
    <span class="muted" role="status">{#if ranAt}Last refresh {ranAt.toLocaleTimeString()}{/if}</span>
  </div>

  {#if !strategies.list.length}
    <p class="muted">Save a strategy from the Backtest panel and it shows up here. Tick Active to track its P&amp;L.</p>
  {:else}
    <div class="stats" role="group" aria-label="Portfolio">
      <div><span>Portfolio equity</span><strong>{book ? amount(book.capital + book.pnl, currency) : "—"}</strong></div>
      <div><span>Total P&amp;L</span><strong class={tone(book?.pnl)}>{book ? `${money(book.pnl)} (${signed(book.total_return)}%)` : "—"}</strong></div>
      <div><span>Max drawdown</span><strong class={book && book.max_drawdown > 0 ? "down" : ""}>{book ? dd(book.max_drawdown) : "—"}</strong></div>
      <div><span>Active strategies</span><strong>{active.length}</strong></div>
    </div>
    <p class="note">Each active strategy re-runs on its own symbol and dates at the chart's current interval{ctx ? ` (${ctx.interval})` : ""}, with its own capital. Days without a bar carry the last equity forward.</p>

    {#if !active.length}
      <p class="muted">No strategy is active. Tick Active on a row below to add it to the portfolio.</p>
    {:else if shape && point && book}
      <section aria-label="Portfolio equity curve">
        <h3>Portfolio equity</h3>
        <p class="readout">
          {when(point.t)} · Equity <strong class={tone(point.equity - 1)}>{amount(point.equity * book.capital, currency)} ({signed((point.equity - 1) * 100)}%)</strong> · Drawdown <strong class={point.drawdown > 0 ? "down" : ""}>{dd(point.drawdown * 100)}</strong>
        </p>
        <div class="curve" role="presentation" onpointermove={track} onpointerleave={() => (hover = null)}>
          <svg viewBox="0 0 {W} {EH}" preserveAspectRatio="none" role="img" aria-label="Portfolio equity curve">
            <line class="base" x1="0" x2={W} y1={shape.base} y2={shape.base} />
            <path class="eq" d={shape.line} />
            {#if hover != null}<line class="cursor" x1={shape.x(hover)} x2={shape.x(hover)} y1="0" y2={EH} />{/if}
          </svg>
          <svg class="dd" viewBox="0 0 {W} {DH}" preserveAspectRatio="none" role="img" aria-label="Portfolio drawdown from the equity peak">
            <path class="under" d={shape.area} />
            {#if hover != null}<line class="cursor" x1={shape.x(hover)} x2={shape.x(hover)} y1="0" y2={DH} />{/if}
          </svg>
        </div>
      </section>
    {/if}

    <section aria-label="Saved strategies">
      <h3>Strategies</h3>
      <div class="scroll">
        <table aria-label="Saved strategies">
          <thead>
            <tr><th>Name</th><th>Symbol</th><th>Stage</th><th>Grade</th><th>Active</th><th>P&amp;L</th><th>Day</th><th>Week</th><th>Month</th><th>Drawdown</th><th>Trades</th><th>Share</th><th><span class="sr">Curve</span></th><th><span class="sr">Actions</span></th></tr>
          </thead>
          <tbody>
            {#each strategies.list as s (s.id)}
              {@const r = s.active ? results[s.id] : undefined}
              {@const p = ok(r)?.pnl}
              {@const k = active.filter((a) => ok(results[a.id])).findIndex((a) => a.id === s.id)}
              <tr>
                <td>{s.name}{s.mode === "pine" ? " · Pine" : ""}</td>
                <td>{s.symbol || "—"}</td>
                <td>{s.stage}</td>
                <td>{s.grade || "—"}</td>
                <td><input type="checkbox" aria-label="Active: {s.name}" checked={s.active} onchange={(e) => setActive(s, e.currentTarget.checked)} /></td>
                {#if r && "error" in r}
                  <td colspan="8" class="error">{r.error}</td>
                {:else if p}
                  <td class={tone(p.pnl)}>{money(p.pnl)} ({signed(p.total_return)}%){p.open ? " · open" : ""}</td>
                  <td class={tone(p.day)}>{money(p.day)}</td>
                  <td class={tone(p.week)}>{money(p.week)}</td>
                  <td class={tone(p.month)}>{money(p.month)}</td>
                  <td>{dd(p.max_drawdown)}</td>
                  <td>{num(p.trades, 0)}</td>
                  <td>{book && k >= 0 && book.shares[k] != null ? `${num(book.shares[k]! * 100, 0)}%` : "—"}</td>
                  <td><svg class="spark" viewBox="0 0 60 16" preserveAspectRatio="none" role="img" aria-label="Equity curve of {s.name}"><path class="eq" d={spark(p.curve)} /></svg></td>
                {:else}
                  <td colspan="8" class="muted">{s.active ? (busy ? "Running…" : "Not run yet") : ""}</td>
                {/if}
                <td class="actions">
                  <button type="button" class="link" onclick={() => open(s)}>Open in Backtest</button>
                  <button type="button" class="link" onclick={() => remove(s)} onblur={() => confirmId === s.id && (confirmId = null)}>{confirmId === s.id ? "Click again to delete" : "Delete"}</button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </section>
  {/if}
</div>

<style>
  .dashboard {
    flex: 0 1 auto;
    max-height: 56%;
    min-height: 120px;
    overflow: auto;
    overscroll-behavior: contain;
    border-top: 1px solid var(--faint);
    padding: 8px 4px 2px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  h3 {
    margin: 10px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  p {
    margin: 2px 0;
  }
  .muted,
  .note,
  .stats span,
  .readout {
    color: var(--muted);
  }
  button {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .link {
    border: 0;
    padding: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
  }
  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin: 8px 0 2px;
  }
  .stats div {
    display: flex;
    flex-direction: column;
  }
  .stats strong {
    font-size: 14px;
    font-weight: 600;
  }
  .error {
    color: var(--down);
  }
  .up,
  .readout .up {
    color: var(--up);
  }
  .down,
  .readout .down {
    color: var(--down);
  }
  .scroll {
    overflow-x: auto;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
  th,
  td {
    padding: 3px 8px 3px 0;
    text-align: left;
    white-space: nowrap;
  }
  th {
    color: var(--muted);
    font-weight: 500;
    border-bottom: 1px solid var(--faint);
  }
  td {
    border-bottom: 1px solid var(--grid);
  }
  .actions {
    display: flex;
    gap: 10px;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  .curve {
    cursor: crosshair;
    touch-action: none;
  }
  svg {
    display: block;
    width: 100%;
    height: 110px;
    overflow: visible;
  }
  svg.dd {
    height: 36px;
    margin-top: 2px;
  }
  svg.spark {
    width: 60px;
    height: 16px;
  }
  svg path,
  svg line {
    vector-effect: non-scaling-stroke;
  }
  .base,
  .cursor {
    stroke: var(--faint);
    stroke-width: 1;
  }
  .cursor {
    stroke: var(--muted);
  }
  .eq {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  .under {
    fill: var(--down);
    fill-opacity: 0.35;
  }
</style>
