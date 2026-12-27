import { describe, expect, it } from "vitest";
import { windowStore } from "./windowStore";

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

describe("windowStore", () => {
  it("keeps the main window and each chart window apart", () => {
    const local = memory();
    const main = windowStore(false, () => local, memory);
    main.save("tickr.compare", ["SPY"]);
    const tabs = [memory(), memory()];
    const [a, b] = tabs.map((tab) => windowStore(true, () => local, () => tab));
    expect(a.load("tickr.compare")).toEqual(["SPY"]);
    a.save("tickr.compare", ["QQQ"]);
    b.save("tickr.compare", ["DIA"]);
    main.save("tickr.compare", ["SPY", "IWM"]);
    expect(main.load("tickr.compare")).toEqual(["SPY", "IWM"]);
    expect(a.load("tickr.compare")).toEqual(["QQQ"]);
    expect(b.load("tickr.compare")).toEqual(["DIA"]);
    expect(windowStore(true, () => local, memory).load("tickr.compare")).toEqual(["DIA"]);
  });
  it("survives broken or missing storage", () => {
    const off = () => { throw new Error("denied"); };
    const store = windowStore(true, off, off);
    store.save("tickr.panes", {});
    expect(store.load("tickr.panes")).toBeNull();
    const bad = memory();
    bad.setItem("tickr.panes", "{");
    expect(windowStore(false, () => bad, memory).load("tickr.panes")).toBeNull();
  });
});
