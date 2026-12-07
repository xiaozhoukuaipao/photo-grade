import "./style.css";
import {
  AiStyleUnavailableError,
  UnconfiguredAiAdapter,
  aiStyles,
  type AiStyleAdapter,
} from "./ai/adapter.ts";
import { adaptScene } from "./grade/adapt.ts";
import { analyzePhoto, describePhoto, type PhotoStats } from "./grade/analyze.ts";
import { PREVIEW_MAX_EDGE, fitImage, fittedSize, isSupportedImage, loadImageFile } from "./grade/image.ts";
import { cloneParams, defaultParams, sceneParamsEqual, sliderFields, type GradeParams } from "./grade/params.ts";
import { sceneGroups, scenePresets, type ScenePreset } from "./grade/presets.ts";
import { GradeRenderer, type ViewState } from "./grade/renderer.ts";

const frame = document.querySelector<HTMLDivElement>("#frame")!;
const empty = document.querySelector<HTMLDivElement>("#empty")!;
const canvasWrap = document.querySelector<HTMLDivElement>("#canvas-wrap")!;
const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const split = document.querySelector<HTMLDivElement>("#split")!;
const fileInput = document.querySelector<HTMLInputElement>("#file")!;
const pickButton = document.querySelector<HTMLButtonElement>("#pick")!;
const replaceButton = document.querySelector<HTMLButtonElement>("#replace")!;
const holdButton = document.querySelector<HTMLButtonElement>("#hold")!;
const downloadButton = document.querySelector<HTMLButtonElement>("#download")!;
const formatSelect = document.querySelector<HTMLSelectElement>("#format")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;
const presetHost = document.querySelector<HTMLDivElement>("#presets")!;
const analysis = document.querySelector<HTMLParagraphElement>("#analysis")!;
const sliderHost = document.querySelector<HTMLDivElement>("#sliders")!;
const localSliderHost = document.querySelector<HTMLDivElement>("#local-sliders")!;
const localButton = document.querySelector<HTMLButtonElement>("#local")!;
const aiHost = document.querySelector<HTMLDivElement>("#ai-styles")!;
const aiNote = document.querySelector<HTMLParagraphElement>("#ai-note")!;

let renderer: GradeRenderer;
let exporter: GradeRenderer;
try {
  renderer = new GradeRenderer(canvas);
  exporter = new GradeRenderer(document.createElement("canvas"));
} catch (error) {
  const message = error instanceof Error ? error.message : "无法启动调色";
  status.textContent = message;
  pickButton.disabled = true;
  throw error;
}
const aiAdapter: AiStyleAdapter = new UnconfiguredAiAdapter();

let params: GradeParams = cloneParams(defaultParams);
let photo: HTMLImageElement | null = null;
let stats: PhotoStats | null = null;
let appliedScene: GradeParams | null = null;
let activePresetId = "original";
const view: ViewState = { split: 0, showOriginal: false };
const sliderInputs = new Map<keyof GradeParams, HTMLInputElement>();
const sliderOutputs = new Map<keyof GradeParams, HTMLOutputElement>();
const presetButtons = new Map<string, HTMLButtonElement>();

function setStatus(message: string): void {
  status.textContent = message;
}

function syncSliders(): void {
  for (const field of sliderFields) {
    const input = sliderInputs.get(field.key);
    const output = sliderOutputs.get(field.key);
    if (!input || !output) continue;
    input.value = String(params[field.key]);
    output.textContent = field.format(params[field.key]);
  }
}

function syncPresetHighlight(): void {
  if (!(appliedScene && sceneParamsEqual(params, appliedScene))) {
    appliedScene = null;
    const match = scenePresets.find((preset) => sceneParamsEqual(params, preset.params));
    activePresetId = match?.id ?? "";
  }
  for (const [id, button] of presetButtons) {
    button.classList.toggle("active", id === activePresetId);
  }
}

function placeSplit(): void {
  split.style.left = `${view.split * 100}%`;
  split.setAttribute("aria-valuenow", String(Math.round(view.split * 100)));
}

function render(): void {
  if (!photo) return;
  renderer.draw(params, view);
}

function applyParams(next: GradeParams): void {
  params = cloneParams(next);
  syncSliders();
  syncPresetHighlight();
  render();
}

function applyScene(preset: ScenePreset): void {
  const keepLocal = preset.id !== "original";
  const adapted = stats && keepLocal ? adaptScene(preset, stats) : { params: { ...preset.params }, notes: [] as string[] };
  const next = {
    ...adapted.params,
    skin: keepLocal ? params.skin : 0,
    sky: keepLocal ? params.sky : 0,
    foliage: keepLocal ? params.foliage : 0,
  };
  activePresetId = preset.id;
  appliedScene = cloneParams(next);
  applyParams(next);
  if (!photo) return;
  if (preset.id === "original") {
    setStatus("已回到原片。");
    return;
  }
  const detail = adapted.notes.length > 0 ? `${adapted.notes.join("，")}。` : "这张照片和预设比较接近，没有再大幅改参数。";
  setStatus(`已按「${preset.name}」调整。${detail}可以继续拖滑块。`);
}

