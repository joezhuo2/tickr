import { describe, expect, it } from "vitest";
import { ORPHANED, lineLabel, lineOf, syncLinked } from "./lineAlertLink";
import { lineBroken, type ChartAlert } from "./chartAlerts";
import type { Candle, Drawing } from "./types";

const trend = (id: number, p0: number, p1: number): Drawing => ({ id, kind: "trend", points: [{ t: 0, price: p0 }, { t: 60, price: p1 }], text: "" });
const linked = (over: Partial<ChartAlert> = {}): ChartAlert => ({
  id: 1, symbol: "AAPL", interval: "5m", label: "Close crosses above line 10 → 12", expr: null,
  line: { a: { t: 0, price: 10 }, b: { t: 60, price: 12 }, direction: "above" }, enabled: true, fired_at: null, drawing: 7, ...over,
});

describe("line alerts linked to drawings", () => {
  it("reads the line of trendlines, rays and horizontal levels only", () => {
    expect(lineOf(trend(1, 10, 12))).toEqual({ a: { t: 0, price: 10 }, b: { t: 60, price: 12 } });
    const level = lineOf({ kind: "hline", points: [{ t: 5, price: 20 }] });
    expect(level).toEqual({ a: { t: 5, price: 20 }, b: { t: 5, price: 20 } });
    expect(lineOf({ kind: "rect", points: [{ t: 0, price: 1 }, { t: 1, price: 2 }] })).toBeNull();
    expect(lineLabel("below", level!)).toBe("Close crosses below level 20.00");
  });

  it("leaves unchanged and unlinked alerts alone", () => {
    expect(syncLinked([linked()], { AAPL: [trend(7, 10, 12)] })).toBeNull();
    const fixed = linked({ drawing: undefined });
    expect(syncLinked([fixed], {})).toBeNull();
    expect(syncLinked([linked({ drawing: null })], {})).toBeNull();
  });

  it("follows a moved or edited drawing and keeps the direction", () => {
    const next = syncLinked([linked({ line: { a: { t: 0, price: 10 }, b: { t: 60, price: 12 }, direction: "below" } })], { AAPL: [trend(7, 11, 15)] })!;
    expect(next[0].line).toEqual({ a: { t: 0, price: 11 }, b: { t: 60, price: 15 }, direction: "below" });
    expect(next[0].label).toBe(lineLabel("below", { a: { t: 0, price: 11 }, b: { t: 60, price: 15 } }));
    expect(next[0].enabled).toBe(true);
    expect(next[0].drawing).toBe(7);
  });

  it("pauses an alert whose drawing was deleted and keeps its last line", () => {
    const next = syncLinked([linked(), linked({ id: 2, symbol: "MSFT" })], { AAPL: [trend(8, 1, 2)] })!;
    for (const a of next) {
      expect(a.enabled).toBe(false);
      expect(a.drawing).toBeNull();
      expect(a.label.endsWith(ORPHANED)).toBe(true);
      expect(a.line).toEqual(linked().line);
    }
    expect(syncLinked(next, {})).toBeNull();
  });

  it("checks a horizontal level like a flat line", () => {
    const closes = (...v: number[]): Candle[] => v.map((c, i) => ({ t: i * 60, o: c, h: c, l: c, c, v: 1 }));
    const level = { ...lineOf({ kind: "hline", points: [{ t: 0, price: 10 }] })!, direction: "above" as const };
    expect(lineBroken(level, closes(9, 9, 11))).toBe(true);
    expect(lineBroken(level, closes(9, 11, 12))).toBe(false);
  });
});
