import type { LengthUnit } from '../types/studio';

export const MM_PER_INCH = 25.4;
export const PT_PER_INCH = 72;
export const PT_PER_MM = PT_PER_INCH / MM_PER_INCH; // ~2.8346456693 pt/mm
export const FIXED_SCALE = 10; // 1 integer unit = 0.1 mm

export function toMm(value: number, unit: LengthUnit): number {
  if (!Number.isFinite(value)) return 0;
  switch (unit) {
    case 'mm':
      return value;
    case 'cm':
      return value * 10;
    case 'm':
      return value * 1000;
  }
}

export function fromMm(mm: number, unit: LengthUnit): number {
  if (!Number.isFinite(mm)) return 0;
  switch (unit) {
    case 'mm':
      return roundClean(mm, 2);
    case 'cm':
      return roundClean(mm / 10, 3);
    case 'm':
      return roundClean(mm / 1000, 4);
  }
}

export function mmToFixed(mm: number): number {
  return Math.round(mm * FIXED_SCALE);
}

export function fixedToMm(fixed: number): number {
  return fixed / FIXED_SCALE;
}

export function mmToPt(mm: number): number {
  return mm * PT_PER_MM;
}

export function ptToMm(pt: number): number {
  return pt / PT_PER_MM;
}

export function calculateDpi(pixelSize: number, printSizeMm: number): number {
  if (pixelSize <= 0 || printSizeMm <= 0) return 0;
  const inches = printSizeMm / MM_PER_INCH;
  return pixelSize / inches;
}

export function calculateEffectiveDpi(
  pxWidth: number,
  pxHeight: number,
  printWidthMm: number,
  printHeightMm: number
): { dpiX: number; dpiY: number; minDpi: number } {
  const dpiX = calculateDpi(pxWidth, printWidthMm);
  const dpiY = calculateDpi(pxHeight, printHeightMm);
  return {
    dpiX: roundClean(dpiX, 1),
    dpiY: roundClean(dpiY, 1),
    minDpi: roundClean(Math.min(dpiX, dpiY), 1),
  };
}

export function mmToPxAtDpi(mm: number, dpi: number): number {
  return Math.round((mm / MM_PER_INCH) * dpi);
}

export function roundClean(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function formatLength(mm: number, unit: LengthUnit): string {
  const val = fromMm(mm, unit);
  const label = unit === 'mm' ? 'مم' : unit === 'cm' ? 'سم' : 'م';
  return `${val} ${label}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
