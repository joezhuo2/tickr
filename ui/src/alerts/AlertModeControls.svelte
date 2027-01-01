<script lang="ts">
  import { alertMode, muted, setAlertMode } from "../lib/alerts/alertMode.svelte";
  import { fireTime } from "../lib/alerts/alerts";
  import { snoozeUntil, type SnoozeChoice } from "../lib/alerts/snooze";

  let error = $state<string | null>(null);
  const on = $derived(muted(alertMode));

  async function change(next: Partial<typeof alertMode>) {
    try {
      error = null;
      await setAlertMode({ ...alertMode, ...next });
    } catch (e) {
      error = String(e);
    }
  }

  function pickDnd(e: Event & { currentTarget: HTMLSelectElement }) {
    const value = e.currentTarget.value;
    e.currentTarget.value = "";
    if (value === "off") void change({ dnd: false, dnd_until: null });
    else if (value === "forever") void change({ dnd: true, dnd_until: null });
    else if (value) void change({ dnd: true, dnd_until: snoozeUntil(value as SnoozeChoice, Date.now() / 1000) });
  }
</script>

<div class="mode" role="group" aria-label="All alerts">
  <label class="check"><input type="checkbox" checked={alertMode.paused} onchange={(e) => void change({ paused: e.currentTarget.checked })} /> Pause all alerts</label>
  <select aria-label="Do not disturb" onchange={pickDnd}>
    <option value="">Do not disturb</option>
    <option value="1h">1 hour</option>
    <option value="4h">4 hours</option>
    <option value="open">Until next market open</option>
    <option value="forever">Until turned off</option>
    {#if on}<option value="off">Turn off</option>{/if}
  </select>
  <span class="muted">
    {#if alertMode.paused}Paused: no alert is checked or fired.{/if}
    {#if on}Do not disturb {alertMode.dnd_until != null ? `until ${fireTime(alertMode.dnd_until)}` : "is on"}: alerts still trigger and are recorded, without notifications.{/if}
  </span>
  {#if error}<span class="error" role="alert">{error}</span>{/if}
</div>

<style>
  .mode { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
  .check { display: flex; align-items: center; gap: 5px; font-size: 12px; color: var(--muted); }
  .check input { width: auto; }
  .muted { color: var(--muted); font-size: 12px; }
  .error { color: var(--down); font-size: 12px; }
  select { font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--faint); border-radius: 6px; padding: 6px 9px; }
</style>
