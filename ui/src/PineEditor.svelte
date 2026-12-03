<script lang="ts">
  import { backdrop, dialog, fadeOut } from "./lib/motion";
  import { checkPine, runIndicator } from "./lib/pine";
  import { SAMPLE } from "./lib/pineStyle";
  import { addPineScript, duplicatePineScript, pineEditor, pineScripts, removePineScript, updatePineScript } from "./lib/pineStore.svelte";
  import { addChartAlert, chartAlerts, setChartAlerts } from "./lib/chartAlertStore.svelte";
  import { ALERT_CALLS } from "./lib/chartAlerts";
  import PineSettings from "./PineSettings.svelte";

  let { symbol = "", interval = "", onclose }: { symbol?: string; interval?: string; onclose: () => void } = $props();

  let renaming = $state<number | null>(null);
  let deleting = $state<number | null>(null);
  let settings = $state(false);
  let alertError = $state("");

  const current = $derived(pineScripts.list.find((s) => s.id === pineEditor.id) ?? pineScripts.list[0] ?? null);
  const error = $derived(current ? checkPine(current.source, "indicator") : null);
  const changed = $derived(current ? Object.keys(current.inputs).length + Object.keys(current.styles).length : 0);
  const conditions = $derived.by((): string[] => {
    if (!current || error) return [];
    let titles: string[] = [];
    try { titles = runIndicator(SAMPLE, current.source, current.inputs).alerts.map((a) => a.title); } catch { /* shown as the script error */ }
    return [...new Set(titles), ...(/\balert\s*\(/.test(current.source) ? [ALERT_CALLS] : [])];
  });
  const sym = $derived(symbol.toUpperCase());

  function select(id: number) {
    pineEditor.id = id;
    deleting = null;
    alertError = "";
  }

  function armed(cond: string) {
    return chartAlerts.list.find((a) => a.pine?.script === current?.id && a.pine.cond === cond && a.symbol === sym && a.interval === interval && a.enabled);
  }

  function arm(cond: string, on: boolean) {
    if (!current) return;
    alertError = "";
    if (!on) {
      setChartAlerts(chartAlerts.list.filter((a) => !(a.pine?.script === current.id && a.pine.cond === cond && a.symbol === sym && a.interval === interval)));
      return;
    }
    const r = addChartAlert(symbol, interval, `${current.name}: ${cond}`, null, null, null, { script: current.id, cond });
    if ("error" in r) alertError = r.error;
  }

  function remove(id: number) {
    if (deleting !== id) return void (deleting = id);
    const at = pineScripts.list.findIndex((s) => s.id === id);
    removePineScript(id);
    setChartAlerts(chartAlerts.list.filter((a) => a.pine?.script !== id));
    deleting = null;
    pineEditor.id = pineScripts.list[Math.min(at, pineScripts.list.length - 1)]?.id ?? null;
  }

  function key(e: KeyboardEvent) {
    if (e.key !== "Escape" || renaming != null) return;
    e.preventDefault();
    onclose();
  }
</script>

<svelte:window onkeydown={key} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={onclose} transition:backdrop>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="panel" role="dialog" tabindex="-1" aria-modal="true" aria-label="Pine scripts" onclick={(e) => e.stopPropagation()} in:dialog out:fadeOut>
    <header>
      <h2>Pine scripts</h2>
      <button class="close" aria-label="Close" onclick={onclose}>×</button>
    </header>
    <div class="body">
      <nav aria-label="Saved scripts">
        <div class="tools">
          <button type="button" class="btn" onclick={() => select(addPineScript())}>New</button>
          <button type="button" class="btn" disabled={!current} onclick={() => current && select(duplicatePineScript(current.id))}>Duplicate</button>
          <button type="button" class="btn" disabled={!current} onclick={() => (renaming = current?.id ?? null)}>Rename</button>
          <button type="button" class="btn" class:danger={deleting === current?.id} disabled={!current} onclick={() => current && remove(current.id)}>{deleting === current?.id ? "Delete?" : "Delete"}</button>
        </div>
        <ul>
          {#each pineScripts.list as s (s.id)}
            <li class:on={s.id === current?.id}>
              <input type="checkbox" aria-label={`Draw ${s.name} on the chart`} title="Draw on the chart" checked={s.on} onchange={(e) => updatePineScript(s.id, { on: e.currentTarget.checked })} />
              {#if renaming === s.id}
                <!-- svelte-ignore a11y_autofocus -->
                <input class="name" aria-label="Script name" maxlength="60" autofocus value={s.name} onkeydown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); else renaming = null; } }} onblur={(e) => { const name = e.currentTarget.value.trim(); if (renaming === s.id && name) updatePineScript(s.id, { name }); renaming = null; }} />
              {:else}
                <button type="button" class="pick" aria-current={s.id === current?.id} ondblclick={() => (renaming = s.id)} onclick={() => select(s.id)}>{s.name}</button>
              {/if}
            </li>
          {:else}
            <li class="muted">No saved scripts. Press New.</li>
          {/each}
        </ul>
      </nav>
      {#if current}
        <section aria-label={current.name}>
          <div class="tools">
            <label><input type="checkbox" checked={current.on} onchange={(e) => updatePineScript(current.id, { on: e.currentTarget.checked })} /> Draw on the chart</label>
            <button type="button" class="btn" disabled={!!error} title="Inputs and style of this script, as toggles and fields" onclick={() => (settings = true)}>Settings…{changed ? ` (${changed} changed)` : ""}</button>
          </div>
          <textarea aria-label="Pine Script" spellcheck="false" autocapitalize="off" autocomplete="off" aria-invalid={!!error} aria-describedby="pine-editor-error" value={current.source} oninput={(e) => updatePineScript(current.id, { source: e.currentTarget.value })}></textarea>
          <p id="pine-editor-error" class="error" role="status">{error ?? ""}</p>
          {#if conditions.length}
            <fieldset>
              <legend>Alerts on {sym || "this chart"} {interval}</legend>
              {#each conditions as cond (cond)}
                <label><input type="checkbox" disabled={!interval} checked={!!armed(cond)} onchange={(e) => arm(cond, e.currentTarget.checked)} /> {cond}</label>
              {/each}
              <p class="muted">{alertError || (current.on ? "An armed condition fires once when it turns true on the latest bar, then disarms like other chart alerts. It is checked while tickr is running: on screen for this chart, and in the background when background chart alerts are on in Settings." : "Turn on Draw on the chart; armed conditions are only checked for scripts that are on.")}</p>
            </fieldset>
          {/if}
          <p class="muted">Pine v5 and v6 indicators and strategies. Each script that is on draws on the chart in its own pane, or on the price with overlay=true. Draws plot, hline, fill, plotshape, plotchar, plotarrow, bgcolor, barcolor, label.new, line.new and box.new (the newest 50 of each unless max_labels_count, max_lines_count or max_boxes_count say otherwise). Tables draw nothing.</p>
        </section>
      {/if}
    </div>
  </div>
</div>

{#if settings && current}
  <PineSettings title={current.name} script={current.source} kind="indicator" inputs={current.inputs} styles={current.styles} onapply={(inputs, styles) => { updatePineScript(current.id, { inputs, styles }); settings = false; }} onclose={() => (settings = false)} />
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 10;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.35);
  }
  .panel {
    width: min(860px, calc(100% - 32px));
    height: min(560px, calc(100% - 32px));
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow: hidden;
    padding: 14px 16px 16px;
    border-radius: 10px;
    background: var(--bg);
    box-shadow: var(--shadow);
    font-size: 12px;
  }
  header,
  .tools {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  header {
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font-size: 15px;
  }
  .close {
    border: 0;
    background: none;
    font-size: 18px;
    line-height: 1;
  }
  .body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 210px 1fr;
    gap: 14px;
  }
  nav,
  section {
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .tools {
    flex-wrap: wrap;
  }
  ul {
    flex: 1;
    overflow: auto;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 4px;
    border-radius: 6px;
  }
  li.on {
    background: var(--surface);
  }
  .pick {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
    border: 0;
    background: none;
  }
  .name {
    flex: 1;
    min-width: 0;
  }
  textarea {
    flex: 1;
    min-height: 120px;
    box-sizing: border-box;
    padding: 4px 7px;
    resize: none;
    font: 12px ui-monospace, monospace;
    tab-size: 4;
    white-space: pre;
  }
  textarea[aria-invalid="true"] {
    border-color: var(--down);
  }
  button,
  input,
  textarea {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
  }
  textarea {
    font: 12px ui-monospace, monospace;
  }
  button {
    padding: 2px 8px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .btn.danger {
    color: var(--down);
    border-color: var(--down);
  }
  input[type="checkbox"] {
    accent-color: var(--accent);
  }
  fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    margin: 0;
    padding: 6px 8px;
    border: 1px solid var(--faint);
    border-radius: 6px;
  }
  fieldset p {
    flex-basis: 100%;
  }
  .error {
    min-height: 1em;
    margin: 0;
    color: var(--down);
  }
  .muted {
    margin: 0;
    color: var(--muted);
  }
  @media (max-width: 560px) {
    .body {
      grid-template-columns: 1fr;
      grid-template-rows: 140px 1fr;
    }
  }
</style>