function buildPresets(): void {
  const original = scenePresets.find((preset) => preset.id === "original");
  for (const group of sceneGroups) {
    const heading = document.createElement("h3");
    heading.className = "slider-group";
    heading.textContent = group.name;
    presetHost.append(heading);
    const grid = document.createElement("div");
    grid.className = "choice-grid";
    for (const id of group.ids) {
      const preset = scenePresets.find((item) => item.id === id);
      if (!preset) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "choice";
      button.textContent = preset.name;
      button.addEventListener("click", () => applyScene(preset));
      presetButtons.set(preset.id, button);
      grid.append(button);
    }
    presetHost.append(grid);
  }
  if (original) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "choice";
    button.textContent = original.name;
    button.addEventListener("click", () => applyScene(original));
    presetButtons.set(original.id, button);
    presetHost.prepend(button);
  }
  syncPresetHighlight();
}

function buildSliders(): void {
  let currentGroup = "";
  for (const field of sliderFields) {
    const host = field.group === "分区" ? localSliderHost : sliderHost;
    if (field.group !== currentGroup && field.group !== "分区") {
      currentGroup = field.group;
      const heading = document.createElement("h3");
      heading.className = "slider-group";
      heading.textContent = field.group;
      host.append(heading);
      if (field.note) {
        const note = document.createElement("p");
        note.className = "aside-note";
        note.textContent = field.note;
        host.append(note);
      }
    }
    const row = document.createElement("label");
    row.className = "slider";
    const name = document.createElement("span");
    name.textContent = field.label;
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(field.min);
    input.max = String(field.max);
    input.step = String(field.step);
    input.value = String(params[field.key]);
    input.setAttribute("aria-label", field.label);
    const output = document.createElement("output");
    output.textContent = field.format(params[field.key]);
    input.addEventListener("input", () => {
      params = { ...params, [field.key]: Number(input.value) };
      output.textContent = field.format(params[field.key]);
      syncPresetHighlight();
      render();
    });
    sliderInputs.set(field.key, input);
    sliderOutputs.set(field.key, output);
    row.append(name, input, output);
    host.append(row);
  }
}

function applyLocal(): void {
  if (!photo || !stats) {
    analysis.textContent = "先上传一张照片，再按画面分区。";
    return;
  }
  const next = { ...params, skin: 0, sky: 0, foliage: 0 };
  const notes: string[] = [];
  if (stats.skin > 0.045) {
    next.skin = 32;
    notes.push("肤色提亮并略微偏暖");
  }
  if (stats.sky > 0.07) {
    next.sky = 34;
    notes.push("天空加重蓝色并压高光");
  }
  if (stats.foliage > 0.08) {
    next.foliage = 26;
    notes.push("绿植暗部提亮");
  }
  applyParams(next);
  analysis.textContent = notes.length > 0 ? notes.join("，") + "。" : "没有分出明显的肤色、天空或绿植，分区保持为 0。";
}

function buildAiStyles(): void {
  for (const style of aiStyles) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "choice";
    button.textContent = style.name;
    button.addEventListener("click", () => {
      void requestAiStyle(style.id, style.name);
    });
    aiHost.append(button);
  }
}

async function requestAiStyle(styleId: string, name: string): Promise<void> {
  if (!photo) {
    aiNote.textContent = "先上传一张照片。风格重塑这一版仍然不会改图。";
    return;
  }
  try {
    const blob = await aiAdapter.apply({ image: photo, styleId });
    const original = scenePresets.find((preset) => preset.id === "original");
    if (original) applyScene(original);
    const result = new File([blob], `${name}.png`, { type: blob.type || "image/png" });
    await useFile(result);
    setStatus(`已用「${name}」的结果作为新底图，并回到原片参数。`);
    aiNote.textContent = `「${name}」已生成，并替换了当前底图。`;
  } catch (error) {
    if (error instanceof AiStyleUnavailableError) {
      aiNote.textContent = `「${name}」尚未配置模型。照片不会上传，画面也保持现在的调色结果。`;
      return;
    }
    aiNote.textContent = "AI 风格暂时不可用。";
  }
}

function chooseFile(): void {
  fileInput.click();
}

