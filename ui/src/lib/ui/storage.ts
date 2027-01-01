export const local: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => localStorage.removeItem(key),
};

export function saveError(full: string): string {
  try {
    localStorage.setItem("tickr.probe", "1");
    localStorage.removeItem("tickr.probe");
    return full;
  } catch (e) {
    return (e as Error).name === "QuotaExceededError" ? full : "Not saved: tickr cannot use its storage. Restart tickr, then try again.";
  }
}

export function stored(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function store(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* storage unavailable */ }
}
