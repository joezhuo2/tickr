<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import Icon from "../ui/Icon.svelte";
  import { groupProgress, type GroupAlert } from "../lib/alerts/alertCenter";
  import { kindLevelError, levelNoun, levelUnit, usesLevel, isEventKind } from "../lib/alerts/alerts";
  import { alertSummary } from "../lib/format";
  import { keepFocus } from "../lib/ui/modal";
  import type { AlertKind, Group, PriceAlert } from "../lib/types";

  let { groups, list = $bindable(), alerts }: { groups: Group[]; list: GroupAlert[]; alerts: PriceAlert[] } = $props();

  const KINDS: { key: AlertKind; label: string }[] = [
    { key: "day_percent", label: "Day move %" },
    { key: "price", label: "Price" },
    { key: "armed_percent", label: "Move since armed %" },
    { key: "trail_percent", label: "Trailing %" },
    { key: "rel_volume", label: "Relative volume" },
    { key: "earnings_days", label: "Earnings in N days" },
    { key: "dividend_days", label: "Ex-dividend in N days" },
    { key: "news", label: "News headline" },
  ];

  let group = $state("");
  let kind = $state<AlertKind>("day_percent");
  let direction = $state<"above" | "below">("above");
  let level = $state<number | undefined>(undefined);
  let recurring = $state(false);
  let busy = $state(false);
  let error = $state<string | null>(null);

  $effect(() => {
    if (!groups.some((g) => g.name === group)) group = groups[0]?.name ?? "";
  });

  async function run(command: string, args: Record<string, unknown>) {
    if (busy) return;
    const refocus = keepFocus();
    busy = true;
    error = null;
    try {
      list = await invoke<GroupAlert[]>(command, args);
      if (command === "add_group_alert") level = undefined;
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
      refocus();
    }
  }

  function add(e: SubmitEvent) {
    e.preventDefault();
    const name = group;
    if (!name) { error = "Create a watchlist group first."; return; }
    const invalid = kindLevelError(kind, level);
    if (invalid) { error = invalid; return; }
    void run("add_group_alert", { group: name, kind, direction: isEventKind(kind) ? "above" : direction, level: usesLevel(kind) ? level : 0, recurring, cooldownMins: 15, regularOnly: false });
  }
</script>

<section aria-label="Group alerts">
  <h3>Group alerts</h3>
  {#if !groups.length}
    <p class="hint">Create a watchlist group to set one alert for all of its symbols.</p>
  {:else}
    <form onsubmit={add}>
      <select aria-label="Watchlist group" bind:value={group} disabled={busy}>
        {#each groups as g (g.name)}<option value={g.name}>{g.name} ({g.symbols.length})</option>{/each}
      </select>
      <select aria-label="Group alert kind" bind:value={kind} disabled={busy}>
        {#each KINDS as k (k.key)}<option value={k.key}>{k.label}</option>{/each}
      </select>
      {#if !isEventKind(kind)}
        <select aria-label="Group alert direction" bind:value={direction} disabled={busy}>
          <option value="above">{kind === "price" ? "At or above" : "Up"}</option>
          <option value="below">{kind === "price" ? "At or below" : "Down"}</option>
        </select>
      {/if}
      {#if usesLevel(kind)}
        <input class="level" type="number" min="0" step="any" placeholder={levelNoun(kind)} aria-label={`Group alert ${levelNoun(kind).toLowerCase()}`} bind:value={level} disabled={busy} />
        {#if levelUnit(kind)}<span class="muted">{levelUnit(kind)}</span>{/if}
      {/if}
      <label class="muted"><input type="checkbox" bind:checked={recurring} disabled={busy} /> Recurring</label>
      <button class="btn primary" type="submit" disabled={busy}>Add group alert</button>
    </form>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <p class="hint">A group alert arms one alert per symbol in the group and follows the group as you add or remove symbols. Each symbol fires on its own and counts toward the 50 alert limit.</p>
  {#if list.length}
    <ul aria-label="Saved group alerts">
      {#each list as g (g.id)}
        {@const p = groupProgress(g, alerts)}
        {@const label = `${g.group} ${alertSummary({ ...g, reference: null })} group alert`}
        <li>
          <div class="details">
            <strong>{g.group}</strong>
            <span>{alertSummary({ ...g, reference: null })}</span>
            {#if g.recurring}<span class="muted">Recurring</span>{/if}
            <span class="muted">{groups.some((x) => x.name === g.group) ? `${p.armed} of ${p.total} symbols armed${p.fired ? `, ${p.fired} fired` : ""}` : "Group not found"}</span>
          </div>
          <div class="btn-group">
            <button type="button" class="btn icon" title={g.enabled ? "Pause" : "Rearm"} disabled={busy} aria-label={`${g.enabled ? "Pause" : "Rearm"} ${label}`} onclick={() => run("set_group_alert_enabled", { id: g.id, enabled: !g.enabled })}><Icon name={g.enabled ? "pause" : "play"} /></button>
            <button type="button" class="btn icon danger" title="Delete" disabled={busy} aria-label={`Delete ${label}`} onclick={() => run("delete_group_alert", { id: g.id })}><Icon name="trash" /></button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  section { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--faint); }
  h3 { margin: 0 0 8px; font-size: 13px; }
  form { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 6px; }
  .level { width: 100px; }
  .hint, .muted { color: var(--muted); font-size: 12px; }
  label.muted { display: flex; align-items: center; gap: 4px; }
  .error { color: var(--down); font-size: 12px; }
  input:not([type="checkbox"]), button { font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--faint); border-radius: 6px; padding: 6px 9px; cursor: pointer; }
  button:disabled { opacity: 0.5; cursor: default; }
  ul { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 4px; }
  li { display: flex; align-items: center; gap: 8px; font-size: 12px; }
  .details { flex: 1; display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
</style>
