import { PDFDocument } from 'pdf-lib';
import { mmToPt } from './units';
import { convertImageBlob } from './imageUtils';

export interface SingleImagePdfOptions {
  blob: Blob;
  widthMm: number;
  heightMm: number;
  bleedMm?: number;
  title?: string;
}

export const PDF_MAX_PAGE_MM = 5080; // PDF 1.7 standard limit: 14400 pt = 5080 mm

export async function exportImageToExactPdf(
  options: SingleImagePdfOptions
): Promise<{ blob: Blob; pageWidthPt: number; pageHeightPt: number; colorSpace: 'RGB'; warning?: string }> {
  const { blob, widthMm, heightMm, bleedMm = 0, title } = options;
  if (widthMm <= 0 || heightMm <= 0) {
    throw new Error('أبعاد الطباعة يجب أن تكون أكبر من صفر.');
  }

  const totalWidthMm = widthMm + bleedMm * 2;
  const totalHeightMm = heightMm + bleedMm * 2;

  let warning: string | undefined;
  if (totalWidthMm > PDF_MAX_PAGE_MM || totalHeightMm > PDF_MAX_PAGE_MM) {
    warning = `المقاس (${Math.round(totalWidthMm)}×${Math.round(totalHeightMm)} مم) يتجاوز الحد القياسي لصفحة PDF (5080 مم). يُنصح بتصدير مقياس مصغر مع ملاحظة أو تقسيم الملف على لوحات (Tiling).`;
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(title || 'AI Print Studio Export');
  pdfDoc.setProducer('AI Print Studio 1.0 (RGB — No CMYK ICC conversion applied)');
  pdfDoc.setCreator('AI Print Studio');

  const pageWidthPt = mmToPt(totalWidthMm);
  const pageHeightPt = mmToPt(totalHeightMm);
  const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);

  if (bleedMm > 0) {
    const trimPt = mmToPt(bleedMm);
    page.setTrimBox(trimPt, trimPt, mmToPt(widthMm), mmToPt(heightMm));
  }

  const isJpg = blob.type === 'image/jpeg';
  const isPng = blob.type === 'image/png';
  let imageBlob = blob;
  let embedded;

  if (isPng) {
    const bytes = new Uint8Array(await imageBlob.arrayBuffer());
    embedded = await pdfDoc.embedPng(bytes);
  } else if (isJpg) {
    const bytes = new Uint8Array(await imageBlob.arrayBuffer());
    embedded = await pdfDoc.embedJpg(bytes);
  } else {
    imageBlob = await convertImageBlob(blob, 'image/png');
    const bytes = new Uint8Array(await imageBlob.arrayBuffer());
    embedded = await pdfDoc.embedPng(bytes);
  }

  page.drawImage(embedded, {
    x: 0,
    y: 0,
    width: pageWidthPt,
    height: pageHeightPt,
  });

  const pdfBytes = await pdfDoc.save();
  const safeBytes = new Uint8Array(pdfBytes.byteLength);
  safeBytes.set(pdfBytes);
  return {
    blob: new Blob([safeBytes.buffer], { type: 'application/pdf' }),
    pageWidthPt,
    pageHeightPt,
    colorSpace: 'RGB',
    warning,
  };
}
