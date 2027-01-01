<script lang="ts">
  import { tick as flush, untrack } from "svelte";
  import Icon from "../ui/Icon.svelte";
  import { backdrop, dialog, fadeOut } from "../lib/ui/motion";
  import { modal } from "../lib/ui/modal";
  import { checkPine, pineKind, pineLibraryName, runIndicator, runPine, type PineLog } from "../lib/pine/pine";
  import { pineContextFor, pineLibraries } from "../lib/pine/pineData";
  import { errorLine, filterLogs, lineStart, profileRows, type Level, type ProfileRow } from "../lib/pine/pineConsole";
  import { stamp } from "../lib/format";
  import type { Chart } from "../lib/types";
  import { SAMPLE } from "../lib/pine/pineStyle";
  import { addPineScript, duplicatePineScript, pineEditor, pineScripts, removePineScript, updatePineScript } from "../lib/pine/pineStore.svelte";
  import { addChartAlert, chartAlerts, setChartAlerts } from "../lib/alerts/chartAlertStore.svelte";
  import { ALERT_CALLS } from "../lib/alerts/chartAlerts";
  import { completionAt, hintAt, type Hint, type Item } from "../lib/pine/pineComplete";
  import { FULL, mark, unsaved as failed } from "../lib/backtest/draft.svelte";
  import { diffLines, HISTORY_KEY, lineCount, loadHistory, relTime, removeVersion, setLabel, snapshot, writeVersions, type Version } from "../lib/pine/pineHistory";
  import { local, saveError } from "../lib/ui/storage";
  import PineSettings from "./PineSettings.svelte";

  let { symbol = "", interval = "", chart = null, onclose }: { symbol?: string; interval?: string; chart?: Chart | null; onclose: () => void } = $props();

  let renaming = $state<number | null>(null);
  let deleting = $state<number | null>(null);
  let settings = $state(false);
  let alertError = $state("");

  type Panel = "code" | "history" | "logs" | "profile";
  const PANELS: { id: Panel; label: string }[] = [
    { id: "code", label: "Code" },
    { id: "history", label: "History" },
    { id: "logs", label: "Logs" },
    { id: "profile", label: "Profiler" },
  ];
  const ROW = 20;
  const ROWS = 12;
  const TIP = 22;
  let panel = $state<Panel>("code");

  let box = $state<HTMLDivElement>();
  let ta = $state<HTMLTextAreaElement>();
  let optionList = $state<HTMLUListElement>();
  let popup = $state<{ items: Item[]; index: number; from: number; to: number } | null>(null);
  let tip = $state<{ hint: Hint; pos: number } | null>(null);
  let tick = $state(0);
  let suppress = false;

  let versions = $state<Version[]>([]);
  let picked = $state<number | null>(null);
  let removing = $state<number | null>(null);
  let restoring = $state(false);
  let now = $state(Date.now());

  const LEVELS: Level[] = ["info", "warning", "error"];
  let logs = $state<PineLog[]>([]);
  let logError = $state<string | null>(null);
  let levels = $state<Level[]>([...LEVELS]);
  let logQuery = $state("");
  let profiled = $state<{ total: number; rows: ProfileRow[] } | null>(null);
  let profileError = $state<string | null>(null);
  let busy = $state(false);
  const candles = $derived(chart?.candles ?? []);
  const shownLogs = $derived(filterLogs(logs, new Set(levels), logQuery));

  const current = $derived(pineScripts.list.find((s) => s.id === pineEditor.id) ?? pineScripts.list[0] ?? null);
  const error = $derived(current ? checkPine(current.source, "indicator", { libraries: pineLibraries() }) : null);
  const changed = $derived(current ? Object.keys(current.inputs).length + Object.keys(current.styles).length : 0);
  const conditions = $derived.by((): string[] => {
    if (!current || error) return [];
    let titles: string[] = [];
    try { titles = runIndicator(SAMPLE, current.source, current.inputs, { libraries: pineLibraries() }).alerts.map((a) => a.title); } catch { /* shown as the script error */ }
    return [...new Set(titles), ...(/\balert\s*\(/.test(current.source) ? [ALERT_CALLS] : [])];
  });
  const sym = $derived(symbol.toUpperCase());
  const unsaved = $derived(current ? current.source !== versions[0]?.source : false);
  const sel = $derived(versions.find((v) => v.id === picked) ?? null);
  const diff = $derived(panel === "history" && sel && current ? diffLines(sel.source, current.source) : []);
  const popupAt = $derived(popup && ta && box ? place(popup.from, Math.min(popup.items.length, ROWS) * ROW + 6, false, tick) : null);
  const tipAt = $derived(tip && ta && box ? place(tip.pos, TIP, true, tick) : null);

  const currentId = $derived(current?.id);
  $effect(() => {
    const id = currentId;
    versions = id == null ? [] : (loadHistory(local)[String(id)] ?? []);
    picked = null;
    removing = null;
    restoring = false;
    popup = null;
    tip = null;
  });

  $effect(() => {
    panel;
    versions;
    now = Date.now();
  });

  function select(id: number) {
    panel = "code";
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

  function xy(el: HTMLTextAreaElement, pos: number) {
    const cs = getComputedStyle(el);
    const m = document.createElement("div");
    for (const p of ["font-family", "font-size", "font-weight", "line-height", "letter-spacing", "tab-size", "padding-top", "padding-left", "padding-right", "border-top-width", "border-left-width", "border-right-width"]) m.style.setProperty(p, cs.getPropertyValue(p));
    Object.assign(m.style, { position: "absolute", visibility: "hidden", whiteSpace: "pre", overflow: "hidden", boxSizing: "border-box", top: "0", left: "0", width: `${el.offsetWidth}px` });
    m.textContent = el.value.slice(0, pos);
    const mark = document.createElement("span");
    mark.textContent = "\u200b";
    m.appendChild(mark);
    box!.appendChild(m);
    const r = { x: mark.offsetLeft - el.scrollLeft + el.offsetLeft, y: mark.offsetTop - el.scrollTop + el.offsetTop, lh: mark.offsetHeight };
    m.remove();
    return r;
  }

  function place(pos: number, h: number, above: boolean, _scroll: number) {
    const p = xy(ta!, pos);
    const w = box!.clientWidth;
    const hh = box!.clientHeight;
    const flip = p.y - h - 2;
    if (above) return { left: 0, top: flip < 0 ? p.y + p.lh + 2 : flip };
    const down = p.y + p.lh + 2;
    return { left: Math.max(0, Math.min(p.x, w - Math.min(320, w))), top: down + h > hh ? Math.max(0, flip) : down };
  }

  function sync(list: boolean) {
    if (!ta || !current) return;
    const pos = ta.selectionStart;
    const point = pos === ta.selectionEnd;
    const hint = point ? hintAt(ta.value, pos) : null;
    tip = hint ? { hint, pos } : null;
    if (!point) popup = null;
    else if (list) {
      const c = completionAt(ta.value, pos);
      popup = c ? { items: c.items, index: 0, from: c.from, to: c.to } : null;
    } else if (popup && (pos < popup.from || pos > popup.to)) popup = null;
  }

  function accept(it: Item) {
    if (!ta || !popup) return;
    const { from, to } = popup;
    popup = null;
    ta.focus();
    ta.setSelectionRange(from, to);
    suppress = !it.insert.endsWith(".");
    if (!document.execCommand("insertText", false, it.insert)) {
      ta.setRangeText(it.insert, from, to, "end");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    }
    suppress = false;
  }

  function move(step: number) {
    if (!popup) return;
    const index = (popup.index + step + popup.items.length) % popup.items.length;
    popup = { ...popup, index };
    optionList?.children[index]?.scrollIntoView({ block: "nearest" });
  }

  function editKey(e: KeyboardEvent) {
    if (e.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && e.key === " ") {
      e.preventDefault();
      sync(true);
      return;
    }
    if (!popup || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      move(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      accept(popup.items[popup.index]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      popup = null;
    }
  }

  async function execute(profile: boolean): Promise<{ logs: PineLog[]; profile: { line: number; ms: number; calls: number }[] } | { error: string }> {
    const src = current!.source;
    const inputs = current!.inputs;
    const kind = pineKind(src);
    if (kind === "library") return { error: "A library is not run on its own. Import it from another script." };
    try {
      const base = { symbol: chart!.meta.symbol, interval: chart!.interval, timezone: chart!.meta.timezone, profile };
      const ctx = await pineContextFor(src, inputs, base, candles, chart!.extended);
      const out = kind === "strategy" ? runPine(candles, src, inputs, ctx) : runIndicator(candles, src, inputs, ctx);
      return { logs: out.logs ?? [], profile: out.profile ?? [] };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }

  async function runLogs() {
    if (!current || !candles.length || busy) return;
    busy = true;
    const id = current.id;
    const r = await execute(false);
    busy = false;
    if (current?.id !== id) return void (panel === "logs" && runLogs());
    logError = "error" in r ? r.error : null;
    logs = "error" in r ? [] : r.logs;
  }

  async function runProfile() {
    if (!current || !candles.length || busy) return;
    busy = true;
    const { id, source: src } = current;
    const r = await execute(true);
    busy = false;
    if (current?.id !== id) return;
    profileError = "error" in r ? r.error : null;
    profiled = "error" in r ? null : profileRows(r.profile, src);
  }

  async function goTo(line: number) {
    panel = "code";
    await flush();
    if (!ta || !box) return;
    const pos = lineStart(ta.value, line);
    ta.focus();
    ta.setSelectionRange(pos, pos);
    ta.scrollTop += xy(ta, pos).y - ta.clientHeight / 2;
    sync(false);
  }

  function toggleLevel(l: Level) {
    levels = levels.includes(l) ? levels.filter((x) => x !== l) : [...levels, l];
  }

  const when = (ms: number) => (Number.isFinite(ms) ? stamp(ms, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: chart?.meta.timezone }) : "");

  $effect(() => {
    if (panel !== "logs") return;
    void current?.id;
    untrack(runLogs);
  });

  $effect(() => {
    void current?.id;
    profiled = null;
    profileError = null;
    logs = [];
    logError = null;
  });

  function commit(list: Version[]) {
    versions = list;
    if (current) mark(HISTORY_KEY, writeVersions(local, current.id, list));
  }

  function saveVersion() {
    if (current) commit(snapshot(versions, current.source, Date.now()));
  }

  function restore(v: Version) {
    if (!current) return;
    if (unsaved && versions.length && !restoring) return void (restoring = true);
    const list = snapshot(snapshot(versions, current.source, Date.now()), v.source, Date.now());
    commit(list);
    updatePineScript(current.id, { source: v.source });
    picked = list[0].id;
    restoring = false;
    panel = "code";
  }

  function dropVersion(v: Version) {
    if (removing !== v.id) return void (removing = v.id);
    commit(removeVersion(versions, v.id));
    removing = null;
    if (picked === v.id) picked = null;
  }

  function pickVersion(id: number) {
    picked = id;
    removing = null;
    restoring = false;
  }

  function key(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s" && current) {
      e.preventDefault();
      saveVersion();
      return;
    }
    if (e.key !== "Escape" || renaming != null) return;
    e.preventDefault();
    onclose();
  }
</script>

<svelte:window onkeydown={key} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={onclose} transition:backdrop>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="panel" role="dialog" tabindex="-1" aria-modal="true" use:modal aria-label="Pine scripts" onclick={(e) => e.stopPropagation()} in:dialog out:fadeOut>
    <header>
      <h2>Pine scripts</h2>
      <button class="close" aria-label="Close" title="Close (Esc)" onclick={onclose}>×</button>
    </header>
    {#if failed.keys.length}<p class="error" role="alert">{saveError(FULL)}</p>{/if}
    <div class="body">
      <nav aria-label="Saved scripts">
        <div class="tools">
          <button type="button" class="btn icon" title="New script" aria-label="New script" onclick={() => select(addPineScript())}><Icon name="plus" /></button>
          <button type="button" class="btn icon" title="Duplicate script" aria-label="Duplicate script" disabled={!current} onclick={() => current && select(duplicatePineScript(current.id))}><Icon name="copy" /></button>
          <button type="button" class="btn icon" title="Rename script" aria-label="Rename script" disabled={!current} onclick={() => (renaming = current?.id ?? null)}><Icon name="edit" /></button>
          <button type="button" class="btn danger" class:icon={deleting !== current?.id} title="Delete script" aria-label={deleting === current?.id ? "Confirm deleting the script" : "Delete script"} disabled={!current} onclick={() => current && remove(current.id)}>{#if deleting === current?.id}Delete?{:else}<Icon name="trash" />{/if}</button>
        </div>
        <ul>
          {#each pineScripts.list as s (s.id)}
            <li class:on={s.id === current?.id}>
              {#if pineLibraryName(s.source)}<small class="muted" title="Libraries are imported by other scripts, not drawn">Library</small>{:else}<input type="checkbox" aria-label={`Draw ${s.name} on the chart`} title="Draw on the chart" checked={s.on} onchange={(e) => updatePineScript(s.id, { on: e.currentTarget.checked })} />{/if}
              {#if renaming === s.id}
                <!-- svelte-ignore a11y_autofocus -->
                <input class="name" aria-label="Script name" maxlength="60" autofocus value={s.name} onkeydown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); else renaming = null; } }} onblur={(e) => { const name = e.currentTarget.value.trim(); if (renaming === s.id && name) updatePineScript(s.id, { name }); renaming = null; }} />
              {:else}
                <button type="button" class="pick" aria-current={s.id === current?.id} ondblclick={() => (renaming = s.id)} onclick={() => select(s.id)}>{s.name}</button>
              {/if}
            </li>
          {:else}
            <li class="muted">No saved scripts. Press + to add one.</li>
          {/each}
        </ul>
      </nav>
      {#if current}
        <section aria-label={current.name}>
          <div class="tools">
            {#if pineLibraryName(current.source)}<span class="muted">Library: import it from another script</span>{:else}<label><input type="checkbox" checked={current.on} onchange={(e) => updatePineScript(current.id, { on: e.currentTarget.checked })} /> Draw on the chart</label>{/if}
            <div class="btn-group">
              <button type="button" class="btn icon" disabled={!!error} title={`Script settings: inputs and style${changed ? ` (${changed} changed)` : ""}`} aria-label={`Script settings${changed ? `, ${changed} changed` : ""}`} aria-pressed={changed ? true : undefined} onclick={() => (settings = true)}><Icon name="settings" /></button>
              <button type="button" class="btn icon" disabled={!unsaved} title="Save version (Ctrl+S)" aria-label="Save version" onclick={saveVersion}><Icon name="save" /></button>
            </div>
          </div>
          <div class="tabs" role="tablist" aria-label="Editor panels">
            {#each PANELS as p (p.id)}
              <button type="button" role="tab" id={`pine-tab-${p.id}`} aria-selected={panel === p.id} aria-controls="pine-panel" class:on={panel === p.id} onclick={() => (panel = p.id)}>{p.label}</button>
            {/each}
          </div>
          <div id="pine-panel" class="panelbody" role="tabpanel" aria-labelledby={`pine-tab-${panel}`}>
            {#if panel === "code"}
              <div class="edit" bind:this={box}>
                <textarea bind:this={ta} role="combobox" aria-autocomplete="list" aria-controls="pine-complete" aria-expanded={!!popup} aria-activedescendant={popup ? `pine-opt-${popup.index}` : undefined} aria-label="Pine Script" spellcheck="false" autocapitalize="off" autocomplete="off" aria-invalid={!!error} aria-describedby="pine-editor-error pine-editor-hint" value={current.source} oninput={(e) => { updatePineScript(current.id, { source: e.currentTarget.value }); sync(!suppress); }} onkeydown={editKey} onkeyup={() => sync(false)} onclick={() => { popup = null; sync(false); }} onblur={() => { popup = null; tip = null; }} onscroll={() => tick++}></textarea>
                {#if tip && tipAt}
                  <div class="tip" id="pine-editor-hint" style:left={`${tipAt.left + 4}px`} style:top={`${tipAt.top}px`}>{tip.hint.name}({#if tip.hint.before}…, {/if}{#each tip.hint.params as p, i (i)}{i ? ", " : ""}{#if i === tip.hint.active}<b>{p}</b>{:else}{p}{/if}{/each}{#if tip.hint.after}, …{/if}){tip.hint.ret ? ` → ${tip.hint.ret}` : ""}</div>
                {/if}
                {#if popup && popupAt}
                  <ul class="pop" id="pine-complete" role="listbox" aria-label="Suggestions" bind:this={optionList} style:left={`${popupAt.left}px`} style:top={`${popupAt.top}px`} style:max-height={`${ROWS * ROW + 6}px`}>
                    {#each popup.items as it, i (it.label)}
                      <!-- svelte-ignore a11y_click_events_have_key_events -->
                      <li id={`pine-opt-${i}`} role="option" aria-selected={i === popup.index} class:cur={i === popup.index} onmousedown={(e) => { e.preventDefault(); accept(it); }}>
                        <span class="lab">{it.label}</span>
                        <span class="det">{it.detail}</span>
                      </li>
                    {/each}
                  </ul>
                {/if}
              </div>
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
            <p class="muted">Pine v5 and v6 indicators and strategies. Each script that is on draws on the chart in its own pane, or on the price with overlay=true. Draws plot, hline, fill, plotshape, plotchar, plotarrow, bgcolor, barcolor, label.new, line.new and box.new (the newest 50 of each unless max_labels_count, max_lines_count or max_boxes_count say otherwise). Tables draw in their corner of the chart.</p>
            {:else if panel === "history"}
              <div class="history">
                <ul class="versions" aria-label="Saved versions">
                  {#each versions as v (v.id)}
                    <li class:on={v.id === picked}>
                      <button type="button" class="pick" aria-current={v.id === picked} onclick={() => pickVersion(v.id)}>
                        <span>{relTime(v.t, now)} · {lineCount(v.source)} lines</span>
                        {#if v.label}<span class="muted">{v.label}</span>{/if}
                      </button>
                    </li>
                  {:else}
                    <li class="muted">No versions yet. Press Save version.</li>
                  {/each}
                </ul>
                <div class="detail">
                  {#if sel}
                    <div class="tools">
                      {#key sel.id}
                        <input class="name" aria-label="Version label" placeholder="Label" maxlength="60" value={sel.label} onchange={(e) => commit(setLabel(versions, sel.id, e.currentTarget.value))} />
                      {/key}
                      <button type="button" class="btn" class:danger={restoring} onclick={() => restore(sel)}>{restoring ? "Discard edits and restore?" : "Restore"}</button>
                      <button type="button" class="btn danger" class:icon={removing !== sel.id} title="Delete version" aria-label={removing === sel.id ? "Confirm deleting the version" : "Delete version"} onclick={() => dropVersion(sel)}>{#if removing === sel.id}Delete?{:else}<Icon name="trash" />{/if}</button>
                    </div>
                    <p class="muted">{unsaved ? "Changes since this version, including edits not saved as a version." : "Changes since this version."}</p>
                    <pre class="diff" aria-label="Changes since this version">{#each diff as d, i (i)}<span class={d.k === "+" ? "add" : d.k === "-" ? "del" : ""}>{d.k} {d.text}
</span>{/each}</pre>
                  {:else}
                    <p class="muted">Select a version to compare it with the current text.</p>
                  {/if}
                </div>
              </div>
            {:else if panel === "logs"}
              <div class="tools">
                <button type="button" class="btn" disabled={busy || !candles.length} title="Run the script on the chart candles" onclick={runLogs}>Run</button>
                {#each LEVELS as l (l)}
                  <button type="button" class="btn lvl {l}" aria-pressed={levels.includes(l)} class:off={!levels.includes(l)} onclick={() => toggleLevel(l)}>{l}</button>
                {/each}
                <input class="name" type="search" aria-label="Filter log messages" placeholder="Filter" bind:value={logQuery} />
                <button type="button" class="btn" disabled={!logs.length && !logError} onclick={() => { logs = []; logError = null; }}>Clear</button>
                <span class="muted" role="status">{shownLogs.length} of {logs.length}</span>
              </div>
              {#if !candles.length}
                <p class="muted">No chart candles to run on. Open a chart first.</p>
              {:else}
                <ul class="logs" aria-label="Pine logs">
                  {#if logError}
                    <li class="error">
                      <span class="lv">error</span>
                      <span class="at">{errorLine(logError) ? `line ${errorLine(logError)}` : ""}</span>
                      <span class="msg">{logError}</span>
                    </li>
                  {/if}
                  {#each shownLogs as l, i (i)}
                    <li class={l.level}>
                      <span class="lv">{l.level}</span>
                      <span class="at">{when(l.time)}</span>
                      <span class="msg">{l.message}</span>
                    </li>
                  {:else}
                    {#if !logError}<li class="muted">{logs.length ? "No messages match the filter." : busy ? "Running…" : "No log output. Use log.info(), log.warning() or log.error() in the script."}</li>{/if}
                  {/each}
                </ul>
              {/if}
            {:else if panel === "profile"}
              <div class="tools">
                <button type="button" class="btn" disabled={busy || !candles.length} title="Run the script once and time each line" onclick={runProfile}>Run</button>
                {#if profiled}<span class="muted" role="status">Total {profiled.total.toFixed(1)} ms</span>{/if}
              </div>
              {#if !candles.length}
                <p class="muted">No chart candles to run on. Open a chart first.</p>
              {:else if profileError}
                <p class="error" role="status">{profileError}</p>
              {:else if !profiled}
                <p class="muted">{busy ? "Running…" : "Press Run to time the script on the chart candles."}</p>
              {:else}
                <div class="scroll">
                  <table class="prof">
                    <thead><tr><th>Line</th><th>Share</th><th>ms</th><th>Calls</th><th>Source</th></tr></thead>
                    <tbody>
                      {#each profiled.rows as r (r.line)}
                        <tr>
                          <td><button type="button" class="link" title="Go to line {r.line}" onclick={() => goTo(r.line)}>{r.line}</button></td>
                          <td><span class="bar" style:width={`${Math.max(1, Math.round(r.share * 100))}%`}></span><span class="pct">{Math.round(r.share * 100)}%</span></td>
                          <td>{r.ms.toFixed(2)}</td>
                          <td>{r.calls}</td>
                          <td class="src">{r.text}</td>
                        </tr>
                      {:else}
                        <tr><td colspan="5" class="muted">No timed lines.</td></tr>
                      {/each}
                    </tbody>
                  </table>
                </div>
              {/if}
            {/if}
          </div>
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
    outline: none;
    font-size: 12px;
  }
  header,
  .tools {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  nav .tools {
    gap: 2px;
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
  .tabs {
    display: flex;
    align-items: center;
    gap: 8px;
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
  .panelbody {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .edit {
    position: relative;
    flex: 1;
    min-height: 120px;
    display: flex;
  }
  .edit textarea {
    flex: 1;
    min-width: 0;
  }
  .pop,
  .tip {
    position: absolute;
    z-index: 2;
    box-sizing: border-box;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--bg);
    box-shadow: var(--shadow);
    font: 12px ui-monospace, monospace;
  }
  .pop {
    width: min(320px, 100%);
    margin: 0;
    padding: 2px;
    overflow: auto;
    list-style: none;
  }
  .pop li {
    height: 20px;
    box-sizing: border-box;
    gap: 10px;
    padding: 0 6px;
    border-radius: 4px;
    cursor: pointer;
  }
  .pop li.cur {
    background: color-mix(in srgb, var(--accent) 25%, transparent);
  }
  .lab {
    flex: none;
  }
  .det {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
    color: var(--muted);
  }
  .tip {
    right: 4px;
    height: 22px;
    padding: 0 8px;
    line-height: 20px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: pre;
    pointer-events: none;
  }
  .tip b {
    color: var(--accent);
    text-decoration: underline;
  }
  .history {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 200px 1fr;
    gap: 10px;
  }
  .versions {
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 2px;
  }
  .versions .pick {
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 2px 4px;
  }
  .detail {
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .diff {
    flex: 1;
    min-height: 0;
    margin: 0;
    overflow: auto;
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 4px 0;
    font: 12px ui-monospace, monospace;
    tab-size: 4;
  }
  .diff span {
    display: block;
    padding: 0 7px;
    white-space: pre;
    color: var(--muted);
  }
  .diff .add {
    color: var(--text);
    background: color-mix(in srgb, var(--up) 22%, transparent);
  }
  .diff .del {
    color: var(--text);
    background: color-mix(in srgb, var(--down) 22%, transparent);
  }
  .lvl {
    text-transform: capitalize;
  }
  .lvl.warning {
    color: var(--accent);
  }
  .lvl.error {
    color: var(--down);
  }
  .lvl.off {
    opacity: 0.5;
  }
  .logs {
    flex: 1;
    min-height: 0;
    overflow: auto;
    border: 1px solid var(--faint);
    border-radius: 6px;
    padding: 2px;
    font: 12px ui-monospace, monospace;
  }
  .logs li {
    display: grid;
    grid-template-columns: 56px 130px 1fr;
    gap: 8px;
    align-items: baseline;
  }
  .logs li.muted {
    display: block;
  }
  .logs li.warning {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
  }
  .logs li.error {
    background: color-mix(in srgb, var(--down) 16%, transparent);
  }
  .lv {
    text-transform: uppercase;
    color: var(--muted);
  }
  .msg {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  .prof {
    width: 100%;
    border-collapse: collapse;
  }
  .prof th {
    position: sticky;
    top: 0;
    text-align: left;
    color: var(--muted);
    font-weight: normal;
    background: var(--bg);
  }
  .prof th,
  .prof td {
    padding: 2px 8px 2px 0;
  }
  .prof td:nth-child(2) {
    min-width: 90px;
  }
  .bar {
    display: inline-block;
    max-width: 60px;
    height: 6px;
    margin-right: 6px;
    border-radius: 3px;
    background: var(--accent);
    vertical-align: middle;
  }
  .pct {
    color: var(--muted);
  }
  .src {
    font: 12px ui-monospace, monospace;
    white-space: pre;
  }
  .link {
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    padding: 0;
  }
  @media (max-width: 560px) {
    .body {
      grid-template-columns: 1fr;
      grid-template-rows: 140px 1fr;
    }
    .history {
      grid-template-columns: 1fr;
      grid-template-rows: 100px 1fr;
    }
  }
</style>
