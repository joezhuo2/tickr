<script lang="ts">
  import { onMount } from "svelte";
  import AlertModeControls from "./AlertModeControls.svelte";
  import ChartAlerts from "./ChartAlerts.svelte";
  import Icon from "../ui/Icon.svelte";
  import SnoozeMenu from "./SnoozeMenu.svelte";
  import AiAsk from "../shell/AiAsk.svelte";
  import { alertPrompt, parseAlerts, type AiAlert } from "../lib/aiAssist";
  import { PRESETS } from "../lib/alerts/chartAlerts";
  import { invoke } from "@tauri-apps/api/core";
  import { ALERT_FILTERS, addedAlert, alertCounts, alertStatus, canRecur, dormancy, emptyMessage, fireTime, isEventKind, kindLevelError, levelNoun, levelUnit, nextWake, toggleLabel, triggerInfo, usesLevel, visibleAlerts, type AlertFilter } from "../lib/alerts/alerts";
  import { keepFocus } from "../lib/ui/modal";
  import { paneIn } from "../lib/ui/motion";
  import { localInputToEpoch } from "../lib/alerts/snooze";
  import { ackAlerts } from "../lib/alerts/alertMode.svelte";
  import { RELEASES } from "../lib/market/econRelease";
  import { alertSummary, stamp } from "../lib/format";
  import { noteTitle, notesOf } from "../lib/chart/notes";
  import type { AlertKind, PriceAlert, Quote } from "../lib/types";

  let { symbol, quote, alerts, onchange, onopen, onswitch, interval = "", drawings = [], onnote, blocked = null }: {
    blocked?: string | null;
    interval?: string;
    drawings?: import("../lib/types").Drawing[];
    symbol: string;
    quote: Quote | null;
    alerts: PriceAlert[];
    onchange: (alerts: PriceAlert[]) => void;
    onopen: (symbol: string) => void;
    onswitch: (symbol: string) => Promise<string | null>;
    onnote?: (id: number) => void;
  } = $props();

  let direction = $state<"above" | "below">("above");
  let kind = $state<AlertKind>("price");
  let level = $state<number | undefined>(undefined);
  let recurring = $state(false);
  let cooldownMins = $state<number | undefined>(15);
  let regularOnly = $state(false);
  let expires = $state("");
  let busy = $state(false);
  let error = $state<string | null>(null);
  let aiAlerts = $state<AiAlert[]>([]);
  let chartExpr = $state(PRESETS[0].expr);
  let release = $state(RELEASES[0].key);

  onMount(ackAlerts);

  const labels: Record<AlertKind, [string, string]> = {
    price: ["At or above", "At or below"],
    day_percent: ["Up", "Down"],
    armed_percent: ["Up", "Down"],
    trail_percent: ["Rises from low", "Falls from high"],
    trail_amount: ["Rises from low", "Falls from high"],
    earnings_days: ["", ""],
    dividend_days: ["", ""],
    market_open: ["", ""],
    market_close: ["", ""],
    rel_volume: ["", ""],
    news: ["", ""],
    econ_release: ["", ""],
  };
  const noun = $derived(levelNoun(kind));

  let filter = $state<AlertFilter>("all");
  let editingId = $state<number | null>(null);
  let editDirection = $state<"above" | "below">("above");
  let editLevel = $state<number | undefined>(undefined);

  let now = $state(Date.now() / 1000);
  $effect(() => {
    const next = nextWake(alerts, now);
    if (next == null) return;
    const timer = setTimeout(() => (now = Date.now() / 1000), Math.min((next - Date.now() / 1000) * 1000 + 50, 86_400_000));
    return () => clearTimeout(timer);
  });

  const counts = $derived(alertCounts(alerts));
  const shown = $derived(visibleAlerts(alerts, filter));

  async function save(command: string, args: Record<string, unknown>): Promise<PriceAlert[] | null> {
    if (busy) return null;
    const refocus = keepFocus();
    busy = true;
    error = null;
    try {
      const next = await invoke<PriceAlert[]>(command, args);
      onchange(next);
      if (command === "add_alert") level = undefined;
      return next;
    } catch (e) {
      error = String(e);
      return null;
    } finally {
      busy = false;
      refocus();
    }
  }

  function startEdit(a: PriceAlert) {
    error = null;
    editingId = a.id;
    editDirection = a.direction;
    editLevel = a.level;
  }

  function cancelEdit() {
    editingId = null;
    error = null;
  }

  async function saveEdit(e: SubmitEvent, a: PriceAlert) {
    e.preventDefault();
    const invalid = kindLevelError(a.kind, editLevel);
    if (invalid) {
      error = invalid;
      return;
    }
    if (await save("update_alert", { id: a.id, level: editLevel, direction: editDirection })) editingId = null;
  }

  async function duplicate(a: PriceAlert) {
    const before = alerts;
    const next = await save("duplicate_alert", { id: a.id });
    const copy = next && addedAlert(before, next);
    if (copy) {
      filter = "all";
      if (usesLevel(copy.kind)) startEdit(copy);
    }
  }

  async function useAi(a: AiAlert) {
    if (busy) return;
    if (a.symbol && a.symbol !== symbol.toUpperCase()) {
      busy = true;
      const failed = await onswitch(a.symbol);
      busy = false;
      if (failed) {
        error = `Could not open ${a.symbol}: ${failed}`;
        return;
      }
    }
    if (a.type === "condition") chartExpr = a.expr;
    else {
      kind = a.kind;
      direction = a.direction;
      level = usesLevel(a.kind) ? a.level : undefined;
    }
    error = null;
  }

  function add(e: SubmitEvent) {
    e.preventDefault();
    const invalid = kindLevelError(kind, level);
    if (invalid) {
      error = invalid;
      return;
    }
    const expiresAt = expires ? localInputToEpoch(expires) : null;
    if (expires && (expiresAt == null || expiresAt <= Date.now() / 1000)) {
      error = "Pick an expiry in the future.";
      return;
    }
    const cooldown = recurring ? cooldownMins : 15;
    if (cooldown === undefined || !Number.isInteger(cooldown) || cooldown < 0) {
      error = "Enter a whole number of cooldown minutes.";
      return;
    }
    save("add_alert", { symbol: kind === "econ_release" ? release : symbol, kind, direction: isEventKind(kind) ? "above" : direction, level: usesLevel(kind) ? level : 0, recurring, cooldownMins: cooldown, regularOnly: regularOnly && !isEventKind(kind), expiresAt }).then((next) => {
      if (next) expires = "";
    });
  }
