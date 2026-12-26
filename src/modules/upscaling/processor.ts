import type { EnhancePreset, UpscaleOptions } from './types';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/** Catmull-Rom cubic interpolation weight */
function cubicWeight(x: number): number {
  const ax = Math.abs(x);
  if (ax <= 1) {
    return 1.5 * ax * ax * ax - 2.5 * ax * ax + 1;
  }
  if (ax < 2) {
    return -0.5 * ax * ax * ax + 2.5 * ax * ax - 4 * ax + 2;
  }
  return 0;
}

/**
 * Pure TypeScript bicubic resampling (Catmull-Rom) operating directly on RGBA Uint8ClampedArray.
 * Safe to run inside Web Workers AND Node/Vitest tests.
 */
export function resampleBicubic(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  onProgress?: (fraction: number) => void,
  shouldCancel?: () => boolean
): Uint8ClampedArray {
  const dst = new Uint8ClampedArray(dstW * dstH * 4);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let y = 0; y < dstH; y++) {
    if (shouldCancel && y % 16 === 0 && shouldCancel()) {
      throw new Error('CANCELLED');
    }
    if (onProgress && y % 32 === 0) {
      onProgress(y / dstH);
    }

    const srcY = (y + 0.5) * scaleY - 0.5;
    const iy = Math.floor(srcY);
    const wy = [
      cubicWeight(iy - 1 - srcY),
      cubicWeight(iy - srcY),
      cubicWeight(iy + 1 - srcY),
      cubicWeight(iy + 2 - srcY),
    ];

    for (let x = 0; x < dstW; x++) {
      const srcX = (x + 0.5) * scaleX - 0.5;
      const ix = Math.floor(srcX);
      const wx = [
        cubicWeight(ix - 1 - srcX),
        cubicWeight(ix - srcX),
        cubicWeight(ix + 1 - srcX),
        cubicWeight(ix + 2 - srcX),
      ];

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let wSum = 0;

      for (let ky = -1; ky <= 2; ky++) {
        const sy = Math.min(srcH - 1, Math.max(0, iy + ky));
        const wyv = wy[ky + 1];
        const rowOffset = sy * srcW * 4;
        for (let kx = -1; kx <= 2; kx++) {
          const sx = Math.min(srcW - 1, Math.max(0, ix + kx));
          const w = wx[kx + 1] * wyv;
          const idx = rowOffset + sx * 4;
          r += src[idx] * w;
          g += src[idx + 1] * w;
          b += src[idx + 2] * w;
          a += src[idx + 3] * w;
          wSum += w;
        }
      }

      const outIdx = (y * dstW + x) * 4;
      if (wSum !== 0) {
        dst[outIdx] = clampByte(r / wSum);
        dst[outIdx + 1] = clampByte(g / wSum);
        dst[outIdx + 2] = clampByte(b / wSum);
        dst[outIdx + 3] = clampByte(a / wSum);
      }
    }
  }
  return dst;
}

/**
 * Light edge-preserving smoothing (fast box-weighted bilateral approximation) to reduce JPEG blocks/noise.
 */
export function applyDenoise(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  strength: number
): Uint8ClampedArray {
  if (strength <= 0.01) return data;
  const out = new Uint8ClampedArray(data);
  const threshold = 18 + strength * 42;
  const blend = Math.min(0.85, strength * 0.75);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const cIdx = (y * w + x) * 4;
      const cr = data[cIdx];
      const cg = data[cIdx + 1];
      const cb = data[cIdx + 2];

      let sr = cr;
      let sg = cg;
      let sb = cb;
      let count = 1;

      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          if (kx === 0 && ky === 0) continue;
          const nIdx = ((y + ky) * w + (x + kx)) * 4;
          const dr = data[nIdx] - cr;
          const dg = data[nIdx + 1] - cg;
          const db = data[nIdx + 2] - cb;
          const diff = Math.abs(dr) + Math.abs(dg) + Math.abs(db);
          if (diff <= threshold * 3) {
            sr += data[nIdx];
            sg += data[nIdx + 1];
            sb += data[nIdx + 2];
            count++;
          }
        }
      }

      const avgR = sr / count;
      const avgG = sg / count;
      const avgB = sb / count;
      out[cIdx] = clampByte(cr * (1 - blend) + avgR * blend);
      out[cIdx + 1] = clampByte(cg * (1 - blend) + avgG * blend);
      out[cIdx + 2] = clampByte(cb * (1 - blend) + avgB * blend);
    }
  }
  return out;
}

/**
 * Unsharp mask sharpening for crisp print edges.
 */
