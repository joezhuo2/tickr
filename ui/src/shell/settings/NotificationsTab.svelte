<script lang="ts">
  import { toHhmm } from "../../lib/alerts/quiet";
  import type { Sections } from "./sections";

  let { s }: { s: Sections } = $props();
</script>

<h3>Notifications</h3>
{#if s.notifications.quiet}
  <label class="row">
    <span>Do not disturb</span>
    <input type="checkbox" checked={s.notifications.quiet.dnd} onchange={(e) => s.notifications.save({ dnd: e.currentTarget.checked })} />
  </label>
  {#if s.notifications.quiet.dnd}
    <label class="row">
      <span>From</span>
      <input class="field" type="time" value={toHhmm(s.notifications.quiet.dnd_start)} onchange={(e) => s.notifications.saveTime("dnd_start", e.currentTarget.value)} />
    </label>
    <label class="row">
      <span>Until</span>
      <input class="field" type="time" value={toHhmm(s.notifications.quiet.dnd_end)} onchange={(e) => s.notifications.saveTime("dnd_end", e.currentTarget.value)} />
    </label>
  {/if}
  <p class="hint">Silences desktop notifications between these times, including overnight ranges. Alerts still check and show Triggered.</p>
  <label class="row">
    <span>Daily digest</span>
    <input type="checkbox" checked={s.notifications.quiet.digest} onchange={(e) => s.notifications.save({ digest: e.currentTarget.checked })} />
  </label>
  {#if s.notifications.quiet.digest}
    <label class="row">
      <span>Send at</span>
      <input class="field" type="time" value={toHhmm(s.notifications.quiet.digest_time)} onchange={(e) => s.notifications.saveTime("digest_time", e.currentTarget.value)} />
    </label>
  {/if}
  <p class="hint">One notification with the top watchlist movers, watchlist earnings in the next 5 days and alerts triggered in the last 24 hours. It uses your computer's time zone and follows Do not disturb.</p>
{:else}
  <p class="hint" class:error={!!s.notifications.error} role="status">{s.notifications.error || "Loading…"}</p>
{/if}
