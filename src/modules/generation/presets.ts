import type { DisplayLengthUnit } from '../../types/studio';
import { toMm } from '../../lib/units';

export interface GenerationSizePreset {
  id: string;
  label: string;
  category: 'ratio' | 'print' | 'promo';
  printWidthMm: number;
  printHeightMm: number;
  genWidthPx: number;
  genHeightPx: number;
  openaiSize: '1024x1024' | '1536x1024' | '1024x1536';
  note?: string;
}

export const GENERATION_SIZE_PRESETS: GenerationSizePreset[] = [
  {
    id: '1-1',
    label: 'مربع 1:1',
    category: 'ratio',
    printWidthMm: 200,
    printHeightMm: 200,
    genWidthPx: 1024,
    genHeightPx: 1024,
    openaiSize: '1024x1024',
  },
  {
    id: '4-5',
    label: 'بوست عمودي 4:5',
    category: 'ratio',
    printWidthMm: 200,
    printHeightMm: 250,
    genWidthPx: 1024,
    genHeightPx: 1280,
    openaiSize: '1024x1536',
    note: 'OpenAI يولّد 1024×1536 (أقرب نسبة عمودية) ويمكن قصّها في المحرر.',
  },
  {
    id: '2-3',
    label: 'عمودي 2:3',
    category: 'ratio',
    printWidthMm: 200,
    printHeightMm: 300,
    genWidthPx: 1024,
    genHeightPx: 1536,
    openaiSize: '1024x1536',
  },
  {
    id: '16-9',
    label: 'عريض 16:9',
    category: 'ratio',
    printWidthMm: 320,
    printHeightMm: 180,
    genWidthPx: 1536,
    genHeightPx: 864,
    openaiSize: '1536x1024',
    note: 'OpenAI يولّد 1536×1024 ثم يمكنك مواءمة النسبة.',
  },
  {
    id: '3-2',
    label: 'أفقي 3:2',
    category: 'ratio',
    printWidthMm: 300,
    printHeightMm: 200,
    genWidthPx: 1536,
    genHeightPx: 1024,
    openaiSize: '1536x1024',
  },
  {
    id: 'a4',
    label: 'A4 (210×297 مم)',
    category: 'print',
    printWidthMm: 210,
    printHeightMm: 297,
    genWidthPx: 1024,
    genHeightPx: 1536,
    openaiSize: '1024x1536',
    note: 'للطباعة بدقة 300 DPI على A4 ستحتاج بعد التوليد إلى التكبير.',
  },
  {
    id: 'a3',
    label: 'A3 (297×420 مم)',
    category: 'print',
    printWidthMm: 297,
    printHeightMm: 420,
    genWidthPx: 1024,
    genHeightPx: 1536,
    openaiSize: '1024x1536',
    note: 'مقاس A3 يتطلب تكبيراً بعد التوليد للوصول إلى دقة طباعة مريحة.',
  },
  {
    id: 'card',
    label: 'بطاقة عمل (90×55 مم)',
    category: 'promo',
    printWidthMm: 90,
    printHeightMm: 55,
    genWidthPx: 1536,
    genHeightPx: 1024,
    openaiSize: '1536x1024',
  },
  {
    id: 'sticker',
    label: 'ملصق دائري/مربع (10×10 سم)',
    category: 'promo',
    printWidthMm: 100,
    printHeightMm: 100,
    genWidthPx: 1024,
    genHeightPx: 1024,
    openaiSize: '1024x1024',
  },
  {
    id: 'banner',
    label: 'بانر إعلاني (2×1 م)',
    category: 'promo',
    printWidthMm: 2000,
    printHeightMm: 1000,
    genWidthPx: 1536,
    genHeightPx: 1024,
    openaiSize: '1536x1024',
    note: 'لا يمكن لنموذج الصور توليد مترين مباشرة! يولّد صورة بنسبة مناسبة ثم تُكبّر وتُجهّز للطباعة.',
  },
];

export function matchCustomPrintToGenSize(
  widthVal: number,
  heightVal: number,
  unit: DisplayLengthUnit
): {
  printWidthMm: number;
  printHeightMm: number;
  genWidthPx: number;
  genHeightPx: number;
  openaiSize: '1024x1024' | '1536x1024' | '1024x1536';
  ratioChanged: boolean;
  needsUpscaleNote: string | null;
} {
  const printWidthMm = unit === 'px' ? (widthVal / 300) * 25.4 : toMm(widthVal, unit);
  const printHeightMm = unit === 'px' ? (heightVal / 300) * 25.4 : toMm(heightVal, unit);
  const ratio = printWidthMm > 0 && printHeightMm > 0 ? printWidthMm / printHeightMm : 1;

  let openaiSize: '1024x1024' | '1536x1024' | '1024x1536' = '1024x1024';
  let genWidthPx = 1024;
  let genHeightPx = 1024;

  if (ratio > 1.2) {
    openaiSize = '1536x1024';
    genWidthPx = 1536;
    genHeightPx = 1024;
  } else if (ratio < 0.83) {
    openaiSize = '1024x1536';
    genWidthPx = 1024;
    genHeightPx = 1536;
  }

  const genRatio = genWidthPx / genHeightPx;
  const ratioChanged = Math.max(ratio / genRatio, genRatio / ratio) > 1.05;
  const maxDimMm = Math.max(printWidthMm, printHeightMm);
  const needsUpscaleNote =
    maxDimMm > 300
      ? `المقاس النهائي كبير (${Math.round(printWidthMm)}×${Math.round(printHeightMm)} مم). سيولّد النموذج صورة ${genWidthPx}×${genHeightPx} بكسل، لذا ننصح بتكبيرها بعد التوليد قبل الطباعة.`
      : null;

  return {
    printWidthMm,
    printHeightMm,
    genWidthPx,
    genHeightPx,
    openaiSize,
    ratioChanged,
    needsUpscaleNote,
  };
}
