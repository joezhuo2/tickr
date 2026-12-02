import { addRun, cleanRuns, makeRun, pinRun, RUNS_KEY, trimRuns, type RunEntry } from "./runLog";

function read(): unknown {
  try { return JSON.parse(localStorage.getItem(RUNS_KEY) ?? "null"); } catch { return null; }
}

export const runLog = $state<{ list: RunEntry[] }>({ list: cleanRuns(read()) });

addEventListener("storage", (e) => {
  if (e.key === RUNS_KEY) runLog.list = cleanRuns(read());
});

function save(list: RunEntry[]) {
  for (;;) {
    try {
      localStorage.setItem(RUNS_KEY, JSON.stringify(list));
      break;
    } catch {
      if (list.length <= 1) break;
      list = trimRuns(list, list.length - 1);
    }
  }
  runLog.list = list;
}

export function recordRun(o: Omit<Parameters<typeof makeRun>[0], "id" | "time">) {
  const time = Date.now();
  const next = addRun(runLog.list, makeRun({ ...o, id: Math.max(time, ...runLog.list.map((r) => r.id + 1)), time }));
  if (next !== runLog.list) save(next);
}

export function pinLoggedRun(id: number) {
  save(pinRun(runLog.list, id));
}

export function labelRun(id: number, label: string) {
  save(runLog.list.map((r) => (r.id === id ? { ...r, label: label.trim().slice(0, 80) || undefined } : r)));
}

export function deleteRun(id: number) {
  save(runLog.list.filter((r) => r.id !== id));
}

export function clearRuns() {
  save([]);
}
