import { invoke } from "@tauri-apps/api/core";
import type { Keybinds } from "../../lib/types";
import { accelerator } from "../../lib/ui/hotkey";
import { type Action, actionFor, bindKey, type Category, DEFAULT_KEYBINDS, groupActions, latinKey, rebind } from "../../lib/ui/keybinds";
import { loadQuoteHotkey, recordQuoteKey } from "../../lib/ui/quoteHotkey.svelte";
import type { Workspace } from "../state/workspace.svelte";

export const KEY_GROUPS = groupActions();

export function createHotkeys(app: Workspace) {
  let recording = $state<"hotkey" | Action | null>(null);
  loadQuoteHotkey();

  function saveKeybinds(next: Keybinds) {
    recording = null;
    app.settings.keybinds = next;
    invoke("set_keybinds", { keybinds: next }).catch(console.warn);
  }

  function resetKeybinds() {
    saveKeybinds({ ...DEFAULT_KEYBINDS });
    if (app.settings.hotkey !== app.settings.defaultHotkey) saveHotkey(app.settings.defaultHotkey);
  }

  async function saveHotkey(next: string) {
    recording = null;
    try {
      app.settings.hotkey = await invoke<string>("set_hotkey", { hotkey: next });
      app.settings.hotkeyError = null;
    } catch (e) {
      app.settings.hotkeyError = String(e);
    }
  }

  function onKey(e: KeyboardEvent) {
    if (recordQuoteKey(e)) return;
    if (!recording) {
      if (e.defaultPrevented || e.repeat) return;
      if (e.key === "Escape") {
        e.preventDefault();
        app.panels.closeSettings();
        return;
      }
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]")) return;
      const key = bindKey(e);
      if (key && (actionFor(app.settings.keybinds, key) ?? actionFor(app.settings.keybinds, latinKey(e))) === "settings") {
        e.preventDefault();
        app.panels.closeSettings();
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") {
      recording = null;
      return;
    }
    if (recording === "hotkey") {
      const accel = accelerator(e);
      if (accel) saveHotkey(accel);
      return;
    }
    if (e.key === "Backspace" || e.key === "Delete") {
      saveKeybinds({ ...app.settings.keybinds, [recording]: "" });
      return;
    }
    const key = bindKey(e);
    if (key) saveKeybinds(rebind(app.settings.keybinds, recording, key));
  }
  let keyGroup = $state<Category>(KEY_GROUPS[0].id);
  const keys = $derived(KEY_GROUPS.find((g) => g.id === keyGroup) ?? KEY_GROUPS[0]);

  return {
    get recording() { return recording; },
    set recording(next) { recording = next; },
    reset: resetKeybinds,
    saveHotkey,
    onKey,
    get group() { return keyGroup; },
    set group(next) { keyGroup = next; },
    get keys() { return keys; },
  };
}
