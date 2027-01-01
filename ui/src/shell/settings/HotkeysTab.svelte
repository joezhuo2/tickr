<script lang="ts">
  import { display } from "../../lib/ui/hotkey";
  import { keybindsCustomized, keyLabel } from "../../lib/ui/keybinds";
  import { quoteKey, saveQuoteHotkey } from "../../lib/ui/quoteHotkey.svelte";
  import type { Workspace } from "../state/workspace.svelte";
  import type { Sections } from "./sections";

  let { app, s }: { app: Workspace; s: Sections } = $props();
</script>

<h3>{s.hotkeys.keys.label} hotkeys</h3>
{#if s.hotkeys.keys.id === "general"}
<div class="row">
  <span>Show or hide tickr</span>
  <span class="keys">
    {#if app.settings.hotkey !== app.settings.defaultHotkey}
      <button class="link" onclick={() => s.hotkeys.saveHotkey(app.settings.defaultHotkey)}>Reset</button>
    {/if}
    <button
      class="key"
      class:recording={s.hotkeys.recording === "hotkey"}
      onclick={() => (s.hotkeys.recording = s.hotkeys.recording === "hotkey" ? null : "hotkey")}
      onblur={() => (s.hotkeys.recording = null)}
    >
      {s.hotkeys.recording === "hotkey" ? "Press keys…" : display(app.settings.hotkey)}
    </button>
  </span>
</div>
{#if app.settings.hotkeyError}<p class="error">{app.settings.hotkeyError}</p>{/if}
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
  <button class="link" disabled={app.settings.hotkey === app.settings.defaultHotkey && !keybindsCustomized(app.settings.keybinds)} onclick={s.hotkeys.reset}>Reset to defaults</button>
</div>
{/if}
{#each s.hotkeys.keys.actions as a (a.id)}
  <div class="row">
    <span>{a.label}</span>
    <button
      class="key"
      class:recording={s.hotkeys.recording === a.id}
      title="Backspace to unbind"
      onclick={() => (s.hotkeys.recording = s.hotkeys.recording === a.id ? null : a.id)}
      onblur={() => (s.hotkeys.recording = null)}
    >
      {s.hotkeys.recording === a.id ? "Press a key…" : keyLabel(app.settings.keybinds[a.id])}
    </button>
  </div>
{/each}
