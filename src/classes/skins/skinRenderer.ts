import { DDNetError } from '../../internal/errors.js';
import type { RawImage } from '../../internal/imageCodec.js';
import { TeeSkinEyeVariant, TeeSkinRenderOptions } from './skinTypes.js';

const SUPERSAMPLE = 4;
const CANVAS_MARGIN = 1.2;
const MAX_RENDER_SIZE = 1024;

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface UvRegion {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

interface RenderLayer {
  image: RawImage;
  region?: UvRegion;
  cx: number;
  cy: number;
  width: number;
  height: number;
  color: Rgba;
  mirrorX?: boolean;
}

const FULL_REGION: UvRegion = { u0: 0, v0: 0, u1: 1, v1: 1 };
const WHITE: Rgba = { r: 1, g: 1, b: 1, a: 1 };

/**
 * Resolved skin render options with all optional fields normalized.
 */
export interface ResolvedTeeSkinRenderOptions {
  size: number;
  viewAngle: number;
  eyeVariant: TeeSkinEyeVariant;
  bodyTWcode: number | null;
  markingTWcode: number | null;
  decorationTWcode: number | null;
  feetTWcode: number | null;
  eyesTWcode: number | null;
}

/**
 * Raw decoded assets needed to render a 0.7 tee.
 */
export interface TeeSkin7RawParts {
  body: RawImage;
  feet: RawImage;
  eyes: RawImage;
  marking: RawImage | null;
  decoration: RawImage | null;
}

export function resolveTeeSkinRenderOptions(options: TeeSkinRenderOptions = {}): ResolvedTeeSkinRenderOptions {
  const size = Math.round(options.size ?? 96);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_RENDER_SIZE) {
    throw new DDNetError(`\`size\` must be a positive number no greater than ${MAX_RENDER_SIZE}.`, {
      code: 'INVALID_INPUT',
      cause: { size, maxSize: MAX_RENDER_SIZE }
    });
  }

  const viewAngle = options.viewAngle ?? 0;
  if (!Number.isFinite(viewAngle)) {
    throw new DDNetError('`viewAngle` must be a finite number.', { code: 'INVALID_INPUT', cause: { viewAngle } });
  }

  return {
    size,
    viewAngle,
    eyeVariant: options.eyeVariant ?? TeeSkinEyeVariant.normal,
    bodyTWcode: options.customColors?.bodyTWcode ?? null,
    markingTWcode: options.customColors?.markingTWcode ?? null,
    decorationTWcode: options.customColors?.decorationTWcode ?? null,
    feetTWcode: options.customColors?.feetTWcode ?? null,
    eyesTWcode: options.customColors?.eyesTWcode ?? null
  };
}

/**
 * Converts HSL (0..1) and alpha to RGBA floats in 0..1.
 */
function hslToRgba(h: number, s: number, l: number, a: number): Rgba {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
  const m = l - c / 2;
  const sector = Math.floor(h * 6) % 6;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (sector === 0) [r1, g1, b1] = [c, x, 0];
  else if (sector === 1) [r1, g1, b1] = [x, c, 0];
  else if (sector === 2) [r1, g1, b1] = [0, c, x];
  else if (sector === 3) [r1, g1, b1] = [0, x, c];
  else if (sector === 4) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return { r: r1 + m, g: g1 + m, b: b1 + m, a };
}

/**
 * Unpacks a TW color code using the official client's HSL clamping rules.
 *
 * The alpha byte is only honored when `useAlpha` is true and is non-zero.
 * A zero alpha byte is treated as opaque for compatibility with 24-bit codes.
 */
export function unpackTwColor(value: number, version: 6 | 7, useAlpha = false): Rgba {
  const unsigned = value >>> 0;
  const lByte = unsigned & 0xff;
  const sByte = (unsigned >>> 8) & 0xff;
  const hByte = (unsigned >>> 16) & 0xff;
  const aByte = (unsigned >>> 24) & 0xff;

  const h = hByte / 255;
  const s = sByte / 255;
  const rawL = lByte / 255;
  const l = version === 6 ? 0.5 + 0.5 * rawL : 61 / 255 + rawL * (1 - 61 / 255);
  const a = version === 6 || !useAlpha || aByte === 0 ? 1 : aByte / 255;

  return hslToRgba(h, s, l, a);
}

