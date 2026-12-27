import { expect, it } from "vitest";
import { skippedNote } from "./importNote";

it("names what an import skipped in plain words", () => {
  expect(skippedNote(null)).toBe("");
  expect(skippedNote([])).toBe("");
  expect(skippedNote(["alerts"])).toBe("Backup imported, but part of it could not be read: price alerts. Check these in tickr.");
  expect(skippedNote(["quiet", "chart_mode", "paper"])).toContain(": quiet hours, chart mode and paper accounts.");
  expect(skippedNote(["a", "b", "c", "d", "e", "f", "g"])).toContain("a, b, c, d, e and 2 more.");
});
