import { describe, expect, it } from "vitest";
import { shownSides } from "./sidePanels";

describe("shownSides", () => {
  it("shows both panels when there is room", () => {
    expect(shownSides(true, true, false, "watch")).toEqual({ left: true, watch: true });
  });
  it("keeps only the last opened panel when crowded", () => {
    expect(shownSides(true, true, true, "watch")).toEqual({ left: false, watch: true });
    expect(shownSides(true, true, true, "left")).toEqual({ left: true, watch: false });
  });
  it("never hides a lone panel", () => {
    expect(shownSides(true, false, true, "watch")).toEqual({ left: true, watch: false });
    expect(shownSides(false, true, true, "left")).toEqual({ left: false, watch: true });
  });
});