async function useFile(file: File): Promise<void> {
  if (!isSupportedImage(file)) {
    setStatus("请使用 JPG、PNG 或 WebP。");
    return;
  }
  try {
    const image = await loadImageFile(file);
    photo = image;
    const previewLimit = Math.min(PREVIEW_MAX_EDGE, renderer.maxTextureSize);
    const preview = fitImage(image, image.naturalWidth, image.naturalHeight, previewLimit);
    renderer.setSource(preview.source, preview.width, preview.height);
    empty.hidden = true;
    canvasWrap.hidden = false;
    replaceButton.disabled = false;
    holdButton.disabled = false;
    downloadButton.disabled = false;
    stats = analyzePhoto(image);
    analysis.textContent = describePhoto(stats);
    render();

    const fittedExport = fittedSize(image.naturalWidth, image.naturalHeight, exporter.maxTextureSize);
    const size = `${image.naturalWidth}×${image.naturalHeight}`;
    if (fittedExport.scaled) {
      setStatus(`已载入 ${size}。导出时会缩小到 ${fittedExport.width}×${fittedExport.height}，因为超过显卡纹理上限。`);
    } else if (preview.scaled) {
      setStatus(`已载入 ${size}。预览已缩小，下载仍按原图像素导出。`);
    } else {
      setStatus(`已载入 ${size}。`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "这张图片无法打开";
    setStatus(message);
  }
}

function setSplit(clientX: number): void {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0) return;
  view.split = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  placeSplit();
  render();
}

async function download(): Promise<void> {
  if (!photo) return;
  downloadButton.disabled = true;
  setStatus("正在按当前参数导出…");
  try {
    const fitted = fitImage(photo, photo.naturalWidth, photo.naturalHeight, exporter.maxTextureSize);
    exporter.setSource(fitted.source, fitted.width, fitted.height);
    exporter.draw(params, { split: 0, showOriginal: false });
    const type = formatSelect.value === "image/png" ? "image/png" : "image/jpeg";
    const blob = await exporter.toBlob(type, 0.92);
    const presetName = scenePresets.find((preset) => preset.id === activePresetId)?.name ?? "自定义";
    const extension = type === "image/png" ? "png" : "jpg";
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `调色-${presetName}-${fileStamp()}.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    if (fitted.scaled) {
      setStatus(`已下载。原图超过显卡纹理上限，文件是 ${fitted.width}×${fitted.height}。`);
    } else {
      setStatus(`已下载 ${fitted.width}×${fitted.height}。`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "导出失败";
    setStatus(message);
  } finally {
    downloadButton.disabled = photo === null;
  }
}

function fileStamp(): string {
  const now = new Date();
  const part = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${part(now.getMonth() + 1)}${part(now.getDate())}-${part(now.getHours())}${part(now.getMinutes())}`;
}

function showOriginal(enabled: boolean): void {
  view.showOriginal = enabled;
  render();
}

pickButton.addEventListener("click", chooseFile);
replaceButton.addEventListener("click", chooseFile);
fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  fileInput.value = "";
  if (file) void useFile(file);
});

frame.addEventListener("dragover", (event) => {
  event.preventDefault();
  frame.classList.add("dragover");
});
frame.addEventListener("dragleave", () => {
  frame.classList.remove("dragover");
});
frame.addEventListener("drop", (event) => {
  event.preventDefault();
  frame.classList.remove("dragover");
  const file = event.dataTransfer?.files?.[0];
  if (file) void useFile(file);
});

canvasWrap.addEventListener("pointerdown", (event) => {
  try {
    canvasWrap.setPointerCapture(event.pointerId);
  } catch {
    // 指针可能已经结束，仍然按当前位置更新分割线。
  }
  setSplit(event.clientX);
});
canvasWrap.addEventListener("pointermove", (event) => {
  if (!canvasWrap.hasPointerCapture(event.pointerId)) return;
  setSplit(event.clientX);
});

split.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  view.split = Math.min(1, Math.max(0, view.split + (event.key === "ArrowLeft" ? -0.02 : 0.02)));
  placeSplit();
  render();
});

holdButton.addEventListener("pointerdown", (event) => {
  try {
    holdButton.setPointerCapture(event.pointerId);
  } catch {
    // 即使无法捕获指针，这次按下也要显示原图。
  }
  showOriginal(true);
});
function releaseOriginal(event: PointerEvent): void {
  if (holdButton.hasPointerCapture(event.pointerId)) {
    holdButton.releasePointerCapture(event.pointerId);
  }
  showOriginal(false);
}
holdButton.addEventListener("pointerup", releaseOriginal);
holdButton.addEventListener("pointercancel", releaseOriginal);

downloadButton.addEventListener("click", () => {
  void download();
});
localButton.addEventListener("click", applyLocal);

buildPresets();
buildSliders();
buildAiStyles();
placeSplit();
setStatus("选择一张照片开始。拖动画面上的分割线可以对比原图。");
