<script lang="ts">
  import { tick, untrack } from "svelte";
  import type { Report } from "../lib/backtest";
  import { STAGES, type SavedStrategy, type Stage } from "../lib/strategyLib";
  import { patchStrategy, saveStrategy } from "../lib/strategyLib.svelte";
  import { canAdvance, confirmReady, nextStage, STAGE_LABEL, stageHint, type Facts } from "../lib/workflow";
  import { trackStrategy, tracked } from "../lib/workflow.svelte";

  type Form = Partial<Omit<SavedStrategy, "id" | "created">>;
  let { report, form, onbacktest, onaudit, onsweep, onstage }: { report: Report | null; form: () => Form; onbacktest: () => void; onaudit: () => void; onsweep?: () => void; onstage?: (stage: Stage) => void } = $props();
  const ICONS: Record<Stage, string> = {
    build: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z",
    backtest: "M7 4l13 8-13 8z",
    optimize: "M4 6h9M17 6h3M15 4v4M4 12h3M11 12h9M9 10v4M4 18h11M19 18h1M17 16v4",
    audit: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5",
    ready: "M5 21V4M5 4h11l-2 4 2 4H5",
  };

  const s = $derived(tracked());
  const sig = $derived(JSON.stringify(form()));
  let name = $state("");
  let confirming = $state(false);

  let seen = $state.raw<{ report: Report | null; sig: string }>({ report: null, sig: "" });
  $effect(() => {
    const r = report;
    untrack(() => {
      if (r !== seen.report) seen = { report: r, sig };
    });
  });
  const fresh = $derived(!!report && seen.report === report && seen.sig === sig);
  const facts = $derived<Facts>({ saved: !!s, hasReport: fresh && !!report?.count, optimized: false, grade: s?.grade ?? "" });

  let wrote: { id: number; report: Report | null } = { id: -1, report: null };
  $effect(() => {
    if (!s) return;
    const patch: Form = {};
    if (fresh && report && (wrote.id !== s.id || wrote.report !== report)) {
      wrote = { id: s.id, report };
      Object.assign(patch, untrack(form), { stats: { total_return: report.total_return, sharpe: report.sharpe, max_drawdown: report.max_drawdown, count: report.count } });
    }
    let stage = s.stage;
    while ((stage === "build" || stage === "backtest") && canAdvance(stage, facts)) stage = nextStage(stage)!;
    if (stage !== s.stage) patch.stage = stage;
    const id = s.id;
    if (Object.keys(patch).length) untrack(() => patchStrategy(id, patch));
  });

  let base: { id: number | null; sig: string } = { id: null, sig: "" };
  $effect(() => {
    const [id, now] = [s?.id ?? null, sig];
    untrack(() => {
      const edited = base.id === id && base.sig !== now;
      base = { id, sig: now };
      if (edited && s?.grade) patchStrategy(s.id, { stage: "backtest", grade: "" });
    });
  });

  $effect(() => {
    void s?.id;
    void s?.grade;
    confirming = false;
  });

  function save() {
    const n = name.trim();
    if (!n) return;
    trackStrategy(saveStrategy({ ...form(), name: n, stage: "build", grade: "", active: false }));
    name = "";
  }

  function ready() {
    if (!s) return;
    if (confirmReady(s.grade) && !confirming) return void (confirming = true);
    patchStrategy(s.id, { stage: "ready", active: true });
    confirming = false;
  }

  const toSweep = async () => {
    onsweep?.();
    await tick();
    document.querySelector('[aria-label="Parameter sweep"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const at = $derived(s ? STAGES.indexOf(s.stage) : -1);
</script>

<section class="workflow" aria-label="Research workflow">
  <ol class="steps">
    {#each STAGES as st, i (st)}
      {@const done = i < at || s?.stage === "ready"}
      <li><button type="button" class:done class:current={i === at && st !== "ready"} aria-current={i === at ? "step" : undefined} aria-label={done ? `${STAGE_LABEL[st]}, done` : STAGE_LABEL[st]} title={STAGE_LABEL[st]} onclick={() => onstage?.(st)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[st]} /></svg>{#if i === at && st !== "ready"}<span aria-hidden="true">{STAGE_LABEL[st]}</span>{/if}</button></li>
    {/each}
  </ol>
  {#if s}
    <div class="bar">
      <strong>{s.name}</strong>
      {#if s.grade}<span class="muted">· {s.grade}</span>{/if}
      {#if s.stage === "ready"}
        <span class="badge">Ready</span>
        <button type="button" onclick={() => patchStrategy(s.id, { stage: "audit", active: false })}>Reopen</button>
      {:else if s.stage === "backtest"}
        <button type="button" onclick={onbacktest}>Run backtest</button>
      {:else if s.stage === "optimize"}
        <button type="button" onclick={toSweep}>Go to sweep</button>
        <button type="button" onclick={() => patchStrategy(s.id, { stage: "audit" })}>Skip optimize</button>
      {:else if s.stage === "audit"}
        <button type="button" disabled={!report?.count} onclick={onaudit}>Run audit</button>
        <button type="button" disabled={!canAdvance("audit", facts)} onclick={ready}>{confirming ? "Mark ready anyway" : "Mark ready"}</button>
        {#if confirming}<button type="button" class="link" onclick={() => (confirming = false)}>Cancel</button>{/if}
      {/if}
      <button type="button" class="link" title="Stop tracking this strategy; save the form as a new one" onclick={() => trackStrategy(null)}>Start new</button>
    </div>
    <p class="muted" role="status">{confirming ? `Graded ${s.grade}, below Gold. Mark it ready anyway?` : stageHint(s.stage, facts)}</p>
  {:else}
    <div class="bar">
      <label>Save as strategy… <input bind:value={name} placeholder="Name" maxlength="80" onkeydown={(e) => e.key === "Enter" && save()} /></label>
      <button type="button" disabled={!name.trim()} onclick={save}>Save</button>
    </div>
    <p class="muted">{stageHint("build", facts)} Or pick one from Saved variants.</p>
  {/if}
</section>

<style>
  .workflow {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 4px 14px;
    margin: 8px 0 2px;
  }
  p {
    grid-column: 1 / -1;
    margin: 0;
  }
  .steps {
    display: flex;
    align-items: center;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .steps li {
    display: flex;
    align-items: center;
  }
  .steps li + li::before {
    content: "";
    width: 12px;
    height: 1px;
    background: var(--faint);
  }
  .steps button {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    min-width: 26px;
    justify-content: center;
    color: var(--muted);
    padding: 0 6px;
    border-radius: 13px;
  }
  .steps svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .steps .done {
    color: var(--up);
  }
  .steps .current {
    color: var(--text);
    border-color: var(--accent);
    font-weight: 600;
  }
  .bar,
  label {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .muted,
  label {
    color: var(--muted);
  }
  .badge {
    color: var(--up);
    border: 1px solid currentColor;
    border-radius: 6px;
    padding: 1px 8px;
    font-weight: 600;
  }
  input,
  button {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  input {
    width: 160px;
  }
  button {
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
</style>
