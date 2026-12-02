<script lang="ts">
  import { INTERVAL_CLASSES, toggleVisible } from "./lib/drawing";
  import { changeSettings, studySettings } from "./lib/studyStore.svelte";

  let { key }: { key: string } = $props();

  const list = $derived(studySettings.visible[key]);

  function set(next: ReturnType<typeof toggleVisible>) {
    changeSettings((s) => {
      if (next) s.visible[key] = next;
      else delete s.visible[key];
    });
  }
</script>

<div class="intervals" role="group" aria-label="Visible on intervals">
  <span title="Hidden intervals skip this indicator: it is not computed or drawn there but stays in the list">Visible on</span>
  <button type="button" aria-pressed={!list?.length} title="Show on every interval" aria-label="All intervals" onclick={() => set(undefined)}>All</button>
  {#each INTERVAL_CLASSES as c (c.cls)}
    <button type="button" aria-pressed={!!list?.includes(c.cls)} title="Show on {c.label.toLowerCase()} candles" aria-label={c.label} onclick={() => set(toggleVisible(list, c.cls))}>{c.label}</button>
  {/each}
</div>

<style>
  .intervals {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  button[aria-pressed="true"] {
    color: var(--accent);
    border-color: var(--accent);
  }
</style>
