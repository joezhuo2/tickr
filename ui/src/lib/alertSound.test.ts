import { describe, expect, it } from "vitest";
import { ALERT_SOUNDS, soundLength, tones } from "./alertSound";

describe("alert sounds", () => {
  it("offers none plus synthesized sounds that stay short", () => {
    expect(ALERT_SOUNDS[0].key).toBe("none");
    expect(tones("none")).toEqual([]);
    expect(tones("kazoo")).toEqual([]);
    for (const s of ALERT_SOUNDS.filter((x) => x.key !== "none")) {
      const list = tones(s.key);
      expect(list.length).toBeGreaterThan(0);
      expect(list.every((t) => t.freq > 0 && t.dur > 0 && t.gain > 0 && t.gain <= 0.5)).toBe(true);
      expect(soundLength(list)).toBeLessThan(2);
    }
  });
});
