import { describe, expect, it } from "vitest";
import { undoReducer } from "./drawing";
import { marqueeIds, moveGroup, rectBetween, removeIds, replaceDrawings, toggleId } from "./drawSelect";
import type { Drawing } from "../types";

const d = (id: number, price = 10, locked = false): Drawing => ({ id, kind: "trend", points: [{ t: 0, price }, { t: 60, price: price + 1 }], text: "", locked });

describe("multi-select", () => {
  it("toggles an id in and out of the group", () => {
    expect(toggleId([], 1)).toEqual([1]);
    expect(toggleId([1, 2], 3)).toEqual([1, 2, 3]);
    expect(toggleId([1, 2, 3], 2)).toEqual([1, 3]);
  });

  it("picks drawings whose bounds touch the marquee, dragged either way", () => {
    const items = [
      { id: 1, box: { minX: 0, maxX: 10, minY: 0, maxY: 10 } },
      { id: 2, box: { minX: 50, maxX: 60, minY: 50, maxY: 60 } },
      { id: 3, box: { minX: 8, maxX: 8, minY: 30, maxY: 30 } },
    ];
    expect(marqueeIds(items, rectBetween({ x: 40, y: 40 }, { x: 5, y: 5 }))).toEqual([1, 3]);
    expect(marqueeIds(items, rectBetween({ x: 0, y: 0 }, { x: 100, y: 100 }))).toEqual([1, 2, 3]);
    expect(marqueeIds(items, rectBetween({ x: 20, y: 20 }, { x: 40, y: 40 }))).toEqual([]);
  });

  it("moves every unlocked group member and leaves the rest", () => {
    const list = [d(1), d(2, 20, true), d(3, 30)];
    const moved = moveGroup(list, [1, 2], (p) => ({ t: p.t + 60, price: p.price + 1 }))!;
    expect(moved.map((x) => x.id)).toEqual([1]);
    expect(moved[0].points).toEqual([{ t: 60, price: 11 }, { t: 120, price: 12 }]);
    const next = replaceDrawings(list, moved);
    expect(next[0].points[0]).toEqual({ t: 60, price: 11 });
    expect(next[1]).toBe(list[1]);
    expect(next[2]).toBe(list[2]);
  });

  it("refuses a group move that would push a point to a non-positive price", () => {
    const down = (p: { t: number; price: number }) => ({ ...p, price: p.price - 5 });
    expect(moveGroup([d(1), d(2, 1)], [1, 2], down, undefined, (price) => price > 0)).toBeNull();
    expect(moveGroup([d(2, 1)], [2], () => ({ t: 0, price: NaN }))).toBeNull();
    expect(moveGroup([d(2, 1)], [2], down)![0].points[0].price).toBe(-4);
  });
});

describe("group delete and eraser", () => {
  it("removes the given ids but keeps locked drawings", () => {
    const list = [d(1), d(2, 10, true), d(3)];
    expect(removeIds(list, [1, 2]).map((x) => x.id)).toEqual([2, 3]);
    expect(removeIds(list, []).map((x) => x.id)).toEqual([1, 2, 3]);
    expect(removeIds(list, [1, 3], (x) => x.id === 3).map((x) => x.id)).toEqual([2, 3]);
    expect(moveGroup(list, [1, 3], (p) => p, (x) => x.id === 3)!.map((x) => x.id)).toEqual([1]);
  });

  it("erases a whole stroke in one undo step", () => {
    const list = [d(1), d(2), d(3)];
    const after = undoReducer({ past: [], present: list, future: [] }, removeIds(list, [1, 3]));
    expect(after.present.map((x) => x.id)).toEqual([2]);
    expect(undoReducer(after, "undo").present).toBe(list);
  });
});
