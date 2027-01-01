<script lang="ts">
  import { cubicOut } from "svelte/easing";
  import { fly } from "svelte/transition";
  import Icon from "../ui/Icon.svelte";
  import { backdrop, dialog, fadeOut, duration } from "../lib/ui/motion";
  import { modal } from "../lib/ui/modal";
  import { BULK_LIMIT, INDICATOR_FILTERS, bulkConfig, filterIndicators, indicatorCatalog, type IndicatorFilter, type IndicatorItem } from "../lib/studies/indicatorCatalog";
  import StudyIntervals from "./StudyIntervals.svelte";
  import { chartPatternStyles, indicatorPrefs, indicatorsPanel, patternMarkers, setChartPatternStyles, setHidden, setPatternMarkers, toggleFavorite } from "../lib/studies/indicatorStore.svelte";
  import { DEFAULT_CHART_STYLE, LINE_STYLES, LINE_WIDTHS, allChartStyles, chartStyle, cleanChartStyles, withChartStyle, type ChartPatternStyle, type LineStyle } from "../lib/studies/chartPatternStyles";
  import { SWING_KINDS, ZONE_KINDS } from "../lib/studies/chartPatterns";
  import { DEFAULT_MARKER, MARKER_SHAPES, MARKER_SIZES, allMarkers, cleanMarkers, markerGeometry, markerStyle, withMarker, type MarkerShape } from "../lib/studies/patternMarkers";
  import { overlayVisibility, patternOn, togglePattern, toggleOverlay } from "../lib/studies/indicators";
  import { patternInfo } from "../lib/studies/patternInfo";
  import { PREF_OPTIONS } from "../lib/ui/prefs";
  import { prefs, setPref } from "../lib/ui/prefsStore.svelte";
  import { addPineScript, openPineEditor, pineScripts, setPineScripts, updatePineScript } from "../lib/pine/pineStore.svelte";
  import { pineLibraryName } from "../lib/pine/pine";
  import type { StudyId } from "../lib/studies/studies";
  import { addInstance, chainTargets, changeSettings, removeInstance, setSource, setStudies, studies, studySettings, toggleStudy } from "../lib/studies/studyStore.svelte";
  import { DEFAULT_LOOK, MAX_EXTRAS, NO_TIMEFRAME, PIVOT_TYPES, SETTING_FIELDS, SETTING_LABELS, SR_SORTS, STUDY_TIMEFRAMES, STYLED, type LineLook, type PivotType, type SettingGroup, type SrSort } from "../lib/studies/studySettings";
  import { applyTemplate, captureTemplate } from "../lib/studies/templates";
  import { AUTO_NOTES } from "../lib/chart/chartContext";
  import type { IndicatorConfig, IndicatorPreset, Overlays } from "../lib/types";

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
  let editing = $state<"save" | "rename" | "delete" | null>(null);

  const items = $derived(indicatorCatalog(pineScripts.list));
  const active = $derived(new Set(items.filter(isOn).map((x) => x.id)));
  const shown = $derived(filterIndicators(items, query, filter, indicatorPrefs.favorites, active));
  const current = $derived(items.find((x) => x.id === selected) ?? null);
  const visible = $derived(config ? overlayVisibility(config) : null);
  const focus = $derived(indicatorsPanel.focus);
  const onCount = $derived(shown.filter((x) => active.has(x.id)).length);
  const toEnable = $derived(shown.filter((x) => switchable(x) && !active.has(x.id)));
  const toDisable = $derived(shown.filter((x) => switchable(x) && active.has(x.id)));
  const heavy = $derived(toEnable.filter((x) => x.kind === "study" || x.kind === "pine").length);
  const overwrite = $derived(presets.some((p) => p.name === templateName.trim()));
  const saveVerb = $derived(editing === "rename" ? "Rename" : overwrite ? `Overwrite ${templateName.trim()}` : "Save");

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

  function switchable(x: IndicatorItem): boolean {
    if (x.kind === "study") return true;
    if (x.kind === "pine") return !pineLibraryName(pineScripts.list.find((s) => String(s.id) === ref(x))?.source ?? "");
    return !!config;
  }

  function bulk(xs: IndicatorItem[], on: boolean) {
    if (on) for (const x of xs) setHidden(hiddenKey(x), false);
    const ids = xs.filter((x) => x.kind === "study").map(ref);
    if (ids.length) setStudies({ ...$state.snapshot(studies), ...Object.fromEntries(ids.map((id) => [id, on])) } as Record<StudyId, boolean>, $state.snapshot(studySettings));
    const pine = new Set(xs.filter((x) => x.kind === "pine").map(ref));
    if (pine.size) setPineScripts(pineScripts.list.map((s) => (pine.has(String(s.id)) ? { ...s, on } : s)));
    const c = config;
    if (c && xs.some((x) => x.kind !== "study" && x.kind !== "pine")) void run(() => onsave(bulkConfig(c, xs, on)));
  }

  const SHAPE_NAMES: Record<MarkerShape, string> = { triangle: "Triangle", arrow: "Arrow", circle: "Circle", square: "Square", diamond: "Diamond", cross: "Cross" };

  function shapeIcon(s: MarkerShape): string {
    const g = markerGeometry(s, 2.5, true, 12, 4);
    return g.polys.map((p) => `M${p.map((q) => q.join(" ")).join("L")}${g.stroke ? "" : "Z"}`).join("");
  }

  const LINE_NAMES: Record<LineStyle, string> = { solid: "Solid", dashed: "Dashed", dotted: "Dotted" };

  function restyle(kind: string, patch: Partial<ChartPatternStyle>) {
    setChartPatternStyles(withChartStyle(chartPatternStyles.map, kind, { ...chartStyle(chartPatternStyles.map, kind), ...patch }));
  }

  const plural = (n: number) => `${n} indicator${n === 1 ? "" : "s"}`;

  function startEdit(mode: "save" | "rename" | "delete") {
    editing = mode;
    templateName = mode === "delete" ? "" : template;
  }

  function commitName() {
    const name = templateName.trim();
    if (!name || busy) return;
    if (editing === "rename" && name === template) editing = null;
    else if (editing === "rename") void run(async () => { await onrenamepreset(template, name); template = name; editing = null; });
    else void run(async () => { await onsavepreset(name, { ...captureTemplate($state.snapshot(studies), $state.snapshot(studySettings), pineScripts.list), markers: $state.snapshot(patternMarkers.map), chartStyles: $state.snapshot(chartPatternStyles.map) }); template = name; editing = null; });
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
      if (p.extra && "markers" in p.extra) setPatternMarkers(cleanMarkers(p.extra.markers));
      if (p.extra && "chartStyles" in p.extra) setChartPatternStyles(cleanChartStyles(p.extra.chartStyles));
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
    if (editing) editing = null;
    else onclose();
  }
