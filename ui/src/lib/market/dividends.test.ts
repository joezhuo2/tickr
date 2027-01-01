import { describe, expect, it } from "vitest";
import { dividendHistory } from "./dividends";
import type { Candle } from "../types";

const DAY = 86_400;
const T0 = Date.UTC(2022, 0, 3) / 1000;
const daily: Candle[] = Array.from({ length: 800 }, (_, i) => ({ t: T0 + i * DAY, o: 50, h: 50, l: 50, c: 50, v: 0 }));
const q = (n: number) => T0 + n * 92 * DAY;

describe("dividendHistory", () => {
  it("lists payments in order with trailing 12-month yield", () => {
    const divs = [q(5), q(1), q(2), q(3), q(4)].map((t) => ({ t, amount: 0.5 }));
    const h = dividendHistory(divs, daily);
    expect(h.map((d) => d.t)).toEqual([q(1), q(2), q(3), q(4), q(5)]);
    expect(h[0].yield).toBeNull();
    expect(h[2].yield).toBeNull();
    expect(h[3].yield).toBeCloseTo(4);
    expect(h[4].yield).toBeCloseTo(4);
  });

  it("drops bad amounts and leaves yield empty without a price", () => {
    expect(dividendHistory([{ t: q(1), amount: 0 }], daily)).toEqual([]);
    expect(dividendHistory([{ t: q(1), amount: 1 }], [])).toEqual([{ t: q(1), amount: 1, yield: null }]);
  });
});
