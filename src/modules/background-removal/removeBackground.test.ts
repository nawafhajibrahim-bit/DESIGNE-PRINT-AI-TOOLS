import { describe, expect, it } from 'vitest';
import { removeConnectedBackground } from './removeBackground';

function pixels(colors: Array<[number, number, number, number]>) {
  return new Uint8ClampedArray(colors.flat());
}

describe('removeConnectedBackground', () => {
  it('removes the sampled edge-connected background but preserves a separate foreground object', () => {
    const white: [number, number, number, number] = [255, 255, 255, 255];
    const red: [number, number, number, number] = [220, 20, 20, 255];
    const source = pixels([
      white, white, white,
      white, red, white,
      white, white, white,
    ]);
    const result = removeConnectedBackground(source, 3, 3, { r: 255, g: 255, b: 255 }, 0, 0);
    expect(result[(0 * 3 + 0) * 4 + 3]).toBe(0);
    expect(result[(1 * 3 + 1) * 4 + 3]).toBe(255);
  });

  it('does not remove a similarly colored area that is not connected to the image edge', () => {
    const transparent: [number, number, number, number] = [255, 255, 255, 255];
    const green: [number, number, number, number] = [0, 180, 0, 255];
    const source = pixels([
      transparent, transparent, transparent,
      transparent, green, transparent,
      transparent, transparent, transparent,
    ]);
    const result = removeConnectedBackground(source, 3, 3, { r: 255, g: 255, b: 255 }, 0, 0);
    expect(result[(1 * 3 + 1) * 4 + 3]).toBe(255);
  });

  it('removes enclosed matching background pixels when mode is global', () => {
    const white: [number, number, number, number] = [255, 255, 255, 255];
    const black: [number, number, number, number] = [10, 10, 10, 255];
    const source = pixels([
      black, black, black,
      black, white, black,
      black, black, black,
    ]);
    const result = removeConnectedBackground(source, 3, 3, { r: 255, g: 255, b: 255 }, 5, 0, { mode: 'global' });
    expect(result[(1 * 3 + 1) * 4 + 3]).toBe(0);
    expect(result[(0 * 3 + 0) * 4 + 3]).toBe(255);
  });

  it('supports removing multiple sampled background colors', () => {
    const white: [number, number, number, number] = [255, 255, 255, 255];
    const lightGray: [number, number, number, number] = [220, 220, 220, 255];
    const blue: [number, number, number, number] = [20, 80, 220, 255];
    const source = pixels([
      white, lightGray, white,
      lightGray, blue, white,
      white, lightGray, white,
    ]);
    const result = removeConnectedBackground(
      source,
      3,
      3,
      { r: 255, g: 255, b: 255 },
      5,
      0,
      { extraSamples: [{ r: 220, g: 220, b: 220 }] }
    );
    expect(result[(0 * 3 + 1) * 4 + 3]).toBe(0);
    expect(result[(1 * 3 + 1) * 4 + 3]).toBe(255);
  });

  it('rejects inconsistent dimensions', () => {
    expect(() => removeConnectedBackground(new Uint8ClampedArray(4), 2, 2, { r: 0, g: 0, b: 0 }, 1, 1)).toThrow();
  });
});
