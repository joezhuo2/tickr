import { describe, expect, it } from "vitest";
import { ms, tintTone } from "./motion";

describe("tintTone", () => {
  it("tints up or down only when the price moves", () => {
    expect(tintTone(10, 10.5)).toBe("--up");
    expect(tintTone(10, 9.5)).toBe("--down");
    expect(tintTone(10, 10)).toBeNull();
    expect(tintTone(NaN, 10)).toBeNull();
  });
});

describe("ms", () => {
  it("reads CSS times in milliseconds", () => {
    expect(ms("180ms")).toBe(180);
    expect(ms(" 0.24s ")).toBe(240);
    expect(ms("0ms")).toBe(0);
    expect(ms("120")).toBe(120);
  });

  it("falls back to no motion for missing or bad values", () => {
    expect(ms("")).toBe(0);
    expect(ms("fast")).toBe(0);
    expect(ms("-5ms")).toBe(0);
  });
});
