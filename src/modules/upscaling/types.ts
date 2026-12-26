export type UpscaleScale = 1 | 2 | 4;
export type EnhancePreset = 'photo' | 'artwork' | 'text-logo' | 'denoise-only';

export interface UpscaleOptions {
  scale: UpscaleScale;
  preset: EnhancePreset;
  autoEnhance: boolean;
  denoiseStrength: number; // 0 to 1
  sharpenStrength: number; // 0 to 1
  tileSize?: number; // Default 512 for large images
}

export interface UpscaleProgress {
  percent: number;
  stage: string;
}

export interface UpscaleStats {
  inputWidth: number;
  inputHeight: number;
  outputWidth: number;
  outputHeight: number;
  durationMs: number;
  usedTiles: number;
}
