import { describe, expect, it } from "vitest";
import { aggregate } from "../chart/aggregate";
import { accumulationDistribution, alligator, aroon, atr, awesome, bollingerPercent, bollingerWidth, cci, choppiness, cmf, computeStudy, correlation, dema, dmi, donchian, fractals, historicalVolatility, hma, ichimoku, instanceOutput, instanceOutputs, kama, keltner, source, tema, trix, tsi, vortex, vwap, linearRegression, macd, mfi, obv, parabolicSar, pivotPeriod, pivots, roc, rsiSeries, stochRsi, stochastic, studyTimeframe, supertrend, vwma, williamsR, wma, zigzag } from "./studies";
import type { Candle } from "../types";
import { chandelier, lowerDelta, relativeVolume, squeeze, volumeDelta } from "./studies";
import { defaultSettings } from "./studySettings";

const k = (t: number, h: number, l: number, c: number, v = 10): Candle => ({ t, o: c, h, l, c, v });
const ramp = (n: number, step = 1) => Array.from({ length: n }, (_, i) => k(i, 10 + i * step + 1, 10 + i * step - 1, 10 + i * step));

const UTC = { timezone: "UTC", gmtoffset: 0 };

describe("studies", () => {
  it("computes stochastic %K and %D with warm-up nulls", () => {
    const { k: fast, d } = stochastic(ramp(10), 3, 1, 2);
    expect(fast.slice(0, 3)).toEqual([null, null, 75]);
    expect(d[2]).toBeNull();
    expect(d[3]).toBe(75);
    expect(stochastic([k(0, 5, 5, 5), k(1, 5, 5, 5)], 2, 1, 1).k[1]).toBe(50);
  });

  it("shifts the Ichimoku spans forward and the lagging line back", () => {
    const c = ramp(12);
    const i = ichimoku(c, 2, 3, 4);
    expect(i.tenkan[1]).toBe((c[1].h + c[0].l) / 2);
    expect(i.kijun[1]).toBeNull();
    expect(i.spanA[4]).toBeNull();
    expect(i.spanA[5]).toBe((i.tenkan[2]! + i.kijun[2]!) / 2);
    expect(i.spanB[6]).toBe((c[3].h + c[0].l) / 2);
    expect(i.chikou[0]).toBe(c[3].c);
    expect(i.chikou[11]).toBeNull();
    expect(i.spanA).toHaveLength(15);
    expect(i.spanA[14]).toBe((i.tenkan[11]! + i.kijun[11]!) / 2);
    expect(i.spanB[14]).toBe((c[11].h + c[8].l) / 2);
  });

  it("keeps Supertrend below a rising market and flips above a falling one", () => {
    const up = supertrend(ramp(30), 5, 2);
    expect(up.value[3]).toBeNull();
    expect(up.up[29]).toBe(true);
    expect(up.value[29]!).toBeLessThan(39);
    const c = [...ramp(20), ...Array.from({ length: 20 }, (_, i) => k(20 + i, 30 - i * 3 + 1, 30 - i * 3 - 1, 30 - i * 3))];
    const turn = supertrend(c, 5, 2);
    expect(turn.up[39]).toBe(false);
    expect(turn.value[39]!).toBeGreaterThan(c[39].c);
  });

  it("accumulates on-balance volume by close direction", () => {
    expect(obv([k(0, 1, 1, 10, 5), k(1, 1, 1, 11, 7), k(2, 1, 1, 11, 9), k(3, 1, 1, 9, 4)])).toEqual([0, 7, 7, 3]);
  });

  it("derives pivots from the previous period only", () => {
    const day = 86400;
    const c = [k(0, 12, 8, 10), k(100, 14, 9, 11), k(day, 20, 15, 16), k(2 * day, 1, 1, 1)];
    const p = pivots(c, pivotPeriod("5m", UTC));
    expect(p[0]).toBeNull();
    expect(p[1]).toBeNull();
    expect(p[2]).toEqual({ p: 11, r1: 14, s1: 8, r2: 17, s2: 5 });
    expect(p[3]!.p).toBeCloseTo((20 + 15 + 16) / 3);
    expect(pivotPeriod("1d", UTC)(0)).toBe(1970 * 12);
    const futures = pivotPeriod("1d", { timezone: "America/New_York", gmtoffset: -18000 });
    expect(futures(Date.UTC(2026, 6, 1, 4) / 1000)).toBe(2026 * 12 + 6);
    expect(pivotPeriod("1wk", UTC)(0)).toBe(1970);
  });

  it("decouples the Ichimoku displacement from the base period", () => {
    const c = ramp(12);
    const i = ichimoku(c, 2, 3, 4, 1);
    expect(i.spanA).toHaveLength(13);
    expect(i.chikou[0]).toBe(c[1].c);
    expect(i.spanB[4]).toBe((c[3].h + c[0].l) / 2);
  });

  it("derives fibonacci, camarilla and woodie pivots", () => {
    const day = 86400;
    const c = [k(0, 12, 8, 10), k(100, 14, 9, 12), k(day, 20, 15, 16)];
    const at = (t: "fibonacci" | "camarilla" | "woodie") => pivots(c, pivotPeriod("5m", UTC), t)[2]!;
    const p = 34 / 3;
    expect(at("fibonacci").r1).toBeCloseTo(p + 0.382 * 6);
    expect(at("fibonacci").s2).toBeCloseTo(p - 0.618 * 6);
    expect(at("camarilla").r2).toBeCloseTo(13.1);
    expect(at("camarilla").s1).toBeCloseTo(11.45);
    expect(at("woodie")).toEqual({ p: 11.5, r1: 15, s1: 9, r2: 17.5, s2: 5.5 });
  });

  it("builds Keltner channels from an EMA and Wilder ATR", () => {
    const c = [k(0, 11, 9, 10), k(1, 12, 10, 11), k(2, 13, 11, 12), k(3, 14, 12, 13)];
    const { upper, mid, lower } = keltner(c, 2, 2, 2);
    expect(mid[0]).toBeNull();
    expect(mid[1]).toBe(10.5);
    expect(mid[2]).toBeCloseTo(11.5);
    expect(upper[1]).toBe(14.5);
    expect(lower[3]).toBeCloseTo(mid[3]! - 4);
  });

  it("tracks the highest high and lowest low for Donchian", () => {
    const d = donchian(ramp(5), 3);
    expect(d.upper[1]).toBeNull();
    expect(d.upper[2]).toBe(13);
    expect(d.lower[4]).toBe(11);
    expect(d.mid[4]).toBe(13);
  });

  it("computes CCI, Williams %R and MFI by hand", () => {
    const c = [k(0, 12, 8, 10), k(1, 13, 9, 11), k(2, 17, 11, 14)];
    const x = cci(c, 3);
    expect(x[1]).toBeNull();
    expect(x[2]).toBeCloseTo(100, 6);
    expect(cci([k(0, 5, 5, 5), k(1, 5, 5, 5)], 2)[1]).toBe(0);
    expect(williamsR(c, 3)[2]).toBeCloseTo(-100 / 3);
    expect(williamsR([k(0, 5, 5, 5)], 1)[0]).toBe(-50);
    const m = [k(0, 10, 10, 10, 5), k(1, 12, 12, 12, 2), k(2, 11, 11, 11, 4), k(3, 11, 11, 11, 9)];
    expect(mfi(m, 2)[1]).toBeNull();
    expect(mfi(m, 2)[2]).toBeCloseTo(100 - 100 / (1 + 24 / 44));
    expect(mfi(m, 2)[3]).toBe(0);
    expect(mfi(ramp(4), 2)[3]).toBe(100);
  });

  it("steps and flips the Parabolic SAR", () => {
    const up = parabolicSar(ramp(5));
    expect(up.value[0]).toBeNull();
    expect(up.value[1]).toBe(9);
    expect(up.value[2]).toBe(9);
    expect(up.value[3]).toBeCloseTo(9.16, 6);
    expect(up.value[4]).toBeCloseTo(9.4504, 6);
    const flip = parabolicSar([k(0, 11, 9, 10), k(1, 12, 10, 11), k(2, 9, 5, 6)]);
    expect(flip.value[2]).toBe(12);
    expect(flip.up[2]).toBe(false);
  });

  it("weights WMA, Hull MA and VWMA", () => {
    expect(wma(ramp(5), 3)[1]).toBeNull();
    expect(wma(ramp(5), 3)[2]).toBeCloseTo(68 / 6);
    const h = hma(ramp(8), 4);
    expect(h[3]).toBeNull();
    expect(h[4]).toBeCloseTo(14);
    expect(h[7]).toBeCloseTo(17);
    expect(vwma([k(0, 10, 10, 10, 1), k(1, 20, 20, 20, 3)], 2)).toEqual([null, 17.5]);
    expect(vwma([k(0, 10, 10, 10, 0)], 1)).toEqual([null]);
  });

  it("marks ZigZag pivots on percent reversals and never moves a confirmed one", () => {
    const c = [100, 110, 104, 103, 112, 100].map((p, i) => k(i, p, p, p));
    const full = zigzag(c, 5);
    expect(full).toEqual([100, 110, null, 103, 112, 100]);
    for (let m = 1; m <= c.length; m++) {
      const part = zigzag(c.slice(0, m), 5);
      const shown = part.flatMap((v, i) => (v == null ? [] : [i]));
      for (const i of shown.slice(0, -1)) expect(part[i]).toBe(full[i]);
    }
    expect(zigzag([], 5)).toEqual([]);
  });

  it("fits a linear regression channel over the last bars", () => {
    const line = linearRegression(ramp(5), 3, 2);
    expect(line.mid[1]).toBeNull();
    expect(line.mid.slice(2)).toEqual([12, 13, 14].map((x) => expect.closeTo(x, 9)));
    expect(line.upper[4]).toBeCloseTo(14);
    const bent = linearRegression([1, 3, 2].map((p, i) => k(i, p, p, p)), 3, 2);
    expect(bent.mid[2]).toBeCloseTo(2.5);
    expect(bent.upper[2]).toBeCloseTo(2.5 + 2 * Math.sqrt(0.5));
    expect(bent.lower[0]).toBeCloseTo(1.5 - 2 * Math.sqrt(0.5));
    expect(linearRegression(ramp(2), 3).mid).toEqual([null, null]);
  });

  it("computes Stoch RSI, Aroon, CMF and ROC by hand", () => {
    const c = [10, 11, 10, 12, 11].map((p, i) => k(i, p, p, p));
    expect(stochRsi(c, 1, 2, 1, 1).k).toEqual([null, null, 0, 100, 0]);
    const smooth = stochRsi(c, 1, 2, 2, 1);
    expect(smooth.k).toEqual([null, null, null, 50, 50]);
    expect(smooth.d[4]).toBe(50);
    const a = aroon(ramp(4), 2);
    expect(a.up[1]).toBeNull();
    expect(a.up[3]).toBe(100);
    expect(a.down[3]).toBe(0);
    expect(cmf([k(0, 12, 8, 11, 10)], 1)).toEqual([0.5]);
    expect(cmf([k(0, 12, 8, 11, 10), k(1, 9, 9, 9, 30)], 2)[1]).toBeCloseTo(0.125);
    expect(roc(ramp(5), 2).slice(0, 3)).toEqual([null, null, 20]);
  });
});