/**
 * Returns a new image converted to equal-channel grayscale using (r + g + b) / 3.
 */
export function grayscaleRaw(image: RawImage): RawImage {
  const data = new Uint8Array(image.data);
  for (let i = 0; i < data.length; i += 4) {
    const avg = Math.trunc((data[i] + data[i + 1] + data[i + 2]) / 3);
    data[i] = avg;
    data[i + 1] = avg;
    data[i + 2] = avg;
  }

  return { width: image.width, height: image.height, data };
}

/**
 * Applies DDNet's body brightness reordering in place. Expects grayscale pixels.
 */
export function reorderBodyRaw(image: RawImage): void {
  const data = image.data;
  const frequencies = new Array<number>(256).fill(0);
  const newWeight = 192;
  const invNewWeight = 255 - newWeight;

  let orgWeight = 1;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 128) frequencies[data[i]]++;
  }

  for (let i = 1; i < 256; i++) {
    if (frequencies[orgWeight] < frequencies[i]) orgWeight = i;
  }

  const invOrgWeight = 255 - orgWeight;
  for (let byte = 0; byte < data.length; byte += 4) {
    let v = data[byte];
    if (v <= orgWeight) {
      v = Math.trunc((v / orgWeight) * newWeight);
    } else {
      v = Math.trunc(((v - orgWeight) / invOrgWeight) * invNewWeight + newWeight);
    }

    data[byte] = v;
    data[byte + 1] = v;
    data[byte + 2] = v;
  }
}

/**
 * Extracts a normalized sub-rectangle from an image.
 */
function extractRegion(image: RawImage, u0: number, v0: number, u1: number, v1: number): RawImage {
  const left = Math.round(u0 * image.width);
  const top = Math.round(v0 * image.height);
  const right = Math.min(image.width, Math.round(u1 * image.width));
  const bottom = Math.min(image.height, Math.round(v1 * image.height));
  const width = right - left;
  const height = bottom - top;

  if (width <= 0 || height <= 0) {
    throw new DDNetError(`Image is too small to extract the requested skin region (${image.width}x${image.height}).`, {
      code: 'INVALID_INPUT',
      cause: { width: image.width, height: image.height }
    });
  }

  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const srcStart = ((top + y) * image.width + left) * 4;
    const dstStart = y * width * 4;
    data.set(image.data.subarray(srcStart, srcStart + width * 4), dstStart);
  }

  return { width, height, data };
}

function texelWeighted(data: Uint8Array, index: number, weight: number, accum: Float64Array): void {
  const alpha = data[index + 3] / 255;
  const factor = alpha * weight;
  accum[0] += (data[index] / 255) * factor;
  accum[1] += (data[index + 1] / 255) * factor;
  accum[2] += (data[index + 2] / 255) * factor;
  accum[3] += alpha * weight;
}

/**
 * Samples a texture region with premultiplied bilinear filtering and clamps
 * sampling to the region so adjacent sprite cells never bleed into each other.
 */
