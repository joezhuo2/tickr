import { invoke } from "@tauri-apps/api/core";
import type { ConnectionsReport, ServiceStatus } from "../../lib/types";

export function createConnections() {
  let connections = $state<ConnectionsReport | null>(null);
  let connectionError = $state("");
  let connectionNow = $state(Math.floor(Date.now() / 1000));
  let retrying = $state<Record<string, boolean>>({});
  let copyStatus = $state("");
  let copyError = $state(false);

  async function loadConnections() {
    try {
      connections = await invoke<ConnectionsReport>("get_connections");
      connectionNow = Math.floor(Date.now() / 1000);
      connectionError = "";
    } catch (e) {
      connectionError = String(e);
    }
  }

  async function retryConnection(service: ServiceStatus["id"]) {
    retrying[service] = true;
    connectionError = "";
    try {
      connections = await invoke<ConnectionsReport>("retry_connection", { service });
      connectionNow = Math.floor(Date.now() / 1000);
    } catch (e) {
      connectionError = String(e);
    } finally {
      retrying[service] = false;
    }
  }

  async function copyDiagnostics() {
    copyStatus = "";
    copyError = false;
    try {
      await navigator.clipboard.writeText(await invoke<string>("get_diagnostics"));
      copyStatus = "Copied";
    } catch (e) {
      copyStatus = String(e);
      copyError = true;
    }
  }

  let crashStatus = $state("");

  async function clearCrashes() {
    try {
      await invoke("clear_crash_reports");
      crashStatus = "Cleared";
    } catch (e) {
      crashStatus = String(e);
    }
  }

  return {
    get report() { return connections; },
    get error() { return connectionError; },
    get now() { return connectionNow; },
    get retrying() { return retrying; },
    get copyStatus() { return copyStatus; },
    get copyError() { return copyError; },
    load: loadConnections,
    retry: retryConnection,
    copyDiagnostics,
    get crashStatus() { return crashStatus; },
    clearCrashes,
  };
}