describe("study instances", () => {
  const frame = { clock: { timezone: "UTC", gmtoffset: 0 }, periods: null };
  const bars = [10, 12, 11, 13, 15, 14, 12, 11, 13, 16, 18, 17, 15, 14, 16, 19].map((p, i) => ({ t: i * 300, o: p - 0.5, h: p + 1, l: p - 1, c: p, v: 10 + i }));

  it("computes RSI and MACD for their studies", () => {
    expect(rsiSeries(ramp(4), 2)).toEqual([null, null, 100, 100]);
    const m = macd(ramp(6), 2, 3, 2);
    expect(m.line[1]).toBeNull();
    expect(m.line[2]).toBeCloseTo(0.5);
    expect(m.signal[3]).toBeCloseTo(0.5);
    expect(m.hist[5]).toBeCloseTo(0);
  });

  it("maps a higher-timeframe study back to chart bars without lookahead", () => {
    const inst = { key: "roc", study: "roc" as const, params: { length: 1 }, tf: "15m" };
    const full = instanceOutput(inst, bars, "5m", frame);
    for (let i = 0; i < bars.length; i++) expect(instanceOutput(inst, bars.slice(0, i + 1), "5m", frame).value[i]).toBe(full.value[i]);
    const htf = computeStudy("roc", aggregate(bars, "15m", frame), { length: 1 });
    expect([2, 5, 8, 11, 14].map((i) => full.value[i])).toEqual(htf.value.slice(0, 5));
    expect(full.value[2]).toBeNull();
    expect(full.value[3]).toBeCloseTo(((13 - 11) / 11) * 100);
    expect(full.value[4]).toBeCloseTo(((15 - 11) / 11) * 100);
  });

  it("falls back to the chart's bars when the timeframe is not higher", () => {
    expect(studyTimeframe("60m", "1d")).toBeNull();
    expect(studyTimeframe("1d", "60m")).toBe("1d");
    const inst = { key: "cci-2", study: "cci" as const, params: { length: 3 }, tf: "5m" };
    expect(instanceOutput(inst, bars, "5m", frame).value).toEqual(cci(bars, 3));
    const sides = computeStudy("supertrend", ramp(30), { length: 5, multiplier: 2 });
    expect(sides.up[29]).toBe(sides.value[29]);
    expect(sides.down[29]).toBeNull();
  });
});

