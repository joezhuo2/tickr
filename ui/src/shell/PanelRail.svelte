<script lang="ts">
  import { railKey, type RailId } from "../lib/ui/rail";

  type Item = { id: RailId; label: string; icon: string; title: string; on: boolean; disabled: boolean };

  let { groups, onpick }: { groups: { label: string; items: Item[] }[]; onpick: (id: RailId) => void } = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<nav class="rail" aria-label="Panels and tools" onkeydown={railKey}>
  {#each groups as g (g.label)}
    <div class="rail-group" role="group" aria-labelledby="rail-{g.label}">
      <span class="rail-label" id="rail-{g.label}">{g.label}</span>
      {#each g.items as item (item.id)}
        <button class:on={item.on} aria-pressed={item.on} aria-label={item.label} title={item.title} disabled={item.disabled} onclick={() => onpick(item.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{@html item.icon}</svg>
        </button>
      {/each}
    </div>
  {/each}
</nav>
