import { invoke } from "@tauri-apps/api/core";
import type { BackupSchedule, BackupScheduleStatus } from "../../lib/types";
import { applyLocal, collectLocal, parseLocal, withLocal } from "../../lib/ui/backupLocal";
import { saveBlob } from "../../lib/ui/download";
import { importNote, keepImportNote, skippedNote } from "../../lib/ui/importNote";
import { local } from "../../lib/ui/storage";

export function createBackup() {
  let backupStatus = $state(importNote);
  let backupError = $state(!!importNote);
  let pendingImport = $state<string | null>(null);

  async function exportBackup() {
    backupStatus = "";
    backupError = false;
    try {
      const text = withLocal(await invoke<string>("export_settings"), local);
      saveBlob(new Blob([text], { type: "application/json" }), `tickr-backup-${new Date().toISOString().slice(0, 10)}.json`);
      backupStatus = "Exported";
    } catch (e) {
      backupStatus = String(e);
      backupError = true;
    }
  }

  async function chooseBackup(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    backupStatus = "";
    backupError = false;
    if (!file) return;
    try {
      pendingImport = await file.text();
    } catch (err) {
      backupStatus = String(err);
      backupError = true;
    }
  }

  async function importBackup() {
    const text = pendingImport;
    pendingImport = null;
    let undo: (() => void) | undefined;
    try {
      undo = applyLocal(local, parseLocal(text ?? ""));
      keepImportNote(skippedNote(await invoke<string[] | null>("import_settings", { text })));
      sessionStorage.setItem("tickr-reload-state", "1");
      location.reload();
    } catch (e) {
      undo?.();
      backupStatus = e instanceof SyntaxError ? "That file is not a tickr backup." : e instanceof Error ? e.message : String(e);
      backupError = true;
    }
  }

  let schedule = $state<BackupScheduleStatus | null>(null);
  let scheduleError = $state("");
  invoke<BackupScheduleStatus>("get_backup_schedule").then((s) => (schedule = s)).catch(console.warn);

  async function saveSchedule(change: Partial<BackupSchedule>) {
    if (!schedule) return;
    const next = { ...schedule.schedule, ...change };
    schedule = { ...schedule, schedule: next };
    try {
      schedule = await invoke<BackupScheduleStatus>("set_backup_schedule", { schedule: next });
      scheduleError = "";
    } catch (e) {
      scheduleError = String(e);
    }
  }

  async function backupNow() {
    try {
      await invoke("set_backup_local", { local: collectLocal(local) }).catch(console.warn);
      schedule = await invoke<BackupScheduleStatus>("run_backup_now");
      scheduleError = "";
    } catch (e) {
      scheduleError = String(e);
    }
  }

  return {
    get status() { return backupStatus; },
    get error() { return backupError; },
    get pendingImport() { return pendingImport; },
    set pendingImport(next) { pendingImport = next; },
    download: exportBackup,
    choose: chooseBackup,
    restore: importBackup,
    get schedule() { return schedule; },
    get scheduleError() { return scheduleError; },
    saveSchedule,
    runNow: backupNow,
  };
}
