import { invoke } from "@tauri-apps/api/core";
import { toMinutes } from "../../lib/alerts/quiet";
import type { Quiet } from "../../lib/types";

export function createNotifications() {
  let quiet = $state<Quiet | null>(null);
  let quietError = $state("");
  invoke<Quiet>("get_quiet")
    .then((q) => (quiet = q))
    .catch((e) => (quietError = String(e)));

  function saveQuiet(change: Partial<Quiet>) {
    if (!quiet) return;
    quiet = { ...quiet, ...change };
    invoke("set_quiet", { quiet }).catch(console.warn);
  }

  function saveTime(key: "dnd_start" | "dnd_end" | "digest_time", value: string) {
    const minutes = toMinutes(value);
    if (minutes != null) saveQuiet({ [key]: minutes });
  }

  return {
    get quiet() { return quiet; },
    get error() { return quietError; },
    save: saveQuiet,
    saveTime,
  };
}
