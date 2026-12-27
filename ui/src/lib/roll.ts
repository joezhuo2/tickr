import { cubicOut } from "svelte/easing";

const DURATION = 400;
const STEP = 40;

const running = new Set<(now: number) => boolean>();
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  const now = performance.now();
  for (const step of running) if (!step(now)) running.delete(step);
  if (!running.size) {
    clearInterval(timer);
    timer = undefined;
  }
}

export function roller(start: number, show: (v: number) => void, still: () => boolean) {
  let shown = start;
  let target = start;
  let changed = -Infinity;
  let from = start;
  const set = (v: number) => show((shown = v));
  const step = (now: number) => {
    const t = Math.min(1, (now - changed) / DURATION);
    set(t < 1 ? from + (target - from) * cubicOut(t) : target);
    return t < 1;
  };
  return {
    to(value: number) {
      if (Object.is(value, target)) return;
      const now = performance.now();
      const streaming = now - changed < 2 * DURATION;
      target = value;
      changed = now;
      if (streaming || still() || !Number.isFinite(value) || !Number.isFinite(shown)) {
        running.delete(step);
        set(value);
        return;
      }
      from = shown;
      running.add(step);
      timer ??= setInterval(tick, STEP);
    },
    stop() {
      running.delete(step);
    },
  };
}