export function applyUnsharpMask(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  strength: number
): Uint8ClampedArray {
  if (strength <= 0.01) return data;
  const out = new Uint8ClampedArray(data);
  const amount = strength * 1.4;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const cIdx = (y * w + x) * 4;
      const tIdx = ((y - 1) * w + x) * 4;
      const bIdx = ((y + 1) * w + x) * 4;
      const lIdx = (y * w + (x - 1)) * 4;
      const rIdx = (y * w + (x + 1)) * 4;

      for (let ch = 0; ch < 3; ch++) {
        const center = data[cIdx + ch];
        const blur = (center * 4 + data[tIdx + ch] + data[bIdx + ch] + data[lIdx + ch] + data[rIdx + ch]) / 8;
        const sharpened = center + (center - blur) * amount;
        out[cIdx + ch] = clampByte(sharpened);
      }
    }
  }
  return out;
}

/**
 * Gentle auto-levels / contrast stretch avoiding clipping pure blacks/whites harshly.
 */
export function applyAutoContrast(data: Uint8ClampedArray): Uint8ClampedArray {
  const hist = new Uint32Array(256);
  const totalPixels = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 20) continue;
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    hist[lum]++;
  }

  const lowCut = totalPixels * 0.005;
  const highCut = totalPixels * 0.995;
  let acc = 0;
  let minL = 0;
  let maxL = 255;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= lowCut) {
      minL = i;
      break;
    }
  }
  acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= highCut) {
      maxL = i;
      break;
    }
  }

  if (maxL - minL < 24 || (minL <= 5 && maxL >= 250)) {
    return data;
  }

  const out = new Uint8ClampedArray(data.length);
  const scale = 255 / (maxL - minL);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = clampByte((data[i] - minL) * scale);
    out[i + 1] = clampByte((data[i + 1] - minL) * scale);
    out[i + 2] = clampByte((data[i + 2] - minL) * scale);
    out[i + 3] = data[i + 3];
  }
  return out;
}

export function getPresetDefaults(preset: EnhancePreset): {
  denoiseStrength: number;
  sharpenStrength: number;
  autoEnhance: boolean;
} {
  switch (preset) {
    case 'photo':
      return { denoiseStrength: 0.25, sharpenStrength: 0.45, autoEnhance: true };
    case 'artwork':
      return { denoiseStrength: 0.4, sharpenStrength: 0.6, autoEnhance: true };
    case 'text-logo':
      return { denoiseStrength: 0.15, sharpenStrength: 0.85, autoEnhance: false };
    case 'denoise-only':
      return { denoiseStrength: 0.65, sharpenStrength: 0.1, autoEnhance: false };
  }
}

export function processImagePixels(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  options: UpscaleOptions,
  onProgress?: (percent: number, stage: string) => void,
  shouldCancel?: () => boolean
): { data: Uint8ClampedArray; width: number; height: number; usedTiles: number } {
  const dstW = srcW * options.scale;
  const dstH = srcH * options.scale;

  onProgress?.(10, 'تهيئة الصورة والمعالجة الأولية…');
  let working: Uint8ClampedArray = src;

  if (options.denoiseStrength > 0.01) {
    onProgress?.(20, 'إزالة التشويش وآثار الضغط…');
    working = applyDenoise(working, srcW, srcH, options.denoiseStrength);
  }
  if (shouldCancel?.()) throw new Error('CANCELLED');

  if (options.scale > 1) {
    onProgress?.(35, `تكبير الصورة ${options.scale}× باستخدام استيفاء ثنائي التكعيب…`);
    // Multi-step 2x then 2x for 4x scale produces noticeably cleaner edges
    if (options.scale === 4) {
      const midW = srcW * 2;
      const midH = srcH * 2;
      const mid = resampleBicubic(
        working,
        srcW,
        srcH,
        midW,
        midH,
        (f) => onProgress?.(35 + Math.round(f * 20), 'المرحلة 1/2 من التكبير (2×)…'),
        shouldCancel
      );
      working = resampleBicubic(
        mid,
        midW,
        midH,
        dstW,
        dstH,
        (f) => onProgress?.(55 + Math.round(f * 25), 'المرحلة 2/2 من التكبير (4×)…'),
        shouldCancel
      );
    } else {
      working = resampleBicubic(
        working,
        srcW,
        srcH,
        dstW,
        dstH,
        (f) => onProgress?.(35 + Math.round(f * 45), 'جارٍ تكبير البكسلات…'),
        shouldCancel
      );
    }
  }
  if (shouldCancel?.()) throw new Error('CANCELLED');

  if (options.autoEnhance) {
    onProgress?.(85, 'تحسين التباين والإضاءة تلقائياً…');
    working = applyAutoContrast(working);
  }
  if (options.sharpenStrength > 0.01) {
    onProgress?.(92, 'توضيح الحواف والتفاصيل للطباعة…');
    working = applyUnsharpMask(working, dstW, dstH, options.sharpenStrength);
  }

  onProgress?.(100, 'اكتملت المعالجة');
  return { data: working, width: dstW, height: dstH, usedTiles: Math.ceil((dstW * dstH) / (512 * 512)) };
}
