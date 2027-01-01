<script lang="ts">
  import { ago } from "../../lib/format";
  import type { BackupSchedule } from "../../lib/types";
  import type { Sections } from "./sections";

  let { s }: { s: Sections } = $props();
</script>

<h3>Backup</h3>
<div class="row">
  <button class="link" onclick={s.backup.download}>Export</button>
  <label class="link">
    Import
    <input type="file" accept=".json,application/json" hidden onchange={s.backup.choose} />
  </label>
</div>
{#if s.backup.pendingImport !== null}
  <p class="hint" role="alert">Replace your settings, drawings and watchlists with this backup?</p>
  <div class="row">
    <button class="link" onclick={s.backup.restore}>Replace</button>
    <button class="link" onclick={() => (s.backup.pendingImport = null)}>Cancel</button>
  </div>
{/if}
<p class="hint" class:error={s.backup.error} role="status">{s.backup.status || "Saves settings, drawings, watchlists and alerts to a file. API keys are not included."}</p>
{#if s.backup.schedule}
  {@const sc = s.backup.schedule.schedule}
  <h3>Scheduled backup</h3>
  <label class="row">
    <span>Save automatically</span>
    <input type="checkbox" checked={sc.enabled} onchange={(e) => s.backup.saveSchedule({ enabled: e.currentTarget.checked })} />
  </label>
  <label class="row">
    <span>Folder</span>
    <input class="field" type="text" spellcheck="false" placeholder="C:\Users\you\OneDrive\tickr" value={sc.folder} onchange={(e) => s.backup.saveSchedule({ folder: e.currentTarget.value })} />
  </label>
  <label class="row">
    <span>How often</span>
    <select class="field" value={sc.every} onchange={(e) => s.backup.saveSchedule({ every: e.currentTarget.value as BackupSchedule["every"] })}>
      <option value="daily">Daily</option><option value="weekly">Weekly</option>
    </select>
  </label>
  <label class="row">
    <span>Files to keep</span>
    <input class="field" type="number" min="1" max="100" value={sc.keep} onchange={(e) => s.backup.saveSchedule({ keep: e.currentTarget.valueAsNumber || 7 })} />
  </label>
  <div class="row">
    <button class="link" disabled={!sc.folder} onclick={s.backup.runNow}>Back up now</button>
  </div>
  <p class="hint" class:error={!!s.backup.scheduleError} role="status">
    {s.backup.scheduleError || (s.backup.schedule.last_run ? `Last saved ${ago(s.backup.schedule.last_run, Math.floor(Date.now() / 1000))}. ` : "") + "Writes tickr-auto files to the folder, such as a OneDrive folder, and deletes the oldest beyond the number to keep. Drawing styles and other window-only data are included as of the last time the window was open."}
  </p>
{/if}
