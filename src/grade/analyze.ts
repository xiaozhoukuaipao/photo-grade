export interface PhotoStats {
  meanLuma: number;
  stdLuma: number;
  warmth: number;
  haze: number;
  skin: number;
  sky: number;
  foliage: number;
}

function luma(r: number, g: number, b: number): number {
  return r * 0.299 + g * 0.587 + b * 0.114;
}

function isSkin(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return r > 0.35 && g > 0.15 && b > 0.08 && r > g && r > b && r - g > 0.04 && max - min > 0.05;
}

function isSky(r: number, g: number, b: number, y: number): boolean {
  return y < 0.62 && b > r + 0.06 && b >= g && b > 0.32;
}

function isFoliage(r: number, g: number, b: number): boolean {
  return g > r + 0.04 && g >= b && g > 0.12 && g < 0.9;
}

export function analyzePhoto(image: HTMLImageElement): PhotoStats {
  const width = 96;
  const height = Math.max(1, Math.round((image.naturalHeight / image.naturalWidth) * width));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    throw new Error("无法分析照片");
  }
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  const count = width * height;
  let lumaSum = 0;
  let warmthSum = 0;
  let skin = 0;
  let sky = 0;
  let foliage = 0;
  const lumas: number[] = [];

  for (let i = 0; i < count; i += 1) {
    const offset = i * 4;
    const r = pixels[offset] / 255;
    const g = pixels[offset + 1] / 255;
    const b = pixels[offset + 2] / 255;
    const y = Math.floor(i / width) / height;
    const value = luma(r, g, b);
    lumas.push(value);
    lumaSum += value;
    warmthSum += r - b;
    if (isSkin(r, g, b)) skin += 1;
    if (isSky(r, g, b, y)) sky += 1;
    if (isFoliage(r, g, b)) foliage += 1;
  }

  const meanLuma = lumaSum / count;
  let variance = 0;
  for (const value of lumas) {
    variance += (value - meanLuma) ** 2;
  }
  const stdLuma = Math.sqrt(variance / count);
  const haze = Math.min(1, Math.max(0, (0.62 - stdLuma) * 2.2) * Math.min(1, meanLuma / 0.45));

  return {
    meanLuma,
    stdLuma,
    warmth: warmthSum / count,
    haze,
    skin: skin / count,
    sky: sky / count,
    foliage: foliage / count,
  };
}

export function describePhoto(stats: PhotoStats): string {
  const parts: string[] = [];
  if (stats.meanLuma < 0.38) parts.push("曝光偏低");
  else if (stats.meanLuma > 0.68) parts.push("曝光偏亮");
  else parts.push("曝光大致正常");
  if (stats.warmth < -0.06) parts.push("偏冷");
  else if (stats.warmth > 0.08) parts.push("偏暖");
  if (stats.haze > 0.55) parts.push("灰雾比较重");
  if (stats.skin > 0.06) parts.push("有较大面积肤色");
  if (stats.sky > 0.08) parts.push("上方有天空");
  if (stats.foliage > 0.1) parts.push("有绿植");
  return `这张照片${parts.join("，")}。`;
}
