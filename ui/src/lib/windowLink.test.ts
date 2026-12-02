import { describe, expect, it } from "vitest";
import { frameThrottle, readLink } from "./windowLink";

describe("windowLink", () => {
  it("reads hover and symbol messages from other windows only", () => {
    expect(readLink({ from: "chart-2", kind: "hover", t: 1700000000 }, "main")).toEqual({ from: "chart-2", kind: "hover", t: 1700000000 });
    expect(readLink({ from: "chart-2", kind: "hover", t: null }, "main")).toEqual({ from: "chart-2", kind: "hover", t: null });
    expect(readLink({ from: "main", kind: "symbol", symbol: " msft " }, "chart-2")).toEqual({ from: "main", kind: "symbol", symbol: "MSFT" });
    expect(readLink({ from: "main", kind: "hover", t: 5 }, "main")).toBeNull();
    for (const bad of [null, "x", 5, {}, { from: "", kind: "hover", t: 1 }, { from: "a", kind: "hover", t: NaN }, { from: "a", kind: "hover" }, { from: "a", kind: "symbol", symbol: "  " }, { from: "a", kind: "symbol", symbol: "X".repeat(41) }, { from: "a", kind: "zoom" }])
      expect(readLink(bad, "main")).toBeNull();
  });

  it("sends at most the latest value once per frame", () => {
    const sent: (number | null)[] = [];
    const frames: (() => void)[] = [];
    const push = frameThrottle<number | null>((v) => sent.push(v), (run) => frames.push(run));
    push(1);
    push(2);
    push(null);
    expect(frames.length).toBe(1);
    frames.shift()!();
    expect(sent).toEqual([null]);
    push(4);
    frames.shift()!();
    expect(sent).toEqual([null, 4]);
  });
});
