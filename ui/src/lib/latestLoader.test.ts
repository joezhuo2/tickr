import { describe, expect, it, vi } from "vitest";
import { latestLoader } from "./latestLoader";

function deferred() {
  let resolve!: (v: string) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<string>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("latestLoader", () => {
  it("keeps one request in flight and then fetches only the latest wanted key", async () => {
    const pending: Record<string, ReturnType<typeof deferred>> = {};
    const fetch = vi.fn((key: string) => (pending[key] = deferred()).promise);
    const loader = latestLoader(fetch, 60_000);
    const done = vi.fn();
    loader.want("A", done);
    loader.want("B", done);
    loader.want("C", done);
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(["A"]);
    pending.A.resolve("a");
    await flush();
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(["A", "C"]);
    expect(done).not.toHaveBeenCalled();
    pending.C.resolve("c");
    await flush();
    expect(done).toHaveBeenCalledExactlyOnceWith({ value: "c" });
    loader.want("A", done);
    expect(done).toHaveBeenLastCalledWith({ value: "a" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("drops a cancelled result, reports errors and expires the cache", async () => {
    let t = 0;
    const fetch = vi.fn(async (key: string) => {
      if (key === "BAD") throw new Error("nope");
      return key.toLowerCase();
    });
    const loader = latestLoader(fetch, 1000, () => t);
    const done = vi.fn();
    loader.want("X", done);
    loader.cancel();
    await flush();
    expect(done).not.toHaveBeenCalled();
    expect(loader.cached("X")).toBe("x");
    loader.want("BAD", done);
    await flush();
    expect(done).toHaveBeenLastCalledWith({ error: "Error: nope" });
    t = 2000;
    expect(loader.cached("X")).toBeUndefined();
  });
});
