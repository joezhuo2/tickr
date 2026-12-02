import { describe, expect, it } from "vitest";
import { DRAW_GROUPS, LONE_TOOLS, cleanFavorites, cleanLastUsed, groupOf, toolAction, toolIcon, toolTitle } from "./drawGroups";
import { MORE_TOOLS, TOOLS } from "./drawTools";
import { ACTIONS, DEFAULT_KEYBINDS } from "./keybinds";

describe("drawing tool groups", () => {
  const every = [...TOOLS, ...MORE_TOOLS].map((t) => t.tool);
  const grouped = [...LONE_TOOLS, ...DRAW_GROUPS.flatMap((g) => g.tools)];

  it("covers every drawing tool exactly once", () => {
    expect(grouped.length).toBe(new Set(grouped).size);
    expect([...grouped].sort()).toEqual([...every].sort());
  });

  it("gives every tool an icon and a real hotkey action", () => {
    const ids = new Set(ACTIONS.map((a) => a.id));
    for (const t of every) {
      expect(toolIcon(t), t).not.toBe("");
      if (t !== "cursor") expect(ids.has(toolAction(t)!), t).toBe(true);
    }
  });

  it("titles tools with their hotkey", () => {
    expect(toolTitle("trend", DEFAULT_KEYBINDS)).toBe("Trend (2)");
    expect(toolTitle("fibext", DEFAULT_KEYBINDS)).toBe("Fib extension");
    expect(toolTitle("fibext", { ...DEFAULT_KEYBINDS, draw_fibext: "g" })).toBe("Fib extension (G)");
    expect(toolTitle("cursor", DEFAULT_KEYBINDS)).toBe("Cursor");
    expect(groupOf("cursor")).toBeNull();
    expect(groupOf("gannbox")?.id).toBe("fib");
  });

  it("cleans stored favorites and last-used tools", () => {
    expect(cleanFavorites(["trend", "trend", "cursor", "nope", 3, "fibext"])).toEqual(["trend", "fibext"]);
    expect(cleanFavorites("x")).toEqual([]);
    expect(cleanLastUsed({ lines: "ray", fib: "trend", notes: "callout", bogus: "x" })).toEqual({ lines: "ray", notes: "callout" });
    expect(cleanLastUsed(null)).toEqual({});
  });
});
