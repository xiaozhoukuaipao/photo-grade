export interface GradeParams {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  temperature: number;
  tint: number;
  vibrance: number;
  saturation: number;
  texture: number;
  clarity: number;
  dehaze: number;
  sharpen: number;
  sharpenRadius: number;
  sharpenMask: number;
  skin: number;
  sky: number;
  foliage: number;
  fade: number;
  vignette: number;
  strength: number;
}

export const defaultParams: GradeParams = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  texture: 0,
  clarity: 0,
  dehaze: 0,
  sharpen: 0,
  sharpenRadius: 1,
  sharpenMask: 0,
  skin: 0,
  sky: 0,
  foliage: 0,
  fade: 0,
  vignette: 0,
  strength: 100,
};

export interface SliderField {
  key: keyof GradeParams;
  label: string;
  min: number;
  max: number;
  step: number;
  group: string;
  note?: string;
  format: (value: number) => string;
}

function signed(value: number): string {
  const rounded = Math.round(value);
  if (rounded > 0) return `+${rounded}`;
  return String(rounded);
}

function exposureLabel(value: number): string {
  const text = value.toFixed(2);
  return value > 0 ? `+${text} EV` : `${text} EV`;
}

const tone = "影调";
const color = "颜色";
const presence = "清晰";
const effect = "效果";

export const sliderFields: SliderField[] = [
  { key: "exposure", label: "曝光", min: -2, max: 2, step: 0.05, group: tone, note: "高光向右压亮部，阴影向右提暗部，黑色向右抬黑位。", format: exposureLabel },
  { key: "contrast", label: "对比度", min: -100, max: 100, step: 1, group: tone, format: signed },
  { key: "highlights", label: "高光", min: -100, max: 100, step: 1, group: tone, format: signed },
  { key: "shadows", label: "阴影", min: -100, max: 100, step: 1, group: tone, format: signed },
  { key: "whites", label: "白色", min: -100, max: 100, step: 1, group: tone, format: signed },
  { key: "blacks", label: "黑色", min: -100, max: 100, step: 1, group: tone, format: signed },
  { key: "temperature", label: "色温", min: -100, max: 100, step: 1, group: color, note: "色温向右更暖，色调向右偏品红。", format: signed },
  { key: "tint", label: "色调", min: -100, max: 100, step: 1, group: color, format: signed },
  { key: "vibrance", label: "自然饱和度", min: -100, max: 100, step: 1, group: color, format: signed },
  { key: "saturation", label: "饱和度", min: -100, max: 100, step: 1, group: color, format: signed },
  {
    key: "texture",
    label: "纹理",
    min: -100,
    max: 100,
    step: 1,
    group: presence,
    note: "清晰度和去雾会把已经拍到的雨丝、树枝从发糊的层次里提出来，让它们更立体。锐化蒙版向右时，只锐化有边缘的地方。完全没有边缘的失焦画面无法变清晰。",
    format: signed,
  },
  { key: "clarity", label: "清晰度", min: -100, max: 100, step: 1, group: presence, format: signed },
  { key: "dehaze", label: "去雾", min: -100, max: 100, step: 1, group: presence, format: signed },
  { key: "sharpen", label: "锐化", min: 0, max: 100, step: 1, group: presence, format: (value) => String(Math.round(value)) },
  { key: "sharpenRadius", label: "锐化半径", min: 0.5, max: 3, step: 0.1, group: presence, format: (value) => `${value.toFixed(1)} px` },
  { key: "sharpenMask", label: "锐化蒙版", min: 0, max: 100, step: 1, group: presence, format: (value) => String(Math.round(value)) },
  {
    key: "skin",
    label: "肤色",
    min: -100,
    max: 100,
    step: 1,
    group: "分区",
    format: signed,
  },
  { key: "sky", label: "天空", min: -100, max: 100, step: 1, group: "分区", format: signed },
  { key: "foliage", label: "绿植", min: -100, max: 100, step: 1, group: "分区", format: signed },
  { key: "fade", label: "褪色", min: 0, max: 100, step: 1, group: effect, format: (value) => String(Math.round(value)) },
  { key: "vignette", label: "暗角", min: 0, max: 100, step: 1, group: effect, format: (value) => String(Math.round(value)) },
  { key: "strength", label: "预设强度", min: 0, max: 100, step: 1, group: effect, format: (value) => `${Math.round(value)}%` },
];

export function cloneParams(params: GradeParams): GradeParams {
  return { ...params };
}

const localKeys = new Set<keyof GradeParams>(["skin", "sky", "foliage"]);

export function sceneParamsEqual(a: GradeParams, b: GradeParams): boolean {
  const keys = (Object.keys(a) as (keyof GradeParams)[]).filter((key) => !localKeys.has(key));
  return keys.every((key) => Math.abs(a[key] - b[key]) < 0.001);
}
