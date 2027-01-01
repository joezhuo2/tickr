import { invoke } from "@tauri-apps/api/core";
import { importText } from "../../lib/chart/tickImport";
import type { DataProvider } from "../../lib/types";

type BarImport = { symbol: string; interval: string; bars?: number | null; first?: number | null; last?: number | null };

export function createData() {
  let market = $state<DataProvider>({ provider: "yahoo", feed: "iex", has_keys: false, stream: { kind: "off" } });
  let keyId = $state("");
  let secret = $state("");
  let marketBusy = $state(false);
  let marketStatus = $state<{ text: string; ok: boolean } | null>(null);

  async function marketAction(action: "save" | "test" | "clear") {
    marketBusy = true;
    marketStatus = null;
    try {
      if (action === "test") {
        await invoke("test_alpaca");
        marketStatus = { text: "Connection successful.", ok: true };
      } else {
        market = action === "clear"
          ? await invoke<DataProvider>("clear_alpaca_keys")
          : await invoke<DataProvider>("set_data_provider", { provider: market.provider, feed: market.feed, keyId, secret });
        keyId = "";
        secret = "";
        marketStatus = { text: "Saved.", ok: true };
      }
    } catch (e) {
      marketStatus = { text: String(e), ok: false };
    } finally {
      marketBusy = false;
    }
  }
  let barImports = $state<BarImport[]>([]);
  let importStatus = $state("");
  let importError = $state(false);
  let importBusy = $state(false);

  async function loadBarImports() {
    try {
      barImports = (await invoke<BarImport[]>("list_bar_imports")) ?? [];
    } catch (e) {
      console.warn("list imports", e);
    }
  }
  void loadBarImports();

  async function importBars(files: File[]) {
    if (importBusy || !files.length) return;
    importBusy = true;
    importError = false;
    const done: string[] = [];
    const failed: string[] = [];
    for (const file of files) {
      importStatus = `Importing ${file.name}…`;
      try {
        const r = await invoke<{ symbol: string; interval: string; bars: number }>("import_bars", { name: file.name, text: await importText(file) });
        done.push(`${r.symbol} ${r.interval} (${r.bars.toLocaleString()} candles)`);
      } catch (e) {
        failed.push(`${file.name}: ${e}`);
      }
    }
    await loadBarImports();
    importError = failed.length > 0;
    importStatus = [done.length ? `Imported ${done.join(", ")}.` : "", ...failed].filter(Boolean).join(" ");
    importBusy = false;
  }

  async function removeBarImport(item: BarImport) {
    try {
      await invoke("delete_bar_import", { symbol: item.symbol, interval: item.interval });
      importStatus = `Removed ${item.symbol} ${item.interval}`;
      importError = false;
    } catch (e) {
      importStatus = String(e);
      importError = true;
    }
    await loadBarImports();
  }

  let historyStatus = $state("");
  let historyError = $state(false);

  async function clearHistory() {
    try {
      await invoke("clear_bar_cache");
      historyStatus = "Cleared";
      historyError = false;
    } catch (e) {
      historyStatus = String(e);
      historyError = true;
    }
  }

  let secEmail = $state("");
  let secStatus = $state<{ text: string; ok: boolean } | null>(null);

  async function saveSecEmail() {
    try {
      secEmail = await invoke<string>("set_sec_email", { email: secEmail });
      secStatus = { text: secEmail ? "Saved" : "SEC filings are off", ok: true };
    } catch (e) {
      secStatus = { text: String(e), ok: false };
    }
  }

  function load() {
    invoke<string>("get_sec_email").then((e) => (secEmail = e)).catch(console.warn);
    invoke<DataProvider>("get_data_provider").then((c) => (market = c)).catch((e) => (marketStatus = { text: String(e), ok: false }));
  }

  return {
    get provider() { return market; },
    get keyId() { return keyId; },
    set keyId(next) { keyId = next; },
    get secret() { return secret; },
    set secret(next) { secret = next; },
    get busy() { return marketBusy; },
    get status() { return marketStatus; },
    run: marketAction,
    get barImports() { return barImports; },
    get importStatus() { return importStatus; },
    get importError() { return importError; },
    get importBusy() { return importBusy; },
    importBars,
    removeBarImport,
    get historyStatus() { return historyStatus; },
    get historyError() { return historyError; },
    clearHistory,
    get secEmail() { return secEmail; },
    set secEmail(next) { secEmail = next; },
    get secStatus() { return secStatus; },
    saveSecEmail,
    load,
  };
}
