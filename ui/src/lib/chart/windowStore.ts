type Store = Pick<Storage, "getItem" | "setItem">;

export function windowStore(chartWindow: boolean, local: () => Store, session: () => Store) {
  const own = (key: string) => `${key}.chartWindow`;
  const read = (store: () => Store, key: string): string | null => {
    try { return store().getItem(key); } catch { return null; }
  };
  const write = (store: () => Store, key: string, text: string) => {
    try { store().setItem(key, text); } catch { /* storage unavailable */ }
  };
  return {
    load(key: string): unknown {
      const text = (chartWindow ? read(session, key) ?? read(local, own(key)) : null) ?? read(local, key);
      try { return JSON.parse(text ?? "null"); } catch { return null; }
    },
    save(key: string, value: unknown) {
      const text = JSON.stringify(value);
      if (!chartWindow) return write(local, key, text);
      write(session, key, text);
      write(local, own(key), text);
    },
  };
}

export const perWindow = windowStore(typeof window !== "undefined" && !!window.__TICKR_CHART__, () => localStorage, () => sessionStorage);
