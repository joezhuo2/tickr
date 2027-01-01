import { describe, expect, it } from "vitest";
import { MAX_TABS, closeTab, openTab, renameTab, samplePoints, siteName, type WebState } from "./webTabs";

const none: WebState = { tabs: [], active: null };

describe("web tabs", () => {
  it("opens, reuses and caps tabs", () => {
    let s = openTab(none, "https://www.sec.gov/x");
    expect(s).toEqual({ tabs: [{ id: 1, url: "https://www.sec.gov/x", title: "sec.gov" }], active: 1 });
    s = openTab(s, "https://a.com/", "A");
    expect(openTab(s, "https://www.sec.gov/x")).toEqual({ tabs: s.tabs, active: 1 });
    for (let i = 0; i < 20; i++) s = openTab(s, `https://b.com/${i}`);
    expect(s.tabs).toHaveLength(MAX_TABS);
    expect(s.tabs.some((t) => t.id === s.active)).toBe(true);
  });

  it("closing the shown tab shows its neighbour, then the chart", () => {
    let s = openTab(openTab(openTab(none, "https://a.com"), "https://b.com"), "https://c.com");
    s = closeTab(s, 1);
    expect(s.active).toBe(3);
    s = closeTab(s, 3);
    expect(s.active).toBe(2);
    expect(closeTab(s, 2)).toEqual(none);
    expect(closeTab(none, 9)).toBe(none);
  });

  it("renames from the page title and ignores blanks", () => {
    const s = openTab(none, "https://a.com");
    expect(renameTab(s, 1, " Apple ").tabs[0].title).toBe("Apple");
    expect(renameTab(s, 1, "  ")).toBe(s);
    expect(siteName("nope")).toBe("nope");
  });

  it("samples the whole box no further apart than the step", () => {
    const pts = samplePoints({ left: 10, top: 20, width: 104, height: 60 });
    expect(pts[0]).toEqual([12, 22]);
    expect(pts[pts.length - 1]).toEqual([112, 78]);
    const xs = [...new Set(pts.map((p) => p[0]))];
    expect(Math.max(...xs.slice(1).map((x, i) => x - xs[i]))).toBeLessThanOrEqual(28);
  });
});
