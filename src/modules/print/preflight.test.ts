import { describe, expect, it } from 'vitest';
import { calculateEffectiveDpi } from '../../lib/units';
import { runPreflightChecks } from './preflight';

describe('Print Preflight & Exact DPI', () => {
  it('computes exact DPI using 1 inch = 25.4 mm', () => {
    const { dpiX, dpiY, minDpi } = calculateEffectiveDpi(2480, 3508, 210, 297);
    expect(dpiX).toBeGreaterThan(299);
    expect(dpiX).toBeLessThan(301);
    expect(dpiY).toBeGreaterThan(299);
    expect(dpiY).toBeLessThan(301);
    expect(minDpi).toBeCloseTo(300, 0);
  });

  it('warns when JPG is selected for an image with transparency', () => {
    const report = runPreflightChecks({
      pixelWidth: 2000,
      pixelHeight: 2000,
      printWidthMm: 100,
      printHeightMm: 100,
      bleedMm: 3,
      hasTransparency: true,
      format: 'jpg',
      fileSizeBytes: 204800,
    });
    const trCheck = report.checks.find((c) => c.id === 'transparency');
    expect(trCheck?.status).toBe('warning');
    expect(trCheck?.detail).toContain('لا تدعم الشفافية');
    expect(report.colorSpaceLabel).toContain('RGB');
    expect(report.canExport).toBe(true);
  });

  it('warns on low DPI for large banner without falsely blocking export', () => {
    const report = runPreflightChecks({
      pixelWidth: 1536,
      pixelHeight: 1024,
      printWidthMm: 2000,
      printHeightMm: 1000,
      bleedMm: 0,
      hasTransparency: false,
      format: 'pdf',
      fileSizeBytes: 512000,
    });
    const dpiCheck = report.checks.find((c) => c.id === 'dpi');
    expect(dpiCheck?.status).toBe('warning');
    expect(report.minDpi).toBeLessThan(30);
    expect(report.canExport).toBe(true);
  });
});
