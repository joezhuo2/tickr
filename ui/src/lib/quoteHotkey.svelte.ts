import { invoke } from "@tauri-apps/api/core";
import { accelerator } from "./hotkey";

export const quoteKey = $state({ hotkey: "", recording: false, error: null as string | null });

export function loadQuoteHotkey() {
  invoke<string>("get_quote_hotkey").then((h) => (quoteKey.hotkey = h)).catch(console.warn);
}

export async function saveQuoteHotkey(next: string) {
  quoteKey.recording = false;
  try {
    quoteKey.hotkey = await invoke<string>("set_quote_hotkey", { hotkey: next });
    quoteKey.error = null;
  } catch (e) {
    quoteKey.error = String(e);
  }
}

export function recordQuoteKey(e: KeyboardEvent): boolean {
  if (!quoteKey.recording) return false;
  e.preventDefault();
  e.stopPropagation();
  if (e.key === "Escape") quoteKey.recording = false;
  else if (e.key === "Backspace" || e.key === "Delete") void saveQuoteHotkey("");
  else {
    const accel = accelerator(e);
    if (accel) void saveQuoteHotkey(accel);
  }
  return true;
}
