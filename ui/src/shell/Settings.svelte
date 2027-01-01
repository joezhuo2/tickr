<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import { openIndicators } from "../lib/studies/indicatorStore.svelte";
  import { MAIN_PRESETS, SUB_PRESETS, TOKENS } from "../lib/ui/display";
  import type { Category } from "../lib/ui/keybinds";
  import { modal } from "../lib/ui/modal";
  import { backdrop, dialog, expand, fadeOut, paneIn } from "../lib/ui/motion";
  import { CHART_GROUPS, type ChartGroup, matchSettings, type SettingEntry } from "../lib/ui/settingsSearch";
  import ColorPicker from "../ui/ColorPicker.svelte";
  import { KEY_GROUPS } from "./settings/hotkeys.svelte";
  import DisplayTab from "./settings/DisplayTab.svelte";
  import HotkeysTab from "./settings/HotkeysTab.svelte";
  import ChartTab from "./settings/ChartTab.svelte";
  import NotificationsTab from "./settings/NotificationsTab.svelte";
  import DataTab from "./settings/DataTab.svelte";
  import AiTab from "./settings/AiTab.svelte";
  import BackupTab from "./settings/BackupTab.svelte";
  import ConnectionsTab from "./settings/ConnectionsTab.svelte";
  import { createSections } from "./settings/sections";
  import type { Workspace } from "./state/workspace.svelte";

  let { app }: { app: Workspace } = $props();

  const s = untrack(() => createSections(app));

  onMount(() => {
    s.connections.load();
    s.data.load();
    s.ai.load();
  });

  const TABS = [
    { id: "display", label: "Display" },
    { id: "hotkeys", label: "Hotkeys" },
    { id: "chart", label: "Chart" },
    { id: "notifications", label: "Notifications" },
    { id: "data", label: "Market data" },
    { id: "ai", label: "AI" },
    { id: "backup", label: "Backup" },
    { id: "connections", label: "Connections" },
  ] as const;
  let tab = $state<(typeof TABS)[number]["id"]>("display");
  let subOpen = $state(true);
  const SUBNAV = { hotkeys: KEY_GROUPS, chart: CHART_GROUPS } as const;
  const subOf = (id: keyof typeof SUBNAV) => (id === "hotkeys" ? s.hotkeys.group : s.chart.group);
  function pickSub(id: keyof typeof SUBNAV, group: string) {
    if (id === "hotkeys") s.hotkeys.group = group as Category;
    else s.chart.group = group as ChartGroup;
  }

  let find = $state("");
  let findOpen = $state(false);
  let findActive = $state(0);
  let content: HTMLDivElement | undefined = $state();
  const found = $derived(matchSettings(find));

  function openAnalysis(id: string) {
    app.panels.closeSettings();
    openIndicators(id);
  }

  async function goTo(entry: SettingEntry) {
    findOpen = false;
    find = "";
    if (entry.indicator) return openAnalysis(entry.indicator);
    tab = entry.tab;
    if (entry.group) s.hotkeys.group = entry.group;
    if (entry.part) s.chart.group = entry.part;
    if (entry.group || entry.part) subOpen = true;
    await tick();
    const rows = [...(content?.querySelectorAll<HTMLElement>(".row, button.link") ?? [])];
    const text = (el: Element | null | undefined) => el?.textContent?.trim() ?? "";
    const row = rows.find((r) => text(r.firstElementChild ?? r) === entry.label) ?? rows.find((r) => text(r).includes(entry.label));
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    row.classList.remove("flash-setting");
    void row.offsetWidth;
    row.classList.add("flash-setting");
    setTimeout(() => row.classList.remove("flash-setting"), 1600);
  }

  onMount(() => {
    if (app.panels.settingsJump) void goTo(app.panels.settingsJump);
  });

  function findKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      if (!findOpen && !find) return;
      findOpen = false;
      find = "";
    } else if (e.key === "ArrowDown") findActive = Math.min(found.length - 1, findActive + 1);
    else if (e.key === "ArrowUp") findActive = Math.max(0, findActive - 1);
    else if (e.key === "Enter" && found[findActive]) void goTo(found[findActive]);
    else return;
    e.preventDefault();
  }

  function openSub(id: keyof typeof SUBNAV) {
    subOpen = tab === id ? !subOpen : true;
    tab = id;
  }
</script>

