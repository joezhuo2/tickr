<script lang="ts">
  import { statTone } from "../lib/format";
  import type { StatSection } from "../lib/types";

  let { symbol, stats }: { symbol: string; stats: StatSection[] | null | undefined } = $props();
</script>

{#if stats === undefined}
  <div class="grid facts" aria-busy="true" aria-label="Loading stats">
    {#each [0, 1, 2] as i (i)}
      <section>
        <span class="sk" style="width: 90px; height: 12px"></span>
        {#each [0, 1, 2, 3, 4, 5] as j (j)}
          <span class="sk" style="width: 100%; height: 11px; margin-top: 9px"></span>
        {/each}
      </section>
    {/each}
  </div>
{:else if !stats?.length}
  <div class="msg facts">No stats for {symbol}</div>
{:else}
  <div class="grid facts">
    {#each stats as s (s.title)}
      <section>
        <h2>{s.title}</h2>
        <dl>
          {#each s.rows as [label, value] (label)}
            <dt>{label}</dt>
            <dd class={statTone(label, value)}>{value}</dd>
          {/each}
        </dl>
      </section>
    {/each}
  </div>
{/if}

<style>
  .grid {
    flex: 1;
    min-height: 0;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    overflow: auto;
    overscroll-behavior: contain;
  }
  section {
    display: flex;
    flex-direction: column;
  }
  dt {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  dd {
    white-space: nowrap;
  }
  .up {
    color: var(--up);
  }
  .down {
    color: var(--down);
  }
</style>
