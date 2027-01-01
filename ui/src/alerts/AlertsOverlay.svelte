<script lang="ts">
  import { onMount, type ComponentProps } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { listen } from "@tauri-apps/api/event";
  import Alerts from "./Alerts.svelte";
  import AlertDelivery from "./AlertDelivery.svelte";
  import GroupAlerts from "./GroupAlerts.svelte";
  import { historyPrice, soloAlerts, type AlertCenter, type FiredAlert } from "../lib/alerts/alertCenter";
  import { fireTime } from "../lib/alerts/alerts";
  import { backdrop, dialog, fadeOut } from "../lib/ui/motion";
  import { modal } from "../lib/ui/modal";
  import type { Group } from "../lib/types";

  let { groups, closeTitle, onclose, ...rest }: ComponentProps<typeof Alerts> & { groups: Group[]; closeTitle: string; onclose: () => void } = $props();

  type Tab = "alerts" | "history" | "delivery";
  const TABS: { key: Tab; label: string }[] = [
    { key: "alerts", label: "Alerts" },
    { key: "history", label: "History" },
    { key: "delivery", label: "Delivery" },
  ];
  let tab = $state<Tab>("alerts");
  let center = $state<AlertCenter>({ sound: "none", webhooks: [], history: [], groups: [] });

  onMount(() => {
    invoke<AlertCenter>("get_alert_center").then((c) => (center = c)).catch(console.warn);
    const un = listen<{ history: FiredAlert[] }>("alert-fired", (e) => (center.history = e.payload.history));
    return () => void un.then((f) => f());
  });

  function clearHistory() {
    invoke("clear_alert_history").then(() => (center.history = [])).catch(console.warn);
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={onclose} transition:backdrop>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="panel" role="dialog" tabindex="-1" aria-modal="true" use:modal aria-label="Alerts" onclick={(e) => e.stopPropagation()} in:dialog out:fadeOut>
    <header>
      <div class="seg" role="tablist" aria-label="Alerts sections">
        {#each TABS as t (t.key)}
          <button type="button" role="tab" class:on={tab === t.key} aria-selected={tab === t.key} onclick={() => (tab = t.key)}>{t.label}{#if t.key === "history" && center.history.length} <span class="count">{center.history.length}</span>{/if}</button>
        {/each}
      </div>
      <button class="close" aria-label="Close alerts" title={closeTitle} onclick={onclose}>×</button>
    </header>
    <div class="body">
      {#if tab === "alerts"}
        <Alerts {...rest} alerts={soloAlerts(rest.alerts, center.groups)} />
        {#if !rest.blocked}<GroupAlerts {groups} bind:list={center.groups} alerts={rest.alerts} />{/if}
      {:else if tab === "history"}
        <div class="bar">
          <p class="hint">The last 200 alerts that fired, newest first.</p>
          <button type="button" class="btn" disabled={!center.history.length} onclick={clearHistory}>Clear history</button>
        </div>
        {#if center.history.length}
          <table>
            <thead><tr><th>Time</th><th>Symbol</th><th>What triggered</th><th class="num">Price</th></tr></thead>
            <tbody>
              {#each center.history as f, i (i)}
                <tr>
                  <td class="when">{fireTime(f.at)}</td>
                  <td>{#if f.symbol}<button class="ticker" type="button" title={`Open ${f.symbol} chart`} onclick={() => { onclose(); rest.onopen(f.symbol); }}>{f.symbol}</button>{/if}</td>
                  <td>{f.text}</td>
                  <td class="num">{historyPrice(f)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <div class="empty">No alerts have fired yet.</div>
        {/if}
      {:else}
        <AlertDelivery bind:sound={center.sound} bind:webhooks={center.webhooks} />
      {/if}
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
    width: min(760px, calc(100% - 32px));
    height: min(620px, calc(100% - 32px));
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 14px 16px 16px;
    border-radius: 10px;
    background: var(--bg);
    box-shadow: var(--shadow);
    outline: none;
  }
  header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; display: flex; flex-direction: column; margin-top: 8px; }
  .body > :global(.alerts) { flex: none; overflow: visible; padding: 0; }
  .seg { display: flex; background: var(--surface); border: 1px solid var(--faint); border-radius: 7px; padding: 2px; }
  .seg button { border: 0; background: none; padding: 2px 10px; border-radius: 5px; cursor: pointer; color: var(--muted); font: inherit; }
  .seg button.on { background: var(--bg); color: var(--text); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15); }
  .seg button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .count { opacity: 0.75; font-variant-numeric: tabular-nums; }
  .close { border: 0; background: none; font-size: 18px; line-height: 1; color: var(--muted); cursor: pointer; }
  .close:hover { color: var(--text); }
  .bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
  .hint { margin: 0; color: var(--muted); font-size: 12px; }
  .empty { color: var(--muted); padding: 35px 0; text-align: center; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th { text-align: left; color: var(--muted); font-weight: 500; padding: 4px 6px; border-bottom: 1px solid var(--faint); }
  td { padding: 5px 6px; border-bottom: 1px solid var(--grid); vertical-align: top; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .when { white-space: nowrap; color: var(--muted); }
  .ticker { font-weight: 600; padding: 0 4px; background: none; border: 0; color: var(--accent); cursor: pointer; font: inherit; }
</style>
