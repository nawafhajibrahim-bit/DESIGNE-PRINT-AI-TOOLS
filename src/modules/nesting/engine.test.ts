import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { solveNesting } from './engine';
import { exportNestingToPdf } from './exportPdf';
import { ptToMm, toMm } from '../../lib/units';

describe('Nesting Engine — Geometric Invariants & Edge Cases', () => {
  it('places a single piece that fits cleanly inside a roll', () => {
    const res = solveNesting({
      mode: 'roll',
      materialWidthMm: 1000,
      materialHeightMm: 1000,
      marginTopMm: 10,
      marginRightMm: 10,
      marginBottomMm: 10,
      marginLeftMm: 10,
      gapMm: 5,
      unit: 'mm',
      designs: [{ id: 'a', name: 'لوحة', widthMm: 300, heightMm: 200, quantity: 1, allowRotate: false, color: '#0d9488' }],
    });
    expect(res.isValid).toBe(true);
    expect(res.requiredCount).toBe(1);
    expect(res.placedCount).toBe(1);
    expect(res.unplacedCount).toBe(0);
    expect(res.placed[0].xMm).toBe(10);
    expect(res.placed[0].yMm).toBe(10);
    expect(res.rollLengthMm).toBe(220); // 10 + 200 + 10
  });

  it('rejects a piece wider than usable roll width without shrinking it', () => {
    const res = solveNesting({
      mode: 'roll',
      materialWidthMm: 500,
      materialHeightMm: 1000,
      marginTopMm: 10,
      marginRightMm: 10,
      marginBottomMm: 10,
      marginLeftMm: 10,
      gapMm: 5,
      unit: 'mm',
      designs: [{ id: 'big', name: 'بانر عريض', widthMm: 600, heightMm: 550, quantity: 1, allowRotate: true, color: '#2563eb' }],
    });
    expect(res.placedCount).toBe(0);
    expect(res.unplacedCount).toBe(1);
    expect(res.requiredCount).toBe(res.placedCount + res.unplacedCount);
    expect(res.isValid).toBe(true);
  });

  it('respects allowRotate=false vs allowRotate=true for a piece that only fits rotated', () => {
    const forbidden = solveNesting({
      mode: 'roll',
      materialWidthMm: 500,
      materialHeightMm: 1000,
      marginTopMm: 0,
      marginRightMm: 0,
      marginBottomMm: 0,
      marginLeftMm: 0,
      gapMm: 0,
      unit: 'mm',
      designs: [{ id: 'r1', name: 'مستطيل', widthMm: 600, heightMm: 300, quantity: 1, allowRotate: false, color: '#0d9488' }],
    });
    expect(forbidden.placedCount).toBe(0);
    expect(forbidden.unplacedCount).toBe(1);
    expect(forbidden.unplaced[0].reason).toContain('التدوير غير مسموح');

    const allowed = solveNesting({
      mode: 'roll',
      materialWidthMm: 500,
      materialHeightMm: 1000,
      marginTopMm: 0,
      marginRightMm: 0,
      marginBottomMm: 0,
      marginLeftMm: 0,
      gapMm: 0,
      unit: 'mm',
      designs: [{ id: 'r1', name: 'مستطيل', widthMm: 600, heightMm: 300, quantity: 1, allowRotate: true, color: '#0d9488' }],
    });
    expect(allowed.placedCount).toBe(1);
    expect(allowed.rotatedCount).toBe(1);
    expect(allowed.placed[0].rotated).toBe(true);
    expect(allowed.placed[0].widthMm).toBe(300);
    expect(allowed.placed[0].heightMm).toBe(600);
    expect(allowed.isValid).toBe(true);
  });

  it('packs a large repeated batch cleanly with zero overlap and exact counts', () => {
    const res = solveNesting({
      mode: 'roll',
      materialWidthMm: 1000,
      materialHeightMm: 1000,
      marginTopMm: 10,
      marginRightMm: 10,
      marginBottomMm: 10,
      marginLeftMm: 10,
      gapMm: 5,
      unit: 'mm',
      designs: [{ id: 'stk', name: 'ملصق', widthMm: 100, heightMm: 100, quantity: 60, allowRotate: false, color: '#059669' }],
    });
    expect(res.requiredCount).toBe(60);
    expect(res.placedCount).toBe(60);
    expect(res.unplacedCount).toBe(0);
    expect(res.isValid).toBe(true);
    expect(res.validationIssues).toHaveLength(0);
  });

  it('packs mixed designs across multiple sheets with margins and gaps', () => {
    const res = solveNesting({
      mode: 'sheet',
      materialWidthMm: 420,
      materialHeightMm: 594,
      marginTopMm: 10,
      marginRightMm: 10,
      marginBottomMm: 10,
      marginLeftMm: 10,
      gapMm: 5,
      unit: 'mm',
      designs: [
        { id: 'd1', name: 'بوستر A', widthMm: 200, heightMm: 250, quantity: 4, allowRotate: true, color: '#0d9488' },
        { id: 'd2', name: 'بطاقة', widthMm: 90, heightMm: 55, quantity: 10, allowRotate: true, color: '#7c3aed' },
        { id: 'd3', name: 'شريط', widthMm: 350, heightMm: 80, quantity: 2, allowRotate: true, color: '#d97706' },
      ],
    });
    expect(res.requiredCount).toBe(16);
    expect(res.placedCount + res.unplacedCount).toBe(16);
    expect(res.placedCount).toBe(16);
    expect(res.sheetCount).toBeGreaterThanOrEqual(1);
    expect(res.isValid).toBe(true);
  });

  it('avoids no-go zones strictly', () => {
    const res = solveNesting({
      mode: 'sheet',
      materialWidthMm: 400,
      materialHeightMm: 400,
      marginTopMm: 0,
      marginRightMm: 0,
      marginBottomMm: 0,
      marginLeftMm: 0,
      gapMm: 0,
      unit: 'mm',
      designs: [{ id: 's', name: 'مربع', widthMm: 100, heightMm: 100, quantity: 4, allowRotate: false, color: '#2563eb' }],
      noGoZones: [{ id: 'z1', label: 'عيب خامة', xMm: 0, yMm: 0, widthMm: 150, heightMm: 150 }],
    });
    expect(res.isValid).toBe(true);
    expect(res.validationIssues).toHaveLength(0);
    for (const p of res.placed) {
      const overlapsZone = p.xMm < 150 && p.xMm + p.widthMm > 0 && p.yMm < 150 && p.yMm + p.heightMm > 0;
      expect(overlapsZone).toBe(false);
    }
  });

  it('rejects invalid zero or negative inputs', () => {
    expect(() =>
      solveNesting({
        mode: 'roll',
        materialWidthMm: 0,
        materialHeightMm: 1000,
        marginTopMm: 0,
        marginRightMm: 0,
        marginBottomMm: 0,
        marginLeftMm: 0,
        gapMm: 0,
        unit: 'mm',
        designs: [{ id: 'a', name: 'x', widthMm: 100, heightMm: 100, quantity: 1, allowRotate: false, color: '#000' }],
      })
    ).toThrow();
    expect(() =>
      solveNesting({
        mode: 'roll',
        materialWidthMm: 1000,
        materialHeightMm: 1000,
        marginTopMm: 0,
        marginRightMm: 0,
        marginBottomMm: 0,
        marginLeftMm: 0,
        gapMm: -5,
        unit: 'mm',
        designs: [{ id: 'a', name: 'x', widthMm: 100, heightMm: 100, quantity: 1, allowRotate: false, color: '#000' }],
      })
    ).toThrow();
  });

  it('converts mm / cm / m accurately', () => {
    expect(toMm(250, 'mm')).toBe(250);
    expect(toMm(25, 'cm')).toBe(250);
    expect(toMm(0.25, 'm')).toBe(250);
  });

  it('exports nesting PDF with exact physical page size in mm', async () => {
    const res = solveNesting({
      mode: 'sheet',
      materialWidthMm: 210,
      materialHeightMm: 297,
      marginTopMm: 5,
      marginRightMm: 5,
      marginBottomMm: 5,
      marginLeftMm: 5,
      gapMm: 3,
      unit: 'mm',
      designs: [{ id: 'card', name: 'Card', widthMm: 90, heightMm: 55, quantity: 4, allowRotate: true, color: '#0d9488' }],
    });
    const exported = await exportNestingToPdf(res);
    const loaded = await PDFDocument.load(await exported.blob.arrayBuffer());
    expect(loaded.getPageCount()).toBe(res.sheetCount);
    const pageSize = loaded.getPage(0).getSize();
    expect(Math.abs(ptToMm(pageSize.width) - 210)).toBeLessThan(0.1);
    expect(Math.abs(ptToMm(pageSize.height) - 297)).toBeLessThan(0.1);
  });
});
