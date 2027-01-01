import { describe, expect, it } from "vitest";
import { indicatorCatalog } from "../studies/indicatorCatalog";
import { OVERLAY_TOGGLES } from "../studies/indicators";
import { ANALYSIS_HOME, CHART_GROUPS, SETTINGS, matchSettings } from "./settingsSearch";

describe("settings search", () => {
  it("suggests the first settings when the query is empty", () => {
    expect(matchSettings("  ").map((e) => e.label)).toEqual(SETTINGS.slice(0, 8).map((e) => e.label));
  });

  it("ranks label prefixes, then label matches, then section matches", () => {
    const found = matchSettings("the");
    expect(found[0].label).toBe("Theme");
    expect(matchSettings("model").map((e) => e.label)).toEqual(["Model", "News model", "Events model", "Ask AI model", "Why it's moving model", "Strategy builder model", "Optimizer model", "Audit model"]);
    expect(matchSettings("backup").map((e) => e.label).slice(0, 2)).toEqual(["Export", "Import"]);
    expect(matchSettings("back up")[0]).toMatchObject({ label: "Back up now", tab: "backup" });
    expect(matchSettings("floating")[0]).toMatchObject({ label: "Floating ticker", tab: "display" });
    expect(matchSettings("zzz")).toEqual([]);
    expect(matchSettings("provider").map((e) => e.tab)).toEqual(["data", "ai"]);
    expect(matchSettings("auto an")[0]).toMatchObject({ label: "Auto analyze", indicator: ANALYSIS_HOME });
    expect(matchSettings("head and")[0]).toMatchObject({ label: "Head and shoulders", section: "Indicators · Chart patterns", indicator: "analysis:chart_patterns" });
    expect(CHART_GROUPS.map((g) => g.id)).not.toContain("patterns");
    expect(matchSettings("maximum candles")[0]).toMatchObject({ tab: "chart", part: "limits" });
  });

  it("points hotkey entries at their category and respects the limit", () => {
    const hit = matchSettings("ruler")[0];
    expect(hit).toMatchObject({ tab: "hotkeys", group: "draw" });
    expect(matchSettings("hotkeys", SETTINGS, 5)).toHaveLength(5);
    expect(new Set(SETTINGS.map((e) => `${e.tab} ${e.group ?? ""} ${e.label}`)).size).toBe(SETTINGS.length);
  });

  it("gives Notifications its own section", () => {
    expect(matchSettings("do not")[0]).toMatchObject({ label: "Do not disturb", tab: "notifications", section: "Notifications" });
    expect(matchSettings("digest")[0]).toMatchObject({ label: "Daily digest", tab: "notifications" });
    expect(CHART_GROUPS.map((g) => g.id)).not.toContain("notifications");
  });

  it("finds every technical analysis option in its Indicators home", () => {
    const ids = new Set(indicatorCatalog([]).map((x) => x.id));
    for (const label of ["Auto analyze", ...OVERLAY_TOGGLES.map((o) => o.label)]) {
      const hit = SETTINGS.find((e) => e.label === label && e.indicator);
      expect(hit, label).toBeDefined();
      expect(ids.has(hit!.indicator!), label).toBe(true);
    }
  });
});
