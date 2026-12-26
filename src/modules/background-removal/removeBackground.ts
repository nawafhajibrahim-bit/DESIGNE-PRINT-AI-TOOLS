export interface BackgroundColor {
  r: number;
  g: number;
  b: number;
}

export type RemovalMode = 'connected' | 'global';

export interface RemoveBackgroundOptions {
  mode?: RemovalMode;
  extraSamples?: BackgroundColor[];
}

function minColorDistance(
  sourceData: Uint8ClampedArray,
  pixelIndex: number,
  samples: BackgroundColor[],
): number {
  const offset = pixelIndex * 4;
  const r = sourceData[offset];
  const g = sourceData[offset + 1];
  const b = sourceData[offset + 2];
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dr = r - s.r;
    const dg = g - s.g;
    const db = b - s.b;
    const d = Math.sqrt(dr * dr + dg * dg + db * db);
    if (d < best) best = d;
  }
  return best;
}

function computeAlpha(distance: number, maxDistance: number, featherDistance: number): number {
  if (featherDistance === 0) return distance <= maxDistance ? 0 : 255;
  return Math.round(255 * Math.max(0, Math.min(1, (distance - maxDistance) / featherDistance)));
}

/**
 * Removes pixels matching the sampled background color(s).
 * - 'connected' (default): flood-fills only from image borders to protect matching colors inside the subject.
 * - 'global': removes matching colors everywhere, including enclosed holes inside logos or Arabic/Latin letters.
 * Runs fully locally on Canvas without claiming semantic AI segmentation.
 */
export function removeConnectedBackground(
  sourceData: Uint8ClampedArray,
  width: number,
  height: number,
  sample: BackgroundColor,
  tolerance: number,
  feather: number,
  options?: RemoveBackgroundOptions,
): Uint8ClampedArray {
  const pixelCount = width * height;
  if (sourceData.length !== pixelCount * 4) throw new Error('Image data dimensions do not match.');
  const maxDistance = Math.max(0, Math.min(441.7, tolerance));
  const featherDistance = Math.max(0, Math.min(150, feather));
  const reach = maxDistance + featherDistance;
  const mode: RemovalMode = options?.mode === 'global' ? 'global' : 'connected';
  const samples: BackgroundColor[] = [sample, ...(options?.extraSamples ?? [])];
  const result = new Uint8ClampedArray(sourceData);

  if (mode === 'global') {
    for (let index = 0; index < pixelCount; index++) {
      const distance = minColorDistance(sourceData, index, samples);
      if (distance <= reach) {
        const offset = index * 4;
        result[offset + 3] = Math.min(result[offset + 3], computeAlpha(distance, maxDistance, featherDistance));
      }
    }
    return result;
  }

  const visited = new Uint8Array(pixelCount);
  const queue = new Uint32Array(pixelCount);
  let head = 0;
  let tail = 0;

  const enqueueIfBackground = (index: number) => {
    if (index < 0 || index >= pixelCount || visited[index]) return;
    visited[index] = 1;
    if (minColorDistance(sourceData, index, samples) <= reach) queue[tail++] = index;
  };

  for (let x = 0; x < width; x++) {
    enqueueIfBackground(x);
    if (height > 1) enqueueIfBackground((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueueIfBackground(y * width);
    if (width > 1) enqueueIfBackground(y * width + width - 1);
  }

  while (head < tail) {
    const index = queue[head++];
    const distance = minColorDistance(sourceData, index, samples);
    const offset = index * 4;
    result[offset + 3] = Math.min(result[offset + 3], computeAlpha(distance, maxDistance, featherDistance));

    const x = index % width;
    if (x > 0) enqueueIfBackground(index - 1);
    if (x + 1 < width) enqueueIfBackground(index + 1);
    if (index >= width) enqueueIfBackground(index - width);
    if (index + width < pixelCount) enqueueIfBackground(index + width);
  }

  return result;
}
