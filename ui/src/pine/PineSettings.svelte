<script lang="ts">
  import { flushSync, untrack } from "svelte";
  import { keepDraft, readDraft } from "../lib/backtest/draft.svelte";
  import { hashSource } from "../lib/backtest/runLog";
  import { backdrop, dialog, fadeOut } from "../lib/ui/motion";
  import { modal } from "../lib/ui/modal";
  import { pineInputs, runIndicator, type PineInput, type PineInputs, type PineKind } from "../lib/pine/pine";
  import { pineLibraries } from "../lib/pine/pineData";
  import { rows, SAMPLE, SOURCES, styleItems, TIMEFRAMES, valueOf, type PineStyles, type StyleItem } from "../lib/pine/pineStyle";

  let { title, script, kind, inputs, styles = null, onapply, onclose }: {
    title: string;
    script: string;
    kind: PineKind;
    inputs: PineInputs;
    styles?: PineStyles | null;
    onapply: (inputs: PineInputs, styles: PineStyles) => void;
    onclose: () => void;
  } = $props();

  const EDIT_KEY = "tickr.pineSettingsEdit";
  const saved = untrack(() => JSON.stringify([inputs, styles ?? {}]));
  const sig = untrack(() => hashSource(kind + script + saved));
  const stored = readDraft(EDIT_KEY);
  const [heldInputs, heldLook] = (stored.sig === sig && typeof stored.edit === "string" ? JSON.parse(stored.edit) : JSON.parse(saved)) as [PineInputs, PineStyles];
  let draft = $state<PineInputs>(heldInputs);
  let look = $state<PineStyles>(heldLook);
  let sheet = $state<HTMLElement>();
  let closing = $state(false);
  keepDraft(EDIT_KEY, () => {
    const edit = JSON.stringify([draft, look]);
    return closing || edit === saved ? null : { sig, edit };
  });

  function finish(act: () => void) {
    closing = true;
    flushSync();
    act();
  }

  function settleField() {
    const el = document.activeElement;
    if (document.hidden && el instanceof HTMLElement && sheet?.contains(el)) el.blur();
  }
  let tab = $state<"inputs" | "style">("inputs");

  const list = $derived(pineInputs(script, kind, { libraries: pineLibraries() }));
  const groups = $derived(rows(list));
  const items = $derived.by((): StyleItem[] => {
    if (!styles) return [];
    try { return styleItems(runIndicator(SAMPLE, script, draft, { libraries: pineLibraries() })); } catch { return []; }
  });

  function set(input: PineInput, v: number | boolean | string | null) {
    if (v == null || v === input.defval || (typeof v === "number" && !Number.isFinite(v))) delete draft[input.id];
    else draft[input.id] = v;
  }

  function setLook(key: string, patch: { hidden?: boolean; color?: string }) {
    const next = { ...look[key], ...patch };
    if (!next.hidden) delete next.hidden;
    if (!next.color) delete next.color;
    if (Object.keys(next).length) look[key] = next;
    else delete look[key];
  }

  function stepOf(x: PineInput): number | "any" {
    if (x.step == null) return x.type === "int" ? 1 : "any";
    const q = x.minval == null ? 0 : (Number(x.defval) - x.minval) / x.step;
    return Math.abs(q - Math.round(q)) > 1e-9 ? "any" : x.step;
  }

  const stamp = (ms: number) => (Number.isFinite(ms) ? new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");
  const base = (hex: string | null) => (hex && /^#[0-9a-f]{6}/i.test(hex) ? hex.slice(0, 7) : "#808080");

  function key(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    finish(onclose);
  }

  function focusFirst(node: HTMLElement) {
    node.focus();
  }
</script>

<svelte:window onkeydowncapture={key} />
<svelte:document onvisibilitychange={settleField} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="veil" onclick={() => finish(onclose)} transition:backdrop>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="sheet" bind:this={sheet} role="dialog" tabindex="-1" aria-modal="true" use:modal aria-label={`${title} settings`} onclick={(e) => e.stopPropagation()} in:dialog out:fadeOut use:focusFirst>
  <form onsubmit={(e) => { e.preventDefault(); finish(() => onapply($state.snapshot(draft), $state.snapshot(look))); }}>
    <header>
      <strong>{title}</strong>
      <button type="button" class="x" aria-label="Close" title="Close (Esc)" onclick={() => finish(onclose)}>×</button>
    </header>
    {#if styles}
      <div class="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "inputs"} class:on={tab === "inputs"} onclick={() => (tab = "inputs")}>Inputs</button>
        <button type="button" role="tab" aria-selected={tab === "style"} class:on={tab === "style"} onclick={() => (tab = "style")}>Style</button>
      </div>
    {/if}
    <div class="body">
      {#if tab === "inputs"}
        {#each groups as g (g.group)}
          {#if g.group}<h3>{g.group}</h3>{/if}
          {#each g.rows as row (row[0].id)}
            <div class="row">
              {#each row as input (input.id)}{@render field(input)}{/each}
            </div>
          {/each}
        {:else}
          <p class="muted">This script has no inputs. Add one with input.int, input.float, input.bool, input.string, input.source, input.color, input.time, input.session or input.timeframe.</p>
        {/each}
      {:else}
        {#each items as item (item.key)}
          <div class="row">
            <label class="check"><input type="checkbox" checked={!look[item.key]?.hidden} onchange={(e) => setLook(item.key, { hidden: !e.currentTarget.checked })} /> {item.label}</label>
            {#if item.tint}
              <input type="color" aria-label={`${item.label} color`} value={base(look[item.key]?.color ?? item.color)} oninput={(e) => setLook(item.key, { color: e.currentTarget.value })} />
              {#if look[item.key]?.color}<button type="button" class="link" onclick={() => setLook(item.key, { color: "" })}>Script color</button>{/if}
            {/if}
          </div>
        {:else}
          <p class="muted">This script draws nothing yet. Add plot, hline, plotshape, bgcolor or fill.</p>
        {/each}
      {/if}
    </div>
    <footer>
      <button type="button" class="link" onclick={() => { draft = {}; look = {}; }}>Reset to defaults</button>
      <span class="gap"></span>
      <button type="button" class="btn" onclick={() => finish(onclose)}>Cancel</button>
      <button type="submit" class="btn primary">Ok</button>
    </footer>
  </form>
  </div>
</div>

{#snippet field(input: PineInput)}
  {@const v = valueOf(input, draft)}
  {#if input.type === "bool"}
    <label class="check" title={input.tooltip}><input type="checkbox" checked={v === true} onchange={(e) => set(input, e.currentTarget.checked)} /> {input.title}</label>
  {:else}
    <label class="field" title={input.tooltip}>
      <span>{input.title}</span>
      {#if input.options?.length}
        <select value={String(v)} onchange={(e) => set(input, typeof input.defval === "number" ? Number(e.currentTarget.value) : e.currentTarget.value)}>
          {#each input.options as o (o)}<option value={String(o)}>{o}</option>{/each}
        </select>
      {:else if input.type === "int" || input.type === "float" || input.type === "price"}
        <input type="number" min={input.minval} max={input.maxval} step={stepOf(input)} value={v} onchange={(e) => set(input, e.currentTarget.value === "" ? null : e.currentTarget.valueAsNumber)} />
      {:else if input.type === "source"}
        <select value={String(v)} onchange={(e) => set(input, e.currentTarget.value)}>
          {#each SOURCES.includes(String(v)) ? SOURCES : [String(v), ...SOURCES] as s (s)}<option value={s}>{s}</option>{/each}
        </select>
      {:else if input.type === "timeframe"}
        <select value={String(v)} onchange={(e) => set(input, e.currentTarget.value)}>
          {#each TIMEFRAMES.some(([id]) => id === v) ? TIMEFRAMES : [[String(v), String(v)], ...TIMEFRAMES] as [id, label] (id)}<option value={id}>{label}</option>{/each}
        </select>
      {:else if input.type === "color"}
        <input type="color" value={base(String(v))} oninput={(e) => set(input, e.currentTarget.value + String(v).slice(7))} />
      {:else if input.type === "time"}
        <input type="datetime-local" class="wide" value={stamp(Number(v))} onchange={(e) => set(input, e.currentTarget.value ? new Date(e.currentTarget.value).getTime() : null)} />
      {:else if input.type === "text_area"}
        <textarea rows="3" spellcheck="false" value={String(v)} onchange={(e) => set(input, e.currentTarget.value)}></textarea>
      {:else}
        <input type="text" class="wide" spellcheck="false" autocomplete="off" placeholder={input.type === "session" ? "0930-1600" : ""} pattern={input.type === "session" ? "\\d{4}-\\d{4}(:\\d+)?" : undefined} value={String(v)} onchange={(e) => set(input, e.currentTarget.value)} />
      {/if}
    </label>
  {/if}
{/snippet}

<style>
  .veil {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.3);
  }
  .sheet {
    width: min(440px, calc(100vw - 32px));
    max-height: calc(100vh - 48px);
    display: flex;
  }
  form {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 12px;
    border: 1px solid var(--faint);
    border-radius: 10px;
    background: var(--bg);
    box-shadow: var(--shadow);
    font-size: 12px;
  }
  .sheet {
    outline: none;
  }
  header,
  footer,
  .row,
  .tabs {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  header {
    justify-content: space-between;
    font-size: 13px;
  }
  .tabs {
    border-bottom: 1px solid var(--faint);
  }
  .tabs button {
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    background: none;
    color: var(--muted);
    padding: 4px 6px;
  }
  .tabs .on {
    color: var(--text);
    border-bottom-color: var(--accent);
  }
  .body {
    flex: 1 1 auto;
    min-height: 80px;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 2px;
  }
  h3 {
    margin: 6px 0 0;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .row {
    flex-wrap: wrap;
    gap: 6px 14px;
  }
  .field,
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .field {
    flex: 1 1 180px;
    justify-content: space-between;
  }
  .field span,
  .muted {
    color: var(--muted);
  }
  input,
  select,
  textarea,
  button {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 3px 7px;
  }
  input[type="number"] {
    width: 84px;
  }
  input[type="checkbox"] {
    accent-color: var(--accent);
  }
  input[type="color"] {
    width: 34px;
    height: 22px;
  }
  .wide,
  textarea {
    width: 170px;
  }
  textarea {
    resize: vertical;
    font-family: ui-monospace, monospace;
  }
  input:invalid {
    border-color: var(--down);
  }
  button {
    cursor: pointer;
  }
  .x,
  .link {
    border: 0;
    background: none;
    padding: 0;
  }
  .x {
    font-size: 16px;
    line-height: 1;
    color: var(--muted);
  }
  .link {
    color: var(--accent);
    text-decoration: underline;
  }
  .gap {
    flex: 1;
  }
</style>
