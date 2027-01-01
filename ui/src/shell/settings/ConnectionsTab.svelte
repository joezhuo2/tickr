<script lang="ts">
  import { invoke } from "@tauri-apps/api/core";
  import { ago } from "../../lib/format";
  import type { Sections } from "./sections";

  let { s }: { s: Sections } = $props();

  const connectionStates = { ok: "OK", error: "Error", unknown: "Not checked", off: "Off" };
</script>

<h3>Connections</h3>
{#if s.connections.report}
  {#each s.connections.report.services as service (service.id)}
    <div class="row">
      <span>{service.label}</span>
      <span class="connection-state" class:ok={service.state === "ok"} class:error={service.state === "error"}>{connectionStates[service.state]}</span>
      {#if service.state !== "off"}
        <button class="link" disabled={s.connections.retrying[service.id]} onclick={() => s.connections.retry(service.id)} aria-label={`Retry ${service.label}`}>{s.connections.retrying[service.id] ? "Retrying…" : "Retry"}</button>
      {/if}
    </div>
    <p class="hint">{service.last_ok ? `Last success ${ago(service.last_ok, s.connections.now)}` : "No success yet"}</p>
    {#if service.state === "error" && service.last_error}
      <p class="hint error connection-error">{service.last_error}</p>
    {/if}
  {/each}
  <p class="hint">tickr {s.connections.report.app_version} · {s.connections.report.os}</p>
{/if}
{#if s.connections.error}<p class="hint error" role="status">{s.connections.error}</p>{/if}
<button class="link" onclick={s.connections.copyDiagnostics}>Copy diagnostics</button>
<p class="hint" class:error={s.connections.copyError} role="status">{s.connections.copyStatus}</p>
{#if s.connections.report}
  <label class="row">
    <span>Save crash reports</span>
    <input type="checkbox" checked={s.connections.report.save_crash_reports} onchange={(e) => { const enabled = e.currentTarget.checked; if (s.connections.report) s.connections.report.save_crash_reports = enabled; invoke("set_save_crash_reports", { enabled }).catch(console.warn); }} />
  </label>
  <p class="hint">Off by default. Writes panics and UI errors to a crashes folder in the log folder (newest 10 kept). Nothing is uploaded; Copy diagnostics includes the latest one.</p>
  <button class="link" onclick={s.connections.clearCrashes}>Clear crash reports</button>
  <p class="hint" role="status">{s.connections.crashStatus}</p>
{/if}
