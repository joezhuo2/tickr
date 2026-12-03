<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import ThinkingOrb from "../ThinkingOrb.svelte";
  import { num, signed } from "../lib/format";
  import { toRow, type Report, type SweepRow } from "../lib/backtest";
  import type { Candle } from "../lib/types";
  import { AI_OFF_HINT, aiReady, type AiConfigLike } from "../lib/aiAssist";
  import { axisText, type Axis } from "../lib/sweepTune";
  import { GOALS, bestStep, optimizePrompt, parseStep, score, seen, type Goal, type Metrics, type OptStep, type Values } from "../lib/aiOptimize";

  type Metric = keyof Metrics;
  let {
    params,
    runner,
    candles,
    metrics,
    show,
    onapply,
  }: {
    params: Axis[];
    runner: (bars: readonly Candle[], o?: Record<string, number>) => Report;
    candles: readonly Candle[];
    metrics: readonly { key: Metric; label: string }[];
    show: (key: Metric, v: number | null | undefined) => string;
    onapply: (row: SweepRow, axes: Axis[]) => void;
  } = $props();

  let goal = $state<Goal>("sharpe");
  let maxSteps = $state(10);
  let ready = $state<boolean | null>(null);
  let running = $state(false);
  let stopping = $state(false);
  let status = $state("");
  let error = $state<string | null>(null);
  let log = $state<OptStep[]>([]);
  let axes = $state<Axis[]>([]);
  let runGoal = $state<Goal>("sharpe");
  let thoughts = $state<Record<number, string>>({});

  $effect(() => {
    invoke<AiConfigLike>("get_ai_config").then((c) => (ready = aiReady(c, "optimizer")), () => (ready = false));
  });

  const best = $derived(bestStep(log, runGoal));
  const goalLabel = (g: Goal) => GOALS.find((x) => x.key === g)?.label ?? g;
  const fmtScore = (g: Goal, v: number | null) => (v == null ? "–" : v === Infinity ? "∞" : g === "total_return" ? `${signed(v)}%` : num(v, 2));

  function metricsOf(r: Report): Metrics {
    const { values: _, ...m } = toRow(r, []);
    return m;
  }

  function changes(values: Values): string {
    const base = log[0]?.values;
    if (!base || values === base) return "Baseline";
    const out = axes.filter((a) => values[a.id] !== base[a.id]).map((a) => `${a.label}: ${axisText(a, base[a.id])} → ${axisText(a, values[a.id])}`);
    return out.length ? out.join(", ") : "No change";
  }

  async function start() {
    const run = runner;
    const bars = candles;
    const g = goal;
    const limit = Math.min(30, Math.max(1, Math.round(maxSteps) || 10));
    axes = params.map((a) => ({ ...a }));
    runGoal = g;
    log = [];
    thoughts = {};
    error = null;
    running = true;
    stopping = false;
    status = "Running the baseline…";
    await new Promise((r) => setTimeout(r));
    try {
      const baseValues = Object.fromEntries(axes.map((a) => [a.id, a.value]));
      log = [{ step: 0, values: baseValues, metrics: metricsOf(run(bars, baseValues)), reason: "Current parameters" }];
      let strikes = 0;
      let feedback = "";
      for (let i = 1; i <= limit && !stopping; i++) {
        status = `Asking the AI for step ${i} of ${limit}…`;
        const { system, user } = optimizePrompt(axes, log, g, feedback);
        const reply = await invoke<{ content: string; model: string; thinking: string }>("ai_ask", { feature: "optimizer", system, user });
        thoughts[log.length] = reply.thinking;
        if (stopping) break;
        const p = parseStep(reply.content, axes);
        let bad = typeof p === "string" ? `Your last reply was rejected: ${p}. Reply with only the JSON object.` : "";
        if (typeof p !== "string") {
          if (p.done && seen(log, p.values)) {
            status = `The AI stopped: ${p.reason || "no further improvement"}`;
            break;
          }
          if (seen(log, p.values)) bad = "Your last proposal repeated a combination already tested. Propose a new one.";
          else {
            status = `Running step ${i}…`;
            await new Promise((r) => setTimeout(r));
            try {
              log = [...log, { step: log.length, values: p.values, metrics: metricsOf(run(bars, p.values)), reason: p.reason }];
            } catch (e) {
              bad = `Those values failed to run (${e instanceof Error ? e.message : String(e)}). Propose different ones.`;
            }
            if (!bad && p.done) {
              status = `The AI stopped: ${p.reason || "no further improvement"}`;
              break;
            }
          }
        }
        strikes = bad ? strikes + 1 : 0;
        feedback = bad;
        if (strikes >= 2) {
          error = "Stopped after two unusable proposals in a row.";
          break;
        }
        status = i === limit ? `Reached ${limit} steps.` : status;
      }
      if (stopping) status = "Stopped.";
    } catch (e) {
      error = `AI error: ${String(e)}`;
    } finally {
      running = false;
      stopping = false;
    }
  }

  function apply() {
    if (best) onapply({ values: axes.map((a) => best.values[a.id] ?? a.value), ...best.metrics }, axes);
  }
