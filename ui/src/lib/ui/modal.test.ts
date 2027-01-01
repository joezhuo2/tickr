import { describe, expect, it } from "vitest";
import { nextStop, topmost, type Stop } from "./modal";

describe("nextStop", () => {
  const three: Stop[] = [{}, {}, {}];

  it("steps and wraps both ways", () => {
    expect(nextStop(three, 0, false)).toBe(1);
    expect(nextStop(three, 2, false)).toBe(0);
    expect(nextStop(three, 0, true)).toBe(2);
  });

  it("enters at the first or last stop from the panel or the body", () => {
    expect(nextStop(three, -1, false)).toBe(0);
    expect(nextStop(three, -1, true)).toBe(2);
    expect(nextStop([], -1, false)).toBe(-1);
  });

  it("moves on from a position that is not a stop", () => {
    const stops: Stop[] = [{}, { mark: true }, {}];
    expect(nextStop(stops, 1, false)).toBe(2);
    expect(nextStop(stops, 1, true)).toBe(0);
  });

  it("stops once per radio group, on the checked one", () => {
    const stops: Stop[] = [{}, { group: "a" }, { group: "a", checked: true }, { group: "a" }, {}];
    expect(nextStop(stops, 0, false)).toBe(2);
    expect(nextStop(stops, 4, true)).toBe(2);
    expect(nextStop(stops, 2, false)).toBe(4);
    expect(nextStop(stops, 1, false)).toBe(4);
  });

  it("uses the first radio of an unchecked group, or the focused one", () => {
    const stops: Stop[] = [{}, { group: "a" }, { group: "a" }, {}];
    expect(nextStop(stops, 0, false)).toBe(1);
    expect(nextStop(stops, 2, true)).toBe(0);
    expect(nextStop([{ group: "a" }, { group: "a", checked: true }], 1, false)).toBe(1);
  });
});

describe("topmost", () => {
  it("picks the newest live dialog and falls back to the one below", () => {
    const stack = ["settings", "picker"];
    const closing = new Set<string>();
    const live = (s: string) => !closing.has(s);
    expect(topmost(stack, live)).toBe("picker");
    closing.add("picker");
    expect(topmost(stack, live)).toBe("settings");
    stack.splice(1, 1);
    closing.clear();
    expect(topmost(stack, live)).toBe("settings");
    expect(topmost([], live)).toBeUndefined();
  });
});
