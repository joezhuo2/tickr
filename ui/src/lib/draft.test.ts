import { afterEach, expect, it, vi } from "vitest";
import { put, readDraft, unsaved } from "./draft.svelte";

afterEach(() => vi.unstubAllGlobals());

it("reports a save that did not fit until the same key is saved", () => {
  const data = new Map<string, string>();
  let full = true;
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full && v.length > 20) throw new Error("QuotaExceededError");
      data.set(k, v);
    },
    removeItem: (k: string) => data.delete(k),
  });
  put("a", { text: "x".repeat(50) });
  put("b", { n: 1 });
  expect(unsaved.keys).toEqual(["a"]);
  full = false;
  put("a", { text: "x".repeat(50) });
  expect(unsaved.keys).toEqual([]);
  expect(readDraft("b")).toEqual({ n: 1 });
  data.set("b", "{broken");
  expect(readDraft("b")).toEqual({});
  data.set("b", "7");
  expect(readDraft("b")).toEqual({});
});
