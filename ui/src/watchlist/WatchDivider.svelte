<script lang="ts">
  import { DIVIDER_NAME_MAX } from "../lib/watchlist/watchMeta";

  let { name, editing = $bindable(false), onrename, onremove }: { name: string; editing?: boolean; onrename: (name: string) => void; onremove: () => void } = $props();

  function done(e: Event) {
    const value = (e.currentTarget as HTMLInputElement).value.trim();
    editing = false;
    if (value && value !== name) onrename(value);
  }
</script>

{#if editing}
  <!-- svelte-ignore a11y_autofocus -->
  <input
    class="no-drag"
    aria-label="Divider name"
    maxlength={DIVIDER_NAME_MAX}
    value={name}
    autofocus
    onfocus={(e) => e.currentTarget.select()}
    onblur={done}
    onkeydown={(e) => {
      if (e.key === "Enter") e.currentTarget.blur();
      else if (e.key === "Escape") {
        e.stopPropagation();
        editing = false;
      }
    }}
  />
{:else}
  <button
    class="name"
    title="Rename divider (Enter); drag or Alt+↑/↓ to move; Delete to remove"
    onclick={() => (editing = true)}
    onkeydown={(e) => {
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        e.stopPropagation();
        onremove();
      }
    }}>{name}</button>
{/if}
<span class="rule"></span>
<button class="x no-drag" title="Remove divider (Delete)" aria-label="Remove divider {name}" onclick={onremove}>×</button>

<style>
  .name,
  .x {
    border: 0;
    background: none;
    padding: 0 4px;
    color: var(--muted);
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    cursor: pointer;
    white-space: nowrap;
  }
  .name:hover,
  .x:hover {
    color: var(--text);
  }
  .x {
    font-size: 13px;
  }
  .rule {
    flex: 1;
    height: 1px;
    background: var(--faint);
  }
  input {
    width: 140px;
    padding: 1px 6px;
    border: 1px solid var(--faint);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 11px;
  }
</style>
