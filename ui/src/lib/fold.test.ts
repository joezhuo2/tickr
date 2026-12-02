import { afterEach, describe, expect, it, vi } from "vitest";
import { readFold, writeFold } from "./fold";

describe("fold state", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("starts collapsed and remembers the choice", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    expect(readFold("k")).toBe(false);
    writeFold("k", true);
    expect(readFold("k")).toBe(true);
    writeFold("k", false);
    expect(readFold("k")).toBe(false);
  });

  it("stays collapsed without storage", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readFold("k")).toBe(false);
    expect(() => writeFold("k", true)).not.toThrow();
  });
});
