import { describe, expect, it } from "vitest";
import { closedBars, liquidityDraw, liquidityLevels, openGaps, shownLevels, structureTrend, untouched, type HtfBars } from "./liquidity";
import type { Session } from "../session";
import type { Candle } from "../types";

const DAY = 86_400;
const MONDAY = 18 * DAY;
const clock = { timezone: null, gmtoffset: 0 } as never;
const bar = (t: number, l: number, h: number, c = (l + h) / 2): Candle => ({ t, o: (l + h) / 2, h, l, c, v: 1 });
const days = (from: number, ranges: [number, number][]) => ranges.map(([l, h], i) => bar(from + i * DAY, l, h));
const regular = (cs: Candle[]): Session[] => cs.map(() => "regular");
const find = (ls: ReturnType<typeof liquidityLevels>, label: string) => ls.find((l) => l.label === label);

describe("liquidityLevels", () => {
  const daily = [...days(MONDAY - 7 * DAY, [[90, 110], [92, 120], [80, 115], [95, 112], [96, 111]]), ...days(MONDAY, [[97, 108]])];
  const htf: HtfBars = { hourly: [bar(MONDAY + 9 * 3600, 97, 108)], daily };
  const open = MONDAY + DAY + 9 * 3600;

  it("takes the prior week and prior day and marks what price did to them", () => {
    const cs = [bar(open, 100, 104), bar(open + 300, 103, 109, 107), bar(open + 600, 96, 104, 96.5)];
    const ls = liquidityLevels(cs, regular(cs), htf, clock);
    expect(find(ls, "PWH")).toMatchObject({ price: 120, state: "untouched", at: null });
    expect(find(ls, "PWL")).toMatchObject({ price: 80, state: "untouched" });
    expect(find(ls, "PDH")).toMatchObject({ price: 108, state: "swept", at: open + 300 });
    expect(find(ls, "PDL")).toMatchObject({ price: 97, state: "broken", at: open + 600 });
  });

  it("counts a prior week level taken earlier this week, before the chart starts", () => {
    const cs = [bar(open, 100, 104)];
    const ls = liquidityLevels(cs, regular(cs), { ...htf, hourly: [bar(MONDAY + 9 * 3600, 97, 121, 118)] }, clock);
    expect(find(ls, "PWH")).toMatchObject({ state: "swept", at: MONDAY + 9 * 3600 });
  });

  it("adds premarket levels only once the regular session has opened", () => {
    const cs = [bar(open, 100, 104), bar(open + 300, 101, 103), bar(open + 600, 101, 105, 103)];
    expect(find(liquidityLevels(cs.slice(0, 2), ["pre", "pre"], htf, clock), "PMH")).toBeUndefined();
    const ls = liquidityLevels(cs, ["pre", "pre", "regular"], htf, clock);
    expect(find(ls, "PMH")).toMatchObject({ price: 104, state: "swept" });
    expect(find(ls, "PML")).toMatchObject({ price: 100, state: "untouched" });
  });

  it("finds equal highs and drops them from the untouched list once taken", () => {
    const highs = [100, 101, 102, 106, 102, 101, 100, 101, 102, 106.05, 102, 101, 100, 100];
    const cs = highs.map((h, i) => bar(open + i * 300, h - 1, h));
    const none: HtfBars = { hourly: [], daily: [] };
    const equal = find(liquidityLevels(cs, regular(cs), none, clock), "Equal highs")!;
    expect(equal).toMatchObject({ price: 106.05, state: "untouched", from: cs[3].t });
    const taken = [...cs, bar(open + 14 * 300, 100, 107, 101)];
    const after = liquidityLevels(taken, regular(taken), none, clock);
    expect(find(after, "Equal highs")).toMatchObject({ state: "swept" });
    expect(untouched(after, 101, true)).toEqual([]);
    expect(shownLevels(after, 101).some((l) => l.label === "Equal highs")).toBe(false);
  });
});

describe("closedBars", () => {
  it("never uses an hour or a day that is still forming at the last candle", () => {
    const start = MONDAY + DAY + 9 * 3600;
    const cs = Array.from({ length: 20 }, (_, i) => bar(start + i * 300, 100, 101));
    const history = { hourly: [bar(start - 3600, 99, 100), bar(start, 1, 500), bar(start + 3600, 1, 900)], daily: days(MONDAY, [[90, 110], [1, 999], [1, 999]]), at: start + 1800 };
    const htf = closedBars(cs, regular(cs), 300, history, { clock });
    expect(htf.daily.map((c) => c.h)).toEqual([110]);
    expect(htf.hourly.map((c) => [c.t, c.h])).toEqual([[start - 3600, 100], [start, 101]]);
  });
});

describe("openGaps", () => {
  const cs = [bar(0, 99, 100), bar(1, 100, 104), bar(2, 103, 105), bar(3, 103.5, 105)];
  it("keeps a gap until price fills it", () => {
    expect(openGaps(cs, "1h", [], 104)).toEqual([{ tf: "1h", bullish: true, lo: 100, hi: 103, t: 2 }]);
    expect(openGaps(cs, "1h", [bar(4, 101, 104)], 104)).toHaveLength(1);
    expect(openGaps(cs, "1h", [bar(4, 100, 104)], 104)).toEqual([]);
  });
});

describe("liquidityDraw", () => {
  const swing = (step: number) => Array.from({ length: 60 }, (_, i) => { const p = 100 + step * i + [0, 1, 2, 3, 4, 3, 2, 1][i % 8] * 2; return bar(i * DAY, p - 0.5, p + 0.5); });
  const level = (label: string, price: number, high: boolean) => ({ label, price, high, from: 0, state: "untouched" as const, at: null });
  const now = [bar(100 * DAY, 199, 201, 200)];

  it("reads structure from the last break of a swing", () => {
    expect([structureTrend(swing(0.5)), structureTrend(swing(-0.5)), structureTrend([])]).toEqual([1, -1, 0]);
  });

  it("points to the nearest untouched level when the facts agree", () => {
    const htf = { hourly: swing(0.5), daily: swing(0.5) };
    const d = liquidityDraw(now, [level("PWH", 210, true), level("PDH", 202, true), level("PDL", 190, false)], [], htf, clock)!;
    expect([d.direction, d.target?.label, d.above.map((l) => l.label)]).toEqual(["up", "PDH", ["PDH", "PWH"]]);
  });

  it("says mixed, with no target, when they disagree", () => {
    const htf = { hourly: swing(0.5), daily: swing(-0.5) };
    const d = liquidityDraw(now, [level("PDH", 202, true), level("PDL", 190, false)], [], htf, clock)!;
    expect([d.direction, d.target]).toEqual(["mixed", null]);
    const swept = { label: "PMH", price: 201, high: true, from: 0, state: "swept" as const, at: now[0].t };
    expect(liquidityDraw(now, [swept, level("PDH", 202, true), level("PDL", 190, false)], [], htf, clock)!.reasons[1].vote).toBe(-1);
  });
});