function samplePremultiplied(image: RawImage, region: UvRegion | undefined, u: number, v: number, out: Float64Array): void {
  const bounds = region ?? FULL_REGION;
  const data = image.data;
  const width = image.width;
  const height = image.height;

  const x0 = Math.floor(bounds.u0 * width + 1e-6);
  const x1 = Math.ceil(bounds.u1 * width - 1e-6) - 1;
  const y0 = Math.floor(bounds.v0 * height + 1e-6);
  const y1 = Math.ceil(bounds.v1 * height - 1e-6) - 1;

  const rawX = bounds.u0 * width + u * (bounds.u1 - bounds.u0) * width - 0.5;
  const rawY = bounds.v0 * height + v * (bounds.v1 - bounds.v0) * height - 0.5;

  const sx = Math.min(x1, Math.max(x0, rawX));
  const sy = Math.min(y1, Math.max(y0, rawY));

  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  const iy1 = Math.min(y1, iy + 1);
  const ix1 = Math.min(x1, ix + 1);
  const fx = sx - ix;
  const fy = sy - iy;

  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  out[3] = 0;

  texelWeighted(data, (iy * width + ix) * 4, (1 - fx) * (1 - fy), out);
  if (fx > 0) texelWeighted(data, (iy * width + ix1) * 4, fx * (1 - fy), out);
  if (fy > 0) texelWeighted(data, (iy1 * width + ix) * 4, (1 - fx) * fy, out);
  if (fx > 0 && fy > 0) texelWeighted(data, (iy1 * width + ix1) * 4, fx * fy, out);
}

const sampleScratch = new Float64Array(4);

function drawLayer(acc: Float32Array, canvasSize: number, layer: RenderLayer): void {
  const { image, region, cx, cy, width, height, color, mirrorX = false } = layer;
  if (width <= 0 || height <= 0 || color.a <= 0) return;

  const left = cx - width / 2;
  const top = cy - height / 2;
  const right = left + width;
  const bottom = top + height;

  const startX = Math.max(0, Math.floor(left));
  const endX = Math.min(canvasSize, Math.ceil(right));
  const startY = Math.max(0, Math.floor(top));
  const endY = Math.min(canvasSize, Math.ceil(bottom));

  const colorR = color.r * color.a;
  const colorG = color.g * color.a;
  const colorB = color.b * color.a;

  for (let y = startY; y < endY; y++) {
    const py = y + 0.5;
    const v = (py - top) / height;
    if (v < 0 || v >= 1) continue;

    for (let x = startX; x < endX; x++) {
      const px = x + 0.5;
      let u = (px - left) / width;
      if (u < 0 || u >= 1) continue;
      if (mirrorX) u = 1 - u;

      samplePremultiplied(image, region, u, v, sampleScratch);
      const dst = (y * canvasSize + x) * 4;
      const srcR = sampleScratch[0] * colorR;
      const srcG = sampleScratch[1] * colorG;
      const srcB = sampleScratch[2] * colorB;
      const srcA = sampleScratch[3] * color.a;
      const invA = 1 - srcA;

      acc[dst] = srcR + acc[dst] * invA;
      acc[dst + 1] = srcG + acc[dst + 1] * invA;
      acc[dst + 2] = srcB + acc[dst + 2] * invA;
      acc[dst + 3] = srcA + acc[dst + 3] * invA;
    }
  }
}

function compositeLayers(layers: RenderLayer[], outputSize: number): RawImage {
  const internalSize = outputSize * SUPERSAMPLE;
  const acc = new Float32Array(internalSize * internalSize * 4);

  for (const layer of layers) drawLayer(acc, internalSize, layer);

  const data = new Uint8Array(outputSize * outputSize * 4);
  const samples = SUPERSAMPLE * SUPERSAMPLE;

  for (let oy = 0; oy < outputSize; oy++) {
    for (let ox = 0; ox < outputSize; ox++) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;

      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        const row = (oy * SUPERSAMPLE + sy) * internalSize;
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const index = (row + ox * SUPERSAMPLE + sx) * 4;
          sumR += acc[index];
          sumG += acc[index + 1];
          sumB += acc[index + 2];
          sumA += acc[index + 3];
        }
      }

      const dst = (oy * outputSize + ox) * 4;
      if (sumA > 0) {
        data[dst] = Math.round(Math.min(1, Math.max(0, sumR / sumA)) * 255);
        data[dst + 1] = Math.round(Math.min(1, Math.max(0, sumG / sumA)) * 255);
        data[dst + 2] = Math.round(Math.min(1, Math.max(0, sumB / sumA)) * 255);
        data[dst + 3] = Math.round(Math.min(1, sumA / samples) * 255);
      }
    }
  }

  return { width: outputSize, height: outputSize, data };
}

