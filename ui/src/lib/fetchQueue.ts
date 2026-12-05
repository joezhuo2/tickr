export function fetchQueue(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  const inflight = new Map<string, Promise<unknown>>();
  return function run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const hit = inflight.get(key);
    if (hit) return hit as Promise<T>;
    const p = (async () => {
      if (active < max) active++;
      else await new Promise<void>((resolve) => waiting.push(resolve));
      try {
        return await task();
      } finally {
        inflight.delete(key);
        const next = waiting.shift();
        if (next) next();
        else active--;
      }
    })();
    inflight.set(key, p);
    return p;
  };
}
