import { STUDIES, type StudyId } from "./studies";
import { MAX_EXTRAS, cleanSettings, nextKey, studyInstances, type SettingGroup, type StudySettings } from "./studySettings";
import type { IndicatorConfig, IndicatorPreset } from "../types";

type Extra = NonNullable<IndicatorPreset["extra"]>;

export function captureTemplate(on: Record<StudyId, boolean>, settings: StudySettings, scripts: readonly { id: number; on: boolean }[]): Extra {
  return {
    studies: Object.fromEntries(STUDIES.filter((s) => on[s.id]).map((s) => [s.id, true])),
    settings: JSON.parse(JSON.stringify(settings)),
    pine: Object.fromEntries(scripts.map((s) => [String(s.id), s.on])),
  };
}

/** What applying a template sets; templates saved before studies were included keep the current studies and scripts. */
export function applyTemplate(preset: IndicatorPreset, on: Record<StudyId, boolean>, settings: StudySettings, scripts: readonly { id: number; on: boolean }[]): { config: IndicatorConfig; on: Record<StudyId, boolean>; settings: StudySettings; pine: Map<number, boolean> } {
  const x = preset.extra;
  const studies = x && typeof x.studies === "object" ? (Object.fromEntries(STUDIES.map((s) => [s.id, x.studies?.[s.id] === true])) as Record<StudyId, boolean>) : on;
  const merged = mergeAnalyze(preset.config, studies, x ? cleanSettings(x.settings) : settings);
  const pine = new Map(x && x.pine && typeof x.pine === "object" ? scripts.flatMap((s) => (typeof x.pine[String(s.id)] === "boolean" ? [[s.id, x.pine[String(s.id)]] as [number, boolean]] : [])) : []);
  return { ...merged, pine };
}

export function hasAnalyzeLines(c: IndicatorConfig): boolean {
  return [...c.sma, ...c.ema].some((l) => l.visible) || c.rsi.visible || c.macd.visible;
}

/** Moves the Analyze moving averages, RSI and MACD that are on into the studies, and turns them off in the config. */
export function mergeAnalyze(c: IndicatorConfig, on: Record<StudyId, boolean>, s: StudySettings): { config: IndicatorConfig; on: Record<StudyId, boolean>; settings: StudySettings } {
  const next = { ...on };
  const settings = cleanSettings(JSON.parse(JSON.stringify(s)));
  const add = (group: SettingGroup, params: Record<string, number>) => {
    const same = studyInstances(next, settings).some((x) => x.study === group && !x.input && x.tf === "chart" && Object.entries(params).every(([k, v]) => x.params[k] === v));
    if (same) return;
    if (!next[group]) {
      next[group] = true;
      Object.assign(settings[group], params);
      delete settings.inputs[group];
      delete settings.timeframes[group];
    } else if (settings.extras.length < MAX_EXTRAS) settings.extras.push({ key: nextKey(group, settings), study: group, params, tf: "chart" });
  };
  for (const l of c.sma) if (l.visible) add("sma", { length: l.length, source: 0 });
  for (const l of c.ema) if (l.visible) add("ema", { length: l.length, source: 0 });
  if (c.rsi.visible) add("rsi_study", { length: c.rsi.length, source: 0 });
  if (c.macd.visible) add("macd_study", { fast: c.macd.fast, slow: c.macd.slow, signal: c.macd.signal, source: 0 });
  const off = <T extends { visible: boolean }>(l: T): T => ({ ...l, visible: false });
  return { config: { ...c, sma: c.sma.map(off), ema: c.ema.map(off), rsi: off(c.rsi), macd: off(c.macd) }, on: next, settings: cleanSettings(settings) };
}