function eyeCellIndex6(variant: TeeSkinEyeVariant): number {
  switch (variant) {
    case TeeSkinEyeVariant.angry:
      return 3;
    case TeeSkinEyeVariant.pain:
      return 4;
    case TeeSkinEyeVariant.happy:
      return 5;
    case TeeSkinEyeVariant.dead:
      return 6;
    case TeeSkinEyeVariant.surprise:
      return 7;
    default:
      return 2;
  }
}

function eyeCellRegion7(variant: TeeSkinEyeVariant): UvRegion {
  let col = 0;
  let row = 0;

  switch (variant) {
    case TeeSkinEyeVariant.angry:
      col = 1;
      row = 0;
      break;
    case TeeSkinEyeVariant.pain:
      col = 0;
      row = 1;
      break;
    case TeeSkinEyeVariant.happy:
      col = 1;
      row = 1;
      break;
    case TeeSkinEyeVariant.surprise:
      col = 0;
      row = 2;
      break;
    default:
      col = 0;
      row = 0;
      break;
  }

  return { u0: col * 0.5, v0: row * 0.25, u1: (col + 1) * 0.5, v1: (row + 1) * 0.25 };
}

/**
 * Renders a 0.6 / DDNet tee skin sheet to a raw RGBA image.
 */
export function renderTee6Raw(sheet: RawImage, options: ResolvedTeeSkinRenderOptions): RawImage {
  if (sheet.width !== sheet.height * 2) {
    throw new DDNetError(`Invalid 0.6 skin sheet aspect ratio (${sheet.width}x${sheet.height}): expected 2:1.`, {
      code: 'INVALID_INPUT',
      cause: { width: sheet.width, height: sheet.height }
    });
  }

  let body = extractRegion(sheet, 0, 0, 3 / 8, 3 / 4);
  let bodyOutline = extractRegion(sheet, 3 / 8, 0, 6 / 8, 3 / 4);
  let foot = extractRegion(sheet, 6 / 8, 1 / 4, 1, 1 / 2);
  let footOutline = extractRegion(sheet, 6 / 8, 1 / 2, 1, 3 / 4);
  const eyeIndex = eyeCellIndex6(options.eyeVariant);
  let eye = extractRegion(sheet, eyeIndex / 8, 3 / 4, (eyeIndex + 1) / 8, 1);

  const bodyCustom = options.bodyTWcode !== null;
  const feetCustom = options.feetTWcode !== null;

  if (bodyCustom) {
    body = grayscaleRaw(body);
    reorderBodyRaw(body);
    bodyOutline = grayscaleRaw(bodyOutline);
    eye = grayscaleRaw(eye);
  }
  if (feetCustom) {
    foot = grayscaleRaw(foot);
    footOutline = grayscaleRaw(footOutline);
  }

  const bodyVertex = bodyCustom ? unpackTwColor(options.bodyTWcode!, 6, false) : WHITE;
  const feetVertex = feetCustom ? unpackTwColor(options.feetTWcode!, 6, false) : WHITE;

  const internalSize = options.size * SUPERSAMPLE;
  const center = internalSize / 2;
  const bodySize = internalSize / CANVAS_MARGIN;
  const rad = (options.viewAngle * Math.PI) / 180;
  const dirX = Math.cos(rad);
  const dirY = Math.sin(rad);

  const backFootX = center - (7 / 64) * bodySize;
  const frontFootX = center + (7 / 64) * bodySize;
  const footY = center + (14 / 64) * bodySize;
  const footOutlineWidth = bodySize;
  const footOutlineHeight = bodySize / 2;

  const eyeSeparation = (0.075 - 0.01 * Math.abs(dirX)) * bodySize;
  const eyeOffsetX = dirX * 0.125 * bodySize;
  const eyeOffsetY = (-0.05 + dirY * 0.1) * bodySize;
  const eyeWidth = 0.4 * bodySize;
  const eyeHeight = (options.eyeVariant === TeeSkinEyeVariant.blink ? 0.15 : 0.4) * bodySize;
  const eyeY = center + eyeOffsetY;

  const layers: RenderLayer[] = [
    { image: footOutline, cx: backFootX, cy: footY, width: footOutlineWidth, height: footOutlineHeight, color: feetVertex },
    { image: bodyOutline, cx: center, cy: center, width: bodySize, height: bodySize, color: bodyVertex },
    { image: footOutline, cx: frontFootX, cy: footY, width: footOutlineWidth, height: footOutlineHeight, color: feetVertex },
    { image: foot, cx: backFootX, cy: footY, width: footOutlineWidth, height: footOutlineHeight, color: feetVertex },
    { image: body, cx: center, cy: center, width: bodySize, height: bodySize, color: bodyVertex },
    { image: eye, cx: center + eyeOffsetX - eyeSeparation, cy: eyeY, width: eyeWidth, height: eyeHeight, color: bodyVertex },
    { image: eye, cx: center + eyeOffsetX + eyeSeparation, cy: eyeY, width: eyeWidth, height: eyeHeight, color: bodyVertex, mirrorX: true },
    { image: foot, cx: frontFootX, cy: footY, width: footOutlineWidth, height: footOutlineHeight, color: feetVertex }
  ];

  return compositeLayers(layers, options.size);
}

