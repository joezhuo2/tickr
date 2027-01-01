<script lang="ts">
  import Icon from "../ui/Icon.svelte";
  import SnoozeMenu from "./SnoozeMenu.svelte";
  import { PRESETS, combine, live, type ChartAlert, type LineSpec, type ZoneSpec } from "../lib/alerts/chartAlerts";
  import { check } from "../lib/options/strategy";
  import { localInputToEpoch } from "../lib/alerts/snooze";
  import { addChartAlert, chartAlerts, setChartAlerts } from "../lib/alerts/chartAlertStore.svelte";
  import { inBackground } from "../lib/alerts/chartAlertSchedule";
  import { fireTime } from "../lib/alerts/alerts";
  import { lineLabel, lineName, lineOf, zoneLabel, zoneName, zoneOf } from "../lib/alerts/lineAlertLink";
  import type { Drawing } from "../lib/types";

  let { symbol, interval, drawings, expr = $bindable(PRESETS[0].expr) }: { symbol: string; interval: string; drawings: Drawing[]; expr?: string } = $props();

  let lineId = $state("");
  let direction = $state<"above" | "below">("above");
  let error = $state<string | null>(null);
  let parts = $state<string[]>([]);
  let join = $state<"and" | "or">("and");
  let expires = $state("");
  let zoneId = $state("");
  let zoneOn = $state<"enter" | "exit">("enter");

  const lines = $derived(drawings.flatMap((d) => { const line = lineOf(d); return line ? [{ d, line }] : []; }));
  const zones = $derived(drawings.flatMap((d) => { const zone = zoneOf(d); return zone ? [{ d, zone }] : []; }));
  const KIND_NAMES: Partial<Record<Drawing["kind"], string>> = { trend: "Trend", ray: "Ray", hline: "Level", hray: "Horizontal ray" };

  function add(label: string, condition: string | null, line: LineSpec | null, drawing: number | null = null, zone: ZoneSpec | null = null) {
    const expiresAt = expires ? localInputToEpoch(expires) : null;
    if (expires && (expiresAt == null || expiresAt <= Date.now() / 1000)) { error = "Pick an expiry in the future"; return; }
    const r = addChartAlert(symbol, interval, label, condition, line, expiresAt, null, drawing, zone);
    error = "error" in r ? r.error : null;
    if (!("error" in r)) { parts = []; expires = ""; }
  }

  function addCondition() {
    const c = expr.trim();
    error = c ? check(c) : "Enter a condition";
    if (!error) parts = [...parts, c];
  }

  function addCombined() {
    const text = combine([...parts, expr.trim()], join);
    add(text, text, null);
  }

  function addLine() {
    const l = lines.find((x) => String(x.d.id) === lineId);
    if (!l) { error = "Pick a trendline, ray or level drawn on this symbol"; return; }
    add(lineLabel(direction, l.line), null, { ...l.line, direction }, l.d.id);
  }

  function addZone() {
    const z = zones.find((x) => String(x.d.id) === zoneId);
    if (!z) { error = "Pick a box or channel drawn on this symbol"; return; }
    add(zoneLabel(zoneOn, z.zone), null, null, z.d.id, { ...z.zone, on: zoneOn });
  }

  function patch(id: number, change: Partial<ChartAlert>) {
    setChartAlerts(chartAlerts.list.map((a) => (a.id === id ? { ...a, ...change } : a)));
  }
</script>