<svelte:window onkeydown={s.hotkeys.onKey} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={app.panels.closeSettings} transition:backdrop>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="panel" role="dialog" tabindex="-1" aria-modal="true" use:modal aria-label="Settings" onclick={(e) => e.stopPropagation()} in:dialog out:fadeOut>
    <header>
      <h2>Settings</h2>
      <div class="find" onfocusout={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) findOpen = false; }}>
        <input
          type="search"
          placeholder="Search settings…"
          aria-label="Search settings"
          role="combobox"
          aria-expanded={findOpen && found.length > 0}
          aria-controls="settings-found"
          spellcheck="false"
          autocomplete="off"
          bind:value={find}
          oninput={() => { findOpen = true; findActive = 0; }}
          onfocus={() => { findOpen = true; findActive = 0; }}
          onkeydown={findKey}
        />
        {#if findOpen && found.length}
          <ul id="settings-found" class="found" role="listbox" aria-label="Matching settings" transition:expand>
            {#each found as entry, i (`${entry.tab} ${entry.group ?? ""} ${entry.label}`)}
              <li role="option" aria-selected={i === findActive}>
                <button tabindex="-1" onmouseenter={() => (findActive = i)} onclick={() => goTo(entry)}>
                  <span>{entry.label}</span>
                  <span class="where">{entry.section}</span>
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
      <button class="close" aria-label="Close" title="Close (Esc)" onclick={app.panels.closeSettings}>×</button>
    </header>

    {#if s.display.picking && s.display.picking !== "main" && s.display.picking !== "sub"}
      {@const name = s.display.picking}
      <ColorPicker
        label={TOKENS.find((t) => t.name === name)?.label ?? name}
        value={s.display.tokenColor(name)}
        presets={MAIN_PRESETS}
        onchange={(hex) => s.display.setToken(name, hex)}
        onreset={() => { s.display.setToken(name, ""); s.display.picking = null; }}
        onclose={() => (s.display.picking = null)}
      />
    {:else if s.display.picking}
      {@const kind = s.display.picking as "main" | "sub"}
      <ColorPicker
        label={kind === "main" ? "Main color" : "Sub color"}
        value={s.display.shown(kind)}
        presets={kind === "main" ? MAIN_PRESETS : SUB_PRESETS}
        onchange={(hex) => s.display.setCustom({ [kind]: hex })}
        onreset={() => { s.display.setCustom({ [kind]: "" }); s.display.picking = null; }}
        onclose={() => (s.display.picking = null)}
      />
    {/if}
    <div class="body">
      <div class="nav" role="tablist" aria-label="Settings sections" aria-orientation="vertical">
        {#each TABS as t (t.id)}
          {#if t.id === "hotkeys" || t.id === "chart"}
            {@const id = t.id}
            <button aria-expanded={tab === id && subOpen} class:open={tab === id} onclick={() => openSub(id)}>{t.label}<span class="caret" class:turned={tab === id && subOpen} aria-hidden="true">▸</span></button>
            {#if tab === id && subOpen}
              <div class="subnav" transition:expand>
                {#each SUBNAV[id] as g (g.id)}
                  <button role="tab" class="sub" aria-selected={subOf(id) === g.id} class:on={subOf(id) === g.id} onclick={() => pickSub(id, g.id)}>{g.label}</button>
                {/each}
              </div>
            {/if}
          {:else}
            <button role="tab" aria-selected={tab === t.id} class:on={tab === t.id} onclick={() => (tab = t.id)}>{t.label}</button>
          {/if}
        {/each}
      </div>
      <div class="content" role="tabpanel" bind:this={content}>
      {#key `${tab} ${tab === "hotkeys" ? s.hotkeys.group : tab === "chart" ? s.chart.group : ""}`}
      <div class="section settings-tab" in:paneIn={{ y: 8 }}>
    {#if tab === "display"}
    <DisplayTab {app} {s} />

    {/if}
    {#if tab === "hotkeys"}
    <HotkeysTab {app} {s} />

    {/if}
    {#if tab === "chart"}
    <ChartTab {app} {s} />

    {/if}
    {#if tab === "notifications"}
    <NotificationsTab {s} />
    {/if}
    {#if tab === "data"}
    <DataTab {s} />

    {/if}
    {#if tab === "ai"}
    <AiTab {s} />
    {/if}
    {#if tab === "backup"}
    <BackupTab {s} />
    {/if}
    {#if tab === "connections"}
    <ConnectionsTab {s} />
    {/if}
      </div>
      {/key}
      </div>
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
    position: relative;
    width: min(600px, calc(100% - 32px));
    height: min(480px, calc(100% - 32px));
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 14px 16px 16px;
    border-radius: 10px;
    background: var(--bg);
    box-shadow: var(--shadow);
    outline: none;
  }
  .body {
    flex: 1;
    display: flex;
    gap: 14px;
    min-height: 0;
    margin-top: 8px;
  }
  .subnav {
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow: hidden;
    flex-shrink: 0;
  }
  .caret.turned {
    transform: rotate(90deg);
  }
  .nav {
    flex: 0 0 112px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-right: 10px;
    border-right: 1px solid var(--faint);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .nav button {
    border: 0;
    border-radius: 6px;
    padding: 5px 8px;
    background: none;
    color: var(--muted);
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }
  .nav button:hover {
    color: var(--text);
  }
  .nav button.on {
    background: var(--surface);
    color: var(--text);
    font-weight: 600;
  }
  .nav button.open {
    color: var(--text);
    font-weight: 600;
  }
  .nav button.sub {
    margin-left: 10px;
    font-size: 11px;
  }
  .caret {
    float: right;
    font-size: 11px;
    line-height: 16px;
    transition: transform var(--motion-base) var(--ease-out);
  }
  .nav button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .content {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-right: 6px;
  }
  .section > :global(h3:first-child) {
    margin-top: 2px;
  }
  @media (max-width: 520px) {
    .body {
      flex-direction: column;
    }
    .nav {
      flex: none;
      flex-direction: row;
      flex-wrap: wrap;
      padding: 0 0 8px;
      border-right: 0;
      border-bottom: 1px solid var(--faint);
      overflow: visible;
    }
    .subnav {
      flex-direction: row;
      flex-wrap: wrap;
    }
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .find {
    position: relative;
    flex: 1;
    max-width: 260px;
    margin-right: auto;
  }
  .find input {
    width: 100%;
    font: inherit;
    font-size: 12px;
    padding: 5px 10px;
    border-radius: 7px;
    border: 1px solid var(--faint);
    background: var(--surface);
    color: var(--text);
    outline: none;
  }
  .find input:focus {
    border-color: var(--accent);
  }
  .found {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    width: 320px;
    max-width: calc(100vw - 64px);
    margin: 0;
    padding: 4px;
    list-style: none;
    background: var(--tooltip-bg);
    border: 1px solid var(--faint);
    border-radius: 8px;
    box-shadow: var(--shadow);
    z-index: 3;
  }
  .found button {
    width: 100%;
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 5px 8px;
    border: 0;
    border-radius: 5px;
    background: none;
    color: var(--text);
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }
  .found li[aria-selected="true"] button {
    background: var(--surface);
  }
  .where {
    color: var(--muted);
    font-size: 11px;
    white-space: nowrap;
  }
  .content :global(.flash-setting) {
    border-radius: 6px;
    animation: flash-setting 1.5s var(--ease-out);
  }
  @keyframes flash-setting {
    0%, 45% {
      background: color-mix(in srgb, var(--accent) 30%, transparent);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 30%, transparent);
    }
    100% {
      background: transparent;
      box-shadow: 0 0 0 4px transparent;
    }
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
    color: var(--muted);
    cursor: pointer;
  }
  .close:hover {
    color: var(--text);
  }
  :global(.settings-tab h3) {
    margin: 14px 0 6px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  :global(.settings-tab .row) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 0;
  }
  :global(.settings-tab .keys) {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  :global(.settings-tab .key) {
    font-family: var(--font-mono);
    font-size: 11px;
    padding: 2px 8px;
    border-radius: 5px;
    border: 1px solid var(--faint);
    background: var(--surface);
    cursor: pointer;
    min-width: 90px;
  }
  :global(.settings-tab .color) {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 220px;
    padding: 3px 8px;
    border-radius: 5px;
    border: 1px solid var(--faint);
    background: var(--surface);
    color: var(--text);
    font-family: var(--font-mono);
    font-size: 11px;
    cursor: pointer;
  }
  :global(.settings-tab .color span) {
    width: 26px;
    height: 14px;
    border-radius: 4px;
    border: 1px solid var(--faint);
  }
  :global(.settings-tab .key.recording) {
    border-color: var(--accent);
    color: var(--accent);
  }
  :global(.settings-tab .link) {
    background: none;
    border: 0;
    color: var(--accent);
    cursor: pointer;
    padding: 0;
  }
  :global(.settings-tab .link:disabled) {
    opacity: 0.5;
    cursor: default;
  }
  :global(.settings-tab .link:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  :global(.settings-tab .field) {
    width: 220px;
    font-size: 12px;
    padding: 2px 6px;
    border-radius: 5px;
    border: 1px solid var(--faint);
    background: var(--surface);
    color: var(--text);
  }
  :global(.settings-tab .hint) {
    margin: 4px 0 0;
    font-size: 11px;
    color: var(--muted);
  }
  :global(.settings-tab .connection-state) {
    margin-left: auto;
    color: var(--muted);
  }
  :global(.settings-tab .connection-state.ok) {
    color: var(--up);
  }
  :global(.settings-tab .connection-state.error) {
    color: var(--down);
  }
  :global(.settings-tab .connection-error) {
    overflow-wrap: anywhere;
  }
  :global(.settings-tab .hint.error) {
    color: var(--down);
  }
  :global(.settings-tab .error) {
    margin: 4px 0 0;
    color: var(--down);
  }
</style>
