export type Loaded<T> = { value: T } | { error: string };

export function latestLoader<T>(fetch: (key: string) => Promise<T>, ttl: number, now: () => number = Date.now) {
  const cache = new Map<string, { at: number; value: T }>();
  let busy = false;
  let wanted: { key: string; done: (r: Loaded<T>) => void } | null = null;

  const cached = (key: string): T | undefined => {
    const hit = cache.get(key);
    return hit && now() - hit.at < ttl ? hit.value : undefined;
  };

  async function run() {
    if (busy || !wanted) return;
    const { key } = wanted;
    const hit = cached(key);
    if (hit !== undefined) {
      const w = wanted;
      wanted = null;
      w.done({ value: hit });
      return;
    }
    busy = true;
    let r: Loaded<T>;
    try {
      const value = await fetch(key);
      cache.set(key, { at: now(), value });
      r = { value };
    } catch (e) {
      r = { error: String(e) };
    }
    busy = false;
    if (wanted?.key === key) {
      const w = wanted;
      wanted = null;
      w.done(r);
    }
    void run();
  }

  return {
    cached,
    want(key: string, done: (r: Loaded<T>) => void) {
      wanted = { key, done };
      void run();
    },
    cancel() {
      wanted = null;
    },
  };
}
