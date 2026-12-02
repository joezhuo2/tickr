<script lang="ts">
  import ColorPicker from "./ColorPicker.svelte";
  import { FONTS, MAIN_PRESETS, MONO_FONTS, NO_CUSTOM, SUB_PRESETS, TOKENS, saveCustom, type Custom } from "./lib/display";
  import { cssToHex } from "./lib/color";
  import { applyLocal, collectLocal, parseLocal, withLocal } from "./lib/backupLocal";
  import type { BackupSchedule, BackupScheduleStatus, TrayMode, TrayOptions } from "./lib/types";
  import { invoke } from "@tauri-apps/api/core";
  import { saveBlob } from "./lib/download";
  import { ago, isoDay } from "./lib/format";
  import { importText } from "./lib/tickImport";
  import { accelerator, display } from "./lib/hotkey";
  import { DEFAULT_KEYBINDS, actionFor, bindKey, groupActions, keybindsCustomized, keyLabel, rebind, type Action, type Category } from "./lib/keybinds";
  import { backdrop, dialog, expand, paneIn } from "./lib/motion";
  import { onMount, tick } from "svelte";
  import { ANALYSIS_HOME, CHART_GROUPS, matchSettings, type ChartGroup, type SettingEntry } from "./lib/settingsSearch";
  import { HOME_CURRENCIES, PREF_OPTIONS, STREAM_MS_OPTIONS } from "./lib/prefs";
  import { prefs, setPref, stream } from "./lib/prefsStore.svelte";
  import { loadQuoteHotkey, quoteKey, recordQuoteKey, saveQuoteHotkey } from "./lib/quoteHotkey.svelte";
  import { isZone } from "./lib/session";
  import { chartAlerts } from "./lib/chartAlertStore.svelte";
  import { toHhmm, toMinutes } from "./lib/quiet";
  import { rr, setReward } from "./lib/rrStore.svelte";
  import { toggleChartPattern } from "./lib/indicators";
  import { openIndicators } from "./lib/indicatorStore.svelte";
  import { CHART_PATTERN_INFO, CHART_PATTERN_KINDS } from "./lib/patternInfo";
  import type { IndicatorConfig, Quiet } from "./lib/types";
  import type { ChartTimeZone, ConnectionsReport, ServiceStatus, AiConfig, AiTestResult, DataProvider, Dots, Keybinds, RefreshMode, Theme, TextSize, Palette } from "./lib/types";

  let {
    custom = $bindable(),
    theme = $bindable(),
    textSize = $bindable(),
    palette = $bindable(),
    hotkey = $bindable(),
    error = $bindable(null),
    defaultHotkey,
    keybinds = $bindable(),
    dots = $bindable(),
    refreshMode = $bindable(),
    extended,
    shade,
    timeZone,
    onextended,
    onshade,
    ontimezone,
    indicators,
    onindicators,
    onclose,
    ontour,
    jump = null,
  }: {
    indicators?: IndicatorConfig;
    onindicators: (config: IndicatorConfig) => Promise<void>;
    custom: Custom;
    theme: Theme;
    textSize: TextSize;
    palette: Palette;
    hotkey: string;
    /** Set by the backend when the saved hotkey could not be registered. */
    error?: string | null;
    defaultHotkey: string;
    keybinds: Keybinds;
    dots: Dots;
    refreshMode: RefreshMode;
    extended: boolean;
    shade: boolean;
    timeZone: ChartTimeZone;
    onextended: (enabled: boolean) => void;
    onshade: (enabled: boolean) => void;
    ontimezone: (zone: ChartTimeZone) => void;
    onclose: () => void;
    ontour: () => void;
    jump?: SettingEntry | null;
  } = $props();

  let picking = $state<string | null>(null);
  const TOKEN_GROUPS = [...new Set(TOKENS.map((t) => t.group))].map((g) => ({ name: g, tokens: TOKENS.filter((t) => t.group === g) }));

  function tokenColor(name: string): string {
    void custom;
    return custom.colors[name] || cssToHex(getComputedStyle(document.documentElement).getPropertyValue(`--${name}`));
  }

  function setToken(name: string, hex: string) {
    const colors = { ...custom.colors };
    if (hex) colors[name] = hex;
    else delete colors[name];
    setCustom({ colors });
  }

  function setCustom(change: Partial<Custom>) {
    custom = { ...custom, ...change };
    saveCustom(custom);
  }

  function shown(kind: "main" | "sub") {
    void custom;
    return custom[kind] || getComputedStyle(document.documentElement).getPropertyValue(kind === "main" ? "--accent" : "--bg").trim();
  }

  let displayError = $state<string | null>(null);
  let displayBusy = $state(false);
  async function saveDisplay(command: string, args: Record<string, string | number>, apply: () => void) {
    displayBusy = true;
    displayError = null;
    try {
      await invoke(command, args);
      apply();
    } catch (e) {
      displayError = String(e);
    } finally {
      displayBusy = false;
    }
  }

  const DOTS: { id: keyof Dots; label: string }[] = [
    { id: "earnings", label: "Earnings" },
    { id: "news", label: "News" },
    { id: "analysts", label: "Analyst ratings" },
  ];

  function toggleDot(id: keyof Dots) {
    dots = { ...dots, [id]: !dots[id] };
    invoke("set_dots", { dots }).catch(console.warn);
  }

  let analysisBusy = $state(false);
  let analysisError = $state<string | null>(null);
  async function saveAnalysis(next: IndicatorConfig) {
    analysisBusy = true;
    analysisError = null;
    try {
      await onindicators(next);
    } catch (e) {
      analysisError = String(e);
    } finally {
      analysisBusy = false;
    }
  }

  let ai = $state<AiConfig>({ enabled: true, base_url: "", model: "", news_model: "", events_model: "", api_key: "", has_key: false });
  let aiStatus = $state<{ text: string; ok: boolean } | null>(null);
  let aiTesting = $state(false);
  let aiResults = $state<AiTestResult[]>([]);
  let market = $state<DataProvider>({ provider: "yahoo", feed: "iex", has_keys: false, stream: { kind: "off" } });
  let keyId = $state("");
  let secret = $state("");
  let marketBusy = $state(false);
  let marketStatus = $state<{ text: string; ok: boolean } | null>(null);

  async function marketAction(action: "save" | "test" | "clear") {
    marketBusy = true;
    marketStatus = null;
    try {
      if (action === "test") {
        await invoke("test_alpaca");
        marketStatus = { text: "Connection successful.", ok: true };
      } else {
        market = action === "clear"
          ? await invoke<DataProvider>("clear_alpaca_keys")
          : await invoke<DataProvider>("set_data_provider", { provider: market.provider, feed: market.feed, keyId, secret });
        keyId = "";
        secret = "";
        marketStatus = { text: "Saved.", ok: true };
      }
    } catch (e) {
      marketStatus = { text: String(e), ok: false };
    } finally {
      marketBusy = false;
    }
  }


  let connections = $state<ConnectionsReport | null>(null);
  let connectionError = $state("");
  let connectionNow = $state(Math.floor(Date.now() / 1000));
  let retrying = $state<Record<string, boolean>>({});
  let copyStatus = $state("");
  let copyError = $state(false);
  const connectionStates = { ok: "OK", error: "Error", unknown: "Not checked", off: "Off" };

  async function loadConnections() {
    try {
      connections = await invoke<ConnectionsReport>("get_connections");
      connectionNow = Math.floor(Date.now() / 1000);
      connectionError = "";
    } catch (e) {
      connectionError = String(e);
    }
  }

  async function retryConnection(service: ServiceStatus["id"]) {
    retrying[service] = true;
    connectionError = "";
    try {
      connections = await invoke<ConnectionsReport>("retry_connection", { service });
      connectionNow = Math.floor(Date.now() / 1000);
    } catch (e) {
      connectionError = String(e);
    } finally {
      retrying[service] = false;
    }
  }

  async function copyDiagnostics() {
    copyStatus = "";
    copyError = false;
    try {
      await navigator.clipboard.writeText(await invoke<string>("get_diagnostics"));
      copyStatus = "Copied";
    } catch (e) {
      copyStatus = String(e);
      copyError = true;
    }
  }

  let crashStatus = $state("");

  async function clearCrashes() {
    try {
      await invoke("clear_crash_reports");
      crashStatus = "Cleared";
    } catch (e) {
      crashStatus = String(e);
    }
  }

  type BarImport = { symbol: string; interval: string; bars?: number | null; first?: number | null; last?: number | null };
  let barImports = $state<BarImport[]>([]);
  let importStatus = $state("");
  let importError = $state(false);
  let importBusy = $state(false);
  let csvInput = $state<HTMLInputElement>();
  const day = (t: number) => isoDay(t);

  async function loadBarImports() {
    try {
      barImports = (await invoke<BarImport[]>("list_bar_imports")) ?? [];
    } catch (e) {
      console.warn("list imports", e);
    }
  }
  void loadBarImports();

  async function importBars(files: File[]) {
    if (importBusy || !files.length) return;
    importBusy = true;
    importError = false;
    const done: string[] = [];
    const failed: string[] = [];
    for (const file of files) {
      importStatus = `Importing ${file.name}…`;
      try {
        const r = await invoke<{ symbol: string; interval: string; bars: number }>("import_bars", { name: file.name, text: await importText(file) });
        done.push(`${r.symbol} ${r.interval} (${r.bars.toLocaleString()} candles)`);
      } catch (e) {
        failed.push(`${file.name}: ${e}`);
      }
    }
    await loadBarImports();
    importError = failed.length > 0;
    importStatus = [done.length ? `Imported ${done.join(", ")}.` : "", ...failed].filter(Boolean).join(" ");
    importBusy = false;
  }

  async function removeBarImport(item: BarImport) {
    try {
      await invoke("delete_bar_import", { symbol: item.symbol, interval: item.interval });
      importStatus = `Removed ${item.symbol} ${item.interval}`;
      importError = false;
    } catch (e) {
      importStatus = String(e);
      importError = true;
    }
    await loadBarImports();
  }

  let historyStatus = $state("");
  let historyError = $state(false);

  async function clearHistory() {
    try {
      await invoke("clear_bar_cache");
      historyStatus = "Cleared";
      historyError = false;
    } catch (e) {
      historyStatus = String(e);
      historyError = true;
    }
  }

  let backupStatus = $state("");
  let backupError = $state(false);
  let pendingImport = $state<string | null>(null);

  async function exportBackup() {
    backupStatus = "";
    backupError = false;
    try {
      const text = withLocal(await invoke<string>("export_settings"), localStorage);
      saveBlob(new Blob([text], { type: "application/json" }), `tickr-backup-${new Date().toISOString().slice(0, 10)}.json`);
      backupStatus = "Exported";
    } catch (e) {
      backupStatus = String(e);
      backupError = true;
    }
  }

  async function chooseBackup(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    backupStatus = "";
    backupError = false;
    if (!file) return;
    try {
      pendingImport = await file.text();
    } catch (err) {
      backupStatus = String(err);
      backupError = true;
    }
  }

  async function importBackup() {
    const text = pendingImport;
    pendingImport = null;
    try {
      const local = parseLocal(text ?? "");
      await invoke("import_settings", { text });
      applyLocal(localStorage, local);
      sessionStorage.setItem("tickr-reload-state", "1");
      location.reload();
    } catch (e) {
      backupStatus = String(e);
      backupError = true;
    }
  }

  let trayOptions = $state<TrayOptions | null>(null);
  invoke<TrayOptions>("get_tray_options").then((t) => (trayOptions = t)).catch(console.warn);

  function saveTray(change: Partial<TrayOptions>) {
    if (!trayOptions) return;
    trayOptions = { ...trayOptions, ...change };
    invoke("set_tray_mode", { mode: trayOptions.tray_mode, rotateSecs: trayOptions.tray_rotate_secs }).catch(console.warn);
  }

  let schedule = $state<BackupScheduleStatus | null>(null);
  let scheduleError = $state("");
  invoke<BackupScheduleStatus>("get_backup_schedule").then((s) => (schedule = s)).catch(console.warn);

  async function saveSchedule(change: Partial<BackupSchedule>) {
    if (!schedule) return;
    const next = { ...schedule.schedule, ...change };
    schedule = { ...schedule, schedule: next };
    try {
      schedule = await invoke<BackupScheduleStatus>("set_backup_schedule", { schedule: next });
      scheduleError = "";
    } catch (e) {
      scheduleError = String(e);
    }
  }

  async function backupNow() {
    try {
      await invoke("set_backup_local", { local: collectLocal(localStorage) }).catch(console.warn);
      schedule = await invoke<BackupScheduleStatus>("run_backup_now");
      scheduleError = "";
    } catch (e) {
      scheduleError = String(e);
    }
  }

  let secEmail = $state("");
  let secStatus = $state<{ text: string; ok: boolean } | null>(null);

  async function saveSecEmail() {
    try {
      secEmail = await invoke<string>("set_sec_email", { email: secEmail });
      secStatus = { text: secEmail ? "Saved" : "SEC filings are off", ok: true };
    } catch (e) {
      secStatus = { text: String(e), ok: false };
    }
  }

  onMount(() => {
    loadConnections();
    invoke<string>("get_sec_email").then((e) => (secEmail = e)).catch(console.warn);
    invoke<DataProvider>("get_data_provider").then((c) => (market = c)).catch((e) => (marketStatus = { text: String(e), ok: false }));
    invoke<AiConfig>("get_ai_config").then((c) => (ai = c)).catch(console.warn);
  });

  async function clearAiKey() {
    try {
      await invoke("clear_ai_key");
      ai.api_key = "";
      ai.has_key = false;
      aiStatus = { ok: true, text: "API key cleared." };
    } catch (e) {
      aiStatus = { ok: false, text: String(e) };
    }
  }

  async function saveAi() {
    try {
      await invoke("set_ai_config", { prefs: ai });
      if (ai.api_key.trim()) ai.has_key = true;
      ai.api_key = "";
      const ready = (own: string) => !!ai.base_url.trim() && !!(own.trim() || ai.model.trim());
      aiStatus = {
        ok: true,
        text:
          !ready(ai.events_model) || (ai.enabled && !ready(ai.news_model))
            ? "Saved. Base URL and a model are needed to use AI."
            : ai.enabled
              ? "Saved."
              : "Saved. News uses keyword tone.",
      };
      await loadConnections();
      return true;
    } catch (e) {
      aiStatus = { ok: false, text: String(e) };
      return false;
    }
  }

  async function testAi() {
    aiTesting = true;
    aiResults = [];
    try {
      if (!await saveAi()) return;
      aiResults = await invoke<AiTestResult[]>("test_ai");
    } catch (e) {
      aiStatus = { ok: false, text: String(e) };
    } finally {
      aiTesting = false;
      await loadConnections();
    }
  }

  let recording = $state<"hotkey" | Action | null>(null);
  loadQuoteHotkey();

  function saveKeybinds(next: Keybinds) {
    recording = null;
    keybinds = next;
    invoke("set_keybinds", { keybinds: next }).catch(console.warn);
  }

  function resetKeybinds() {
    saveKeybinds({ ...DEFAULT_KEYBINDS });
    if (hotkey !== defaultHotkey) saveHotkey(defaultHotkey);
  }

  async function saveHotkey(next: string) {
    recording = null;
    try {
      hotkey = await invoke<string>("set_hotkey", { hotkey: next });
      error = null;
    } catch (e) {
      error = String(e);
    }
  }

  function onKey(e: KeyboardEvent) {
    if (recordQuoteKey(e)) return;
    if (!recording) {
      if (e.defaultPrevented || e.repeat) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onclose();
        return;
      }
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
      const key = bindKey(e);
      if (key && actionFor(keybinds, key) === "settings") {
        e.preventDefault();
        onclose();
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") {
      recording = null;
      return;
    }
    if (recording === "hotkey") {
      const accel = accelerator(e);
      if (accel) saveHotkey(accel);
      return;
    }
    if (e.key === "Backspace" || e.key === "Delete") {
      saveKeybinds({ ...keybinds, [recording]: "" });
      return;
    }
    const key = bindKey(e);
    if (key) saveKeybinds(rebind(keybinds, recording, key));
  }
  let quiet = $state<Quiet | null>(null);
  invoke<Quiet>("get_quiet").then((q) => (quiet = q)).catch(console.warn);

  function saveQuiet(change: Partial<Quiet>) {
    if (!quiet) return;
    quiet = { ...quiet, ...change };
    invoke("set_quiet", { quiet }).catch(console.warn);
  }

  function saveTime(key: "dnd_start" | "dnd_end" | "digest_time", value: string) {
    const minutes = toMinutes(value);
    if (minutes != null) saveQuiet({ [key]: minutes });
  }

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
  const KEY_GROUPS = groupActions();
  let keyGroup = $state<Category>(KEY_GROUPS[0].id);
  let chartGroup = $state<ChartGroup>(CHART_GROUPS[0].id);
  let zoneOther = $state(false);
  let zoneError = $state(false);
  const ZONE_NAMES = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  function pickZone(value: string) {
    zoneOther = value === "other";
    zoneError = false;
    if (value === "exchange" || value === "local") {
      setPref("axis_zone", "");
      ontimezone(value);
    } else if (value === "UTC") setPref("axis_zone", "UTC");
  }
  function typeZone(value: string) {
    const z = value.trim();
    zoneError = !!z && !isZone(z);
    if (z && !zoneError) setPref("axis_zone", z);
  }
  let subOpen = $state(true);
  const SUBNAV = { hotkeys: KEY_GROUPS, chart: CHART_GROUPS } as const;
  const subOf = (id: keyof typeof SUBNAV) => (id === "hotkeys" ? keyGroup : chartGroup);
  function pickSub(id: keyof typeof SUBNAV, group: string) {
    if (id === "hotkeys") keyGroup = group as Category;
    else chartGroup = group as ChartGroup;
  }

  let find = $state("");
  let findOpen = $state(false);
  let findActive = $state(0);
  let content: HTMLDivElement | undefined = $state();
  const found = $derived(matchSettings(find));

  function openAnalysis(id: string) {
    onclose();
    openIndicators(id);
  }

  async function goTo(entry: SettingEntry) {
    findOpen = false;
    find = "";
    if (entry.indicator) return openAnalysis(entry.indicator);
    tab = entry.tab;
    if (entry.group) keyGroup = entry.group;
    if (entry.part) chartGroup = entry.part;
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
    if (jump) void goTo(jump);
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
  const keys = $derived(KEY_GROUPS.find((g) => g.id === keyGroup) ?? KEY_GROUPS[0]);
</script>

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={onclose} transition:backdrop>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="panel" role="dialog" tabindex="-1" aria-modal="true" aria-label="Settings" onclick={(e) => e.stopPropagation()} transition:dialog>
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
      <button class="close" aria-label="Close" onclick={onclose}>×</button>
    </header>

    {#if picking && picking !== "main" && picking !== "sub"}
      {@const name = picking}
      <ColorPicker
        label={TOKENS.find((t) => t.name === name)?.label ?? name}
        value={tokenColor(name)}
        presets={MAIN_PRESETS}
        onchange={(hex) => setToken(name, hex)}
        onreset={() => { setToken(name, ""); picking = null; }}
        onclose={() => (picking = null)}
      />
    {:else if picking}
      {@const kind = picking as "main" | "sub"}
      <ColorPicker
        label={kind === "main" ? "Main color" : "Sub color"}
        value={shown(kind)}
        presets={kind === "main" ? MAIN_PRESETS : SUB_PRESETS}
        onchange={(hex) => setCustom({ [kind]: hex })}
        onreset={() => { setCustom({ [kind]: "" }); picking = null; }}
        onclose={() => (picking = null)}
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
      {#key `${tab} ${tab === "hotkeys" ? keyGroup : tab === "chart" ? chartGroup : ""}`}
      <div class="section" in:paneIn={{ y: 8 }}>
    {#if tab === "display"}
    <h3>Display</h3>
    <div class="row">
      <span>Reset all colors</span>
      <button class="link" disabled={!custom.main && !custom.sub && !Object.keys(custom.colors).length} onclick={() => setCustom({ main: "", sub: "", colors: {} })}>Reset to defaults</button>
    </div>
    <label class="row">
      <span>Theme</span>
      <select class="field" value={theme} disabled={displayBusy} onchange={(e) => { const next = e.currentTarget.value as Theme; saveDisplay("set_theme", { theme: next }, () => theme = next); }}>
        <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
      </select>
    </label>
    <div class="row">
      <span>Main color</span>
      <span class="keys">
        {#if custom.main}<button class="link" onclick={() => setCustom({ main: "" })}>Reset</button>{/if}
        <button class="color color-box" aria-label="Choose the main color" onclick={() => (picking = "main")}><span style:background={shown("main")}></span>{custom.main || "Theme default"}</button>
      </span>
    </div>
    <div class="row">
      <span>Sub color</span>
      <span class="keys">
        {#if custom.sub}<button class="link" onclick={() => setCustom({ sub: "" })}>Reset</button>{/if}
        <button class="color color-box" aria-label="Choose the sub color" onclick={() => (picking = "sub")}><span style:background={shown("sub")}></span>{custom.sub || "Theme default"}</button>
      </span>
    </div>
    <p class="hint">Main is the accent on buttons, links and highlights. Sub is the background; text, panels and borders are derived from it, and a sub color decides light or dark on its own, overriding Theme.</p>
    <label class="row">
      <span>Font</span>
      <select class="field" value={custom.font} onchange={(e) => setCustom({ font: e.currentTarget.value })}>
        <option value="">System default</option>
        {#each FONTS as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
      </select>
    </label>
    <label class="row">
      <span>Number font</span>
      <select class="field" value={custom.mono} onchange={(e) => setCustom({ mono: e.currentTarget.value })}>
        <option value="">System monospace</option>
        {#each MONO_FONTS as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
      </select>
    </label>
    {#if custom.main || custom.sub || custom.font || custom.mono || Object.keys(custom.colors).length}
      <div class="row"><span></span><button class="link" onclick={() => setCustom(NO_CUSTOM)}>Reset colors and fonts</button></div>
    {/if}
    <h3>Colors</h3>
    <p class="hint">Every color tickr draws with. A color set here wins over Main, Sub and the gain/loss palette.</p>
    {#each TOKEN_GROUPS as g (g.name)}
      <h3>{g.name}</h3>
      {#each g.tokens as t (t.name)}
        <div class="row">
          <span>{t.label}</span>
          <span class="keys">
            {#if custom.colors[t.name]}<button class="link" onclick={() => setToken(t.name, "")}>Reset</button>{/if}
            <button class="color color-box" aria-label="Choose the {t.label.toLowerCase()} color" onclick={() => (picking = t.name)}><span style:background={custom.colors[t.name] || `var(--${t.name})`}></span>{custom.colors[t.name] || "Theme default"}</button>
          </span>
        </div>
      {/each}
    {/each}
    <label class="row">
      <span>Text size</span>
      <select class="field" value={textSize} disabled={displayBusy} onchange={(e) => { const next = Number(e.currentTarget.value) as TextSize; saveDisplay("set_text_size", { percent: next }, () => textSize = next); }}>
        <option value={100}>100%</option><option value={110}>110%</option><option value={125}>125%</option><option value={150}>150%</option>
      </select>
    </label>
    <label class="row">
      <span>Gain/loss colors</span>
      <select class="field" value={palette} disabled={displayBusy} onchange={(e) => { const next = e.currentTarget.value as Palette; saveDisplay("set_palette", { palette: next }, () => palette = next); }}>
        <option value="standard">Standard</option><option value="accessible">Accessible blue and orange</option>
      </select>
    </label>
    {#if displayError}<p class="error">{displayError}</p>{/if}
    <label class="row">
      <span>Clock</span>
      <select class="field" value={prefs.clock} onchange={(e) => setPref("clock", e.currentTarget.value as typeof prefs.clock)}>
        <option value="system">System</option><option value="12">12-hour</option><option value="24">24-hour</option>
      </select>
    </label>
    <label class="row">
      <span>Date order</span>
      <select class="field" value={prefs.date_order} onchange={(e) => setPref("date_order", e.currentTarget.value as typeof prefs.date_order)}>
        <option value="system">System</option><option value="mdy">Month day year</option><option value="dmy">Day month year</option><option value="ymd">Year month day</option>
      </select>
    </label>
    <p class="hint">Applies to chart axes, tooltips, news, alerts, events and trade tables. CSV and calendar exports keep standard formats.</p>
    <label class="row">
      <span>Home currency</span>
      <select class="field" value={prefs.home_currency} onchange={(e) => setPref("home_currency", e.currentTarget.value)}>
        <option value="">Off</option>
        {#each HOME_CURRENCIES as c (c)}<option value={c}>{c}</option>{/each}
      </select>
    </label>
    <p class="hint">Shows foreign prices converted beside the native price in the overview and watchlist, at Yahoo exchange rates. Charts, paper trading and backtests stay in the symbol's own currency.</p>

    <div class="row">
      <label for="refresh-mode">Background refresh</label>
      <select id="refresh-mode" class="field" bind:value={refreshMode} onchange={() => invoke("set_refresh_mode", { mode: refreshMode }).catch(console.warn)}>
        <option value="balanced">Balanced</option>
        <option value="low_power">Low-power</option>
      </select>
    </div>
    <p class="hint">Low-power slows updates while the window is hidden, and alerts keep their usual cadence.</p>
    <label class="row">
      <span>Hover peek</span>
      <input type="checkbox" checked={prefs.hover_peek} onchange={(e) => setPref("hover_peek", e.currentTarget.checked)} />
    </label>
    <p class="hint">Hovering or focusing a ticker in News, the screener or the watchlist shows its price and a one-month sparkline.</p>
    {#if trayOptions}
      {@const t = trayOptions}
      <h3>Tray</h3>
      <label class="row">
        <span>Tray icon shows</span>
        <select class="field" value={t.tray_mode} onchange={(e) => saveTray({ tray_mode: e.currentTarget.value as TrayMode })}>
          <option value="selected">Selected symbol</option><option value="rotate">Each watchlist symbol in turn</option><option value="top_mover">Watchlist top mover</option>
        </select>
      </label>
      {#if t.tray_mode === "rotate"}
        <label class="row">
          <span>Rotate every</span>
          <select class="field" value={t.tray_rotate_secs} onchange={(e) => saveTray({ tray_rotate_secs: Number(e.currentTarget.value) })}>
            {#each [5, 10, 30, 60] as s (s)}<option value={s}>{s} seconds</option>{/each}
          </select>
        </label>
      {/if}
      <p class="hint">The tooltip and the macOS menu bar price follow the same symbol. Watchlist prices refresh about every 20 seconds while a market is open.</p>
      <label class="row">
        <span>Floating ticker</span>
        <input type="checkbox" checked={t.mini_ticker} onchange={(e) => { const enabled = e.currentTarget.checked; trayOptions = { ...t, mini_ticker: enabled }; invoke("set_mini_ticker", { enabled }).catch(console.warn); }} />
      </label>
      <p class="hint">A small always-on-top strip with your watchlist prices. Drag it anywhere; it remembers where you left it.</p>
    {/if}
    <button class="link" onclick={ontour}>Show tour</button>

    {/if}
    {#if tab === "hotkeys"}
    <h3>{keys.label} hotkeys</h3>
    {#if keys.id === "general"}
    <div class="row">
      <span>Show or hide tickr</span>
      <span class="keys">
        {#if hotkey !== defaultHotkey}
          <button class="link" onclick={() => saveHotkey(defaultHotkey)}>Reset</button>
        {/if}
        <button
          class="key"
          class:recording={recording === "hotkey"}
          onclick={() => (recording = recording === "hotkey" ? null : "hotkey")}
          onblur={() => (recording = null)}
        >
          {recording === "hotkey" ? "Press keys…" : display(hotkey)}
        </button>
      </span>
    </div>
    {#if error}<p class="error">{error}</p>{/if}
    <div class="row">
      <span>Quick quote popup</span>
      <span class="keys">
        {#if quoteKey.hotkey}<button class="link" onclick={() => saveQuoteHotkey("")}>Clear</button>{/if}
        <button class="key" class:recording={quoteKey.recording} title="Backspace to clear" onclick={() => (quoteKey.recording = !quoteKey.recording)} onblur={() => (quoteKey.recording = false)}>{quoteKey.recording ? "Press keys…" : quoteKey.hotkey ? display(quoteKey.hotkey) : "Not set"}</button>
      </span>
    </div>
    {#if quoteKey.error}<p class="error">{quoteKey.error}</p>{/if}
    <p class="hint">Shows a small quote box from anywhere, even with the window closed. Type a ticker and press Enter; Enter again opens its chart.</p>
    <div class="row">
      <span>Reset all keybinds</span>
      <button class="link" disabled={hotkey === defaultHotkey && !keybindsCustomized(keybinds)} onclick={resetKeybinds}>Reset to defaults</button>
    </div>
    {/if}
    {#each keys.actions as a (a.id)}
      <div class="row">
        <span>{a.label}</span>
        <button
          class="key"
          class:recording={recording === a.id}
          title="Backspace to unbind"
          onclick={() => (recording = recording === a.id ? null : a.id)}
          onblur={() => (recording = null)}
        >
          {recording === a.id ? "Press a key…" : keyLabel(keybinds[a.id])}
        </button>
      </div>
    {/each}

    {/if}
    {#if tab === "chart"}
    {#if chartGroup === "sessions"}
    <h3>Chart sessions</h3>
    <label class="row">
      <span>Extended-hours candles</span>
      <input type="checkbox" checked={extended} onchange={(e) => onextended(e.currentTarget.checked)} />
    </label>
    <label class="row">
      <span>Shade pre-market and after-hours</span>
      <input type="checkbox" checked={shade} onchange={(e) => onshade(e.currentTarget.checked)} />
    </label>
    <label class="row">
      <span>Chart times</span>
      <select class="field" value={zoneOther || (prefs.axis_zone && prefs.axis_zone !== "UTC") ? "other" : prefs.axis_zone || timeZone} onchange={(e) => pickZone(e.currentTarget.value)}>
        <option value="exchange">Exchange time</option><option value="local">Local time</option><option value="UTC">UTC</option><option value="other">Other time zone…</option>
      </select>
    </label>
    {#if zoneOther || (prefs.axis_zone && prefs.axis_zone !== "UTC")}
    <label class="row">
      <span>Time zone name</span>
      <input class="field" list="zone-names" placeholder="Europe/Berlin" aria-invalid={zoneError} value={prefs.axis_zone === "UTC" ? "" : prefs.axis_zone} onchange={(e) => typeZone(e.currentTarget.value)} />
      <datalist id="zone-names">{#each ZONE_NAMES as z (z)}<option value={z}></option>{/each}</datalist>
    </label>
    {#if zoneError}<p class="hint">Not a known time zone. Use a name like America/Chicago or Asia/Tokyo.</p>{/if}
    {/if}
    <label class="row">
      <span>Session break lines</span>
      <input type="checkbox" checked={prefs.session_breaks} onchange={(e) => setPref("session_breaks", e.currentTarget.checked)} />
    </label>
    <p class="hint">Extended-hours candles apply to the 1D chart. The tray quote has its own extended-hours setting. Local, UTC and other zones apply to intraday candles; daily and longer candles keep exchange dates. Session break lines mark the first candle of each trading day on intraday charts.</p>
    <label class="row">
      <span>Remember interval and type per symbol</span>
      <input type="checkbox" checked={prefs.symbol_memory} onchange={(e) => setPref("symbol_memory", e.currentTarget.checked)} />
    </label>
    <p class="hint">Opens each symbol with the candle interval and chart type it last had. Remembers the last 200 symbols.</p>
    {:else if chartGroup === "live"}
    <h3>Live updates</h3>
    <label class="row">
      <span>Live candles</span>
      <input type="checkbox" checked={prefs.live_candles} onchange={(e) => setPref("live_candles", e.currentTarget.checked)} />
    </label>
    <p class="hint">Moves the forming candle with every quote. Turn it off to draw candles only from each chart refresh.</p>
    <label class="row">
      <span>Chart refresh</span>
      <select class="field" value={prefs.refresh_secs} onchange={(e) => setPref("refresh_secs", Number(e.currentTarget.value))}>
        {#each PREF_OPTIONS.refresh_secs as s (s)}<option value={s}>{s < 60 ? `Every ${s} seconds` : s === 60 ? "Every minute" : `Every ${s / 60} minutes`}</option>{/each}
      </select>
    </label>
    <p class="hint">How often intraday charts download fresh candles. Shorter intervals use more data requests.</p>
    <label class="row">
      <span>Live update rate</span>
      <select class="field" value={stream.ms} onchange={(e) => { stream.ms = Number(e.currentTarget.value); invoke("set_stream_ms", { ms: stream.ms }).catch(console.warn); }}>
        {#each STREAM_MS_OPTIONS as ms (ms)}<option value={ms}>{ms < 1000 ? `${1000 / ms} per second` : ms === 1000 ? "Every second" : `Every ${ms / 1000} seconds`}</option>{/each}
      </select>
    </label>
    <p class="hint">How often streamed trades update the price and the forming candle. Applies to the Alpaca live stream; changing it reconnects the stream.</p>
    {:else if chartGroup === "limits"}
    <h3>Limits</h3>
    <label class="row">
      <span>Maximum candles to load</span>
      <select class="field" value={prefs.max_candles} onchange={(e) => setPref("max_candles", Number(e.currentTarget.value))}>
        {#each PREF_OPTIONS.max_candles as n (n)}<option value={n}>{n.toLocaleString()}</option>{/each}
      </select>
    </label>
    <p class="hint">How far back scrolling the chart can load. Backtests, replay and analysis use the candles loaded, so a higher limit reaches further back but can make the chart slower. Your data provider may hold less history than this.</p>
    <label class="row">
      <span>Backtest sweep limit</span>
      <select class="field" value={prefs.sweep_runs} onchange={(e) => setPref("sweep_runs", Number(e.currentTarget.value))}>
        {#each PREF_OPTIONS.sweep_runs as n (n)}<option value={n}>{n.toLocaleString()} runs</option>{/each}
      </select>
    </label>
    <p class="hint">The most parameter combinations one sweep may run. Larger sweeps take longer.</p>
    <label class="row">
      <span>Compare overlay limit</span>
      <select class="field" value={prefs.compare_max} onchange={(e) => setPref("compare_max", Number(e.currentTarget.value))}>
        {#each PREF_OPTIONS.compare_max as n (n)}<option value={n}>{n} symbols</option>{/each}
      </select>
    </label>
    <p class="hint">How many symbols Compare can overlay. Above four, line colors repeat. Lowering it keeps symbols already added.</p>
    {:else if chartGroup === "scale"}
    <h3>Price scale</h3>
    <label class="row">
      <span>Invert price scale</span>
      <input type="checkbox" checked={prefs.invert_scale} onchange={(e) => setPref("invert_scale", e.currentTarget.checked)} />
    </label>
    <label class="row">
      <span>High and low labels</span>
      <input type="checkbox" checked={prefs.hilo_labels} onchange={(e) => setPref("hilo_labels", e.currentTarget.checked)} />
    </label>
    <p class="hint">Inverting puts higher prices at the bottom. High and low labels tag the highest and lowest visible price on the axis. Pick linear, log, percent or indexed to 100 from the scale menu in the chart toolbar.</p>
    <label class="row">
      <span>Adjusted prices</span>
      <input type="checkbox" checked={prefs.adjusted} onchange={(e) => setPref("adjusted", e.currentTarget.checked)} />
    </label>
    <p class="hint">Scales candles before each dividend so the chart shows total return, like Yahoo's adjusted close. Prices are split-adjusted either way. Applies to Yahoo charts; Alpaca, imported, practice, spread and ratio candles stay raw.</p>
    <label class="row">
      <span>Grid lines</span>
      <input type="checkbox" checked={prefs.grid} onchange={(e) => setPref("grid", e.currentTarget.checked)} />
    </label>
    <label class="row">
      <span>Watermark</span>
      <input type="checkbox" checked={prefs.watermark} onchange={(e) => setPref("watermark", e.currentTarget.checked)} />
    </label>
    <p class="hint">Grid lines follow the price and time axis labels. The watermark shows the symbol and interval faintly behind the candles and is kept in saved images.</p>
    {:else if chartGroup === "drawings"}
    <h3>Drawings</h3>
    <label class="row">
      <span>R:R reward multiple</span>
      <input class="field" type="number" min="0.1" max="20" step="0.1" value={rr.reward} onchange={(e) => { setReward(e.currentTarget.valueAsNumber); e.currentTarget.value = String(rr.reward); }} />
    </label>
    <p class="hint">Target distance of the R:R drawing as a multiple of the risk. Applies to every R:R drawing.</p>
    {:else if chartGroup === "dots"}
    <h3>Chart dots</h3>
    {#each DOTS as d (d.id)}
      <label class="row">
        <span>{d.label}</span>
        <input type="checkbox" checked={dots[d.id]} onchange={() => toggleDot(d.id)} />
      </label>
    {/each}
    {:else if chartGroup === "alerts"}
    <h3>Chart alerts</h3>
    <label class="row">
      <span>Check indicator and drawing alerts in the background</span>
      <input type="checkbox" checked={chartAlerts.background} onchange={(e) => { chartAlerts.background = e.currentTarget.checked; invoke("set_background_chart_alerts", { enabled: chartAlerts.background }).catch(console.warn); }} />
    </label>
    <p class="hint">Downloads candles for each symbol and interval with an armed alert about once per bar (at most every 15 minutes) while tickr runs, and keeps the window loaded in memory when it is minimized or closed to the tray.</p>
    {:else if indicators}
      {@const config = indicators}
      {#if chartGroup === "analysis"}
      <h3>Technical analysis</h3>
      <p class="hint">Auto analyze and the analysis overlays (Bollinger bands, VWAP, key levels, Fibonacci, targets, patterns and the rest) live in Indicators, next to their colors and lengths. Auto analyze runs the local analysis whenever a chart loads or refreshes; it never calls the AI.</p>
      <div class="row">
        <span>Analysis overlays and Auto analyze</span>
        <button class="link" onclick={() => openAnalysis(ANALYSIS_HOME)}>Open Indicators</button>
      </div>
      {:else}
      <h3>Chart patterns to detect</h3>
      <label class="row">
        <span>Minimum candles for patterns</span>
        <select class="field" value={prefs.pattern_min_bars} onchange={(e) => setPref("pattern_min_bars", Number(e.currentTarget.value))}>
          {#each PREF_OPTIONS.pattern_min_bars as n (n)}<option value={n}>{n}</option>{/each}
        </select>
      </label>
      {#each CHART_PATTERN_KINDS as k (k)}
        <label class="row">
          <span>{CHART_PATTERN_INFO[k].name}</span>
          <input type="checkbox" checked={!config.chart_patterns_off.includes(k)} disabled={analysisBusy} onchange={(e) => saveAnalysis(toggleChartPattern(config, k, e.currentTarget.checked))} />
        </label>
      {/each}
      {/if}
      {#if analysisError}<p class="error">{analysisError}</p>{/if}
    {/if}

    {/if}
    {#if tab === "notifications"}
    <h3>Notifications</h3>
    {#if quiet}
      <label class="row">
        <span>Do not disturb</span>
        <input type="checkbox" checked={quiet.dnd} onchange={(e) => saveQuiet({ dnd: e.currentTarget.checked })} />
      </label>
      {#if quiet.dnd}
        <label class="row">
          <span>From</span>
          <input class="field" type="time" value={toHhmm(quiet.dnd_start)} onchange={(e) => saveTime("dnd_start", e.currentTarget.value)} />
        </label>
        <label class="row">
          <span>Until</span>
          <input class="field" type="time" value={toHhmm(quiet.dnd_end)} onchange={(e) => saveTime("dnd_end", e.currentTarget.value)} />
        </label>
      {/if}
      <p class="hint">Silences desktop notifications between these times, including overnight ranges. Alerts still check and show Triggered.</p>
      <label class="row">
        <span>Daily digest</span>
        <input type="checkbox" checked={quiet.digest} onchange={(e) => saveQuiet({ digest: e.currentTarget.checked })} />
      </label>
      {#if quiet.digest}
        <label class="row">
          <span>Send at</span>
          <input class="field" type="time" value={toHhmm(quiet.digest_time)} onchange={(e) => saveTime("digest_time", e.currentTarget.value)} />
        </label>
      {/if}
      <p class="hint">One notification with the top watchlist movers, watchlist earnings in the next 5 days and alerts triggered in the last 24 hours. It uses your computer's time zone and follows Do not disturb.</p>
    {/if}
    {/if}
    {#if tab === "data"}
    <h3>Market data</h3>
    <label class="row">
      <span>Provider</span>
      <select class="field" bind:value={market.provider} disabled={marketBusy}>
        <option value="yahoo">Yahoo</option><option value="alpaca">Alpaca</option>
      </select>
    </label>
    {#if market.provider === "alpaca"}
      <label class="row"><span>Feed</span><select class="field" bind:value={market.feed} disabled={marketBusy}>
        <option value="iex">IEX (free)</option><option value="sip">SIP (paid)</option>
      </select></label>
      <label class="row"><span>Key ID</span><input class="field" type="password" autocomplete="off" spellcheck="false" bind:value={keyId} placeholder={market.has_keys ? "Key saved" : ""} disabled={marketBusy} /></label>
      <label class="row"><span>Secret</span><input class="field" type="password" autocomplete="off" spellcheck="false" bind:value={secret} placeholder={market.has_keys ? "Key saved" : ""} disabled={marketBusy} /></label>
    {/if}
    <div class="row">
      <button class="link" disabled={marketBusy} onclick={() => marketAction("save")}>Save</button>
      <button class="link" disabled={marketBusy || !market.has_keys} onclick={() => marketAction("test")}>Test connection</button>
      <button class="link" disabled={marketBusy || !market.has_keys} onclick={() => marketAction("clear")}>Clear keys</button>
    </div>
    <p class="hint">Free Alpaca keys give real-time IEX trades for US stocks in the chart, watchlist and alerts, and deeper intraday history when you scroll the chart back. Yahoo quotes can be delayed.</p>
    {#if marketStatus}<p class="hint" class:error={!marketStatus.ok}>{marketStatus.text}</p>{/if}
    <div class="row">
      <button class="link" onclick={clearHistory}>Clear cached history</button>
    </div>
    <p class="hint" class:error={historyError} role="status">{historyStatus || "Intraday candles you load are kept on this computer, so scrolling back reaches past Yahoo's limit over time."}</p>
    <div class="row">
      <button class="link" disabled={importBusy} onclick={() => csvInput?.click()}>Import candles from CSV…</button>
      <input
        bind:this={csvInput}
        type="file"
        accept=".csv,text/csv"
        multiple
        hidden
        onchange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          void importBars(files);
        }}
      />
    </div>
    <p class="hint" class:error={importError} role="status">{importStatus || "1, 5 or 15-minute candles from CSV files with timestamp, open, high, low, close and volume columns, named like MU_5m.csv, or tick files with timestamp, price and optional size columns, built into 1-minute candles as they import (name them like ES_ticks.csv; split very long histories into files of a few years). They fill the chart when you scroll back past the provider's history, and so reach bar replay, paper trading, practice and backtests over a date range."}</p>
    {#each barImports as item (`${item.symbol} ${item.interval}`)}
      <div class="row">
        <span>{item.symbol} {item.interval}{item.bars ? ` · ${item.bars.toLocaleString()} candles` : ""}{item.first && item.last ? ` · ${day(item.first)} to ${day(item.last)}` : ""}</span>
        <button class="link" disabled={importBusy} onclick={() => removeBarImport(item)}>Remove</button>
      </div>
    {/each}
    <label class="row">
      <span>SEC contact email</span>
      <input class="field" type="email" autocomplete="off" spellcheck="false" placeholder="you@example.com" bind:value={secEmail} onchange={saveSecEmail} />
    </label>
    <p class="hint" class:error={secStatus && !secStatus.ok} role="status">{secStatus ? secStatus.text : "SEC EDGAR requires a contact address in the User-Agent of every request. It is sent only to sec.gov, and the Ownership view's Filings tab stays off until you fill it."}</p>

    {/if}
    {#if tab === "ai"}
    <h3>AI</h3>
    <label class="row">
      <span>News analysis</span>
      <input type="checkbox" bind:checked={ai.enabled} onchange={saveAi} />
    </label>
    <label class="row">
      <span>Base URL</span>
      <input class="field" type="text" placeholder="https://api.openai.com/v1" spellcheck="false" bind:value={ai.base_url} onchange={saveAi} />
    </label>
    <label class="row">
      <span>Model</span>
      <input class="field" type="text" placeholder="gpt-4o-mini" spellcheck="false" bind:value={ai.model} onchange={saveAi} />
    </label>
    <label class="row">
      <span>News model</span>
      <input class="field" type="text" placeholder="Same as Model" spellcheck="false" bind:value={ai.news_model} onchange={saveAi} />
    </label>
    <label class="row">
      <span>Events model</span>
      <input class="field" type="text" placeholder="Same as Model" spellcheck="false" bind:value={ai.events_model} onchange={saveAi} />
    </label>
    <label class="row">
      <span>API key</span>
      <span class="keys">
        <input class="field" type="password" autocomplete="off" spellcheck="false" bind:value={ai.api_key} placeholder={ai.has_key ? "Key saved" : ""} onchange={saveAi} />
        <button class="link" disabled={!ai.has_key} onclick={(e) => { e.preventDefault(); clearAiKey(); }}>Clear</button>
      </span>
    </label>
    <button class="link" disabled={aiTesting} onclick={testAi}>{aiTesting ? "Testing…" : "Test connection"}</button>
    {#each aiResults as result (result.model)}
      <p class="hint" class:error={!result.ok}>{result.model}: {result.ok ? "OK (" + result.ms + " ms)" : result.error}</p>
    {/each}
    <p class:error={aiStatus && !aiStatus.ok} class="hint">
      {aiStatus ? aiStatus.text : "Any OpenAI-compatible endpoint. Leave a feature's model blank to use Model. Saved to .env.local; keyword tone is the fallback."}
    </p>
    {/if}
    {#if tab === "backup"}
    <h3>Backup</h3>
    <div class="row">
      <button class="link" onclick={exportBackup}>Export</button>
      <label class="link">
        Import
        <input type="file" accept=".json,application/json" hidden onchange={chooseBackup} />
      </label>
    </div>
    {#if pendingImport !== null}
      <p class="hint" role="alert">Replace your settings, drawings and watchlists with this backup?</p>
      <div class="row">
        <button class="link" onclick={importBackup}>Replace</button>
        <button class="link" onclick={() => (pendingImport = null)}>Cancel</button>
      </div>
    {/if}
    <p class="hint" class:error={backupError} role="status">{backupStatus || "Saves settings, drawings, watchlists and alerts to a file. API keys are not included."}</p>
    {#if schedule}
      {@const sc = schedule.schedule}
      <h3>Scheduled backup</h3>
      <label class="row">
        <span>Save automatically</span>
        <input type="checkbox" checked={sc.enabled} onchange={(e) => saveSchedule({ enabled: e.currentTarget.checked })} />
      </label>
      <label class="row">
        <span>Folder</span>
        <input class="field" type="text" spellcheck="false" placeholder="C:\Users\you\OneDrive\tickr" value={sc.folder} onchange={(e) => saveSchedule({ folder: e.currentTarget.value })} />
      </label>
      <label class="row">
        <span>How often</span>
        <select class="field" value={sc.every} onchange={(e) => saveSchedule({ every: e.currentTarget.value as BackupSchedule["every"] })}>
          <option value="daily">Daily</option><option value="weekly">Weekly</option>
        </select>
      </label>
      <label class="row">
        <span>Files to keep</span>
        <input class="field" type="number" min="1" max="100" value={sc.keep} onchange={(e) => saveSchedule({ keep: e.currentTarget.valueAsNumber || 7 })} />
      </label>
      <div class="row">
        <button class="link" disabled={!sc.folder} onclick={backupNow}>Back up now</button>
      </div>
      <p class="hint" class:error={!!scheduleError} role="status">
        {scheduleError || (schedule.last_run ? `Last saved ${ago(schedule.last_run, Math.floor(Date.now() / 1000))}. ` : "") + "Writes tickr-auto files to the folder, such as a OneDrive folder, and deletes the oldest beyond the number to keep. Drawing styles and other window-only data are included as of the last time the window was open."}
      </p>
    {/if}
    {/if}
    {#if tab === "connections"}
    <h3>Connections</h3>
    {#if connections}
      {#each connections.services as service (service.id)}
        <div class="row">
          <span>{service.label}</span>
          <span class="connection-state" class:ok={service.state === "ok"} class:error={service.state === "error"}>{connectionStates[service.state]}</span>
          {#if service.state !== "off"}
            <button class="link" disabled={retrying[service.id]} onclick={() => retryConnection(service.id)} aria-label={`Retry ${service.label}`}>{retrying[service.id] ? "Retrying…" : "Retry"}</button>
          {/if}
        </div>
        <p class="hint">{service.last_ok ? `Last success ${ago(service.last_ok, connectionNow)}` : "No success yet"}</p>
        {#if service.state === "error" && service.last_error}
          <p class="hint error connection-error">{service.last_error}</p>
        {/if}
      {/each}
      <p class="hint">tickr {connections.app_version} · {connections.os}</p>
    {/if}
    {#if connectionError}<p class="hint error" role="status">{connectionError}</p>{/if}
    <button class="link" onclick={copyDiagnostics}>Copy diagnostics</button>
    <p class="hint" class:error={copyError} role="status">{copyStatus}</p>
    {#if connections}
      <label class="row">
        <span>Save crash reports</span>
        <input type="checkbox" checked={connections.save_crash_reports} onchange={(e) => { const enabled = e.currentTarget.checked; if (connections) connections.save_crash_reports = enabled; invoke("set_save_crash_reports", { enabled }).catch(console.warn); }} />
      </label>
      <p class="hint">Off by default. Writes panics and UI errors to a crashes folder in the log folder (newest 10 kept). Nothing is uploaded; Copy diagnostics includes the latest one.</p>
      <button class="link" onclick={clearCrashes}>Clear crash reports</button>
      <p class="hint" role="status">{crashStatus}</p>
    {/if}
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
    font-size: 9px;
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
  h3 {
    margin: 14px 0 6px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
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
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 0;
  }
  .keys {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .key {
    font-family: var(--font-mono);
    font-size: 11px;
    padding: 2px 8px;
    border-radius: 5px;
    border: 1px solid var(--faint);
    background: var(--surface);
    cursor: pointer;
    min-width: 90px;
  }
  .color {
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
  .color span {
    width: 26px;
    height: 14px;
    border-radius: 4px;
    border: 1px solid var(--faint);
  }
  .key.recording {
    border-color: var(--accent);
    color: var(--accent);
  }
  .link {
    background: none;
    border: 0;
    color: var(--accent);
    cursor: pointer;
    padding: 0;
  }
  .link:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .field {
    width: 220px;
    font-size: 12px;
    padding: 2px 6px;
    border-radius: 5px;
    border: 1px solid var(--faint);
    background: var(--surface);
    color: var(--text);
  }
  .hint {
    margin: 4px 0 0;
    font-size: 11px;
    color: var(--muted);
  }
  .connection-state {
    margin-left: auto;
    color: var(--muted);
  }
  .connection-state.ok {
    color: var(--up);
  }
  .connection-state.error {
    color: var(--down);
  }
  .connection-error {
    overflow-wrap: anywhere;
  }
  .hint.error {
    color: var(--down);
  }
  .error {
    margin: 4px 0 0;
    color: var(--down);
  }
</style>
