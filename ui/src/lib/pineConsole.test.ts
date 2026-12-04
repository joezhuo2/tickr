import { describe, expect, it } from "vitest";
import { errorLine, filterLogs, lineStart, profileRows } from "./pineConsole";

const logs = [
  { level: "info" as const, bar: 0, time: 0, message: "Hello" },
  { level: "warning" as const, bar: 1, time: 0, message: "careful" },
  { level: "error" as const, bar: 2, time: 0, message: "boom hello" },
];

describe("pineConsole", () => {
  it("filters by level and text", () => {
    expect(filterLogs(logs, new Set(["info", "warning", "error"]), "")).toHaveLength(3);
    expect(filterLogs(logs, new Set(["error"]), "")).toHaveLength(1);
    expect(filterLogs(logs, new Set(["info", "error"]), " HELLO ").map((l) => l.bar)).toEqual([0, 2]);
  });

  it("reads the line of a script error", () => {
    expect(errorLine("Line 12: nope")).toBe(12);
    expect(errorLine("nope")).toBeNull();
  });

  it("builds profiler rows sorted with shares and source", () => {
    const { total, rows } = profileRows([{ line: 1, ms: 1, calls: 5 }, { line: 3, ms: 3, calls: 2 }, { line: 9, ms: 0, calls: 1 }], "a = 1\n\n   b = 2  ", 2);
    expect(total).toBe(4);
    expect(rows.map((r) => r.line)).toEqual([3, 1]);
    expect(rows[0]).toMatchObject({ share: 0.75, text: "b = 2" });
    expect(profileRows([{ line: 1, ms: 0, calls: 1 }], "x").rows[0].share).toBe(0);
  });

  it("finds line starts", () => {
    expect(lineStart("ab\ncd\nef", 1)).toBe(0);
    expect(lineStart("ab\ncd\nef", 3)).toBe(6);
    expect(lineStart("ab", 5)).toBe(2);
  });
});
