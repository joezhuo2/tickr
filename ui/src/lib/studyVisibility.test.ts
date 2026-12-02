import { describe, expect, it } from "vitest";
import { activeStudies, cleanVisible, studyShown } from "./studyVisibility";
import { cleanSettings } from "./studySettings";
import { captureTemplate } from "./templates";

describe("study visibility by interval", () => {
  it("keeps valid partial interval lists and drops all-or-nothing ones", () => {
    const v = cleanVisible({ sma: ["days", "minutes", "bogus"], ema: [], rsi_study: ["minutes", "hours", "days", "weeks"], "pine:3": ["weeks"], "sma-2": ["hours"], "ema-4": ["hours"], "Bad Key": ["days"], obv: "days" }, new Set(["sma-2"]));
    expect(v).toEqual({ sma: ["minutes", "days"], "pine:3": ["weeks"], "sma-2": ["hours"] });
  });

  it("loads old settings without the field as all intervals", () => {
    const s = cleanSettings({ sma: { length: 9 } });
    expect(s.visible).toEqual({});
    expect(studyShown("sma", s, "minutes")).toBe(true);
  });

  it("prunes copies that no longer exist", () => {
    const s = cleanSettings({ extras: [{ key: "sma-2", study: "sma", params: {}, tf: "chart" }], visible: { "sma-2": ["days"], "sma-3": ["days"] } });
    expect(s.visible).toEqual({ "sma-2": ["days"] });
  });

  it("turns studies off only on the hidden intervals", () => {
    const s = cleanSettings({ visible: { obv: ["days", "weeks"] } });
    expect(activeStudies({ obv: true, pivots: true, svp: false }, s, "minutes")).toEqual({ obv: false, pivots: true, svp: false });
    expect(activeStudies({ obv: true }, s, "days")).toEqual({ obv: true });
    expect(studyShown("obv", s, null)).toBe(true);
  });

  it("travels with templates", () => {
    const s = cleanSettings({ visible: { sma: ["days"] } });
    const extra = captureTemplate({} as never, s, []);
    expect(cleanSettings(JSON.parse(JSON.stringify(extra.settings))).visible).toEqual({ sma: ["days"] });
  });
});
