<script lang="ts">
  import { railMove, type RailId } from "./lib/rail";

  type Item = { id: RailId; label: string; icon: string; title: string; on: boolean; disabled: boolean };

  let { groups, onpick }: { groups: { label: string; items: Item[] }[]; onpick: (id: RailId) => void } = $props();

  let nav: HTMLElement | undefined = $state();

  function onkeydown(e: KeyboardEvent) {
    if (!nav || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const buttons = [...nav.querySelectorAll<HTMLButtonElement>("button")];
    const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (from < 0) return;
    const next = railMove(buttons.map((b) => !b.disabled), from, e.key);
    if (next == null) return;
    e.preventDefault();
    e.stopPropagation();
    buttons[next].focus();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<nav class="rail" aria-label="Panels and tools" bind:this={nav} {onkeydown}>
  {#each groups as g (g.label)}
    <div class="group" role="group" aria-labelledby="rail-{g.label}">
      <span class="label" id="rail-{g.label}">{g.label}</span>
      {#each g.items as item (item.id)}
        <button class:on={item.on} aria-pressed={item.on} aria-label={item.label} title={item.title} disabled={item.disabled} onclick={() => onpick(item.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{@html item.icon}</svg>
        </button>
      {/each}
    </div>
  {/each}
</nav>

<style>
  .rail {
    flex: none;
    width: 40px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    border-left: 1px solid var(--faint);
    background: var(--surface);
  }
  .group {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }
  .group + .group {
    padding-top: 8px;
    border-top: 1px solid var(--faint);
  }
  .label {
    margin-bottom: 2px;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--muted);
  }
  button {
    width: 28px;
    height: 28px;
    padding: 6px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--muted);
    cursor: pointer;
    transition:
      background-color var(--motion-fast) var(--ease-out),
      color var(--motion-fast) var(--ease-out);
  }
  button:hover:not(:disabled) {
    background: var(--bg);
    color: var(--text);
  }
  button.on {
    background: var(--bg);
    color: var(--accent);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  svg {
    width: 100%;
    height: 100%;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
