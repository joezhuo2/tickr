import { afterEach, expect, it } from "vitest";
import { loadGrid } from "../chart/chartgrid";
import { loadLayouts, storeLayouts } from "../chart/layouts";
import { storedView } from "../watchlist/symbolMemory";
import { collectLocal } from "./backupLocal";
import { local, saveError } from "./storage";

afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
});

it("falls back when the browser blocks localStorage itself", () => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get: () => { throw new Error("denied"); } });
  const layout = { split: false, orientation: "side", sync_range: false, symbol: "", range: "", interval: "auto" } as const;
  expect(loadLayouts(local)).toEqual([]);
  expect(storeLayouts(local, [])).toBe(false);
  expect(loadGrid(local, layout).grid).toBe("side");
  expect(storedView(local, "AAPL")).toBeNull();
  expect(() => collectLocal(local)).toThrow("denied");
});

it("says storage is full only when it is", () => {
  const failing = (name: string) => Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { setItem: () => { throw new DOMException("no", name); } } });
  failing("QuotaExceededError");
  expect(saveError("full")).toBe("full");
  failing("SecurityError");
  expect(saveError("full")).toContain("cannot use its storage");
});
