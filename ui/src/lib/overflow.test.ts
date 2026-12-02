import { describe, expect, it } from "vitest";
import { fitCount } from "./overflow";

describe("fitCount", () => {
  it("keeps every item when they all fit without the More button", () => {
    expect(fitCount([100, 100, 100], 320, 30, 10)).toBe(3);
    expect(fitCount([], 0, 30, 10)).toBe(0);
  });

  it("reserves room for the More button once anything spills", () => {
    expect(fitCount([100, 100, 100], 319, 30, 10)).toBe(2);
    expect(fitCount([100, 100, 100], 249, 30, 10)).toBe(1);
  });

  it("spills everything when even the first item does not fit", () => {
    expect(fitCount([100, 100], 120, 30, 10)).toBe(0);
  });
});
