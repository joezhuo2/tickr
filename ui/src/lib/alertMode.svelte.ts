import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { playAlertSound } from "./alertSound";

export interface AlertMode { paused: boolean; dnd: boolean; dnd_until: number | null }

export const alertMode = $state<AlertMode>({ paused: false, dnd: false, dnd_until: null });

export function muted(m: AlertMode, now = Date.now() / 1000): boolean {
  return m.dnd && (m.dnd_until == null || m.dnd_until > now);
}

function apply(m: AlertMode) {
  alertMode.paused = m.paused;
  alertMode.dnd = m.dnd;
  alertMode.dnd_until = m.dnd_until;
}

export async function setAlertMode(next: AlertMode) {
  apply(await invoke<AlertMode>("set_alert_mode", { paused: next.paused, dnd: next.dnd, dndUntil: next.dnd ? next.dnd_until : null }));
}

export function ackAlerts() {
  invoke("ack_alerts").catch(console.warn);
}

export function startAlertMode(): () => void {
  invoke<AlertMode>("get_alert_mode").then(apply).catch(console.warn);
  const un = listen<AlertMode>("alert-mode", (e) => apply(e.payload));
  const unSound = listen<{ sound: string }>("alert-fired", (e) => playAlertSound(e.payload.sound));
  const onFocus = () => ackAlerts();
  if (!document.hidden && document.hasFocus()) ackAlerts();
  window.addEventListener("focus", onFocus);
  return () => {
    window.removeEventListener("focus", onFocus);
    void un.then((f) => f());
    void unSound.then((f) => f());
  };
}