<section aria-label="Chart alerts">
  <h3>Indicator and drawing alerts</h3>
  <form onsubmit={(e) => { e.preventDefault(); addCombined(); }}>
    <select aria-label="Condition preset" onchange={(e) => { if (e.currentTarget.value) expr = e.currentTarget.value; }}>
      {#each PRESETS as p}<option value={p.expr}>{p.label}</option>{/each}
    </select>
    <input class="expr" aria-label="Condition" maxlength="200" spellcheck="false" bind:value={expr} />
    <button type="submit" class="btn">Add for {symbol} {interval}</button>
  </form>
  <form onsubmit={(e) => { e.preventDefault(); addCondition(); }}>
    <select aria-label="Join conditions with" bind:value={join}>
      <option value="and">All conditions (AND)</option>
      <option value="or">Any condition (OR)</option>
    </select>
    <button type="submit" class="btn">Add another condition</button>
    <label class="muted">Expires <input type="datetime-local" aria-label="Chart alert expiry" bind:value={expires} /></label>
  </form>
  {#if parts.length}
    <ul aria-label="Conditions so far">
      {#each parts as p, i (i)}
        <li><code>{p}</code><button type="button" class="btn icon" title="Remove condition" aria-label={`Remove condition ${p}`} onclick={() => (parts = parts.filter((_, j) => j !== i))}><Icon name="close" /></button></li>
      {/each}
    </ul>
  {/if}
  <form onsubmit={(e) => { e.preventDefault(); addLine(); }}>
    <select aria-label="Trendline" bind:value={lineId} disabled={!lines.length}>
      <option value="">{lines.length ? "Trendline, ray or level" : "No trendlines or levels on this symbol"}</option>
      {#each lines as l (l.d.id)}<option value={String(l.d.id)}>{KIND_NAMES[l.d.kind]} {lineName(l.line)}</option>{/each}
    </select>
    <select aria-label="Break direction" bind:value={direction}>
      <option value="above">Close crosses above</option>
      <option value="below">Close crosses below</option>
    </select>
    <button type="submit" class="btn" disabled={!lines.length}>Add line alert</button>
  </form>
  <form onsubmit={(e) => { e.preventDefault(); addZone(); }}>
    <select aria-label="Box or channel" bind:value={zoneId} disabled={!zones.length}>
      <option value="">{zones.length ? "Box or channel" : "No boxes or channels on this symbol"}</option>
      {#each zones as z (z.d.id)}<option value={String(z.d.id)}>{zoneName(z.zone)}</option>{/each}
    </select>
    <select aria-label="Enter or exit" bind:value={zoneOn}>
      <option value="enter">Close enters</option>
      <option value="exit">Close exits</option>
    </select>
    <button type="submit" class="btn" disabled={!zones.length}>Add zone alert</button>
  </form>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <p class="hint">Conditions use the Strategy syntax (sma, ema, rsi, atr, vwap, crosses_above, crosses_below, and comparisons such as close > 200). Use Add another condition to join several with AND or OR. They are checked each time the chart refreshes while this symbol and candle interval are on the main chart, and fire once. Turn on Settings, Chart, "Check indicator and drawing alerts in the background" to check every symbol and interval while tickr runs, even with the window hidden. A line alert follows its drawing: moving or editing the line updates the alert, and deleting the drawing pauses the alert at its last line and marks it "drawing deleted". A zone alert fires when a candle closes inside a box's price range or a channel after closing outside it (enters), or the reverse (exits), and follows its drawing the same way. Line alerts saved before this version keep their fixed line.</p>
  {#if chartAlerts.list.length}
    <ul aria-label="Saved chart alerts">
      {#each chartAlerts.list as a (a.id)}
        {@const now = Date.now() / 1000}
        {@const armed = a.enabled && !(a.expires_at != null && a.expires_at <= now)}
        <li>
          <div class="details">
            <strong>{a.symbol}</strong> <span class="muted">{a.interval}</span> {a.label}
            <span class="muted">{#if a.expires_at != null && a.expires_at <= now}Expired {fireTime(a.expires_at)}{:else if a.enabled && !live(a, now)}Snoozed until {fireTime(a.snooze_until!)}{:else if a.enabled}Armed{:else if a.fired_at != null}Triggered {fireTime(a.fired_at)}{:else}Paused{/if}</span>
            {#if a.enabled && a.expires_at != null && a.expires_at > now}<span class="muted">Expires {fireTime(a.expires_at)}</span>{/if}
            {#if a.enabled}<span class="muted">{chartAlerts.background && inBackground(a) ? "Checked in the background" : "Checked only on screen"}</span>{/if}
          </div>
          {#if a.enabled}<SnoozeMenu until={a.snooze_until ?? null} label={`Snooze ${a.symbol} ${a.label}`} onsnooze={(until) => patch(a.id, { snooze_until: until })} />{/if}
          <button type="button" class="btn icon" title={armed ? "Pause" : "Rearm"} aria-label={`${armed ? "Pause" : "Rearm"} ${a.symbol} ${a.label}`} onclick={() => patch(a.id, armed ? { enabled: false } : { enabled: true, snooze_until: null, expires_at: a.expires_at != null && a.expires_at <= now ? null : a.expires_at })}><Icon name={armed ? "pause" : "play"} /></button>
          <button type="button" class="btn icon danger" title="Delete" aria-label={`Delete ${a.symbol} ${a.label}`} onclick={() => setChartAlerts(chartAlerts.list.filter((x) => x.id !== a.id))}><Icon name="trash" /></button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  section { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--faint); }
  h3 { margin: 0 0 8px; font-size: 13px; }
  form { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 6px; }
  .expr { flex: 1; min-width: 220px; font-family: var(--font-mono); }
  .hint, .muted { color: var(--muted); font-size: 12px; }
  .error { color: var(--down); font-size: 12px; }
  ul { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 4px; }
  li { display: flex; align-items: center; gap: 8px; font-size: 12px; }
  .details { flex: 1; display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
</style>
