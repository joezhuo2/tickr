import { describe, expect, it } from "vitest";
import { cleanHistory, diffLines, dropHistory, HISTORY_KEY, lineCount, loadHistory, MAX_VERSIONS, relTime, removeVersion, setLabel, snapshot, writeVersions } from "./pineHistory";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("snapshot", () => {
  it("adds newest first and skips an identical newest", () => {
    const a = snapshot([], "a", 1);
    const b = snapshot(a, "b", 2);
    expect(b.map((v) => v.source)).toEqual(["b", "a"]);
    expect(snapshot(b, "b", 3)).toEqual(b);
    expect(snapshot(b, "a", 3).map((v) => v.source)).toEqual(["a", "b", "a"]);
  });

  it("keeps the newest 50 with unique ids", () => {
    let l = snapshot([], "0", 0);
    for (let i = 1; i < 70; i++) l = snapshot(l, String(i), i);
    expect(l).toHaveLength(MAX_VERSIONS);
    expect(l[0].source).toBe("69");
    expect(new Set(l.map((v) => v.id)).size).toBe(MAX_VERSIONS);
  });

  it("labels and removes by id", () => {
    const l = snapshot(snapshot([], "a", 1), "b", 2);
    const labelled = setLabel(l, l[1].id, "  first  ");
    expect(labelled[1].label).toBe("first");
    expect(removeVersion(labelled, l[0].id).map((v) => v.source)).toEqual(["a"]);
  });
});

describe("diffLines", () => {
  it("marks added and removed lines", () => {
    expect(diffLines("a\nb\nc", "a\nx\nc\nd")).toEqual([
      { k: " ", text: "a" },
      { k: "-", text: "b" },
      { k: "+", text: "x" },
      { k: " ", text: "c" },
      { k: "+", text: "d" },
    ]);
  });

  it("handles identical and empty texts", () => {
    expect(diffLines("a", "a")).toEqual([{ k: " ", text: "a" }]);
    expect(diffLines("", "a")).toEqual([{ k: "+", text: "a" }]);
    expect(diffLines("a", "")).toEqual([{ k: "-", text: "a" }]);
    expect(diffLines("", "")).toEqual([]);
  });

  it("finds a minimal diff in the middle", () => {
    const d = diffLines("1\n2\n3\n4\n5", "1\n3\n4\n6\n5");
    expect(d.filter((x) => x.k === "-").map((x) => x.text)).toEqual(["2"]);
    expect(d.filter((x) => x.k === "+").map((x) => x.text)).toEqual(["6"]);
  });
});

describe("helpers", () => {
  it("counts lines", () => {
    expect(lineCount("")).toBe(0);
    expect(lineCount("a\nb\n")).toBe(3);
  });

  it("formats relative time", () => {
    expect(relTime(1000, 1000 + 10_000)).toBe("just now");
    expect(relTime(0, 5 * 60_000)).toBe("5 min ago");
    expect(relTime(0, 3 * 3_600_000)).toBe("3 h ago");
    expect(relTime(0, 2 * 86_400_000)).toBe("2 d ago");
  });
});

describe("storage", () => {
  it("round-trips and drops one script's history", () => {
    const s = mem();
    expect(writeVersions(s, 2, snapshot([], "x", 1))).toBe(true);
    expect(writeVersions(s, 3, snapshot([], "y", 1))).toBe(true);
    expect(loadHistory(s)["2"][0].source).toBe("x");
    dropHistory(s, 2);
    expect(Object.keys(loadHistory(s))).toEqual(["3"]);
  });

  it("tolerates junk", () => {
    const s = mem();
    s.setItem(HISTORY_KEY, "{nope");
    expect(loadHistory(s)).toEqual({});
    expect(cleanHistory({ a: [], "1": [{ source: 5 }, { source: "ok", t: 1 }], "2": "x" })).toEqual({ "1": [{ id: 1, t: 1, source: "ok", label: "" }] });
  });
});
