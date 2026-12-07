import type { PhotoStats } from "./analyze.ts";
import { cloneParams, type GradeParams } from "./params.ts";
import { paramsOf, type ScenePreset } from "./presets.ts";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function targetLuma(id: string): number {
  if (id === "night" || id === "astro") return 0.34;
  if (id === "snow" || id === "sunny" || id === "fog") return 0.58;
  if (id === "street" || id === "cinematic") return 0.42;
  return 0.48;
}

export interface AdaptedScene {
  params: GradeParams;
  notes: string[];
}

export function adaptScene(preset: ScenePreset, stats: PhotoStats): AdaptedScene {
  const params = paramsOf(preset);
  const notes: string[] = [];
  if (preset.id === "original") {
    return { params, notes };
  }

  const exposureNudge = (targetLuma(preset.id) - stats.meanLuma) * 1.7;
  if (exposureNudge > 0.1) {
    params.exposure = clamp(params.exposure + exposureNudge, -2, 2);
    notes.push("曝光偏低，已在预设上补曝光");
  } else if (exposureNudge < -0.1) {
    params.exposure = clamp(params.exposure + exposureNudge, -2, 2);
    notes.push("画面已经够亮，没有再把曝光往上加");
  }

  const temperatureNudge = -stats.warmth * 80;
  if (temperatureNudge > 6) {
    params.temperature = clamp(params.temperature + temperatureNudge, -100, 100);
    notes.push("画面偏冷，已略微提高色温");
  } else if (temperatureNudge < -6) {
    params.temperature = clamp(params.temperature + temperatureNudge, -100, 100);
    notes.push("画面已经偏暖，色温没有按预设再加满");
  }

  const softLook = preset.id === "fog" || preset.id === "airy" || preset.id === "film" || preset.id === "daily";
  if (stats.stdLuma < 0.09 && !softLook) {
    params.contrast = clamp(params.contrast + 12, -100, 100);
    notes.push("对比偏弱，已补对比度");
  }

  if (preset.id === "fog") {
    params.dehaze = Math.min(params.dehaze, -10);
    notes.push("按雾景处理，保留雾气");
  } else if (stats.haze > 0.55 && params.dehaze > 18 && (preset.id === "overcast" || preset.id === "landscape" || preset.id === "sunny")) {
    params.dehaze = clamp(params.dehaze * 0.4, -100, 100);
    notes.push("灰雾比较重，没有把去雾拉满");
  }

  return { params: cloneParams(params), notes };
}
