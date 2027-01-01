import { describe, expect, it } from "vitest";
import { DEFAULT_KEYBINDS } from "./keybinds";
import { RAIL_GROUPS, railMove } from "./rail";

describe("rail", () => {
  it("groups the panels as Symbol, Market and Tools with unique ids", () => {
    expect(RAIL_GROUPS.map((g) => g.label)).toEqual(["Symbol", "Market", "Tools"]);
    const ids = RAIL_GROUPS.flatMap((g) => g.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of RAIL_GROUPS.flatMap((g) => g.items)) if (item.key) expect(item.key in DEFAULT_KEYBINDS).toBe(true);
  });

  it("puts Search in the Tools section on the search hotkey", () => {
    const tools = RAIL_GROUPS.find((g) => g.label === "Tools")!;
    expect(tools.items.find((i) => i.id === "search")).toMatchObject({ label: "Search and commands", key: "search" });
  });

  it("puts Indicators right under Technicals on the indicators hotkey", () => {
    const ids = RAIL_GROUPS[0].items.map((i) => i.id);
    expect(ids.slice(0, 2)).toEqual(["technicals", "indicators"]);
    expect(RAIL_GROUPS[0].items[1]).toMatchObject({ label: "Indicators", title: "Indicators", key: "indicators" });
  });

  it("moves to the next enabled button and wraps", () => {
    const on = [true, false, true, true];
    expect(railMove(on, 0, "ArrowDown")).toBe(2);
    expect(railMove(on, 3, "ArrowDown")).toBe(0);
    expect(railMove(on, 0, "ArrowUp")).toBe(3);
    expect(railMove(on, 2, "ArrowUp")).toBe(0);
  });

  it("jumps to the ends and ignores other keys", () => {
    const on = [false, true, true, false];
    expect(railMove(on, 2, "Home")).toBe(1);
    expect(railMove(on, 1, "End")).toBe(2);
    expect(railMove(on, 1, "ArrowRight")).toBeNull();
    expect(railMove([false, false], 0, "ArrowDown")).toBeNull();
  });
});