</script>

{#if params.length}
  <div class="sweep">
    <label>Goal <select bind:value={goal} disabled={running}>{#each GOALS as g (g.key)}<option value={g.key}>{g.label}</option>{/each}</select></label>
    <label>Max steps <input class="n" type="number" min="1" max="30" bind:value={maxSteps} disabled={running} /></label>
    {#if running}
      <button type="button" disabled={stopping} onclick={() => (stopping = true)}>{stopping ? "Stopping…" : "Stop"}</button>
    {:else}
      <button type="button" title={ready === false ? AI_OFF_HINT : "Let the AI tune the parameters step by step"} disabled={!ready || !candles.length} onclick={start}>Start</button>
    {/if}
    {#if ready === false}<span class="muted">{AI_OFF_HINT}</span>{/if}
    {#if running}<ThinkingOrb state="solving" label="Optimizing parameters" />{/if}
    {#if status}<span class="muted" role="status">{status}</span>{/if}
    {#if running && best}<span class="muted">Best so far: step {best.step}, {goalLabel(runGoal)} {fmtScore(runGoal, score(best.metrics, runGoal))}</span>{/if}
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if log.length}
    <table aria-label="AI optimizer steps">
      <thead>
        <tr><th>Step</th><th>Changes</th>{#each metrics as m (m.key)}<th>{m.label}</th>{/each}<th>Reason</th></tr>
      </thead>
      <tbody>
        {#each log as s (s.step)}
          <tr class:best={s === best}>
            <td>{s.step}</td>
            <td>{changes(s.values)}</td>
            {#each metrics as m (m.key)}<td class={m.key === "total_return" ? (s.metrics.total_return > 0 ? "up" : s.metrics.total_return < 0 ? "down" : "") : ""}>{show(m.key, s.metrics[m.key])}</td>{/each}
            <td class="reason">{s.reason}{#if thoughts[s.step]}<details class="thinking"><summary>Thinking</summary>{thoughts[s.step]}</details>{/if}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if !running}
      <p class="note">
        {#if best}Best: step {best.step}, {goalLabel(runGoal)} {fmtScore(runGoal, score(best.metrics, runGoal))} versus {fmtScore(runGoal, score(log[0].metrics, runGoal))} for the baseline.
          {#if best.step}<button type="button" onclick={apply}>Apply best</button>{/if}
        {:else}No step produced a {goalLabel(runGoal)} to compare.{/if}
      </p>
      <p class="note">Parameters tuned on the same data can be overfit; check them in the Out-of-sample section.</p>
    {/if}
  {/if}
{:else}
  <p class="muted">There are no parameters for the AI to tune.</p>
{/if}

<style>
  p {
    margin: 2px 0;
  }
  .sweep {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin: 4px 0;
  }
  label {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--muted);
  }
  input,
  select,
  button {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  .n {
    width: 56px;
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .muted,
  .note {
    color: var(--muted);
  }
  .error,
  .down {
    color: var(--down);
  }
  .up {
    color: var(--up);
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin: 4px 0;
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
  .best {
    background: var(--grid);
    font-weight: 600;
  }
  td.reason {
    white-space: normal;
    min-width: 180px;
  }
  .thinking {
    color: var(--muted);
    font-weight: normal;
    white-space: pre-wrap;
  }
  .thinking summary {
    cursor: pointer;
  }
</style>
