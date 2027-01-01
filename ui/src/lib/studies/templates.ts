import { mergeAnalyze } from "./analyzeMerge";
import { STUDIES, type StudyId } from "./studies";
import { cleanSettings, type StudySettings } from "./studySettings";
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
