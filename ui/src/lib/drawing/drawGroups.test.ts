import { describe, expect, it } from "vitest";
import { DRAW_GROUPS, LONE_TOOLS, MAX_GROUP_DEPTH, addGroup, ancestors, canMove, cleanFavorites, cleanGroupTree, cleanLastUsed, commonParent, deleteGroup, effectiveFlag, groupItems, groupOf, moveItem, toolAction, toolIcon, toolTitle, treeRows, ungroup, type GroupTree } from "./drawGroups";
import type { Drawing } from "../types";
import { MORE_TOOLS, TOOLS } from "./drawTools";
import { ACTIONS, DEFAULT_KEYBINDS } from "../ui/keybinds";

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

describe("nested drawing groups", () => {
  const d = (id: number, extra: Partial<Drawing> = {}): Drawing => ({ id, kind: "hline", points: [{ t: 0, price: 1 }], text: "", ...extra });
  const list = [d(0), d(1), d(2), d(3)];
  const base = (): GroupTree => ({
    groups: [{ id: 1, name: "A", parent: null }, { id: 2, name: "B", parent: 1 }, { id: 3, name: "C", parent: 2 }],
    of: { 0: 1, 1: 3, 2: 2 },
  });

  it("builds indented rows with descendant counts and respects collapse", () => {
    const rows = treeRows(base(), list);
    expect(rows.map((r) => [r.kind, r.kind === "group" ? r.g.id : r.d.id, r.depth])).toEqual([
      ["group", 1, 0], ["group", 2, 1], ["group", 3, 2], ["drawing", 1, 3], ["drawing", 2, 2], ["drawing", 0, 1], ["drawing", 3, 0],
    ]);
    expect(rows[0].kind === "group" && rows[0].count).toBe(5);
    const t = base();
    t.groups[1].collapsed = true;
    expect(treeRows(t, list).map((r) => (r.kind === "group" ? `g${r.g.id}` : `d${r.d.id}`))).toEqual(["g1", "g2", "d0", "d3"]);
  });

  it("rejects cycles and moves past the depth cap", () => {
    const t = base();
    expect(moveItem(t, { kind: "group", id: 1 }, 3)).toBeNull();
    expect(moveItem(t, { kind: "group", id: 1 }, 1)).toBeNull();
    expect(moveItem(t, { kind: "group", id: 3 }, null)?.groups.find((g) => g.id === 3)?.parent).toBeNull();
    let deep: GroupTree = { groups: [], of: {} };
    for (let i = 0, parent: number | null = null; i < MAX_GROUP_DEPTH; i++) ({ tree: deep, id: parent } = addGroup(deep, parent)!);
    expect(addGroup(deep, MAX_GROUP_DEPTH)).toBeNull();
    const extra = addGroup(deep, null)!;
    expect(canMove(extra.tree, { kind: "group", id: extra.id }, MAX_GROUP_DEPTH - 1)).toBe(true);
    expect(canMove(extra.tree, { kind: "group", id: extra.id }, MAX_GROUP_DEPTH)).toBe(false);
  });

  it("inherits hidden and locked from every ancestor without touching own flags", () => {
    const t = base();
    t.groups[0].hidden = true;
    t.groups[1].locked = true;
    expect(effectiveFlag(t, list[1], "hidden")).toBe(true);
    expect(effectiveFlag(t, list[1], "locked")).toBe(true);
    expect(effectiveFlag(t, list[0], "locked")).toBe(false);
    expect(effectiveFlag(t, list[3], "hidden")).toBe(false);
    expect(effectiveFlag(t, d(3, { hidden: true }), "hidden")).toBe(true);
    expect(list[1].hidden).toBeUndefined();
  });

  it("moves drawings, groups a selection at the common parent and ungroups one level", () => {
    const t = base();
    expect(moveItem(t, { kind: "drawing", id: 1 }, null)?.of).toEqual({ 0: 1, 2: 2 });
    expect(commonParent(t, [{ kind: "drawing", id: 1 }, { kind: "drawing", id: 2 }])).toBe(2);
    const g = groupItems(t, [{ kind: "group", id: 3 }, { kind: "drawing", id: 2 }], "New")!;
    expect(g.tree.groups.find((x) => x.id === g.id)).toEqual({ id: g.id, name: "New", parent: 2 });
    expect(g.tree.groups.find((x) => x.id === 3)?.parent).toBe(g.id);
    expect(g.tree.of[2]).toBe(g.id);
    const u = ungroup(t, 2);
    expect(u.groups.map((x) => [x.id, x.parent])).toEqual([[1, null], [3, 1]]);
    expect(u.of).toEqual({ 0: 1, 1: 3, 2: 1 });
    expect(ungroup(t, 1).of).toEqual({ 1: 3, 2: 2 });
  });

  it("deletes a group with every descendant", () => {
    const { tree, remove } = deleteGroup(base(), 2, list);
    expect(remove.sort()).toEqual([1, 2]);
    expect(tree).toEqual({ groups: [{ id: 1, name: "A", parent: null }], of: { 0: 1 } });
  });

  it("loads flat saved groups unchanged and repairs bad parents", () => {
    expect(cleanGroupTree({ groups: [{ id: 1, name: "Old" }, { id: 2, name: "Other", hidden: true }], of: { 3: 1, 4: 2 } })).toEqual({
      groups: [{ id: 1, name: "Old", parent: null }, { id: 2, name: "Other", parent: null, hidden: true }],
      of: { 3: 1, 4: 2 },
    });
    const fixed = cleanGroupTree({ groups: [{ id: 1, parent: 2 }, { id: 2, parent: 1 }, { id: 3, parent: 9 }, { id: 3 }, "x"], of: { 1: 9, a: 1 } });
    expect(fixed.groups.map((g) => [g.id, g.parent])).toEqual([[1, null], [2, 1], [3, null]]);
    expect(fixed.of).toEqual({});
    const chain = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, parent: i || null }));
    expect(cleanGroupTree({ groups: chain }).groups.every((g, _, all) => ancestors({ groups: all, of: {} }, g.id).length <= MAX_GROUP_DEPTH)).toBe(true);
    expect(cleanGroupTree(null)).toEqual({ groups: [], of: {} });
  });
});
