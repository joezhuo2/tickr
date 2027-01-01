import { describe, expect, it } from "vitest";
import { ORB_LABELS, orbPainter, type OrbSize, type OrbState } from "./thinkingOrb";

describe("thinking orb frames", () => {
  for (const state of Object.keys(ORB_LABELS) as OrbState[]) {
    for (const size of [20, 32, 64] as OrbSize[]) {
      it(`${state} at ${size}px draws finite, depth-sorted marks inside the box`, () => {
        const { speed, frame } = orbPainter(state, size);
        expect(speed).toBeGreaterThan(0);
        for (const t of [0, 0.6, 7.3, 123.4]) {
          const f = frame(t);
          expect(f.dots.length).toBeGreaterThan(5);
          for (let i = 0; i < f.dots.length; i++) {
            const d = f.dots[i];
            expect([d.x, d.y, d.z, d.r, d.white].every(Number.isFinite)).toBe(true);
            expect(d.x).toBeGreaterThanOrEqual(-1);
            expect(d.x).toBeLessThanOrEqual(size + 1);
            expect(d.r).toBeGreaterThan(0);
            if (i) expect(d.z).toBeGreaterThanOrEqual(f.dots[i - 1].z);
          }
          for (const l of f.lines) expect([l.x1, l.y1, l.x2, l.y2, l.w].every(Number.isFinite)).toBe(true);
        }
      });
    }
  }

  it("only the connecting state draws edges", () => {
    expect(orbPainter("connecting", 64).frame(1).lines.length).toBeGreaterThan(0);
    expect(orbPainter("searching", 64).frame(1).lines.length).toBe(0);
  });
});
