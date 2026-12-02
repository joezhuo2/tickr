import { describe, expect, it } from "vitest";
import { ACTIONS, DEFAULT_KEYBINDS, actionFor, bindKey, rebind } from "./keybinds";
import { shortcutGroups } from "./shortcuts";

describe("shortcut sheet", () => {
  it("lists every keybind once, grouped by area", () => {
    const groups = shortcutGroups(DEFAULT_KEYBINDS);
    const labels = groups.flatMap((g) => g.rows.map((r) => r.label));
    for (const a of ACTIONS) expect(labels.filter((l) => l === a.label), a.id).toHaveLength(1);
    expect(groups[0].label).toBe("General");
    expect(groups[0].rows.find((r) => r.label === "Keyboard shortcuts")?.keys).toBe("?");
    expect(groups.find((g) => g.label === "Draw")?.rows.find((r) => r.label === "Draw trendline")?.keys).toBe("2");
  });

  it("shows rebound keys and filters by label, key or area", () => {
    const binds = rebind(DEFAULT_KEYBINDS, "draw_trend", "F6");
    expect(shortcutGroups(binds, "trendline")).toEqual([{ label: "Draw", rows: [{ label: "Draw trendline", keys: "F6" }] }]);
    expect(shortcutGroups(binds, "undo")[0].rows[0].keys).toBe("Ctrl+Z / Ctrl+Shift+Z");
    expect(shortcutGroups(binds, "options").map((g) => g.label)).toContain("Options");
    expect(shortcutGroups(binds, "zzzz")).toEqual([]);
  });

  it("binds ? (Shift+/) without colliding with the / hotkey", () => {
    const shifted = bindKey({ key: "?", ctrlKey: false, altKey: false, metaKey: false });
    expect(shifted).toBe("?");
    expect(actionFor(DEFAULT_KEYBINDS, shifted!)).toBe("shortcuts");
    expect(actionFor(DEFAULT_KEYBINDS, "/")).toBe("draw_avwap");
  });
});
