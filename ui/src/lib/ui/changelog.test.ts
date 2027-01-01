import { describe, expect, it } from "vitest";
import changelog from "../../../../CHANGELOG.md?raw";
import { highlights, inline, parseChangelog, releaseSection, searchReleases, shouldShow } from "./changelog";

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

  it("parses releases, groups and wrapped bullets", () => {
    const r = parseChangelog(`${SAMPLE}\nLoose note\nsecond line.\n\n[1.1.0]: https://example.com\n`);
    expect(r.map((x) => [x.version, x.date])).toEqual([["1.2.0", "2026-12-01"], ["1.1.0", "2026-11-01"]]);
    expect(r[0].groups.map((g) => [g.heading, g.items.length])).toEqual([["Added", 2], ["Fixed", 1]]);
    expect(r[0].groups[0].items[0]).toBe("**Hover peek:** hover a ticker to see a mini chart with `peek`.");
    expect(r[1].groups[0].items).toEqual(["**Old thing:** older.", "Loose note second line."]);
    expect(parseChangelog(changelog).length).toBeGreaterThan(100);
  });

  it("splits a bullet into bold, code and text", () => {
    expect(inline("**Peek:** see `peek` and a [link](https://example.com).")).toEqual([
      { kind: "bold", text: "Peek:" },
      { kind: "text", text: " see " },
      { kind: "code", text: "peek" },
      { kind: "text", text: " and a link." },
    ]);
  });

  it("searches bullets and version numbers", () => {
    const r = parseChangelog(SAMPLE);
    expect(searchReleases(r, " ")).toBe(r);
    const hit = searchReleases(r, "CRASH");
    expect(hit.map((x) => x.version)).toEqual(["1.2.0"]);
    expect(hit[0].groups).toEqual([{ heading: "Fixed", items: ["**Crash:** no more crash."] }]);
    expect(searchReleases(r, "v1.1")).toEqual([r[1]]);
    expect(searchReleases(r, "nothing here")).toEqual([]);
  });

  it("shows after an update but not on first install", () => {
    expect(shouldShow(null, "1.2.0", false)).toBe(false);
    expect(shouldShow(null, "1.2.0", true)).toBe(true);
    expect(shouldShow("1.1.0", "1.2.0", true)).toBe(true);
    expect(shouldShow("1.2.0", "1.2.0", true)).toBe(false);
    expect(shouldShow("1.1.0", "", true)).toBe(false);
  });
});
