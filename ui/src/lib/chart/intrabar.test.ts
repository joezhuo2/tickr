import { describe, expect, it } from "vitest";
import { intrabarLine, intrabarOptions, loadIntrabar, restoreIntrabar } from "./intrabar";
import type { Candle } from "../types";

const k = (t: number): Candle => ({ t, o: 1, h: 1, l: 1, c: 1, v: 1 });
const chart = [0, 900, 1800, 2700].map(k);

describe("intrabar loading", () => {
  it("offers only timeframes below the tested interval", () => {
    expect(intrabarOptions("15m").map((o) => o.id)).toEqual(["1m", "5m"]);
    expect(intrabarOptions("1d").map((o) => o.id)).toEqual(["1m", "5m", "15m", "60m"]);
    expect(intrabarOptions("1m")).toEqual([]);
    expect(intrabarOptions(undefined)).toEqual([]);
  });

  it("auto picks the finest timeframe that covers the range, else the best covered", async () => {
    const asked: string[] = [];
    const full = (tf: string) => (tf === "1m" ? [k(0)] : [0, 900, 1800, 2700].map(k));
    const data = await loadIntrabar(async (tf) => (asked.push(tf), full(tf)), chart, "1d", { on: true, tf: "auto" });
    expect(asked).toEqual(["1m", "5m"]);
    expect(data?.tf).toBe("5m");
    const none = await loadIntrabar(async () => { throw new Error("none"); }, chart, "1d", { on: true, tf: "auto" });
    expect(none?.bars).toEqual([]);
  });

  it("does nothing when off, and fixes the choice when one is set", async () => {
    expect(await loadIntrabar(async () => [], chart, "1d", { on: false, tf: "auto" })).toBeNull();
    const asked: string[] = [];
    await loadIntrabar(async (tf) => (asked.push(tf), []), chart, "1d", { on: true, tf: "15m" });
    expect(asked).toEqual(["15m"]);
  });

  it("restores saved settings and words the coverage line", () => {
    expect(restoreIntrabar({ on: true, tf: "bad" })).toEqual({ on: true, tf: "auto" });
    expect(restoreIntrabar(null)).toEqual({ on: false, tf: "auto" });
    expect(intrabarLine({ covered: 83, total: 100 }, "5m")).toBe("Intrabar fills: 5m, 83% of bars covered");
    expect(intrabarLine({ covered: 0, total: 5 }, "60m")).toBe("Intrabar fills: 1h, 0% of bars covered");
    expect(intrabarLine(undefined, "5m")).toBeNull();
  });
});
