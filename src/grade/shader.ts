export const vertexShaderSource = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const gradeFragmentSource = `
precision highp float;

varying vec2 vUv;
uniform sampler2D uImage;
uniform float uExposure;
uniform float uContrast;
uniform float uHighlights;
uniform float uShadows;
uniform float uWhites;
uniform float uBlacks;
uniform float uTemperature;
uniform float uTint;
uniform float uVibrance;
uniform float uSaturation;
uniform float uFade;

vec3 srgbToLinear(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}

vec3 linearToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

float lumaOf(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
  vec4 texel = texture2D(uImage, vUv);
  vec3 rgb = srgbToLinear(texel.rgb);

  rgb *= exp2(uExposure);

  float contrastFactor = max(0.0, 1.0 + uContrast * 0.8);
  rgb = (rgb - vec3(0.18)) * contrastFactor + vec3(0.18);

  float luma = lumaOf(max(rgb, vec3(0.0)));
  float shadowW = smoothstep(0.50, 0.0, luma);
  float highW = smoothstep(0.50, 1.0, luma);
  float whiteW = smoothstep(0.70, 1.0, luma);
  float blackW = smoothstep(0.30, 0.0, luma);

  rgb *= 1.0 + uShadows * 0.9 * shadowW;
  rgb *= 1.0 - uHighlights * 0.75 * highW;
  rgb *= 1.0 + uWhites * 0.6 * whiteW;
  rgb *= 1.0 + uBlacks * 0.75 * blackW;

  rgb.r *= 1.0 + uTemperature * 0.28 + uTint * 0.08;
  rgb.g *= 1.0 - uTint * 0.22;
  rgb.b *= 1.0 - uTemperature * 0.28 + uTint * 0.08;

  rgb = max(rgb, vec3(0.0));
  luma = lumaOf(rgb);
  float maxC = max(rgb.r, max(rgb.g, rgb.b));
  float minC = min(rgb.r, min(rgb.g, rgb.b));
  float sat = (maxC - minC) / max(maxC, 0.0001);
  float skin = clamp((rgb.r - max(rgb.g, rgb.b)) * 4.0, 0.0, 1.0);
  float vibMask = (1.0 - sat) * (1.0 - skin * 0.7);
  rgb = mix(vec3(luma), rgb, 1.0 + uVibrance * vibMask);

  rgb = max(rgb, vec3(0.0));
  luma = lumaOf(rgb);
  rgb = mix(vec3(luma), rgb, 1.0 + uSaturation);

  rgb = max(rgb, vec3(0.0));
  rgb = rgb * (1.0 - uFade * 0.55) + vec3(uFade * 0.06);

  gl_FragColor = vec4(clamp(linearToSrgb(rgb), 0.0, 1.0), texel.a);
}
`;

export const blurFragmentSource = `
precision highp float;

varying vec2 vUv;
uniform sampler2D uImage;
uniform vec2 uOffset;

void main() {
  vec3 color = texture2D(uImage, vUv).rgb * 0.227027;
  color += texture2D(uImage, vUv + uOffset * 1.0).rgb * 0.194595;
  color += texture2D(uImage, vUv - uOffset * 1.0).rgb * 0.194595;
  color += texture2D(uImage, vUv + uOffset * 2.0).rgb * 0.121622;
  color += texture2D(uImage, vUv - uOffset * 2.0).rgb * 0.121622;
  color += texture2D(uImage, vUv + uOffset * 3.0).rgb * 0.054054;
  color += texture2D(uImage, vUv - uOffset * 3.0).rgb * 0.054054;
  color += texture2D(uImage, vUv + uOffset * 4.0).rgb * 0.016216;
  color += texture2D(uImage, vUv - uOffset * 4.0).rgb * 0.016216;
  gl_FragColor = vec4(color, 1.0);
}
`;

