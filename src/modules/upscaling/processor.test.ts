import { describe, expect, it } from 'vitest';
import { processImagePixels } from './processor';

function createSampleRgba(w: number, h: number): Uint8ClampedArray {
  const arr = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      arr[i] = (x * 20) % 256;
      arr[i + 1] = (y * 25) % 256;
      arr[i + 2] = 120;
      arr[i + 3] = 255;
    }
  }
  return arr;
}

describe('Local Image Upscaler Processor', () => {
  it('upscales 2x cleanly with exact dimensions and preserves opacity', () => {
    const src = createSampleRgba(12, 8);
    const out = processImagePixels(src, 12, 8, {
      scale: 2,
      preset: 'photo',
      autoEnhance: true,
      denoiseStrength: 0.2,
      sharpenStrength: 0.4,
    });
    expect(out.width).toBe(24);
    expect(out.height).toBe(16);
    expect(out.data.length).toBe(24 * 16 * 4);
    expect(out.data[3]).toBe(255);
  });

  it('upscales 4x using multi-step pass', () => {
    const src = createSampleRgba(6, 6);
    const out = processImagePixels(src, 6, 6, {
      scale: 4,
      preset: 'artwork',
      autoEnhance: false,
      denoiseStrength: 0.1,
      sharpenStrength: 0.3,
    });
    expect(out.width).toBe(24);
    expect(out.height).toBe(24);
  });

  it('supports cancellation cleanly', () => {
    const src = createSampleRgba(16, 16);
    expect(() =>
      processImagePixels(
        src,
        16,
        16,
        { scale: 2, preset: 'photo', autoEnhance: false, denoiseStrength: 0, sharpenStrength: 0 },
        undefined,
        () => true
      )
    ).toThrow('CANCELLED');
  });
});
