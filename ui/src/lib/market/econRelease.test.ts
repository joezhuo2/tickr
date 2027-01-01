import { describe, expect, it } from "vitest";
import { RELEASES, leadError, releaseName } from "./econRelease";
import { isEventKind, kindLevelError, levelNoun, levelUnit } from "../alerts/alerts";
import { alertSummary } from "../format";

describe("economic release alerts", () => {
  it("names releases by their stable key", () => {
    expect(releaseName("NFP")).toBe("Nonfarm payrolls");
    expect(releaseName("XYZ")).toBe("XYZ");
    expect(new Set(RELEASES.map((r) => r.key)).size).toBe(RELEASES.length);
  });

  it("takes a whole lead time from 1 to 1440 minutes", () => {
    expect(leadError(10)).toBeNull();
    expect(leadError(1440)).toBeNull();
    for (const bad of [0, 1441, 2.5, undefined, NaN]) expect(leadError(bad)).not.toBeNull();
    expect(kindLevelError("econ_release", 0)).toBe(leadError(0));
    expect(kindLevelError("econ_release", 15)).toBeNull();
  });

  it("is an event kind measured in minutes", () => {
    expect(isEventKind("econ_release")).toBe(true);
    expect(levelNoun("econ_release")).toBe("Minutes");
    expect(levelUnit("econ_release")).toBe("min before");
    const a = { symbol: "CPI", kind: "econ_release" as const, level: 10, direction: "above" as const, reference: null };
    expect(alertSummary(a)).toBe("10 min before CPI");
  });
});
