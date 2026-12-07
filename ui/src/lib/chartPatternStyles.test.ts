import { describe, expect, it } from "vitest";
import { DEFAULT_CHART_STYLE, allChartStyles, chartStyle, cleanChartStyles, lineDash, withChartStyle } from "./chartPatternStyles";
import { CHART_PATTERN_KINDS } from "./patternInfo";

describe("chart pattern styles", () => {
  it("keeps valid non-default styles for known chart patterns only", () => {
    const map = cleanChartStyles({
      bullish_fvg: { color: "#AABBCC", line: "dotted", width: 2, shade: true, fill: "#112233" },
      double_top: { color: "red", line: "wavy", width: 9, shade: "yes", fill: 3 },
      hammer: { color: "#aabbcc" },
      made_up: { color: "#aabbcc" },
    });
    expect(map).toEqual({ bullish_fvg: { color: "#aabbcc", line: "dotted", width: 2, shade: true, fill: "#112233" } });
    expect(cleanChartStyles(null)).toEqual({});
    expect(cleanChartStyles([1])).toEqual({});
  });

  it("drops a style set back to the default and copies one style to every kind", () => {
    const map = withChartStyle({}, "nr7", { ...DEFAULT_CHART_STYLE, shade: true });
    expect(chartStyle(map, "nr7").shade).toBe(true);
    expect(withChartStyle(map, "nr7", DEFAULT_CHART_STYLE)).toEqual({});
    expect(chartStyle({}, "nr7")).toBe(DEFAULT_CHART_STYLE);
    expect(Object.keys(allChartStyles({ ...DEFAULT_CHART_STYLE, width: 3 }))).toHaveLength(CHART_PATTERN_KINDS.length);
    expect(allChartStyles(DEFAULT_CHART_STYLE)).toEqual({});
  });

  it("dashes by style and width", () => {
    expect([lineDash("solid", 2), lineDash("dashed", 1), lineDash("dotted", 2)]).toEqual([[], [5, 3], [2, 5]]);
  });
});
