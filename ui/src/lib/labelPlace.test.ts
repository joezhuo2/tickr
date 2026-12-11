import { describe, expect, it } from "vitest";
import { placeLabels } from "./labelPlace";

const b = { left: 0, right: 200, top: 0, bottom: 100 };

describe("placeLabels", () => {
  it("places the highest rank first, nudges the next and skips what still collides", () => {
    const at = { x: 100, y: 50, w: 60, h: 12, dir: -1 as const };
    const out = placeLabels([{ ...at, rank: 1 }, { ...at, rank: 3 }, { ...at, rank: 2 }, { ...at, rank: 0 }], b);
    expect(out[1]).toEqual({ x: 100, y: 50 });
    expect(out[2]).toEqual({ x: 100, y: 38 });
    expect(out[0]).toEqual({ x: 100, y: 26 });
    expect(out[3]).toBeNull();
  });
  it("keeps labels inside the plot", () => {
    const out = placeLabels([{ x: 195, y: -5, w: 40, h: 12, dir: -1, rank: 0 }, { x: 10, y: 98, w: 300, h: 12, dir: 1, rank: 0 }], b);
    expect(out[0]).toEqual({ x: 180, y: 0 });
    expect(out[1]).toBeNull();
  });
});
