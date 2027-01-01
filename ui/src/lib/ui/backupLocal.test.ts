import { describe, expect, it } from "vitest";
import { applyLocal, parseLocal, withLocal } from "./backupLocal";

function fake(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

const alert = { id: 1, symbol: "AAPL", interval: "1d", label: "x", expr: "rsi(14) > 70", line: null, enabled: true, fired_at: null };

describe("restoring into full storage", () => {
  const limited = (init: Record<string, string>, room: number) => {
    const s = fake(init);
    let used = Object.values(init).join("").length;
    return {
      ...s,
      setItem(k: string, v: string) {
        const next = used - (s.getItem(k)?.length ?? 0) + v.length;
        if (next > room) throw new DOMException("full", "QuotaExceededError");
        used = next;
        s.setItem(k, v);
      },
      removeItem(k: string) {
        used -= s.getItem(k)?.length ?? 0;
        s.removeItem(k);
      },
    };
  };
  it("puts every old value back and says so", () => {
    const old = { "tickr.rr": "2", "tickr.magnet": "0" };
    const store = limited(old, 20);
    expect(() => applyLocal(store, { rr: 5, compare: ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL"], magnet: true })).toThrow("storage is full");
    expect([store.getItem("tickr.rr"), store.getItem("tickr.magnet"), store.getItem("tickr.compare")]).toEqual(["2", "0", null]);
  });
  it("can be undone when the rest of the restore fails", () => {
    const store = fake({ "tickr.rr": "2" });
    const undo = applyLocal(store, { rr: 5, magnet: true });
    expect(store.getItem("tickr.rr")).toBe("5");
    undo();
    expect([store.getItem("tickr.rr"), store.getItem("tickr.magnet")]).toEqual(["2", null]);
  });
});

describe("backup local state", () => {
  it("round-trips theme colors, studies, indicator alerts and magnet", () => {
    const src = fake({
      "tickr.custom": JSON.stringify({ main: "#ff0000", sub: "", font: "serif", mono: "", colors: {} }),
      "tickr.studies": JSON.stringify({ ichimoku: true }),
      "tickr.studySettings": JSON.stringify({ ichimoku: { displacement: 30 } }),
      "tickr.chartAlerts": JSON.stringify([alert]),
      "tickr.magnet": "1",
      "tickr.hideDrawings": "1",
      "tickr.technicalsSettingsOpen": "1",
      "tickr.technicalsSignalsOpen": "1",
      "tickr.panes": JSON.stringify({ groups: [["price"], ["macd", "rsi"]], left: "percent" }),
      "tickr.rr": "3.5",
      "tickr.drawingStyles": JSON.stringify({ defaults: { trend: { color: "#ff0000", width: 2, dashed: true } }, templates: [{ name: "Red", color: "#ff0000", width: 3, dashed: false }] }),
    });
    const text = withLocal('{"app":"tickr","settings":{}}', src);
    const dst = fake();
    applyLocal(dst, parseLocal(text));
    expect(JSON.parse(dst.getItem("tickr.custom")!).main).toBe("#ff0000");
    expect(JSON.parse(dst.getItem("tickr.studies")!).ichimoku).toBe(true);
    expect(JSON.parse(dst.getItem("tickr.chartAlerts")!)).toEqual([alert]);
    expect(dst.getItem("tickr.magnet")).toBe("1");
    expect(dst.getItem("tickr.hideDrawings")).toBe("1");
    expect(dst.getItem("tickr.rr")).toBe("3.5");
    expect(JSON.parse(dst.getItem("tickr.drawingStyles")!)).toEqual({ defaults: { trend: { color: "#ff0000", width: 2, dashed: true } }, templates: [{ name: "Red", color: "#ff0000", width: 3, dashed: false }] });
    expect(dst.getItem("tickr.technicalsSettingsOpen")).toBe("1");
    expect(dst.getItem("tickr.technicalsSignalsOpen")).toBe("1");
    expect(JSON.parse(dst.getItem("tickr.panes")!)).toEqual({ groups: [["price"], ["macd", "rsi"], ["stoch"], ["obv"], ["cci"], ["willr"], ["mfi"], ["stochrsi"], ["aroon"], ["cmf"], ["roc"], ["rsi_study"], ["macd_study"], ["atr"], ["adx"], ["dmi"], ["bbpct"], ["bbw"], ["ao"], ["trix"], ["tsi"], ["vortex"], ["chop"], ["hv"], ["ad"], ["correl"], ["vdelta"], ["cvd"], ["klinger"], ["force"], ["eom"], ["nvi"], ["pvi"], ["pvt"], ["rvol"], ["squeeze"], ["ppo"], ["uo"], ["fisher"], ["stc"], ["wavetrend"], ["coppock"], ["kst"], ["dpo"], ["crsi"], ["elder"], ["bop"], ["mass"], ["cmo"], ["mom"], ["rs"], ["seasonality"], ["pine"], ["revenue"], ["eps"], ["pe"]], left: "percent" });
    expect(JSON.parse(dst.getItem("tickr.studySettings")!).ichimoku.displacement).toBe(30);
    expect(JSON.parse(dst.getItem("tickr.studySettings")!).stoch.k).toBe(14);
  });

  it("round-trips drawing groups", () => {
    const groups = { AAPL: { groups: [{ id: 1, name: "Levels", parent: null, locked: true }], of: { 7: 1 } } };
    const dst = fake();
    applyLocal(dst, parseLocal(withLocal("{}", fake({ "tickr.drawingGroups": JSON.stringify(groups) }))));
    expect(JSON.parse(dst.getItem("tickr.drawingGroups")!)).toEqual(groups);
  });

  it("round-trips indicator favorites and hidden legends", () => {
    const src = fake({ "tickr.indicatorFavorites": JSON.stringify(["study:kama", 3]), "tickr.hiddenIndicators": JSON.stringify(["sma-2", "pine:4"]), "tickr.drawFavorites": JSON.stringify(["fibext", 7, "trend"]) });
    const dst = fake();
    applyLocal(dst, parseLocal(withLocal("{}", src)));
    expect(JSON.parse(dst.getItem("tickr.indicatorFavorites")!)).toEqual(["study:kama"]);
    expect(JSON.parse(dst.getItem("tickr.hiddenIndicators")!)).toEqual(["sma-2", "pine:4"]);
    expect(JSON.parse(dst.getItem("tickr.drawFavorites")!)).toEqual(["fibext", "trend"]);
    expect(parseLocal('{"local":{}}').hidden_indicators).toBeUndefined();
  });

  it("round-trips extra study instances and still imports old study settings", () => {
    const extras = [{ key: "rsi_study-2", study: "rsi_study", params: { length: 7, source: 0 }, tf: "1d" }];
    const src = fake({ "tickr.studySettings": JSON.stringify({ timeframes: { cci: "60m" }, extras }) });
    const dst = fake();
    applyLocal(dst, parseLocal(withLocal("{}", src)));
    const saved = JSON.parse(dst.getItem("tickr.studySettings")!);
    expect(saved.extras).toEqual(extras);
    expect(saved.timeframes).toEqual({ cci: "60m" });
    const old = parseLocal(JSON.stringify({ local: { studies: { cci: true }, study_settings: { cci: { length: 30 } } } }));
    expect(old.studies!.cci).toBe(true);
    expect(old.study_settings!.cci.length).toBe(30);
    expect(old.study_settings!.extras).toEqual([]);
  });

  it("an old backup leaves existing local state alone", () => {
    const dst = fake({ "tickr.studies": '{"ichimoku":true}', "tickr.magnet": "1" });
    applyLocal(dst, parseLocal('{"app":"tickr","settings":{}}'));
    expect(dst.getItem("tickr.studies")).toBe('{"ichimoku":true}');
    expect(dst.getItem("tickr.magnet")).toBe("1");
    expect(dst.getItem("tickr.hideDrawings")).toBeNull();
  });

  it("round-trips saved Pine scripts and the strategy script", () => {
    const scripts = [{ id: 1, name: "A", source: "//@version=6\nindicator(\"A\")\nplot(close)\n", inputs: { x: 2 }, styles: { "plot:0": { hidden: true } }, on: true }];
    const src = fake({ "tickr.pineScripts": JSON.stringify(scripts), "tickr.backtest": JSON.stringify({ mode: "pine", pine: "s", inputs: { y: 1 }, entry: "e" }) });
    const dst = fake({ "tickr.backtest": JSON.stringify({ entry: "keep", pine: "old" }) });
    applyLocal(dst, parseLocal(withLocal("{}", src)));
    expect(JSON.parse(dst.getItem("tickr.pineScripts")!)).toEqual(scripts);
    expect(JSON.parse(dst.getItem("tickr.backtest")!)).toEqual({ entry: "keep", pine: "s", inputs: { y: 1 } });
  });

  it("backs up the single v0.12.1 indicator as a script list", () => {
    const src = fake({ "tickr.pineIndicator": JSON.stringify({ on: true, script: "//@version=6\nindicator(\"Old\")\nplot(close)\n", inputs: {}, styles: {} }) });
    expect(parseLocal(withLocal("{}", src)).pine_scripts).toMatchObject([{ id: 1, name: "Old", on: true }]);
    const dst = fake({ "tickr.pineScripts": "[]" });
    applyLocal(dst, parseLocal('{"app":"tickr","version":"0.12.1","settings":{},"local":{"magnet":true}}'));
    expect(dst.getItem("tickr.pineScripts")).toBe("[]");
    expect(dst.getItem("tickr.backtest")).toBeNull();
  });

  it("drops malformed entries", () => {
    const l = parseLocal(JSON.stringify({ local: { chart_alerts: [alert, { id: "x" }, null], studies: 5, custom: { main: "nope" }, panes: { left: "log" } } }));
    expect(l.chart_alerts).toEqual([alert]);
    expect(Object.values(l.studies!).every((v) => v === false)).toBe(true);
    expect(l.custom!.main).toBe("");
    expect(l.panes!.left).toBe("off");
  });

  it("round-trips screener options and heatmap choices", () => {
    const src = fake({
      "tickr.screenOptions": JSON.stringify({ universe: "ndx", interval: "15m", refresh: 300, alert: true }),
      "tickr.heatmapPrefs": JSON.stringify({ index: "crypto", size: "volume", color: "perf_1w" }),
    });
    const l = parseLocal(withLocal("{}", src));
    expect(l.screen_options).toEqual({ universe: "ndx", interval: "15m", refresh: 300, alert: true });
    expect(l.heatmap_prefs).toEqual({ index: "crypto", size: "volume", color: "perf_1w" });
    const dst = fake();
    applyLocal(dst, l);
    expect(JSON.parse(dst.getItem("tickr.screenOptions")!)).toEqual(l.screen_options);
    expect(JSON.parse(dst.getItem("tickr.heatmapPrefs")!)).toEqual(l.heatmap_prefs);
    expect(parseLocal(JSON.stringify({ local: { screen_options: { universe: "dow" } } })).screen_options!.universe).toBe("watchlist");
  });

  it("round-trips the backtest run history", () => {
    const run = { id: 1, time: 2, symbol: "AAPL", bars: 3, from: 0, to: 60, mode: "rules", params: { entry: "close > 1" }, metrics: { total_return: 1, profit_factor: null, sharpe: null, max_drawdown: 0, win_rate: null, count: 0 }, curve: [{ t: 0, equity: 1, drawdown: 0 }], pinned: true };
    const l = parseLocal(withLocal("{}", fake({ "tickr.backtestRuns": JSON.stringify([run]) })));
    expect(l.backtest_runs).toEqual([run]);
    const dst = fake();
    applyLocal(dst, l);
    expect(JSON.parse(dst.getItem("tickr.backtestRuns")!)).toEqual([run]);
  });

  it("round-trips saved strategies", () => {
    const src = fake({ "tickr.strategies": JSON.stringify([{ id: 2, name: "Tuned", mode: "pine", pine: "x", inputs: { len: 30 }, stage: "optimize" }]) });
    const l = parseLocal(withLocal("{}", src));
    expect(l.strategies).toMatchObject([{ id: 2, name: "Tuned", inputs: { len: 30 }, stage: "optimize" }]);
    const dst = fake();
    applyLocal(dst, l);
    expect(JSON.parse(dst.getItem("tickr.strategies")!)).toEqual(l.strategies);
  });
});
