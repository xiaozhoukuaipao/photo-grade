export const PREVIEW_MAX_EDGE = 1600;

export type ImageSource = HTMLImageElement | HTMLCanvasElement;

export interface FittedImage {
  source: ImageSource;
  width: number;
  height: number;
  scaled: boolean;
}

export function fittedSize(
  sourceWidth: number,
  sourceHeight: number,
  maxEdge: number,
): { width: number; height: number; scaled: boolean } {
  const edge = Math.max(sourceWidth, sourceHeight);
  if (edge <= maxEdge) {
    return { width: sourceWidth, height: sourceHeight, scaled: false };
  }
  const scale = maxEdge / edge;
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
    scaled: true,
  };
}

export function fitImage(
  image: ImageSource,
  sourceWidth: number,
  sourceHeight: number,
  maxEdge: number,
): FittedImage {
  const size = fittedSize(sourceWidth, sourceHeight, maxEdge);
  if (!size.scaled) {
    return { source: image, width: size.width, height: size.height, scaled: false };
  }

  const { width, height } = size;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("无法缩放图片");
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, width, height);
  return { source: canvas, width, height, scaled: true };
}

export function isSupportedImage(file: File): boolean {
  const type = file.type.toLowerCase();
  if (type === "image/jpeg" || type === "image/png" || type === "image/webp") {
    return true;
  }
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

export function loadImageFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("这张图片无法打开"));
    };
    image.src = url;
  });
}
