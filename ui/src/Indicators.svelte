<script lang="ts">
  import { cubicOut } from "svelte/easing";
  import { fly } from "svelte/transition";
  import { backdrop, dialog, fadeOut, duration } from "./lib/motion";
  import { INDICATOR_FILTERS, filterIndicators, indicatorCatalog, type IndicatorFilter, type IndicatorItem } from "./lib/indicatorCatalog";
  import StudyIntervals from "./StudyIntervals.svelte";
  import { indicatorPrefs, indicatorsPanel, setHidden, toggleFavorite } from "./lib/indicatorStore.svelte";
  import { overlayVisibility, patternOn, togglePattern, toggleOverlay } from "./lib/indicators";
  import { patternInfo } from "./lib/patternInfo";
  import { PREF_OPTIONS } from "./lib/prefs";
  import { prefs, setPref } from "./lib/prefsStore.svelte";
  import { addPineScript, openPineEditor, pineScripts, updatePineScript } from "./lib/pineStore.svelte";
  import { pineLibraryName } from "./lib/pine";
  import type { StudyId } from "./lib/studies";
  import { addInstance, chainTargets, changeSettings, removeInstance, setSource, setStudies, studies, studySettings, toggleStudy } from "./lib/studyStore.svelte";
  import { MAX_EXTRAS, NO_TIMEFRAME, PIVOT_TYPES, SETTING_FIELDS, SETTING_LABELS, STUDY_TIMEFRAMES, type PivotType, type SettingGroup } from "./lib/studySettings";
  import { applyTemplate, captureTemplate } from "./lib/templates";
  import { AUTO_NOTES } from "./lib/chartContext";
  import type { IndicatorConfig, IndicatorPreset, Overlays } from "./lib/types";

  let {
    config,
    presets,
    onsave,
    onsavepreset,
    ondeletepreset,
    onrenamepreset,
    onclose,
  }: {
    config: IndicatorConfig | null;
    presets: IndicatorPreset[];
    onsave: (config: IndicatorConfig) => Promise<void>;
    onsavepreset: (name: string, extra: NonNullable<IndicatorPreset["extra"]>) => Promise<void>;
    ondeletepreset: (name: string) => Promise<void>;
    onrenamepreset: (from: string, to: string) => Promise<void>;
    onclose: () => void;
  } = $props();

  let query = $state("");
  let filter = $state<IndicatorFilter>("All");
  let travel = $state(1);
  let selected = $state<string | null>(indicatorsPanel.select);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let template = $state("");
  let templateName = $state("");

  const items = $derived(indicatorCatalog(pineScripts.list));
  const active = $derived(new Set(items.filter(isOn).map((x) => x.id)));
  const shown = $derived(filterIndicators(items, query, filter, indicatorPrefs.favorites, active));
  const current = $derived(items.find((x) => x.id === selected) ?? null);
  const visible = $derived(config ? overlayVisibility(config) : null);
  const focus = $derived(indicatorsPanel.focus);

  const isGroup = (id: string): id is SettingGroup => Object.hasOwn(SETTING_FIELDS, id);
  const ref = (x: IndicatorItem) => x.id.slice(x.id.indexOf(":") + 1);

  function isOn(x: IndicatorItem): boolean {
    if (x.kind === "study") return studies[ref(x) as StudyId];
    if (x.kind === "analysis") return !!visible?.[ref(x) as keyof Overlays];
    if (x.kind === "patterns" || x.kind === "chart_patterns") return !!config && patternOn(config, x.kind, ref(x));
    return !!pineScripts.list.find((s) => String(s.id) === ref(x))?.on;
  }

  function pickFilter(c: IndicatorFilter) {
    travel = INDICATOR_FILTERS.indexOf(c) < INDICATOR_FILTERS.indexOf(filter) ? -1 : 1;
    filter = c;
  }

  function listIn(node: Element) {
    return fly(node, { y: 8 * travel, duration: duration("fast"), easing: cubicOut });
  }

  function hiddenKey(x: IndicatorItem): string {
    return x.kind === "pine" ? x.id : ref(x);
  }

  async function run(action: () => Promise<void> | void) {
    busy = true;
    error = null;
    try { await action(); }
    catch (e) { error = String(e); }
    finally { busy = false; }
  }

  function turn(x: IndicatorItem, on: boolean) {
    if (on) setHidden(hiddenKey(x), false);
    if (x.kind === "study") toggleStudy(ref(x) as StudyId, on);
    else if (x.kind === "pine") updatePineScript(Number(ref(x)), { on });
    else if (!config) return;
    else if (x.kind === "analysis") void run(() => onsave(toggleOverlay(config, ref(x) as keyof Overlays, on)));
    else {
      const group = x.kind;
      void run(() => onsave(togglePattern(config, group, ref(x), on)));
    }
  }

  function change(edit: (next: IndicatorConfig) => void) {
    if (!config) return;
    const next: IndicatorConfig = JSON.parse(JSON.stringify(config));
    edit(next);
    void run(() => onsave(next));
  }

  function applyPreset(name: string) {
    const p = presets.find((x) => x.name === name);
    if (!p) return;
    void run(async () => {
      const out = applyTemplate(p, $state.snapshot(studies), $state.snapshot(studySettings), pineScripts.list);
      setStudies(out.on, out.settings);
      for (const [id, on] of out.pine) updatePineScript(id, { on });
      await onsave(out.config);
    });
  }

  function newScript() {
    onclose();
    openPineEditor(addPineScript());
  }

  function editScript(id: number) {
    onclose();
    openPineEditor(id);
  }

  function key(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    onclose();
  }
