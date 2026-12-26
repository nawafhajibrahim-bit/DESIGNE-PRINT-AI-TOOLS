import { processImagePixels } from './processor';
import type { UpscaleOptions } from './types';

let cancelled = false;

self.onmessage = (event: MessageEvent) => {
  const msg = event.data;
  if (msg?.type === 'cancel') {
    cancelled = true;
    return;
  }
  if (msg?.type === 'run') {
    cancelled = false;
    const { buffer, width, height, options } = msg as {
      buffer: ArrayBuffer;
      width: number;
      height: number;
      options: UpscaleOptions;
    };
    const started = performance.now();
    try {
      const src = new Uint8ClampedArray(buffer);
      const result = processImagePixels(
        src,
        width,
        height,
        options,
        (percent, stage) => {
          self.postMessage({ type: 'progress', percent, stage });
        },
        () => cancelled
      );
      const outBuffer = result.data.buffer;
      (self as unknown as { postMessage: (msg: unknown, transfer?: Transferable[]) => void }).postMessage(
        {
          type: 'done',
          buffer: outBuffer,
          width: result.width,
          height: result.height,
          usedTiles: result.usedTiles,
          durationMs: Math.round(performance.now() - started),
        },
        [outBuffer]
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'CANCELLED') {
        self.postMessage({ type: 'cancelled' });
      } else {
        self.postMessage({
          type: 'error',
          error: err instanceof Error ? err.message : 'فشلت معالجة الصورة.',
        });
      }
    }
  }
};
