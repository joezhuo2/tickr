import { invoke } from "@tauri-apps/api/core";
import type { TrayOptions } from "../../lib/types";
import { cssToHex } from "../../lib/ui/color";
import { type Custom, saveCustom } from "../../lib/ui/display";
import type { Workspace } from "../state/workspace.svelte";

export function createDisplay(app: Workspace) {
  let picking = $state<string | null>(null);

  function tokenColor(name: string): string {
    void app.settings.custom;
    return app.settings.custom.colors[name] || cssToHex(getComputedStyle(document.documentElement).getPropertyValue(`--${name}`));
  }

  function setToken(name: string, hex: string) {
    const colors = { ...app.settings.custom.colors };
    if (hex) colors[name] = hex;
    else delete colors[name];
    setCustom({ colors });
  }

  function setCustom(change: Partial<Custom>) {
    app.settings.custom = { ...app.settings.custom, ...change };
    saveCustom(app.settings.custom);
  }

  function shown(kind: "main" | "sub") {
    void app.settings.custom;
    return app.settings.custom[kind] || getComputedStyle(document.documentElement).getPropertyValue(kind === "main" ? "--accent" : "--bg").trim();
  }

  let displayError = $state<string | null>(null);
  let displayBusy = $state(false);
  async function saveDisplay(command: string, args: Record<string, string | number>, apply: () => void) {
    displayBusy = true;
    displayError = null;
    try {
      await invoke(command, args);
      apply();
    } catch (e) {
      displayError = String(e);
    } finally {
      displayBusy = false;
    }
  }

  let trayOptions = $state<TrayOptions | null>(null);
  invoke<TrayOptions>("get_tray_options").then((t) => (trayOptions = t)).catch(console.warn);

  function saveTray(change: Partial<TrayOptions>) {
    if (!trayOptions) return;
    trayOptions = { ...trayOptions, ...change };
    invoke("set_tray_mode", { mode: trayOptions.tray_mode, rotateSecs: trayOptions.tray_rotate_secs }).catch(console.warn);
  }

  return {
    get picking() { return picking; },
    set picking(next) { picking = next; },
    tokenColor,
    setToken,
    setCustom,
    shown,
    get error() { return displayError; },
    get busy() { return displayBusy; },
    save: saveDisplay,
    get tray() { return trayOptions; },
    set tray(next) { trayOptions = next; },
    saveTray,
  };
}
