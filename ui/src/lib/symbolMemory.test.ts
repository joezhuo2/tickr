import { describe, expect, it } from "vitest";
import { MAX_REMEMBERED, cleanMemory, recall, remember, storeView, storedView, type SymbolMemory } from "./symbolMemory";

const day = { interval: "1d", mode: "candles" } as const;
const hour = { interval: "60m", mode: "line" } as const;

describe("symbol memory", () => {
  it("remembers the latest view per symbol, most recent last", () => {
    let m: SymbolMemory = [];
    m = remember(m, "AAPL", day);
    m = remember(m, "NVDA", hour);
    m = remember(m, "AAPL", hour);
    expect(m.map(([s]) => s)).toEqual(["NVDA", "AAPL"]);
    expect(recall(m, "AAPL")).toEqual(hour);
    expect(recall(m, "MSFT")).toBeNull();
  });

  it("drops the oldest symbols past the bound", () => {
    let m: SymbolMemory = [];
    for (let i = 0; i < MAX_REMEMBERED + 5; i++) m = remember(m, `S${i}`, day);
    expect(m).toHaveLength(MAX_REMEMBERED);
    expect(recall(m, "S0")).toBeNull();
    expect(recall(m, `S${MAX_REMEMBERED + 4}`)).toEqual(day);
    expect(remember(m, "S0", day, 3).map(([s]) => s)).toEqual([`S${MAX_REMEMBERED + 3}`, `S${MAX_REMEMBERED + 4}`, "S0"]);
  });

  it("cleans stored data", () => {
    expect(cleanMemory(null)).toEqual([]);
    expect(cleanMemory({ AAPL: day })).toEqual([]);
    expect(cleanMemory([["AAPL", { ...day, extra: 1 }], ["X", { interval: "nope", mode: "line" }], ["Y", { interval: "auto", mode: "pie" }], ["Z", { interval: "auto", mode: "kagi" }], [1, day]])).toEqual([["AAPL", day], ["Z", { interval: "auto", mode: "kagi" }]]);
    expect(cleanMemory(Array.from({ length: MAX_REMEMBERED + 1 }, (_, i) => [`S${i}`, day]))).toHaveLength(MAX_REMEMBERED);
  });

  it("stores and reads through local storage by upper-case symbol", () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    expect(storedView(store, "aapl")).toBeNull();
    storeView(store, "aapl", day);
    storeView(store, "nvda", hour);
    expect(storedView(store, "AAPL")).toEqual(day);
    expect(storedView(store, "nvda")).toEqual(hour);
    data.set("tickr.symbolMemory", "{bad json");
    expect(storedView(store, "AAPL")).toBeNull();
  });
});
