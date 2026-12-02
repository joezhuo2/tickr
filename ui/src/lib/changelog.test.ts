import { describe, expect, it } from "vitest";
import changelog from "../../../CHANGELOG.md?raw";
import { highlights, releaseSection, shouldShow } from "./changelog";

const SAMPLE = `# Changelog

## [Unreleased]

## [1.2.0] - 2026-12-01

### Added
- **Hover peek:** hover a ticker to see a
  mini chart with \`peek\`.
- Plain bullet with a [link](https://example.com).

### Fixed
- **Crash:** no more crash.

## [1.1.0] - 2026-11-01

### Added
- **Old thing:** older.
`;

describe("changelog", () => {
  it("slices one version's section", () => {
    const s = releaseSection(SAMPLE, "1.2.0")!;
    expect(s).toContain("Hover peek");
    expect(s).not.toContain("Old thing");
    expect(releaseSection(SAMPLE, "1.1.0")).toContain("Old thing");
    expect(releaseSection(SAMPLE, "9.9.9")).toBeNull();
  });

  it("turns bullets into highlights with their bold titles", () => {
    const h = highlights(releaseSection(SAMPLE, "1.2.0")!, 2);
    expect(h.items).toEqual([
      { title: "Hover peek", text: "hover a ticker to see a mini chart with peek." },
      { title: "", text: "Plain bullet with a link." },
    ]);
    expect(h.more).toBe(1);
  });

  it("clips long bullets at a word", () => {
    const h = highlights(`- **Long:** ${"word ".repeat(40)}`);
    expect(h.items[0].text.length).toBeLessThanOrEqual(111);
    expect(h.items[0].text.endsWith("word…")).toBe(true);
  });

  it("reads the bundled CHANGELOG.md", () => {
    const top = /^## \[(\d+\.\d+\.\d+)\]/m.exec(changelog)?.[1];
    expect(top).toBeTruthy();
    expect(highlights(releaseSection(changelog, top!)!).items.length).toBeGreaterThan(0);
  });

  it("shows after an update but not on first install", () => {
    expect(shouldShow(null, "1.2.0", false)).toBe(false);
    expect(shouldShow(null, "1.2.0", true)).toBe(true);
    expect(shouldShow("1.1.0", "1.2.0", true)).toBe(true);
    expect(shouldShow("1.2.0", "1.2.0", true)).toBe(false);
    expect(shouldShow("1.1.0", "", true)).toBe(false);
  });
});