export const finishFragmentSource = `
precision highp float;

varying vec2 vUv;
uniform sampler2D uOriginal;
uniform sampler2D uGraded;
uniform sampler2D uBlur;
uniform vec2 uTexel;
uniform float uClarity;
uniform float uTexture;
uniform float uDehaze;
uniform float uSharpen;
uniform float uSharpenRadius;
uniform float uSharpenMask;
uniform float uVignette;
uniform float uSkin;
uniform float uSky;
uniform float uFoliage;
uniform float uStrength;
uniform float uSplit;
uniform float uShowOriginal;

float lumaOf(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec3 sampleBox(vec2 uv, vec2 offset) {
  vec3 color = texture2D(uGraded, uv).rgb * 0.2;
  color += texture2D(uGraded, uv + vec2(offset.x, 0.0)).rgb * 0.12;
  color += texture2D(uGraded, uv - vec2(offset.x, 0.0)).rgb * 0.12;
  color += texture2D(uGraded, uv + vec2(0.0, offset.y)).rgb * 0.12;
  color += texture2D(uGraded, uv - vec2(0.0, offset.y)).rgb * 0.12;
  color += texture2D(uGraded, uv + offset).rgb * 0.08;
  color += texture2D(uGraded, uv - offset).rgb * 0.08;
  color += texture2D(uGraded, uv + vec2(offset.x, -offset.y)).rgb * 0.08;
  color += texture2D(uGraded, uv + vec2(-offset.x, offset.y)).rgb * 0.08;
  return color;
}

void main() {
  vec4 originalTexel = texture2D(uOriginal, vUv);
  vec3 original = originalTexel.rgb;
  vec3 base = texture2D(uGraded, vUv).rgb;
  vec3 low = texture2D(uBlur, vUv).rgb;
  vec3 rgb = base;
  vec3 broadDetail = base - low;

  float dehaze = clamp(uDehaze, -1.0, 1.0);
  if (dehaze >= 0.0) {
    vec3 veil = mix(low, vec3(lumaOf(low)), 0.25);
    rgb = (rgb - veil * dehaze * 0.5) / max(1.0 - dehaze * 0.55, 0.28);
    float lifted = lumaOf(max(rgb, vec3(0.0)));
    rgb = mix(vec3(lifted), rgb, 1.0 + dehaze * 0.22);
  } else {
    rgb = mix(rgb, low, -dehaze * 0.7);
  }
  rgb = clamp(rgb, 0.0, 1.0);

  float luma = lumaOf(base);
  float mid = smoothstep(0.02, 0.28, luma) * (1.0 - smoothstep(0.72, 1.0, luma));
  mid = clamp(mid, 0.28, 1.0);
  rgb += broadDetail * uClarity * mid * 1.45;
  rgb = clamp(rgb, 0.0, 1.0);

  vec3 fineLow = sampleBox(vUv, uTexel);
  vec3 fine = base - fineLow;
  rgb += fine * uTexture * 1.35;

  vec3 sharpLow = sampleBox(vUv, uTexel * max(uSharpenRadius, 0.4));
  vec3 sharp = base - sharpLow;
  float edge = lumaOf(abs(fine));
  float mask = mix(1.0, smoothstep(0.012, 0.07, edge), clamp(uSharpenMask, 0.0, 1.0));
  rgb += sharp * uSharpen * mask * 1.65;
  rgb = clamp(rgb, 0.0, 1.0);

  float maxC = max(original.r, max(original.g, original.b));
  float minC = min(original.r, min(original.g, original.b));
  float skin = step(0.35, original.r) * step(0.15, original.g) * step(0.08, original.b);
  skin *= step(original.g, original.r) * step(original.b, original.r);
  skin *= step(0.04, original.r - original.g) * step(0.05, maxC - minC);
  float sky = step(original.r + 0.06, original.b) * step(original.g, original.b) * step(0.32, original.b);
  sky *= smoothstep(0.28, 0.75, vUv.y);
  float green = step(original.r + 0.04, original.g) * step(original.b, original.g) * step(0.12, original.g) * step(original.g, 0.9);
  float skinAmt = clamp(uSkin, -1.0, 1.0);
  rgb += vec3(0.07, 0.035, 0.0) * skin * skinAmt;
  rgb += vec3(0.05) * skin * max(skinAmt, 0.0);
  float skyAmt = clamp(uSky, -1.0, 1.0);
  float skyL = lumaOf(rgb);
  rgb.b += 0.1 * sky * skyAmt * (1.0 - skyL);
  rgb.rg *= 1.0 - 0.08 * sky * max(skyAmt, 0.0);
  rgb *= 1.0 - sky * max(skyAmt, 0.0) * smoothstep(0.62, 1.0, skyL) * 0.35;
  float greenAmt = clamp(uFoliage, -1.0, 1.0);
  float shade = 1.0 - smoothstep(0.12, 0.5, lumaOf(rgb));
  rgb += green * greenAmt * shade * 0.14;
  rgb.g += green * max(greenAmt, 0.0) * 0.045;
  rgb = clamp(rgb, 0.0, 1.0);

  float vig = smoothstep(0.35, 1.15, length(vUv - 0.5) * 1.41421356);
  rgb *= 1.0 - uVignette * vig * 0.9;
  rgb = clamp(rgb, 0.0, 1.0);

  rgb = mix(original, rgb, clamp(uStrength, 0.0, 1.0));
  float revealOriginal = uShowOriginal;
  if (uSplit > 0.0) {
    revealOriginal = max(revealOriginal, step(vUv.x, uSplit));
  }
  rgb = mix(rgb, original, clamp(revealOriginal, 0.0, 1.0));

  gl_FragColor = vec4(rgb, originalTexel.a);
}
`;
