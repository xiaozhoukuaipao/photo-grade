import type { ImageSource } from "./image.ts";
import type { GradeParams } from "./params.ts";
import { blurFragmentSource, finishFragmentSource, gradeFragmentSource, vertexShaderSource } from "./shader.ts";

export interface ViewState {
  split: number;
  showOriginal: boolean;
}

interface GradeLocations {
  image: WebGLUniformLocation;
  exposure: WebGLUniformLocation;
  contrast: WebGLUniformLocation;
  highlights: WebGLUniformLocation;
  shadows: WebGLUniformLocation;
  whites: WebGLUniformLocation;
  blacks: WebGLUniformLocation;
  temperature: WebGLUniformLocation;
  tint: WebGLUniformLocation;
  vibrance: WebGLUniformLocation;
  saturation: WebGLUniformLocation;
  fade: WebGLUniformLocation;
}

interface BlurLocations {
  image: WebGLUniformLocation;
  offset: WebGLUniformLocation;
}

interface FinishLocations {
  original: WebGLUniformLocation;
  graded: WebGLUniformLocation;
  blur: WebGLUniformLocation;
  texel: WebGLUniformLocation;
  clarity: WebGLUniformLocation;
  texture: WebGLUniformLocation;
  dehaze: WebGLUniformLocation;
  sharpen: WebGLUniformLocation;
  sharpenRadius: WebGLUniformLocation;
  sharpenMask: WebGLUniformLocation;
  vignette: WebGLUniformLocation;
  skin: WebGLUniformLocation;
  sky: WebGLUniformLocation;
  foliage: WebGLUniformLocation;
  strength: WebGLUniformLocation;
  split: WebGLUniformLocation;
  showOriginal: WebGLUniformLocation;
}

interface RenderTarget {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
}

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error("无法创建着色器");
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "着色器编译失败";
    gl.deleteShader(shader);
    throw new Error(log);
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext, fragmentSource: string): WebGLProgram {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexShaderSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!program) {
    throw new Error("无法创建着色程序");
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? "着色程序链接失败");
  }
  return program;
}

function mustUniform(gl: WebGLRenderingContext, program: WebGLProgram, name: string): WebGLUniformLocation {
  const location = gl.getUniformLocation(program, name);
  if (!location) {
    throw new Error(`找不到着色器参数 ${name}`);
  }
  return location;
}