/**
 * Renders a 0.7 / Teeworlds tee skin to a raw RGBA image.
 */
export function renderTee7Raw(parts: TeeSkin7RawParts, options: ResolvedTeeSkinRenderOptions): RawImage {
  const { body, feet, eyes, marking, decoration } = parts;

  if (body.width % 2 !== 0 || body.height % 2 !== 0) {
    throw new DDNetError(`Invalid 0.7 body asset dimensions (${body.width}x${body.height}).`, {
      code: 'INVALID_INPUT',
      cause: { width: body.width, height: body.height }
    });
  }
  if (feet.width % 2 !== 0 || feet.height < 1) {
    throw new DDNetError(`Invalid 0.7 feet asset dimensions (${feet.width}x${feet.height}).`, {
      code: 'INVALID_INPUT',
      cause: { width: feet.width, height: feet.height }
    });
  }
  if (eyes.width % 2 !== 0 || eyes.height % 4 !== 0) {
    throw new DDNetError(`Invalid 0.7 eyes asset dimensions (${eyes.width}x${eyes.height}).`, {
      code: 'INVALID_INPUT',
      cause: { width: eyes.width, height: eyes.height }
    });
  }
  if (decoration && (decoration.width % 2 !== 0 || decoration.height < 1)) {
    throw new DDNetError(`Invalid 0.7 decoration asset dimensions (${decoration.width}x${decoration.height}).`, {
      code: 'INVALID_INPUT',
      cause: { width: decoration.width, height: decoration.height }
    });
  }

  const bodyColor = options.bodyTWcode !== null ? unpackTwColor(options.bodyTWcode, 7, false) : null;
  const decorationColor = options.decorationTWcode !== null ? unpackTwColor(options.decorationTWcode, 7, false) : null;
  const feetColor = options.feetTWcode !== null ? unpackTwColor(options.feetTWcode, 7, false) : null;
  const eyesColor = options.eyesTWcode !== null ? unpackTwColor(options.eyesTWcode, 7, false) : null;
  const markingColor = options.markingTWcode !== null ? unpackTwColor(options.markingTWcode, 7, true) : null;

  const bodySource = bodyColor ? grayscaleRaw(body) : body;
  const decorationSource = decoration && decorationColor ? grayscaleRaw(decoration) : decoration;
  const feetSource = feetColor ? grayscaleRaw(feet) : feet;
  const eyesSource = eyesColor ? grayscaleRaw(eyes) : eyes;
  const markingSource = marking && markingColor ? grayscaleRaw(marking) : marking;

  const bodyTint = bodyColor ?? WHITE;
  const decorationTint = decorationColor ?? WHITE;
  const feetTint = feetColor ?? WHITE;
  const eyesTint = eyesColor ?? WHITE;
  const markingTint: Rgba =
    markingColor ?
      {
        r: markingColor.r * markingColor.a,
        g: markingColor.g * markingColor.a,
        b: markingColor.b * markingColor.a,
        a: markingColor.a
      }
    : WHITE;

  const internalSize = options.size * SUPERSAMPLE;
  const center = internalSize / 2;
  const bodySize = internalSize / CANVAS_MARGIN;
  const footSize = bodySize / 2.1;
  const rad = (options.viewAngle * Math.PI) / 180;
  const dirX = Math.cos(rad);
  const dirY = Math.sin(rad);

  const backFootX = center - (7 / 64) * bodySize;
  const frontFootX = center + (7 / 64) * bodySize;
  const footY = center + (14 / 64) * bodySize;

  const eyeOffsetX = dirX * 0.125 * bodySize;
  const eyeOffsetY = (-0.05 + dirY * 0.1) * bodySize;
  const eyeWidth = 0.6 * bodySize;
  const eyeHeight = (options.eyeVariant === TeeSkinEyeVariant.blink ? 0.075 : 0.3) * bodySize;
  const eyeRegion = eyeCellRegion7(options.eyeVariant);

  const footOutlineRegion: UvRegion = { u0: 0.5, v0: 0, u1: 1, v1: 1 };
  const footFillRegion: UvRegion = { u0: 0, v0: 0, u1: 0.5, v1: 1 };
  const bodyOutlineRegion: UvRegion = { u0: 0, v0: 0, u1: 0.5, v1: 0.5 };
  const bodyFillRegion: UvRegion = { u0: 0.5, v0: 0, u1: 1, v1: 0.5 };
  const bodyShadowRegion: UvRegion = { u0: 0, v0: 0.5, u1: 0.5, v1: 1 };
  const bodyUpperOutlineRegion: UvRegion = { u0: 0.5, v0: 0.5, u1: 1, v1: 1 };
  const decorationOutlineRegion: UvRegion = { u0: 0.5, v0: 0, u1: 1, v1: 1 };
  const decorationFillRegion: UvRegion = { u0: 0, v0: 0, u1: 0.5, v1: 1 };

  const layers: RenderLayer[] = [
    { image: feetSource, region: footOutlineRegion, cx: backFootX, cy: footY, width: footSize, height: footSize, color: WHITE },
    ...(decorationSource ? [{ image: decorationSource, region: decorationOutlineRegion, cx: center, cy: center, width: bodySize, height: bodySize, color: decorationTint }] : []),
    { image: bodySource, region: bodyOutlineRegion, cx: center, cy: center, width: bodySize, height: bodySize, color: WHITE },
    { image: feetSource, region: footOutlineRegion, cx: frontFootX, cy: footY, width: footSize, height: footSize, color: WHITE },
    { image: feetSource, region: footFillRegion, cx: backFootX, cy: footY, width: footSize, height: footSize, color: feetTint },
    ...(decorationSource ? [{ image: decorationSource, region: decorationFillRegion, cx: center, cy: center, width: bodySize, height: bodySize, color: decorationTint }] : []),
    { image: bodySource, region: bodyFillRegion, cx: center, cy: center, width: bodySize, height: bodySize, color: bodyTint },
    ...(markingSource ? [{ image: markingSource, cx: center, cy: center, width: bodySize, height: bodySize, color: markingTint }] : []),
    { image: bodySource, region: bodyShadowRegion, cx: center, cy: center, width: bodySize, height: bodySize, color: WHITE },
    { image: bodySource, region: bodyUpperOutlineRegion, cx: center, cy: center, width: bodySize, height: bodySize, color: WHITE },
    { image: eyesSource, region: eyeRegion, cx: center + eyeOffsetX, cy: center + eyeOffsetY, width: eyeWidth, height: eyeHeight, color: eyesTint },
    { image: feetSource, region: footFillRegion, cx: frontFootX, cy: footY, width: footSize, height: footSize, color: feetTint }
  ];

  return compositeLayers(layers, options.size);
}