describe("more studies", () => {
  it("picks a price source from each bar", () => {
    const bar = { t: 0, o: 1, h: 4, l: 0, c: 3, v: 1 };
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => source([bar], i)[0])).toEqual([3, 1, 4, 0, 2, 7 / 3, 2]);
    expect(computeStudy("sma", [bar], { length: 1, source: 4 }).value).toEqual([2]);
  });

  it("computes ATR and the directional indexes", () => {
    expect(atr(ramp(5), 3)).toEqual([null, null, 2, 2, 2]);
    const d = dmi(ramp(10), 3);
    expect(d.plus[2]).toBeNull();
    expect([d.plus[3], d.minus[3]]).toEqual([50, 0]);
  });

  it("computes Bollinger %B and width with a population deviation", () => {
    const sd = Math.sqrt(2 / 3);
    expect(bollingerPercent([1, 2, 3], 3, 2)[2]).toBeCloseTo(0.5 + 0.25 / sd);
    expect(bollingerWidth([1, 2, 3], 3, 2)[2]).toBeCloseTo(200 * sd);
    expect(bollingerPercent([5, 5, 5], 3, 2)[2]).toBeNull();
  });

  it("computes the Awesome Oscillator, TRIX and TSI", () => {
    expect(awesome(ramp(6), 2, 4)).toEqual([null, null, null, 1, 1, 1]);
    expect(trix([10, 11, 12.1], 1).map((x) => x && +x.toFixed(9))).toEqual([null, 10, 10]);
    const up = tsi([1, 2, 3, 4, 5, 6], 2, 2, 1);
    expect(up.value.slice(2, 4)).toEqual([null, 100]);
    expect(up.signal[5]).toBe(100);
    expect(tsi([6, 5, 4, 3, 2, 1], 2, 2, 1).value[5]).toBe(-100);
  });

  it("computes Vortex, Choppiness and historical volatility", () => {
    const v = vortex(ramp(6), 3);
    expect(v.plus[2]).toBeNull();
    expect([v.plus[3], v.minus[3]]).toEqual([1.5, 0.5]);
    expect(choppiness(ramp(3), 2)[1]).toBeCloseTo((100 * Math.log10(4 / 3)) / Math.log10(2));
    expect(historicalVolatility([1, Math.E, 1], 2, 1)[2]).toBeCloseTo(100);
  });

  it("accumulates money flow into Accumulation/Distribution", () => {
    expect(accumulationDistribution([k(0, 10, 0, 10, 5), k(1, 10, 0, 0, 3), k(2, 5, 5, 5, 9)])).toEqual([5, 2, 2]);
  });

  it("tracks a straight line with DEMA and TEMA and adapts KAMA", () => {
    const line = Array.from({ length: 30 }, (_, i) => i + 1);
    const d = dema(line, 5);
    const t = tema(line, 5);
    expect(d[7]).toBeNull();
    expect(d[8]).toBeCloseTo(9);
    expect(t[11]).toBeNull();
    expect(t[29]).toBeCloseTo(30);
    const ka = kama([1, 2, 3, 4, 5, 6], 2, 2, 30);
    expect(ka.slice(0, 3)).toEqual([null, null, 3]);
    expect(ka[3]).toBeCloseTo(3 + 4 / 9);
    expect(kama([null, 1, 2, 3], 1)[1]).toBeNull();
  });

  it("shifts the Alligator lines forward", () => {
    const a = alligator(ramp(20), 3, 3, 3, 2, 0, 1);
    expect(a.jaw[3]).toBeNull();
    expect(a.jaw[4]).toBe(11);
    expect(a.jaw[5]).toBeCloseTo(35 / 3);
    expect(a.jaw).toHaveLength(22);
    expect(a.teeth[2]).toBe(11);
  });

  it("marks Williams fractals only with bars on both sides", () => {
    const peak = [1, 2, 5, 2, 1].map((h, i) => k(i, h, h - 1, h));
    expect(fractals(peak).up).toEqual([null, null, 5, null, null]);
    expect(fractals(peak).down).toEqual([null, null, null, null, null]);
    const dip = [5, 4, 1, 4, 5].map((h, i) => k(i, h, h - 1, h));
    expect(fractals(dip).down[2]).toBe(0);
  });

  it("correlates two series over a window", () => {
    const a = [1, 2, 3, 4];
    expect(correlation(a, a.map((x) => 2 * x + 1), 4)[3]).toBeCloseTo(1);
    expect(correlation(a, a.map((x) => -x), 4)[3]).toBeCloseTo(-1);
    expect(correlation(a, [1, null, 3, 4], 4)[3]).toBeNull();
  });

  it("chains a moving average on another study and correlates against a compare series", () => {
    const bars = Array.from({ length: 40 }, (_, i) => k(i, 12 + Math.sin(i), 8 + Math.sin(i), 10 + Math.sin(i)));
    const rsi = { key: "rsi_study", study: "rsi_study" as const, params: { length: 5, source: 0 }, tf: "chart" };
    const ma = { key: "sma", study: "sma" as const, params: { length: 3, source: 0 }, tf: "chart", input: "rsi_study" };
    const [r, m] = instanceOutputs([rsi, ma], bars);
    expect(m.parent?.key).toBe("rsi_study");
    const at = 20;
    expect(m.r.value[at]).toBeCloseTo((r.r.value[at - 2]! + r.r.value[at - 1]! + r.r.value[at]!) / 3);
    const [lone] = instanceOutputs([{ ...ma, input: "rsi_study-9" }], bars);
    expect(lone.parent).toBeUndefined();
    expect(lone.inst.input).toBeUndefined();
    expect(lone.r.value[at]).toBeCloseTo((bars[at - 2].c + bars[at - 1].c + bars[at].c) / 3);
    const corr = { key: "correl", study: "correl" as const, params: { length: 5, symbol: 2, source: 0 }, tf: "chart" };
    const [c] = instanceOutputs([corr], bars, undefined, undefined, [null, bars.map((b) => 3 * b.c)]);
    expect(c.r.value[at]).toBeCloseTo(1);
  });
});