function createTarget(gl: WebGLRenderingContext, width: number, height: number): RenderTarget {
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  if (!texture || !framebuffer) {
    throw new Error("无法创建处理缓冲");
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error("无法创建处理缓冲");
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { framebuffer, texture };
}

export class GradeRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly maxTextureSize: number;
  private readonly gl: WebGLRenderingContext;
  private readonly gradeProgram: WebGLProgram;
  private readonly blurProgram: WebGLProgram;
  private readonly finishProgram: WebGLProgram;
  private readonly gradeLocations: GradeLocations;
  private readonly blurLocations: BlurLocations;
  private readonly finishLocations: FinishLocations;
  private readonly source: WebGLTexture;
  private readonly buffer: WebGLBuffer;
  private graded: RenderTarget | null = null;
  private blurX: RenderTarget | null = null;
  private blurY: RenderTarget | null = null;
  private width = 0;
  private height = 0;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl", {
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
      antialias: false,
      alpha: false,
    });
    if (!gl) {
      throw new Error("这个浏览器不能用 WebGL 处理照片");
    }
    this.canvas = canvas;
    this.gl = gl;
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;

    this.gradeProgram = createProgram(gl, gradeFragmentSource);
    this.blurProgram = createProgram(gl, blurFragmentSource);
    this.finishProgram = createProgram(gl, finishFragmentSource);
    this.gradeLocations = {
      image: mustUniform(gl, this.gradeProgram, "uImage"),
      exposure: mustUniform(gl, this.gradeProgram, "uExposure"),
      contrast: mustUniform(gl, this.gradeProgram, "uContrast"),
      highlights: mustUniform(gl, this.gradeProgram, "uHighlights"),
      shadows: mustUniform(gl, this.gradeProgram, "uShadows"),
      whites: mustUniform(gl, this.gradeProgram, "uWhites"),
      blacks: mustUniform(gl, this.gradeProgram, "uBlacks"),
      temperature: mustUniform(gl, this.gradeProgram, "uTemperature"),
      tint: mustUniform(gl, this.gradeProgram, "uTint"),
      vibrance: mustUniform(gl, this.gradeProgram, "uVibrance"),
      saturation: mustUniform(gl, this.gradeProgram, "uSaturation"),
      fade: mustUniform(gl, this.gradeProgram, "uFade"),
    };
    this.blurLocations = {
      image: mustUniform(gl, this.blurProgram, "uImage"),
      offset: mustUniform(gl, this.blurProgram, "uOffset"),
    };
    this.finishLocations = {
      original: mustUniform(gl, this.finishProgram, "uOriginal"),
      graded: mustUniform(gl, this.finishProgram, "uGraded"),
      blur: mustUniform(gl, this.finishProgram, "uBlur"),
      texel: mustUniform(gl, this.finishProgram, "uTexel"),
      clarity: mustUniform(gl, this.finishProgram, "uClarity"),
      texture: mustUniform(gl, this.finishProgram, "uTexture"),
      dehaze: mustUniform(gl, this.finishProgram, "uDehaze"),
      sharpen: mustUniform(gl, this.finishProgram, "uSharpen"),
      sharpenRadius: mustUniform(gl, this.finishProgram, "uSharpenRadius"),
      sharpenMask: mustUniform(gl, this.finishProgram, "uSharpenMask"),
      vignette: mustUniform(gl, this.finishProgram, "uVignette"),
      skin: mustUniform(gl, this.finishProgram, "uSkin"),
      sky: mustUniform(gl, this.finishProgram, "uSky"),
      foliage: mustUniform(gl, this.finishProgram, "uFoliage"),
      strength: mustUniform(gl, this.finishProgram, "uStrength"),
      split: mustUniform(gl, this.finishProgram, "uSplit"),
      showOriginal: mustUniform(gl, this.finishProgram, "uShowOriginal"),
    };

    const buffer = gl.createBuffer();
    const source = gl.createTexture();
    if (!buffer || !source) {
      throw new Error("无法创建图像缓冲");
    }
    this.buffer = buffer;
    this.source = source;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  }

  setSource(source: ImageSource, width: number, height: number): void {
    const gl = this.gl;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.width = width;
    this.height = height;
    this.ensureTargets();

    gl.bindTexture(gl.TEXTURE_2D, this.source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  draw(params: GradeParams, view: ViewState): void {
    if (this.width === 0 || this.height === 0 || !this.graded || !this.blurX || !this.blurY) return;
    const gl = this.gl;
    const spread = Math.min(32, Math.max(6, Math.min(this.width, this.height) * 0.016));
    const step = spread / 4;

    this.drawGrade(params);
    this.drawBlur(this.graded.texture, this.blurX, step / this.width, 0);
    this.drawBlur(this.blurX.texture, this.blurY, 0, step / this.height);
    this.drawFinish(params, view);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  toBlob(type: string, quality: number): Promise<Blob> {
    this.gl.finish();
    return new Promise((resolve, reject) => {
      this.canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("导出失败"));
            return;
          }
          resolve(blob);
        },
        type,
        quality,
      );
    });
  }

  private ensureTargets(): void {
    const gl = this.gl;
    for (const target of [this.graded, this.blurX, this.blurY]) {
      if (!target) continue;
      gl.deleteFramebuffer(target.framebuffer);
      gl.deleteTexture(target.texture);
    }
    this.graded = createTarget(gl, this.width, this.height);
    this.blurX = createTarget(gl, this.width, this.height);
    this.blurY = createTarget(gl, this.width, this.height);
  }

  private bindQuad(program: WebGLProgram): void {
    const gl = this.gl;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const position = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  }

  private drawGrade(params: GradeParams): void {
    const gl = this.gl;
    const locations = this.gradeLocations;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.graded!.framebuffer);
    gl.viewport(0, 0, this.width, this.height);
    this.bindQuad(this.gradeProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.source);
    gl.uniform1i(locations.image, 0);
    gl.uniform1f(locations.exposure, params.exposure);
    gl.uniform1f(locations.contrast, params.contrast / 100);
    gl.uniform1f(locations.highlights, params.highlights / 100);
    gl.uniform1f(locations.shadows, params.shadows / 100);
    gl.uniform1f(locations.whites, params.whites / 100);
    gl.uniform1f(locations.blacks, params.blacks / 100);
    gl.uniform1f(locations.temperature, params.temperature / 100);
    gl.uniform1f(locations.tint, params.tint / 100);
    gl.uniform1f(locations.vibrance, params.vibrance / 100);
    gl.uniform1f(locations.saturation, params.saturation / 100);
    gl.uniform1f(locations.fade, params.fade / 100);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawBlur(input: WebGLTexture, output: RenderTarget, offsetX: number, offsetY: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, output.framebuffer);
    gl.viewport(0, 0, this.width, this.height);
    this.bindQuad(this.blurProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, input);
    gl.uniform1i(this.blurLocations.image, 0);
    gl.uniform2f(this.blurLocations.offset, offsetX, offsetY);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private drawFinish(params: GradeParams, view: ViewState): void {
    const gl = this.gl;
    const locations = this.finishLocations;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    this.bindQuad(this.finishProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.source);
    gl.uniform1i(locations.original, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.graded!.texture);
    gl.uniform1i(locations.graded, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.blurY!.texture);
    gl.uniform1i(locations.blur, 2);
    gl.uniform2f(locations.texel, 1 / this.width, 1 / this.height);
    gl.uniform1f(locations.clarity, params.clarity / 100);
    gl.uniform1f(locations.texture, params.texture / 100);
    gl.uniform1f(locations.dehaze, params.dehaze / 100);
    gl.uniform1f(locations.sharpen, params.sharpen / 100);
    gl.uniform1f(locations.sharpenRadius, params.sharpenRadius);
    gl.uniform1f(locations.sharpenMask, params.sharpenMask / 100);
    gl.uniform1f(locations.vignette, params.vignette / 100);
    gl.uniform1f(locations.skin, params.skin / 100);
    gl.uniform1f(locations.sky, params.sky / 100);
    gl.uniform1f(locations.foliage, params.foliage / 100);
    gl.uniform1f(locations.strength, params.strength / 100);
    gl.uniform1f(locations.split, view.split);
    gl.uniform1f(locations.showOriginal, view.showOriginal ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