</script>

<svelte:window onkeydown={key} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={onclose} transition:backdrop>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="panel" class:focused={!!focus} role="dialog" tabindex="-1" aria-modal="true" use:modal aria-label="Indicators" onclick={(e) => e.stopPropagation()} in:dialog out:fadeOut>
    <header>
      <h2>{focus ? `${current?.label ?? "Indicator"} settings` : "Indicators"}</h2>
      {#if focus}
        <button type="button" class="btn" onclick={() => (indicatorsPanel.focus = null)}>All indicators…</button>
      {/if}
      <button class="close" aria-label="Close" title="Close (Esc)" onclick={onclose}>×</button>
    </header>
    {#if !focus}
      <div class="toolbar" role="group" aria-label="Templates">
        <span class="tag" id="template-label">Template</span>
        <select aria-labelledby="template-label" bind:value={template} disabled={!!editing}><option value="">Select template</option>{#each presets as p (p.name)}<option value={p.name}>{p.name}{p.extra ? "" : " (indicators only)"}</option>{/each}</select>
        <button type="button" class="btn primary" disabled={busy || !template || !!editing} title="Turn on the template's indicators, studies and scripts with their settings" onclick={() => applyPreset(template)}>Apply</button>
        <span class="sep" aria-hidden="true"></span>
        {#if editing === "save" || editing === "rename"}
          <form class="edit" onsubmit={(e) => { e.preventDefault(); commitName(); }}>
            <input aria-label={editing === "save" ? "Template name" : `New name for ${template}`} placeholder="Template name" maxlength="40" bind:value={templateName} {@attach (n: HTMLInputElement) => { n.focus(); n.select(); }} />
            <button type="submit" class="btn icon accent" aria-label={saveVerb} disabled={busy || !templateName.trim()} title={editing === "save" ? `${saveVerb}: the indicators, studies, their settings and which Pine scripts are on (Enter)` : "Rename (Enter)"}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg></button>
            <button type="button" class="btn icon" aria-label="Cancel" title="Cancel (Escape)" onclick={() => (editing = null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          </form>
        {:else if editing === "delete"}
          <div class="edit" role="alert">
            <span class="ask">Delete {template}?</span>
            <button type="button" class="btn danger" disabled={busy} onclick={() => run(async () => { await ondeletepreset(template); template = ""; editing = null; })}>Delete</button>
            <button type="button" class="btn icon" aria-label="Cancel" title="Cancel (Escape)" {@attach (n: HTMLButtonElement) => n.focus()} onclick={() => (editing = null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          </div>
        {:else}
          <button type="button" class="btn icon" title="Save as template" aria-label="Save as template" disabled={busy} onclick={() => startEdit("save")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v5h8V3M12 12v6M9 15h6" /></svg></button>
          <button type="button" class="btn icon" title="Rename template" aria-label="Rename template" disabled={busy || !template} onclick={() => startEdit("rename")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></svg></button>
          <button type="button" class="btn icon" title="Delete template" aria-label="Delete template" disabled={busy || !template} onclick={() => startEdit("delete")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>
        {/if}
      </div>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="body">
      {#if !focus}
        <nav aria-label="Categories">
          {#each INDICATOR_FILTERS as c (c)}
            <button type="button" class="cat" aria-pressed={filter === c} onclick={() => pickFilter(c)}>{c === "Favorites" ? "★ Favorites" : c}</button>
          {/each}
        </nav>
        <div class="list">
        <div class="listbar">
          <input type="search" aria-label="Search indicators" placeholder="Search" bind:value={query} />
          <div class="meta">
            <span class="muted" role="status">{shown.length} shown · {onCount} on</span>
            <button type="button" class="btn icon" disabled={busy || !toEnable.length || heavy > BULK_LIMIT} title={heavy > BULK_LIMIT ? `Enable all: switches on at most ${BULK_LIMIT} studies and scripts at once (${heavy} here), so a slip cannot bury the chart: pick a category or search` : toEnable.length ? `Enable all: turn on ${plural(toEnable.length)}` : "Enable all: every listed indicator is on"} aria-label="Enable all" onclick={() => bulk(toEnable, true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v16H4zM8 12l3 3 5-6" /></svg></button>
            <button type="button" class="btn icon" disabled={busy || !toDisable.length} title={toDisable.length ? `Disable all: turn off ${plural(toDisable.length)}` : "Disable all: no listed indicator is on"} aria-label="Disable all" onclick={() => bulk(toDisable, false)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v16H4zM8 12h8" /></svg></button>
          </div>
        </div>
        {#key filter}
        <ul aria-label="Indicators" in:listIn>
          {#each shown as x (x.id)}
            {@const fav = indicatorPrefs.favorites.includes(x.id)}
            <li class:on={x.id === selected}>
              {#if x.kind === "pine" && pineLibraryName(pineScripts.list.find((s) => String(s.id) === ref(x))?.source ?? "")}<small class="muted" title="Libraries are imported by other scripts, not drawn">Library</small>{:else}<input type="checkbox" role="switch" aria-label={`Show ${x.label}`} checked={isOn(x)} disabled={x.kind !== "study" && x.kind !== "pine" && (!config || busy)} onchange={(e) => turn(x, e.currentTarget.checked)} />{/if}
              <button type="button" class="pick" aria-current={x.id === selected} onclick={() => (selected = x.id)}>{x.label}{#if indicatorPrefs.hidden.includes(hiddenKey(x))}<small>{" "}hidden</small>{/if}</button>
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
        </div>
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
            {#if current.kind === "patterns"}
              {@const style = markerStyle(patternMarkers.map, id)}
              <fieldset aria-label="Marker">
                <b>Marker</b>
                <div class="shapes" role="group" aria-label="Shape">
                  {#each MARKER_SHAPES as s (s)}
                    <button type="button" class="btn icon" aria-label={SHAPE_NAMES[s]} title={SHAPE_NAMES[s]} aria-pressed={style.shape === s} onclick={() => setPatternMarkers(withMarker(patternMarkers.map, id, { ...style, shape: s }))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={shapeIcon(s)} /></svg></button>
                  {/each}
                </div>
                <div class="seg" role="group" aria-label="Size">
                  {#each MARKER_SIZES as z (z)}
                    <button type="button" class:on={style.size === z} aria-pressed={style.size === z} title={`Size ${z}x`} onclick={() => setPatternMarkers(withMarker(patternMarkers.map, id, { ...style, size: z }))}>{z}x</button>
                  {/each}
                </div>
                <button type="button" class="btn" title="Triangle at 1x" disabled={!patternMarkers.map[id]} onclick={() => setPatternMarkers(withMarker(patternMarkers.map, id, DEFAULT_MARKER))}>Reset</button>
                <button type="button" class="btn" title={`Use ${SHAPE_NAMES[style.shape].toLowerCase()} at ${style.size}x for every candlestick pattern`} onclick={() => setPatternMarkers(allMarkers(style))}>Apply to all candlestick patterns</button>
              </fieldset>
            {:else}
              {@const st = chartStyle(chartPatternStyles.map, id)}
              <fieldset aria-label="Style">
                <b>Style</b>
                <label>Color <input type="color" value={st.color || "#808080"} onchange={(e) => restyle(id, { color: e.currentTarget.value })} /></label>
                <button type="button" class="btn" disabled={!st.color} title="Green for bullish, red for bearish, grey for neutral" onclick={() => restyle(id, { color: "" })}>Theme color</button>
                {#if !SWING_KINDS.has(id)}
                  {@render linePicker(st, (x) => restyle(id, x))}
                {/if}
                {#if ZONE_KINDS.has(id)}
                  <label title="Fill the zone between the pattern's two boundary lines"><input type="checkbox" checked={st.shade} onchange={(e) => restyle(id, { shade: e.currentTarget.checked })} /> Shade zone</label>
                  <label>Fill <input type="color" value={st.fill || st.color || "#808080"} disabled={!st.shade} onchange={(e) => restyle(id, { fill: e.currentTarget.value })} /></label>
                {/if}
                <button type="button" class="btn" title="Theme color, dashed, 1px, no shading" disabled={!chartPatternStyles.map[id]} onclick={() => restyle(id, DEFAULT_CHART_STYLE)}>Reset</button>
                <button type="button" class="btn" title="Use this style for every chart pattern; shading applies only to patterns with a zone" onclick={() => setChartPatternStyles(allChartStyles(st))}>Apply to all chart patterns</button>
              </fieldset>
            {/if}
          {:else if isGroup(id)}
            {@const group = id}
            {#each [{ key: group, label: SETTING_LABELS[group], params: studySettings[group] as Record<string, number>, tf: studySettings.timeframes[group] ?? "chart", input: studySettings.inputs[group] }, ...studySettings.extras.filter((x) => x.study === group).map((x) => ({ ...x, label: `${SETTING_LABELS[group]} ${x.key.slice(group.length + 1)}` }))].filter((inst) => !focus || inst.key === focus) as inst (inst.key)}
              {@const edit = (f: (p: Record<string, number>) => void) => changeSettings((s) => f(inst.key === group ? (s[group] as Record<string, number>) : s.extras.find((x) => x.key === inst.key)!.params))}
              <fieldset class="inst" aria-label={inst.label}>
                {#if !focus || inst.key !== group}<b>{inst.label}</b>{/if}
                {#each Object.entries(SETTING_FIELDS[group]) as [k, f] (k)}
                  {#if "options" in f && k !== "source"}
                    <label title={f.hint}>{f.label} <select value={String(inst.params[k])} onchange={(e) => edit((p) => (p[k] = Number(e.currentTarget.value)))}>{#each f.options ?? [] as o, i (o)}<option value={String(i)}>{o}</option>{/each}</select></label>
                  {:else if "options" in f}
                    <label>{f.label} <select value={inst.input ? `study:${inst.input}` : String(inst.params[k])} onchange={(e) => setSource(group, inst.key, e.currentTarget.value)}>{#each f.options as o, i (o)}<option value={String(i)}>{o}</option>{/each}{#each chainTargets(group, inst.key) as t (t.value)}<option value={t.value}>{t.label}</option>{/each}</select></label>
                  {:else}
                    <label title={f.hint}>{f.label} <input type="number" min={f.min} max={f.max} step={f.step} value={inst.params[k]} onchange={(e) => edit((p) => (p[k] = e.currentTarget.valueAsNumber))} /></label>
                  {/if}
                {/each}
                {#if !NO_TIMEFRAME.includes(group)}
                  <label title="Compute on a higher timeframe built from the chart's bars">Timeframe <select value={inst.tf} onchange={(e) => { const tf = e.currentTarget.value; changeSettings((s) => { if (inst.key === group) s.timeframes[group] = tf; else s.extras.find((x) => x.key === inst.key)!.tf = tf; }); }}><option value="chart">Chart</option>{#each STUDY_TIMEFRAMES as t (t)}<option value={t}>{t}</option>{/each}</select></label>
                {/if}
                {#if STYLED.includes(group)}
                  {@const st = studySettings.styles[inst.key] ?? DEFAULT_LOOK}
                  {@const restyleLine = (x: Partial<LineLook>) => changeSettings((s) => (s.styles[inst.key] = { ...st, ...x }))}
                  <label>Color <input type="color" value={st.color || "#808080"} onchange={(e) => restyleLine({ color: e.currentTarget.value })} /></label>
                  <button type="button" class="btn" disabled={!st.color} onclick={() => restyleLine({ color: "" })}>Theme color</button>
                  {@render linePicker(st, restyleLine)}
                {/if}
                <StudyIntervals key={inst.key} />
                {#if inst.key !== group}
                  <button type="button" class="btn icon danger" title="Remove this copy" aria-label={`Remove ${inst.label}`} onclick={() => { setHidden(inst.key, false); removeInstance(inst.key); }}><Icon name="trash" /></button>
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
          {:else if id === "auto_sr"}
            <label title="How many levels to draw; 0 draws every level">Max levels <input type="number" min="0" max="20" step="1" value={studySettings.srMax} onchange={(e) => changeSettings((s) => (s.srMax = e.currentTarget.valueAsNumber))} /></label>
            {#if studySettings.srMax > 0}
              <label title="Which levels Max levels keeps">Sort by <select value={studySettings.srSort} onchange={(e) => changeSettings((s) => (s.srSort = e.currentTarget.value as SrSort))}>{#each Object.entries(SR_SORTS) as [k, name] (k)}<option value={k}>{name}</option>{/each}</select></label>
            {/if}
            <label title="Hides levels touched fewer times than this, the ×N on each label; 2 keeps every level">Min retests (×) <input type="number" min="2" max="50" step="1" value={studySettings.srMin} onchange={(e) => changeSettings((s) => (s.srMin = e.currentTarget.valueAsNumber))} /></label>
            <label title="Hides levels not touched in this many days before the last bar; their older touches still count. 0 keeps every level">Max age (days) <input type="number" min="0" max="3650" step="1" value={studySettings.srDays} onchange={(e) => changeSettings((s) => (s.srDays = e.currentTarget.valueAsNumber))} /></label>
            <div class="merge">
            <label title="Levels this close together become one band labeled with its price range and their combined touches; 0 never merges">Merge within <input type="number" min="0" step={studySettings.srMergeUnit === "%" ? 0.1 : 0.5} value={studySettings.srMerge} onchange={(e) => changeSettings((s) => (s.srMerge = e.currentTarget.valueAsNumber))} /></label>
            <select aria-label="Merge unit" value={studySettings.srMergeUnit} onchange={(e) => changeSettings((s) => (s.srMergeUnit = e.currentTarget.value === "$" ? "$" : "%"))}><option value="%">% of price</option><option value="$">$</option></select>
            </div>
            <p class="muted">{AUTO_NOTES[id]}</p>
          {:else if id === "htf_fvg"}
            <label><input type="checkbox" checked={studySettings.fvgHour} onchange={(e) => changeSettings((s) => (s.fvgHour = e.currentTarget.checked))} /> 1h gaps</label>
            <label><input type="checkbox" checked={studySettings.fvgDay} onchange={(e) => changeSettings((s) => (s.fvgDay = e.currentTarget.checked))} /> Daily gaps</label>
            <p class="muted">{AUTO_NOTES[id]}</p>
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

{#snippet linePicker(st: { line: LineStyle; width: number }, set: (x: { line?: LineStyle; width?: number }) => void)}
  <div class="seg" role="group" aria-label="Line style">
    {#each LINE_STYLES as l (l)}
      <button type="button" class:on={st.line === l} aria-pressed={st.line === l} onclick={() => set({ line: l })}>{LINE_NAMES[l]}</button>
    {/each}
  </div>
  <div class="seg" role="group" aria-label="Line width">
    {#each LINE_WIDTHS as w (w)}
      <button type="button" class:on={st.width === w} aria-pressed={st.width === w} title={`${w}px lines`} onclick={() => set({ width: w })}>{w}px</button>
    {/each}
  </div>
{/snippet}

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
    outline: none;
    font-size: 12px;
  }
  .panel.focused {
    width: min(480px, calc(100% - 32px));
    height: auto;
    max-height: calc(100% - 32px);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 3px 5px 3px 10px;
    border: 1px solid var(--faint);
    border-radius: 9px;
    background: var(--surface);
  }
  .toolbar select,
  .toolbar input {
    height: 26px;
  }
  .toolbar select {
    flex: 0 1 240px;
    min-width: 90px;
    background: var(--bg);
  }
  .tag {
    color: var(--muted);
    font-weight: 600;
  }
  .sep {
    width: 1px;
    height: 16px;
    background: var(--faint);
  }
  .edit {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .edit input {
    flex: 1;
    min-width: 80px;
    padding: 0 8px;
    background: var(--bg);
  }
  .ask {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .btn.icon.accent {
    color: var(--accent);
  }
  .shapes {
    display: flex;
    gap: 2px;
  }
  .seg {
    display: flex;
    background: var(--surface);
    border: 1px solid var(--faint);
    border-radius: 7px;
    padding: 2px;
  }
  .seg button {
    border: 0;
    background: none;
    padding: 3px 8px;
    border-radius: 5px;
    color: var(--muted);
  }
  .seg button.on {
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }
  .list {
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .listbar {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--faint);
  }
  .listbar input {
    height: 26px;
    padding: 0 8px;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .meta span {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
  }
  .merge {
    display: flex;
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
    flex: 1;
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
    content-visibility: auto;
    contain-intrinsic-size: auto 30px;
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
