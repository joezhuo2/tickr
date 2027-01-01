import { describe, expect, it } from "vitest";
import { cleanSettings, defaultSettings, instanceLabel, nextKey, paramText, studyInstances } from "./studySettings";

describe("study settings", () => {
  it("defaults to the previously fixed values", () => {
    const d = defaultSettings();
    expect(d.stoch).toEqual({ k: 14, smooth: 3, d: 3 });
    expect(d.ichimoku).toEqual({ conversion: 9, base: 26, spanB: 52, displacement: 26 });
    expect(d.supertrend).toEqual({ length: 10, multiplier: 3 });
    expect(d.pivotType).toBe("classic");
    expect(d.zigzag).toEqual({ percent: 5 });
    expect(d.linreg).toEqual({ length: 100, deviations: 2, source: 0 });
    expect(d.stochrsi).toEqual({ rsi: 14, stoch: 14, k: 3, d: 3, source: 0 });
    expect([d.aroon.length, d.cmf.length, d.roc.length]).toEqual([25, 20, 9]);
    expect(d.vpArea).toBe(70);
    expect(d.showPoc).toBe(true);
    expect(cleanSettings({ vpArea: 99, showPoc: false })).toMatchObject({ vpArea: 95, showPoc: false });
    expect(d.srMax).toBe(4);
    expect([d.srMerge, d.srMergeUnit]).toEqual([0.5, "%"]);
    expect([cleanSettings({ srMerge: -1 }).srMerge, cleanSettings({ srMerge: 2.5, srMergeUnit: "$" }).srMergeUnit, cleanSettings({ srMergeUnit: "x" }).srMergeUnit]).toEqual([0, "$", "%"]);
    expect([cleanSettings({ srMax: -1 }).srMax, cleanSettings({ srMax: 99 }).srMax, cleanSettings({ srMax: 7.4 }).srMax, cleanSettings({ srMax: "x" }).srMax]).toEqual([0, 20, 7, 4]);
    expect([d.srMin, cleanSettings({ srMin: 0 }).srMin, cleanSettings({ srMin: 4.4 }).srMin, cleanSettings({ srMin: 999 }).srMin, cleanSettings({ srMin: "x" }).srMin]).toEqual([2, 2, 4, 50, 2]);
    expect([d.srDays, d.srSort]).toEqual([0, "touches"]);
    expect([cleanSettings({ srDays: -5 }).srDays, cleanSettings({ srDays: 30.6 }).srDays, cleanSettings({ srDays: 1e9 }).srDays, cleanSettings({ srDays: "x" }).srDays]).toEqual([0, 31, 3650, 0]);
    expect([cleanSettings({ srSort: "sides" }).srSort, cleanSettings({ srSort: "toString" }).srSort, cleanSettings({ srSort: 1 }).srSort]).toEqual(["sides", "touches", "touches"]);
  });

  it("clamps, rounds and rejects bad values", () => {
    const s = cleanSettings({ stoch: { k: 0, smooth: 7.6, d: "x" }, psar: { step: 0.5, max: 0.1 }, supertrend: { multiplier: 99 }, pivotType: "nope" });
    expect(s.stoch).toEqual({ k: 1, smooth: 8, d: 3 });
    expect(s.psar).toEqual({ step: 0.5, max: 0.5 });
    expect(s.supertrend.multiplier).toBe(10);
    expect(s.pivotType).toBe("classic");
    expect(cleanSettings({ pivotType: "woodie" }).pivotType).toBe("woodie");
  });

  it("turns old single-study settings into instance one", () => {
    const old = cleanSettings({ cci: { length: 30 }, stoch: { k: 9 } });
    expect(old.extras).toEqual([]);
    expect(old.timeframes).toEqual({});
    expect(studyInstances({ cci: true, obv: true }, old)).toEqual([{ key: "cci", study: "cci", params: { length: 30 }, tf: "chart" }]);
  });

  it("cleans extra instances and timeframes", () => {
    const s = cleanSettings({
      timeframes: { cci: "1d", zigzag: "1d", stoch: "7m", bogus: "1d" },
      extras: [
        { key: "rsi_study-2", study: "rsi_study", params: { length: 0 }, tf: "60m" },
        { key: "rsi_study-2", study: "rsi_study", params: {}, tf: "chart" },
        { key: "cci-1", study: "cci", params: {} },
        { key: "nope-2", study: "nope" },
        { key: "linreg-3", study: "linreg", params: { length: 50 }, tf: "1d" },
        null,
      ],
    });
    expect(s.timeframes).toEqual({ cci: "1d" });
    expect(s.extras).toEqual([
      { key: "rsi_study-2", study: "rsi_study", params: { length: 1, source: 0 }, tf: "60m" },
      { key: "linreg-3", study: "linreg", params: { length: 50, deviations: 2, source: 0 }, tf: "chart" },
    ]);
    expect(studyInstances({ cci: true }, s).map((x) => [x.key, x.tf])).toEqual([["cci", "1d"], ["rsi_study-2", "60m"], ["linreg-3", "chart"]]);
    expect(nextKey("rsi_study", s)).toBe("rsi_study-3");
    expect(nextKey("linreg", s)).toBe("linreg-2");
  });

  it("keeps study inputs only on moving averages and names them in the legend", () => {
    const s = cleanSettings({
      sma: { length: 9, source: 4 },
      inputs: { sma: "rsi_study", ema: "ema", cci: "rsi_study", bogus: "x", kama: "Bad Key" },
      extras: [{ key: "ema-2", study: "ema", params: {}, tf: "chart", input: "macd_study-2" }, { key: "rsi_study-2", study: "rsi_study", params: {}, input: "sma" }],
    });
    expect(s.inputs).toEqual({ sma: "rsi_study" });
    expect(s.extras[0].input).toBe("macd_study-2");
    expect("input" in s.extras[1]).toBe(false);
    const [sma, ema] = studyInstances({ sma: true }, s);
    expect(sma.input).toBe("rsi_study");
    expect(paramText(sma)).toBe("9 hl2 on RSI");
    expect(paramText(ema)).toBe("20 on MACD 2");
    expect(paramText(studyInstances({ cci: true }, s)[0])).toBe("20");
    expect(instanceLabel("bogus")).toBe("bogus");
  });

  it("keeps line styles only for EMA and VWAP copies that exist", () => {
    const styles = { ema: { color: "#FF0000", line: "dashed", width: 2 }, "ema-2": { color: "red", line: "wavy", width: 9 }, "ema-3": { color: "#00ff00" }, "vwap_study-2": { width: 3 }, sma: { color: "#00ff00" } };
    const s = cleanSettings({ styles, extras: [{ key: "ema-2", study: "ema", params: {} }, { key: "vwap_study-2", study: "vwap_study", params: {} }] });
    expect(s.styles).toEqual({ ema: { color: "#ff0000", line: "dashed", width: 2 }, "vwap_study-2": { color: "", line: "solid", width: 3 } });
  });

  it("names only the VWAP options that differ from the defaults", () => {
    expect(studyInstances({ vwap_study: true }, defaultSettings()).map(paramText)).toEqual([""]);
    expect(studyInstances({ vwap_study: true }, cleanSettings({ vwap_study: { anchor: 1, source: 0, offset: 3, band2: 2 } })).map(paramText)).toEqual(["week close"]);
  });
});
