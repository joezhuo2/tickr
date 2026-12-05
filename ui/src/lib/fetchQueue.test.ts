import { describe, expect, it } from "vitest";
import { fetchQueue } from "./fetchQueue";

describe("fetch queue", () => {
  it("runs at most max tasks at once and shares a key already in flight", async () => {
    const run = fetchQueue(2);
    let live = 0;
    let peak = 0;
    let calls = 0;
    const task = (v: number) => async () => {
      calls++;
      live++;
      peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 5));
      live--;
      return v;
    };
    const out = await Promise.all([run("a", task(1)), run("a", task(9)), run("b", task(2)), run("c", task(3)), run("d", task(4)), run("e", task(5))]);
    expect(out).toEqual([1, 1, 2, 3, 4, 5]);
    expect(calls).toBe(5);
    expect(peak).toBe(2);
    expect(await run("a", task(7))).toBe(7);
  });

  it("frees the slot when a task fails", async () => {
    const run = fetchQueue(1);
    await expect(run("x", () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(await run("x", async () => 1)).toBe(1);
  });
});