describe("added studies", () => {
  const wave: Candle[] = Array.from({ length: 160 }, (_, i) => {
    const c = 100 + 10 * Math.sin(i / 7) + i * 0.1;
    return { t: i * 86400, o: c - 0.5, h: c + 1, l: c - 1.2, c, v: 1000 + (i % 5) * 100 };
  });
  const ADDED = ["vdelta", "cvd", "klinger", "force", "eom", "nvi", "pvi", "pvt", "rvol", "squeeze", "ppo", "uo", "fisher", "stc", "wavetrend", "coppock", "kst", "dpo", "crsi", "elder", "bop", "mass", "cmo", "mom", "rs", "ribbon", "envelope", "mcginley", "lsma", "alma", "chandelier", "atr_stop"] as const;

  it.each(ADDED)("%s gives one finite or empty value per bar with default settings", (study) => {
    const out = Object.values(computeStudy(study, wave, defaultSettings()[study] as Record<string, number>, undefined, wave.map((c) => c.c * 2)));
    expect(out.length).toBeGreaterThan(0);
    for (const series of out) {
      expect(series.length).toBeGreaterThanOrEqual(wave.length);
      expect(series.every((x) => x == null || Number.isFinite(x))).toBe(true);
    }
    expect(out.some((series) => series[wave.length - 1] != null)).toBe(true);
  });

  it("sums lower-timeframe volume by bar direction and falls back to the bar itself", () => {
    const bars: Candle[] = [{ t: 0, o: 10, h: 11, l: 9, c: 10.5, v: 100 }, { t: 60, o: 10.5, h: 11, l: 10, c: 10.2, v: 80 }, { t: 120, o: 10.2, h: 10.4, l: 10, c: 10.3, v: 50 }];
    const lower: Candle[] = [{ t: 0, o: 10, h: 10.6, l: 9, c: 10.4, v: 60 }, { t: 30, o: 10.4, h: 11, l: 10.3, c: 10.5, v: 40 }, { t: 60, o: 10.5, h: 11, l: 10.2, c: 10.8, v: 30 }, { t: 90, o: 10.8, h: 10.9, l: 10, c: 10.2, v: 50 }];
    const d = lowerDelta(bars, lower, 60);
    expect(d).toEqual([100, -20, null]);
    expect(volumeDelta(bars, d)).toEqual([100, -20, 50]);
    expect(computeStudy("cvd", bars, {}, undefined, d).value).toEqual([100, 80, 130]);
  });

  it("flips the chandelier exit when the close crosses the stop", () => {
    const down = Array.from({ length: 30 }, (_, i) => k(30 + i, 40 - 2 * i, 38 - 2 * i, 39 - 2 * i));
    const r = chandelier([...ramp(30), ...down], 5, 2);
    expect(r.up[29]).toBe(true);
    expect(r.value[29]!).toBeLessThan(39);
    expect(r.up[59]).toBe(false);
    expect(r.value[59]!).toBeGreaterThan(down[29].c);
  });

  it("marks the squeeze on while Bollinger bands sit inside Keltner channels", () => {
    const quiet: Candle[] = Array.from({ length: 40 }, (_, i) => ({ t: i, o: 100, h: 102, l: 98, c: 100 + (i % 2) * 0.1, v: 1 }));
    const on = squeeze(quiet, 20, 2, 1.5);
    expect([on.on[39], on.off[39]]).toEqual([0, null]);
    const off = squeeze(ramp(40, 5), 20, 2, 1.5);
    expect([off.on[39], off.off[39]]).toEqual([null, 0]);
    expect(off.value[39]!).toBeGreaterThan(0);
  });

  it("compares volume with the same time of day in earlier sessions", () => {
    const bars: Candle[] = [0, 1, 2].flatMap((d) => [0, 1].map((slot) => ({ t: d * 86400 + slot * 3600, o: 1, h: 1, l: 1, c: 1, v: slot ? 10 : (d + 1) * 100 })));
    expect(relativeVolume(bars, 10)).toEqual([null, null, 2, 1, 2, 1]);
  });

  it("restarts VWAP each anchor period, with bands and an offset", () => {
    const flat = (t: number, p: number, v: number): Candle => ({ t, o: p, h: p, l: p, c: p, v });
    const day = 86400;
    const bars = [flat(0, 10, 1), flat(3600, 20, 1), flat(day, 40, 0), flat(day + 3600, 40, 2)];
    const p = { anchor: 0, source: 5, offset: 0, mode: 0, band1: 2, band2: 0, band3: 0 };
    const frame = { clock: { timezone: "UTC", gmtoffset: 0 } };
    const run = (x: Partial<typeof p>) => instanceOutputs([{ key: "vwap_study", study: "vwap_study", params: { ...p, ...x }, tf: "chart" }], bars, "60m", frame)[0].r;
    expect(run({})).toEqual({ value: [10, 15, null, 40], upper1: [10, 25, null, 40], lower1: [10, 5, null, 40] });
    expect(run({ anchor: 2 }).value).toEqual([10, 15, 15, 27.5]);
    expect(run({ mode: 1, band1: 0, band3: 10 }).upper3).toEqual([11, 16.5, null, 44]);
    expect(run({ offset: 1 }).value).toEqual([null, 10, 15, null, 40]);
    expect(run({ offset: -1 }).value).toEqual([15, null, 40, null]);
  });
});

describe("number edge cases", () => {
  const at = (i: number, p: number, v: number): Candle => ({ t: i * 86400, o: p, h: p * 1.01, l: p * 0.99, c: p, v });

  it("draws VWAP bands on the first bar of every session", () => {
    const candles = Array.from({ length: 300 }, (_, i) => at(i, 90 + ((i * 37) % 101) / 7, 1000 + ((i * 7919) % 997) * 311));
    const r = vwap(candles, { source: 5, band1: 1, band2: 0, band3: 0, mode: 0, offset: 0 }, candles.map((_, i) => i));
    expect(r.upper1.every((x) => Number.isFinite(x))).toBe(true);
  });

  it("skips returns across a negative price in historical volatility", () => {
    const r = historicalVolatility([18, 19, -37, 10, 11, 12, 13], 3);
    expect(r.every((x) => x == null || Number.isFinite(x))).toBe(true);
    expect(r[6]).toBeGreaterThan(0);
  });
});
