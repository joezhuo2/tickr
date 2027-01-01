<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import type { Palette, TextSize, Theme, TrayMode } from "../../lib/types";
  import { FONTS, MONO_FONTS, NO_CUSTOM, TOKENS } from "../../lib/ui/display";
  import { HOME_CURRENCIES } from "../../lib/ui/prefs";
  import { prefs, setPref } from "../../lib/ui/prefsStore.svelte";
  import type { Workspace } from "../state/workspace.svelte";
  import type { Sections } from "./sections";

  let { app, s }: { app: Workspace; s: Sections } = $props();

  const TOKEN_GROUPS = [...new Set(TOKENS.map((t) => t.group))].map((g) => ({ name: g, tokens: TOKENS.filter((t) => t.group === g) }));
</script>

<h3>Display</h3>
<div class="row">
  <span>Reset all colors</span>
  <button class="link" disabled={!app.settings.custom.main && !app.settings.custom.sub && !Object.keys(app.settings.custom.colors).length} onclick={() => s.display.setCustom({ main: "", sub: "", colors: {} })}>Reset to defaults</button>
</div>
<label class="row">
  <span>Theme</span>
  <select class="field" value={app.settings.theme} disabled={s.display.busy} onchange={(e) => { const next = e.currentTarget.value as Theme; s.display.save("set_theme", { theme: next }, () => app.settings.theme = next); }}>
    <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
  </select>
</label>
<div class="row">
  <span>Main color</span>
  <span class="keys">
    {#if app.settings.custom.main}<button class="link" onclick={() => s.display.setCustom({ main: "" })}>Reset</button>{/if}
    <button class="color color-box" aria-label="Choose the main color" onclick={() => (s.display.picking = "main")}><span style:background={s.display.shown("main")}></span>{app.settings.custom.main || "Theme default"}</button>
  </span>
</div>
<div class="row">
  <span>Sub color</span>
  <span class="keys">
    {#if app.settings.custom.sub}<button class="link" onclick={() => s.display.setCustom({ sub: "" })}>Reset</button>{/if}
    <button class="color color-box" aria-label="Choose the sub color" onclick={() => (s.display.picking = "sub")}><span style:background={s.display.shown("sub")}></span>{app.settings.custom.sub || "Theme default"}</button>
  </span>
</div>
<p class="hint">Main is the accent on buttons, links and highlights. Sub is the background; text, panels and borders are derived from it, and a sub color decides light or dark on its own, overriding Theme.</p>
<label class="row">
  <span>Font</span>
  <select class="field" value={app.settings.custom.font} onchange={(e) => s.display.setCustom({ font: e.currentTarget.value })}>
    <option value="">System default</option>
    {#each FONTS as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
  </select>
</label>
<label class="row">
  <span>Number font</span>
  <select class="field" value={app.settings.custom.mono} onchange={(e) => s.display.setCustom({ mono: e.currentTarget.value })}>
    <option value="">System monospace</option>
    {#each MONO_FONTS as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
  </select>
</label>
{#if app.settings.custom.main || app.settings.custom.sub || app.settings.custom.font || app.settings.custom.mono || Object.keys(app.settings.custom.colors).length}
  <div class="row"><span></span><button class="link" onclick={() => s.display.setCustom(NO_CUSTOM)}>Reset colors and fonts</button></div>
{/if}
<h3>Colors</h3>
<p class="hint">Every color tickr draws with. A color set here wins over Main, Sub and the gain/loss palette.</p>
{#each TOKEN_GROUPS as g (g.name)}
  <h3>{g.name}</h3>
  {#each g.tokens as t (t.name)}
    <div class="row">
      <span>{t.label}</span>
      <span class="keys">
        {#if app.settings.custom.colors[t.name]}<button class="link" onclick={() => s.display.setToken(t.name, "")}>Reset</button>{/if}
        <button class="color color-box" aria-label="Choose the {t.label.toLowerCase()} color" onclick={() => (s.display.picking = t.name)}><span style:background={app.settings.custom.colors[t.name] || `var(--${t.name})`}></span>{app.settings.custom.colors[t.name] || "Theme default"}</button>
      </span>
    </div>
  {/each}
{/each}
<label class="row">
  <span>Text size</span>
  <select class="field" value={app.settings.textSize} disabled={s.display.busy} onchange={(e) => { const next = Number(e.currentTarget.value) as TextSize; s.display.save("set_text_size", { percent: next }, () => app.settings.textSize = next); }}>
    <option value={100}>100%</option><option value={110}>110%</option><option value={125}>125%</option><option value={150}>150%</option>
  </select>
</label>
<label class="row">
  <span>Gain/loss colors</span>
  <select class="field" value={app.settings.palette} disabled={s.display.busy} onchange={(e) => { const next = e.currentTarget.value as Palette; s.display.save("set_palette", { palette: next }, () => app.settings.palette = next); }}>
    <option value="standard">Standard</option><option value="accessible">Accessible blue and orange</option>
  </select>
</label>
{#if s.display.error}<p class="error">{s.display.error}</p>{/if}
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
  <select id="refresh-mode" class="field" bind:value={app.settings.refreshMode} onchange={() => invoke("set_refresh_mode", { mode: app.settings.refreshMode }).catch(console.warn)}>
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
{#if s.display.tray}
  {@const t = s.display.tray}
  <h3>Tray</h3>
  <label class="row">
    <span>Tray icon shows</span>
    <select class="field" value={t.tray_mode} onchange={(e) => s.display.saveTray({ tray_mode: e.currentTarget.value as TrayMode })}>
      <option value="selected">Selected symbol</option><option value="rotate">Each watchlist symbol in turn</option><option value="top_mover">Watchlist top mover</option>
    </select>
  </label>
  {#if t.tray_mode === "rotate"}
    <label class="row">
      <span>Rotate every</span>
      <select class="field" value={t.tray_rotate_secs} onchange={(e) => s.display.saveTray({ tray_rotate_secs: Number(e.currentTarget.value) })}>
        {#each [5, 10, 30, 60] as s (s)}<option value={s}>{s} seconds</option>{/each}
      </select>
    </label>
  {/if}
  <p class="hint">The tooltip and the macOS menu bar price follow the same symbol. Watchlist prices refresh about every 20 seconds while a market is open.</p>
  <label class="row">
    <span>Floating ticker</span>
    <input type="checkbox" checked={t.mini_ticker} onchange={(e) => { const enabled = e.currentTarget.checked; s.display.tray = { ...t, mini_ticker: enabled }; invoke("set_mini_ticker", { enabled }).catch(console.warn); }} />
  </label>
  <p class="hint">A small always-on-top strip with your watchlist prices. Drag it anywhere; it remembers where you left it.</p>
{/if}
<button class="link" onclick={app.panels.startTour}>Show tour</button>