</script>

<svelte:window onkeydown={key} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={onclose} transition:backdrop>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="panel" class:focused={!!focus} role="dialog" tabindex="-1" aria-modal="true" aria-label="Indicators" onclick={(e) => e.stopPropagation()} in:dialog out:fadeOut>
    <header>
      <h2>{focus ? `${current?.label ?? "Indicator"} settings` : "Indicators"}</h2>
      {#if focus}
        <button type="button" class="btn" onclick={() => (indicatorsPanel.focus = null)}>All indicators…</button>
      {/if}
      <button class="close" aria-label="Close" onclick={onclose}>×</button>
    </header>
    {#if !focus}
      <div class="templates" role="group" aria-label="Templates">
        <label>Template <select bind:value={template} onchange={() => (templateName = template)}><option value="">Select template</option>{#each presets as p (p.name)}<option value={p.name}>{p.name}{p.extra ? "" : " (indicators only)"}</option>{/each}</select></label>
        <button type="button" class="btn" disabled={busy || !template} title="Turn on the template's indicators, studies and scripts with their settings" onclick={() => applyPreset(template)}>Apply</button>
        <button type="button" class="btn" disabled={busy || !template} onclick={() => run(async () => { await ondeletepreset(template); template = ""; })}>Delete</button>
        <input aria-label="Template name" placeholder="Template name" maxlength="40" bind:value={templateName} />
        <button type="button" class="btn" disabled={busy || !templateName.trim()} title="Save the indicators, studies, their settings and which Pine scripts are on" onclick={() => run(async () => { await onsavepreset(templateName, captureTemplate($state.snapshot(studies), $state.snapshot(studySettings), pineScripts.list)); template = templateName.trim(); })}>Save</button>
        <button type="button" class="btn" disabled={busy || !template || !templateName.trim() || templateName.trim() === template} onclick={() => run(async () => { await onrenamepreset(template, templateName); template = templateName.trim(); })}>Rename</button>
      </div>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="body">
      {#if !focus}
        <nav aria-label="Categories">
          <input type="search" aria-label="Search indicators" placeholder="Search" bind:value={query} />
          {#each INDICATOR_FILTERS as c (c)}
            <button type="button" class="cat" aria-pressed={filter === c} onclick={() => pickFilter(c)}>{c === "Favorites" ? "★ Favorites" : c}</button>
          {/each}
        </nav>
        {#key filter}
        <ul aria-label="Indicators" in:listIn>
          {#each shown as x (x.id)}
            {@const fav = indicatorPrefs.favorites.includes(x.id)}
            <li class:on={x.id === selected}>
              {#if x.kind === "pine" && pineLibraryName(pineScripts.list.find((s) => String(s.id) === ref(x))?.source ?? "")}<small class="muted" title="Libraries are imported by other scripts, not drawn">Library</small>{:else}<input type="checkbox" role="switch" aria-label={`Show ${x.label}`} checked={isOn(x)} disabled={x.kind !== "study" && x.kind !== "pine" && (!config || busy)} onchange={(e) => turn(x, e.currentTarget.checked)} />{/if}
              <button type="button" class="pick" aria-current={x.id === selected} onclick={() => (selected = x.id)}>{x.label}{#if indicatorPrefs.hidden.includes(hiddenKey(x))}<small> hidden</small>{/if}</button>
              <button type="button" class="star" class:fav aria-label={fav ? `Remove ${x.label} from favorites` : `Add ${x.label} to favorites`} aria-pressed={fav} onclick={() => toggleFavorite(x.id)}>{fav ? "★" : "☆"}</button>
            </li>
          {:else}
            <li class="muted">{query ? "No indicators match." : filter === "Favorites" ? "No favorites yet. Press ☆ next to an indicator." : filter === "Active" ? "No indicators on the chart." : filter === "Inactive" ? "Every indicator is on the chart." : "No indicators match."}</li>
          {/each}
          {#if filter === "Scripts" || filter === "All"}
            <li><button type="button" class="pick new" onclick={newScript}>New script…</button></li>
          {/if}
        </ul>
        {/key}
      {/if}
      <section aria-label="Settings">
        {#if !current}
          <p class="muted">Select an indicator to change its settings.</p>
        {:else}
          {@const id = ref(current)}
          {#if !focus}<h3>{current.label} <small>{current.category}</small></h3>{/if}
          {#if indicatorPrefs.hidden.includes(hiddenKey(current))}
            <p class="muted">Hidden on the chart. <button type="button" class="btn" onclick={() => setHidden(hiddenKey(current), false)}>Show</button></p>
          {/if}
          {#if current.kind === "pine"}
            {@const script = pineScripts.list.find((s) => String(s.id) === id)}
            {#if script}
              {#if pineLibraryName(script.source)}<p class="muted">Library: import it from another script.</p>{:else}<label><input type="checkbox" role="switch" checked={script.on} onchange={(e) => turn(current, e.currentTarget.checked)} /> Draw on the chart</label>{/if}
              <p><button type="button" class="btn" onclick={() => editScript(script.id)}>Edit…</button></p>
              <StudyIntervals key={current.id} />
            {/if}
          {:else if current.kind === "analysis"}
            {@const k = id as keyof Overlays}
            {#if config}
              <fieldset disabled={busy}>
                {#if k === "bollinger" || k === "volume_ma"}
                  <label>Length <input type="number" min="1" max="500" value={config[k].length} onchange={(e) => change((c) => (c[k].length = e.currentTarget.valueAsNumber))} /></label>
                {/if}
                {#if k === "bollinger"}
                  <label>Multiplier <input type="number" min="0.5" max="5" step="0.1" value={config.bollinger.k} onchange={(e) => change((c) => (c.bollinger.k = e.currentTarget.valueAsNumber))} /></label>
                {/if}
                {#if k === "vwap"}
                  <label title="Bands this many volume-weighted standard deviations from VWAP; 0 hides them">Bands σ <input type="number" min="0" max="5" step="0.5" value={config.vwap_bands} onchange={(e) => change((c) => (c.vwap_bands = e.currentTarget.valueAsNumber))} /></label>
                {/if}
                {#if k === "opening_range"}
                  <label>Minutes <input type="number" min="1" max="240" value={config.opening_range.minutes} onchange={(e) => change((c) => (c.opening_range.minutes = e.currentTarget.valueAsNumber))} /></label>
                  <label title="Target lines this many range heights beyond the high and low; 0 hides them">Extension <input type="number" min="0" max="5" step="0.5" value={config.opening_range.extension} onchange={(e) => change((c) => (c.opening_range.extension = e.currentTarget.valueAsNumber))} /></label>
                {/if}
                {#if k === "bollinger" || k === "vwap" || k === "opening_range" || k === "levels" || k === "volume_ma"}
                  <label>Color <input type="color" value={config[k].color || "#808080"} onchange={(e) => change((c) => (c[k].color = e.currentTarget.value))} /></label>
                  <button type="button" class="btn" onclick={() => change((c) => (c[k].color = ""))}>Theme color</button>
                {/if}
                {#if k === "chart_patterns"}
                  <label>Minimum candles <select value={prefs.pattern_min_bars} onchange={(e) => setPref("pattern_min_bars", Number(e.currentTarget.value))}>{#each PREF_OPTIONS.pattern_min_bars as n (n)}<option value={n}>{n}</option>{/each}</select></label>
                {/if}
                {#if k === "patterns" || k === "chart_patterns"}
                  <button type="button" class="btn" onclick={() => pickFilter(k === "patterns" ? "Candlesticks" : "Chart patterns")}>Pick {k === "patterns" ? "candlestick" : "chart"} patterns…</button>
                {/if}
              </fieldset>
              <p class="muted">Drawn from the Analyze results: press Analyze in Technicals, or turn on Auto analyze.</p>
              <label><input type="checkbox" checked={config.keep_analysis} disabled={busy} onchange={(e) => change((c) => (c.keep_analysis = e.currentTarget.checked))} /> Auto analyze</label>
            {/if}
          {:else if current.kind === "patterns" || current.kind === "chart_patterns"}
            {@const info = patternInfo(id)}
            {#if info}<p class="muted">{info.text}</p>{/if}
            <p class="muted">Drawn from the Analyze results while {current.kind === "patterns" ? "Patterns" : "Chart patterns"} is on; turning one on here turns that layer on.</p>
          {:else if isGroup(id)}
            {@const group = id}
            {#each [{ key: group, label: SETTING_LABELS[group], params: studySettings[group] as Record<string, number>, tf: studySettings.timeframes[group] ?? "chart", input: studySettings.inputs[group] }, ...studySettings.extras.filter((x) => x.study === group).map((x) => ({ ...x, label: `${SETTING_LABELS[group]} ${x.key.slice(group.length + 1)}` }))].filter((inst) => !focus || inst.key === focus) as inst (inst.key)}
              {@const edit = (f: (p: Record<string, number>) => void) => changeSettings((s) => f(inst.key === group ? (s[group] as Record<string, number>) : s.extras.find((x) => x.key === inst.key)!.params))}
              <fieldset class="inst" aria-label={inst.label}>
                {#if !focus || inst.key !== group}<b>{inst.label}</b>{/if}
                {#each Object.entries(SETTING_FIELDS[group]) as [k, f] (k)}
                  {#if "options" in f}
                    <label>{f.label} <select value={inst.input ? `study:${inst.input}` : String(inst.params[k])} onchange={(e) => setSource(group, inst.key, e.currentTarget.value)}>{#each f.options as o, i (o)}<option value={String(i)}>{o}</option>{/each}{#each chainTargets(group, inst.key) as t (t.value)}<option value={t.value}>{t.label}</option>{/each}</select></label>
                  {:else}
                    <label>{f.label} <input type="number" min={f.min} max={f.max} step={f.step} value={inst.params[k]} onchange={(e) => edit((p) => (p[k] = e.currentTarget.valueAsNumber))} /></label>
                  {/if}
                {/each}
                {#if !NO_TIMEFRAME.includes(group)}
                  <label title="Compute on a higher timeframe built from the chart's bars">Timeframe <select value={inst.tf} onchange={(e) => { const tf = e.currentTarget.value; changeSettings((s) => { if (inst.key === group) s.timeframes[group] = tf; else s.extras.find((x) => x.key === inst.key)!.tf = tf; }); }}><option value="chart">Chart</option>{#each STUDY_TIMEFRAMES as t (t)}<option value={t}>{t}</option>{/each}</select></label>
                {/if}
                <StudyIntervals key={inst.key} />
                {#if inst.key !== group}
                  <button type="button" class="btn" aria-label={`Remove ${inst.label}`} onclick={() => { setHidden(inst.key, false); removeInstance(inst.key); }}>Remove</button>
                {/if}
              </fieldset>
            {/each}
            {#if !focus}
              <p><button type="button" class="btn" disabled={studySettings.extras.length >= MAX_EXTRAS} title="Draw another copy with its own settings" onclick={() => addInstance(group)}>{studies[group] ? "Add a copy" : "Turn on"}</button></p>
            {/if}
          {:else if id === "pivots"}
            <label>Type <select value={studySettings.pivotType} onchange={(e) => changeSettings((s) => (s.pivotType = e.currentTarget.value as PivotType))}>{#each PIVOT_TYPES as t (t)}<option value={t}>{t}</option>{/each}</select></label>
          {:else if id === "svp"}
            <label>Value area % <input type="number" min="50" max="95" step="1" value={studySettings.vpArea} onchange={(e) => changeSettings((s) => (s.vpArea = e.currentTarget.valueAsNumber))} /></label>
            <label><input type="checkbox" checked={studySettings.showPoc} onchange={(e) => changeSettings((s) => (s.showPoc = e.currentTarget.checked))} /> Show POC and value area</label>
          {:else if AUTO_NOTES[id]}
            <p class="muted">{AUTO_NOTES[id]}</p>
          {:else}
            <p class="muted">No settings.</p>
          {/if}
          {#if current.kind === "study" && !isGroup(id)}<StudyIntervals key={id} />{/if}
        {/if}
      </section>
    </div>
  </div>
</div>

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
    width: min(920px, calc(100% - 32px));
    height: min(600px, calc(100% - 32px));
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
  .panel.focused {
    width: min(480px, calc(100% - 32px));
    height: auto;
    max-height: calc(100% - 32px);
  }
  header,
  .templates {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  header h2 {
    flex: 1;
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
    grid-template-columns: 150px 1fr 1.3fr;
    gap: 14px;
  }
  .focused .body {
    grid-template-columns: 1fr;
  }
  nav,
  section {
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  section {
    align-items: flex-start;
  }
  .cat {
    text-align: left;
    border-color: transparent;
    background: none;
    transition:
      background-color var(--motion-fast) var(--ease-out),
      border-color var(--motion-fast) var(--ease-out);
  }
  .cat[aria-pressed="true"] {
    background: var(--surface);
    border-color: var(--faint);
  }
  ul {
    min-height: 0;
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
  .new {
    color: var(--accent);
  }
  .star {
    border: 0;
    background: none;
    color: var(--muted);
  }
  .star.fav {
    color: var(--accent);
  }
  h3 {
    margin: 0;
    font-size: 13px;
  }
  fieldset {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin: 0;
    padding: 6px 8px;
    border: 1px solid var(--faint);
    border-radius: 6px;
  }
  fieldset b {
    flex-basis: 100%;
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  p {
    margin: 0;
  }
  button,
  input,
  select {
    font: inherit;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 6px;
  }
  button {
    padding: 2px 8px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  input[type="number"] {
    width: 64px;
  }
  input[type="color"] {
    width: 28px;
    height: 22px;
  }
  input[type="checkbox"] {
    accent-color: var(--accent);
  }
  .error {
    color: var(--down);
  }
  .muted,
  small {
    color: var(--muted);
  }
  @media (max-width: 640px) {
    .body {
      grid-template-columns: 1fr;
      grid-template-rows: auto 1fr auto;
    }
  }
</style>
