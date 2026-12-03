<script lang="ts">
  import { onMount } from "svelte";
  import { backdrop, dialog, fadeOut } from "./lib/motion";
  import { keyLabel } from "./lib/keybinds";
  import { shortcutGroups } from "./lib/shortcuts";
  import type { Keybinds } from "./lib/types";

  let { keybinds, onclose }: { keybinds: Keybinds; onclose: () => void } = $props();

  let q = $state("");
  let input: HTMLInputElement | undefined = $state();
  const groups = $derived(shortcutGroups(keybinds, q));
  const mod = navigator.platform.startsWith("Mac") ? "Cmd" : "Ctrl";

  onMount(() => {
    const before = document.activeElement;
    input?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  });

  function onWindowKey(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    onclose();
  }
</script>

<svelte:window onkeydown={onWindowKey} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={onclose} transition:backdrop>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="panel" role="dialog" tabindex="-1" aria-modal="true" aria-label="Keyboard shortcuts" onclick={(e) => e.stopPropagation()} in:dialog out:fadeOut>
    <header>
      <h2>Keyboard shortcuts</h2>
      <button class="close" aria-label="Close" title="Close (Esc)" onclick={onclose}>×</button>
    </header>
    <p class="lead">Press {#if keybinds.search}<kbd>{keyLabel(keybinds.search)}</kbd> or {/if}<kbd>{mod}+K</kbd> for the command search: open symbols, run commands and find settings by typing. Rebind keys in Settings, Hotkeys.</p>
    <input bind:this={input} type="search" placeholder="Filter shortcuts…" aria-label="Filter shortcuts" spellcheck="false" autocomplete="off" bind:value={q} />
    <div class="list">
      {#each groups as g (g.label)}
        <section>
          <h3>{g.label}</h3>
          <dl>
            {#each g.rows as r (r.label)}
              <dt>{r.label}</dt>
              <dd>{#if r.keys}<kbd>{r.keys}</kbd>{:else}<span class="unset">Not set</span>{/if}</dd>
            {/each}
          </dl>
        </section>
      {:else}
        <p class="unset">No shortcut matches.</p>
      {/each}
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 11;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding-top: 8vh;
    background: color-mix(in srgb, var(--bg) 25%, transparent);
    backdrop-filter: blur(3px);
    -webkit-backdrop-filter: blur(3px);
  }
  .panel {
    width: min(640px, 92vw);
    max-height: 80vh;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--faint);
    border-radius: 12px;
    background: var(--bg);
    box-shadow: var(--shadow);
    font-size: 12px;
  }
  header { display: flex; align-items: center; justify-content: space-between; }
  h2 { margin: 0; font-size: 15px; }
  .close { border: 0; background: none; color: var(--muted); font-size: 18px; cursor: pointer; }
  .lead { margin: 0; color: var(--muted); }
  input {
    font: inherit;
    padding: 6px 8px;
    border: 1px solid var(--faint);
    border-radius: 8px;
    background: var(--surface);
    color: var(--text);
    outline: none;
  }
  input:focus { border-color: var(--accent); }
  .list { overflow-y: auto; min-height: 0; columns: 2 260px; column-gap: 20px; }
  section { break-inside: avoid; margin-bottom: 10px; }
  h3 { margin: 0 0 4px; font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
  dl { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; margin: 0; }
  dt, dd { margin: 0; }
  dd { text-align: right; }
  kbd { font: inherit; font-size: 11px; padding: 0 5px; border: 1px solid var(--faint); border-radius: 4px; background: var(--surface); white-space: nowrap; }
  .unset { color: var(--muted); font-size: 11px; }
</style>