</script>

<div class="alerts">
  <header>
    <h2>Alerts</h2>
    <p>Set an alert for {symbol}. One-shot alerts fire once when crossed; rearm to use one again. Recurring alerts stay armed and fire again after a fresh crossing and the cooldown.</p>
    <AlertModeControls />
  </header>
  {#if blocked}
    <p class="hint">{blocked}</p>
  {:else}
  <form onsubmit={add}>
    {#if kind !== "econ_release"}<span class="symbol">{symbol}</span>{/if}
    <label>
      <span class="sr-only">Alert kind</span>
      <select bind:value={kind} disabled={busy}>
        <option value="price">Price</option>
        <option value="day_percent">Day move %</option>
        <option value="armed_percent">Move since armed %</option>
        <option value="trail_percent">Trailing %</option>
        <option value="trail_amount">Trailing amount</option>
        <option value="earnings_days">Earnings in N days</option>
        <option value="dividend_days">Ex-dividend in N days</option>
        <option value="market_open">Market open</option>
        <option value="market_close">Market close</option>
        <option value="rel_volume">Relative volume</option>
        <option value="news">News headline</option>
        <option value="econ_release">Economic release</option>
      </select>
    </label>
    {#if kind === "econ_release"}
      <label>
        <span class="sr-only">Economic release</span>
        <select bind:value={release} disabled={busy}>
          {#each RELEASES as r (r.key)}<option value={r.key}>{r.name}</option>{/each}
        </select>
      </label>
    {/if}
    {#if !isEventKind(kind)}
      <label>
        <span class="sr-only">Alert direction</span>
        <select bind:value={direction} disabled={busy}>
          <option value="above">{labels[kind][0]}</option>
          <option value="below">{labels[kind][1]}</option>
        </select>
      </label>
    {/if}
    {#if usesLevel(kind)}
      <label class="level">
        <span class="sr-only">Alert {noun.toLowerCase()}</span>
        <input type="number" min="0" step={kind === "earnings_days" || kind === "dividend_days" || kind === "econ_release" ? "1" : "any"} placeholder={noun} required bind:value={level} disabled={busy} />
      </label>
      {#if levelUnit(kind)}
        <span class="currency">{levelUnit(kind)}</span>
      {:else if quote?.currency}
        <span class="currency">{quote.currency}</span>
      {/if}
    {/if}
    {#if canRecur(kind)}
      <label class="check"><input type="checkbox" bind:checked={recurring} disabled={busy} /> Recurring</label>
    {/if}
    {#if recurring && canRecur(kind)}
      <label class="check">
        <input class="cooldown" type="number" min="0" step="1" aria-label="Cooldown minutes" bind:value={cooldownMins} disabled={busy} /> min cooldown
      </label>
    {/if}
    {#if !isEventKind(kind)}
      <label class="check"><input type="checkbox" bind:checked={regularOnly} disabled={busy} /> Regular session only</label>
    {/if}
    <label class="check">Expires <input class="when" type="datetime-local" aria-label="Alert expiry" bind:value={expires} disabled={busy} /></label>
    <button class="btn primary" type="submit" disabled={busy}>Add alert</button>
  </form>
  {/if}
  {#if !blocked}
    <AiAsk label="Describe an alert" placeholder="e.g. tell me when NVDA crosses 150 or RSI drops under 30" system={alertPrompt()} parse={parseAlerts} onfill={(list) => (aiAlerts = list)} />
    {#if aiAlerts.length}
      <ul class="ai" aria-label="Alerts suggested by AI">
        {#each aiAlerts as a, i (i)}
          {@const what = `${a.symbol ?? symbol}: ${a.type === "condition" ? a.expr : alertSummary({ kind: a.kind, direction: a.direction, level: a.level, reference: null })}`}
          <li>
            <span>{what}{a.type === "condition" ? " (indicator alert)" : a.kind === "price" ? ` (${a.direction === "above" ? "at or above" : "at or below"})` : ""}</span>
            <button type="button" class="btn" title="Fill the alert form with this; nothing is added until you press Add" aria-label={`Fill the form with ${what}`} onclick={() => useAi(a)}>Fill form</button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <p class="hint">Armed symbols are checked about every 15 seconds while tickr is running, even with the window closed. The first price after arming or restarting establishes a baseline; trailing alerts check a stop reached while tickr was closed. Allow tickr notifications in your system settings. Economic release alerts fire once per release, the chosen minutes before it, using US release times from Yahoo's economic calendar; a release listed without a time alerts as if it came out at the 9:30 ET market open. Click an alert notification while it is on screen, or the tray icon while it shows the orange dot, to open that alert's chart.</p>
  {#if alerts.length}
    <div class="filters jelly" role="group" aria-label="Filter alerts">
      {#each ALERT_FILTERS as f (f.key)}
        <button type="button" class="btn" aria-pressed={filter === f.key} onclick={() => (filter = f.key)}>
          {f.label} <span class="count">{counts[f.key]}</span>
        </button>
      {/each}
    </div>
  {/if}
  {#if !shown.length}
    <div class="empty" in:paneIn>{emptyMessage(filter)}</div>
  {:else}
    <ul aria-label="Saved price alerts">
      {#each shown as alert (alert.id)}
        {@const status = alertStatus(alert)}
        {@const fired = triggerInfo(alert)}
        {@const label = `${alert.symbol} ${alertSummary(alert)} alert`}
        <li>
          <div class="details">
            {#if alert.kind === "econ_release"}
              <span class="symbol">{alert.symbol}</span>
            {:else}
              <button class="ticker" type="button" title={`Open ${alert.symbol} chart`} aria-label={`Open ${alert.symbol} chart`} onclick={() => onopen(alert.symbol)}>{alert.symbol}</button>
            {/if}
            {#if editingId === alert.id}
              <form class="edit" onsubmit={(e) => saveEdit(e, alert)}>
                {#if !isEventKind(alert.kind)}
                  <label>
                    <span class="sr-only">Direction for {label}</span>
                    <select bind:value={editDirection} disabled={busy}>
                      <option value="above">{labels[alert.kind][0]}</option>
                      <option value="below">{labels[alert.kind][1]}</option>
                    </select>
                  </label>
                {/if}
                <label class="level">
                  <span class="sr-only">{levelNoun(alert.kind)} for {label}</span>
                  <input type="number" min="0" step="any" required bind:value={editLevel} disabled={busy} />
                </label>
                {#if levelUnit(alert.kind)}<span class="currency">{levelUnit(alert.kind)}</span>{/if}
                <button class="btn primary" type="submit" disabled={busy}>Save</button>
                <button type="button" class="btn" disabled={busy} onclick={cancelEdit}>Cancel</button>
              </form>
            {:else}
              <span>{alertSummary(alert)}</span>
            {/if}
            {#if dormancy(alert, now) === "snoozed"}<span class="tag">Snoozed until {fireTime(alert.snooze_until!)}</span>{/if}
            {#if alert.expires_at != null}<span class="tag">{dormancy(alert, now) === "expired" ? "Expired" : "Expires"} {fireTime(alert.expires_at)}</span>{/if}
            {#if alert.recurring}<span class="tag">Recurring, {alert.cooldown_mins} min cooldown</span>{/if}
            {#if alert.regular_only}<span class="tag">Regular only</span>{/if}
            <span class="status {status}">{status === "armed" ? "Armed" : status === "triggered" ? "Triggered" : "Paused"}</span>
            {#if fired}
              <span class="fired">
                {fired.label}{#if fired.price}{" "}at <strong>{fired.price}</strong>{/if} on <time datetime={new Date(alert.triggered_at! * 1000).toISOString()}>{fired.time}</time>
              </span>
            {/if}
          </div>
          <div class="actions">
            {#if alert.enabled}
              <SnoozeMenu until={alert.snooze_until} disabled={busy} label={`Snooze ${label}`} onsnooze={(until) => save("snooze_alert", { id: alert.id, until })} />
            {/if}
            <div class="btn-group">
              <button class="btn icon" title={toggleLabel(status)} disabled={busy} onclick={() => save("set_alert_enabled", { id: alert.id, enabled: !alert.enabled })}
                aria-label={`${toggleLabel(status)} ${label}`}><Icon name={status === "armed" ? "pause" : "play"} /></button>
              {#if usesLevel(alert.kind)}
                <button class="btn icon" title="Edit" disabled={busy || editingId === alert.id} onclick={() => startEdit(alert)} aria-label={`Edit ${label}`}><Icon name="edit" /></button>
              {/if}
              <button class="btn icon" title="Duplicate" disabled={busy} onclick={() => duplicate(alert)} aria-label={`Duplicate ${label}`}><Icon name="copy" /></button>
              <button class="btn icon danger" title="Delete" disabled={busy} onclick={() => save("delete_alert", { id: alert.id })}
                aria-label={`Delete ${label}`}><Icon name="trash" /></button>
            </div>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
  <ChartAlerts {symbol} {interval} {drawings} bind:expr={chartExpr} />
  {#if notesOf(drawings).length}
    <section aria-label="Notes">
      <h3>Notes on {symbol}</h3>
      <ul class="notes">
        {#each notesOf(drawings) as n (n.id)}
          <li><button type="button" title="Show on the chart" onclick={() => onnote?.(n.id)}><span class="dot" style:background={n.color || "var(--accent)"}></span>{noteTitle(n.text)}<span class="when">{n.edited ? stamp(n.edited, { year: "numeric", month: "numeric", day: "numeric" }) : ""}</span></button></li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .alerts { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 14px 10px 8px 4px; }
  h3 { margin: 16px 0 8px; font-size: 13px; }
  .notes { margin: 0; padding: 0; list-style: none; }
  ul.ai { margin: 0 0 8px; }
  ul.ai li { padding: 6px 0; }
  .notes button { display: flex; align-items: center; gap: 6px; width: 100%; text-align: left; }
  .notes .dot { flex: none; width: 8px; height: 8px; border-radius: 50%; }
  .notes .when { margin-left: auto; color: var(--muted); font-size: 11px; }
  h2 { margin: 0 0 6px; font-size: 16px; font-weight: 600; }
  p { margin: 0; color: var(--muted); }
  form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 16px 0 10px; }
  .symbol { font-weight: 600; }
  .currency, .hint, .status, .tag { color: var(--muted); font-size: 12px; }
  .check { display: flex; align-items: center; gap: 5px; font-size: 12px; color: var(--muted); }
  .check input { width: auto; }
  .check .cooldown { width: 60px; }
  .when { width: auto; }
  .level { flex: 1; min-width: 90px; max-width: 180px; }
  input { width: 100%; }
  input, select, button { font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--faint); border-radius: 6px; padding: 3px 9px; }
  button { cursor: pointer; }
  button:disabled { opacity: 0.5; cursor: default; }
  .hint { max-width: 640px; line-height: 1.5; }
  .error { color: var(--down); margin: 8px 0; }
  .empty { color: var(--muted); padding: 35px 0; text-align: center; }
  ul { list-style: none; margin: 18px 0 0; padding: 0; }
  li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; padding: 12px 0; border-bottom: 1px solid var(--grid); }
  .details, .actions { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
  .details { font-variant-numeric: tabular-nums; }
  .filters { display: flex; flex-wrap: wrap; gap: 6px; margin: 16px 0 0; }
  .count { opacity: 0.75; font-variant-numeric: tabular-nums; }
  .ticker { font-weight: 600; padding: 2px 6px; background: none; border-color: transparent; color: var(--accent); }
  .ticker:hover { border-color: var(--faint); }
  .edit { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; }
  .status.armed { color: var(--up); }
  .status.triggered { color: var(--down); }
  .fired { flex-basis: 100%; font-size: 12px; color: var(--muted); }
  .fired strong { color: var(--text); }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
