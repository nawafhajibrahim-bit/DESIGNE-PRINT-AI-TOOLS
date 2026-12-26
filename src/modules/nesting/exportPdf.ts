import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { mmToPt } from '../../lib/units';
import type { NestingResult } from './types';

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.05, 0.58, 0.53];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0.05,
    Number.isFinite(g) ? g : 0.58,
    Number.isFinite(b) ? b : 0.53,
  ];
}

export interface NestingPdfResult {
  blob: Blob;
  pages: Array<{ widthPt: number; heightPt: number; widthMm: number; heightMm: number }>;
  scaleApplied: number;
  warning?: string;
}

export async function exportNestingToPdf(result: NestingResult): Promise<NestingPdfResult> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('AI Print Studio - Nesting Layout');
  pdfDoc.setProducer('AI Print Studio 1.0 (Exact mm coordinates, RGB)');
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const maxMm = Math.max(
    result.materialWidthMm,
    result.rollLengthMm,
    ...result.sheets.map((s) => Math.max(s.widthMm, s.heightMm))
  );
  // PDF 1.7 hard limit: 14400 pt = 5080 mm per page dimension
  const PDF_LIMIT_MM = 5080;
  let scaleApplied = 1;
  let warning: string | undefined;

  if (maxMm > PDF_LIMIT_MM) {
    throw new Error(
      `أبعاد الصفحة (${Math.round(maxMm)} مم) تتجاوز الحد القياسي لصيغة PDF (5080 مم = 5.08 متر). لتجنب تصدير صفحة مصغرة مضللة، قسّم الرول إلى مقاطع أقصر أو خفّض عدد القطع في الدفعة.`
    );
  }

  const sheetsToRender =
    result.sheets.length > 0
      ? result.sheets
      : [{ sheetIndex: 0, widthMm: result.materialWidthMm, heightMm: Math.max(result.rollLengthMm, 100) }];

  const pagesMeta: NestingPdfResult['pages'] = [];

  for (const sheet of sheetsToRender) {
    const wPt = mmToPt(sheet.widthMm * scaleApplied);
    const hPt = mmToPt(sheet.heightMm * scaleApplied);
    const page = pdfDoc.addPage([wPt, hPt]);
    pagesMeta.push({
      widthPt: wPt,
      heightPt: hPt,
      widthMm: sheet.widthMm,
      heightMm: sheet.heightMm,
    });

    // Background white
    page.drawRectangle({
      x: 0,
      y: 0,
      width: wPt,
      height: hPt,
      color: rgb(1, 1, 1),
    });

    // Usable margin guide (light dashed box)
    const snap = result.inputSnapshot;
    const mxL = mmToPt(snap.marginLeftMm * scaleApplied);
    const mxR = mmToPt(snap.marginRightMm * scaleApplied);
    const myT = mmToPt(snap.marginTopMm * scaleApplied);
    const myB = mmToPt(snap.marginBottomMm * scaleApplied);
    if (mxL > 0 || mxR > 0 || myT > 0 || myB > 0) {
      page.drawRectangle({
        x: mxL,
        y: myB,
        width: Math.max(0, wPt - mxL - mxR),
        height: Math.max(0, hPt - myT - myB),
        borderColor: rgb(0.58, 0.64, 0.72),
        borderWidth: 0.75,
        borderDashArray: [4, 4],
      });
    }

    // No-go zones
    for (const z of snap.noGoZones ?? []) {
      const zx = mmToPt(z.xMm * scaleApplied);
      const zy = hPt - mmToPt((z.yMm + z.heightMm) * scaleApplied);
      const zw = mmToPt(z.widthMm * scaleApplied);
      const zh = mmToPt(z.heightMm * scaleApplied);
      page.drawRectangle({
        x: zx,
        y: zy,
        width: zw,
        height: zh,
        color: rgb(0.95, 0.9, 0.9),
        borderColor: rgb(0.86, 0.15, 0.15),
        borderWidth: 1,
      });
    }

    // Placed pieces (Note: PDF origin is bottom-left, nesting origin is top-left)
    const pieces = result.placed.filter((p) => p.sheetIndex === sheet.sheetIndex);
    for (const p of pieces) {
      const xPt = mmToPt(p.xMm * scaleApplied);
      const yPt = hPt - mmToPt((p.yMm + p.heightMm) * scaleApplied);
      const pwPt = mmToPt(p.widthMm * scaleApplied);
      const phPt = mmToPt(p.heightMm * scaleApplied);
      const [cr, cg, cb] = hexToRgb01(p.color);

      page.drawRectangle({
        x: xPt,
        y: yPt,
        width: pwPt,
        height: phPt,
        color: rgb(cr * 0.25 + 0.75, cg * 0.25 + 0.75, cb * 0.25 + 0.75),
        borderColor: p.rotated ? rgb(0.86, 0.15, 0.15) : rgb(cr, cg, cb),
        borderWidth: p.rotated ? 2 : 1,
      });

      // Keep ASCII label in standard Helvetica font to avoid WinAnsi encoding errors for Arabic
      const dimLabel = `${Math.round(p.widthMm * 10) / 10}x${Math.round(p.heightMm * 10) / 10}mm${p.rotated ? ' [ROT 90]' : ''}`;
      const fontSize = Math.max(6, Math.min(14, Math.min(pwPt / 8, phPt / 4)));
      if (pwPt > 28 && phPt > 16) {
        page.drawText(dimLabel, {
          x: xPt + 4,
          y: yPt + phPt / 2 - fontSize / 2,
          size: fontSize,
          font,
          color: p.rotated ? rgb(0.7, 0.08, 0.08) : rgb(0.1, 0.15, 0.2),
        });
      }

      // Draw a clear rotation arrow indicator if rotated
      if (p.rotated && pwPt > 18 && phPt > 18) {
        const cx = xPt + pwPt - 10;
        const cy = yPt + phPt - 10;
        page.drawCircle({
          x: cx,
          y: cy,
          size: 4,
          color: rgb(0.86, 0.15, 0.15),
        });
      }
    }
  }

  const bytes = await pdfDoc.save();
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  return {
    blob: new Blob([safeBytes.buffer], { type: 'application/pdf' }),
    pages: pagesMeta,
    scaleApplied,
    warning,
  };
}
