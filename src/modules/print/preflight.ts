import { calculateEffectiveDpi, roundClean } from '../../lib/units';

export type PreflightSeverity = 'ok' | 'warning' | 'error';

export interface PreflightCheckItem {
  id: string;
  label: string;
  value: string;
  status: PreflightSeverity;
  detail: string;
}

export interface PreflightInput {
  pixelWidth: number;
  pixelHeight: number;
  printWidthMm: number;
  printHeightMm: number;
  bleedMm: number;
  hasTransparency: boolean;
  format: 'pdf' | 'png' | 'jpg';
  fileSizeBytes: number;
  elementsOutOfBounds?: boolean;
}

export interface PreflightReport {
  dpiX: number;
  dpiY: number;
  minDpi: number;
  totalWidthMm: number;
  totalHeightMm: number;
  aspectMatchPct: number;
  colorSpaceLabel: 'RGB (بدون تحويل CMYK/ICC)';
  checks: PreflightCheckItem[];
  canExport: boolean;
  hasWarnings: boolean;
  hasErrors: boolean;
}

export function runPreflightChecks(input: PreflightInput): PreflightReport {
  const {
    pixelWidth,
    pixelHeight,
    printWidthMm,
    printHeightMm,
    bleedMm,
    hasTransparency,
    format,
    fileSizeBytes,
    elementsOutOfBounds = false,
  } = input;

  const checks: PreflightCheckItem[] = [];
  const validDims = pixelWidth > 0 && pixelHeight > 0 && printWidthMm > 0 && printHeightMm > 0;
  const totalWidthMm = roundClean(printWidthMm + Math.max(0, bleedMm) * 2, 2);
  const totalHeightMm = roundClean(printHeightMm + Math.max(0, bleedMm) * 2, 2);

  const { dpiX, dpiY, minDpi } = validDims
    ? calculateEffectiveDpi(pixelWidth, pixelHeight, printWidthMm, printHeightMm)
    : { dpiX: 0, dpiY: 0, minDpi: 0 };

  const pxRatio = pixelWidth > 0 && pixelHeight > 0 ? pixelWidth / pixelHeight : 1;
  const printRatio = printWidthMm > 0 && printHeightMm > 0 ? printWidthMm / printHeightMm : 1;
  const aspectDiffRatio = Math.max(pxRatio / printRatio, printRatio / pxRatio);
  const aspectMatchPct = roundClean(Math.min(100, (1 / aspectDiffRatio) * 100), 1);

  checks.push({
    id: 'size',
    label: 'المقاس النهائي (مع النزف)',
    value: `${totalWidthMm} × ${totalHeightMm} مم`,
    status: validDims ? 'ok' : 'error',
    detail: validDims
      ? `الصافي: ${printWidthMm} × ${printHeightMm} مم | النزف: ${bleedMm} مم من كل جهة.`
      : 'أبعاد الطباعة أو الصورة غير صالحة (يجب أن تكون أكبر من صفر).',
  });

  checks.push({
    id: 'pixels',
    label: 'أبعاد الصورة بالبكسل',
    value: `${pixelWidth} × ${pixelHeight} px`,
    status: pixelWidth > 0 && pixelHeight > 0 ? 'ok' : 'error',
    detail: `إجمالي البكسلات: ${roundClean((pixelWidth * pixelHeight) / 1_000_000, 2)} ميجابكسل.`,
  });

  let dpiStatus: PreflightSeverity = 'ok';
  let dpiDetail = 'دقة ممتازة للطباعة القريبة (البطاقات والملصقات والمجلات).';
  if (!validDims) {
    dpiStatus = 'error';
    dpiDetail = 'تعذّر حساب الدقة بسبب أبعاد غير صالحة.';
  } else if (minDpi < 72) {
    dpiStatus = 'warning';
    dpiDetail =
      'دقة منخفضة جداً — قد تظهر الصورة مبكسلة في الطباعة القريبة. مناسبة فقط للافتات البعيدة جداً أو استخدم التكبير أولاً.';
  } else if (minDpi < 150) {
    dpiStatus = 'warning';
    dpiDetail =
      'مقبولة للبنرات واللوحات التي تُشاهد من مسافة، لكنها دون المطلوب للطباعة القريبة (يُفضل 250–300 DPI).';
  } else if (minDpi < 250) {
    dpiStatus = 'warning';
    dpiDetail = 'جيدة لمعظم المطبوعات المتوسطة، لكن للملصقات والبطاقات الدقيقة يُفضّل 300 DPI.';
  }

  checks.push({
    id: 'dpi',
    label: 'الدقة الفعلية المحسوبة (DPI)',
    value: `${minDpi} DPI`,
    status: dpiStatus,
    detail: `${dpiDetail} (أفقي: ${dpiX} | عمودي: ${dpiY} — محسوبة بالمعادلة: البكسل ÷ (مم ÷ 25.4)).`,
  });

  checks.push({
    id: 'aspect',
    label: 'تطابق نسبة العرض إلى الارتفاع',
    value: `${aspectMatchPct}%`,
    status: aspectDiffRatio > 1.05 ? 'warning' : 'ok',
    detail:
      aspectDiffRatio > 1.05
        ? 'نسبة الصورة تختلف عن نسبة مقاس الطباعة؛ قد يحدث تمدد أو قص غير مرغوب.'
        : 'النسبة متطابقة تماماً.',
  });

  checks.push({
    id: 'transparency',
    label: 'الشفافية والصيغة',
    value: `${format.toUpperCase()} — ${hasTransparency ? 'تحتوي شفافية' : 'بدون شفافية'}`,
    status: hasTransparency && format === 'jpg' ? 'warning' : 'ok',
    detail:
      hasTransparency && format === 'jpg'
        ? 'صيغة JPG لا تدعم الشفافية — سيتم تعبئة الخلفية الشفافة باللون الأبيض. استخدم PNG للحفاظ على الشفافية.'
        : format === 'png'
          ? 'PNG يدعم الشفافية بدون فقدان جودة.'
          : format === 'pdf'
            ? 'PDF يضمن أبعاد صفحة فعلية بالملليمتر.'
            : 'JPG مناسب للصور الفوتوغرافية بحجم ملف أصغر.',
  });

  checks.push({
    id: 'colorspace',
    label: 'مساحة الألوان',
    value: 'RGB',
    status: 'warning',
    detail:
      'التصدير حالياً بمساحة RGB فقط. لم يتم تطبيق تحويل CMYK أو ملف ICC حقيقي — تأكد من مطابقة الألوان لدى المطبعة إذا كان المشروع حساساً لونياً.',
  });

  if (totalWidthMm > 5080 || totalHeightMm > 5080) {
    checks.push({
      id: 'pdf-limit',
      label: 'حد أبعاد صفحة PDF',
      value: 'يتجاوز 5.08 متر',
      status: format === 'pdf' ? 'warning' : 'ok',
      detail:
        'الحد القياسي لملف PDF 1.7 هو 5080 مم (14400 pt) للضلع الواحد. يُنصح بتقسيم اللوحات الضخمة أو التصدير كصورة.',
    });
  }

  checks.push({
    id: 'bounds',
    label: 'حدود العناصر',
    value: elementsOutOfBounds ? 'توجد عناصر خارج الحدود' : 'ضمن الحدود',
    status: elementsOutOfBounds ? 'warning' : 'ok',
    detail: elementsOutOfBounds
      ? 'بعض الطبقات في المحرر تقع خارج مساحة العمل وقد تُقص عند التصدير.'
      : 'لا توجد عناصر خارجة عن الإطار.',
  });

  checks.push({
    id: 'filesize',
    label: 'حجم الملف المصدر التقريبي',
    value: fileSizeBytes > 0 ? `${roundClean(fileSizeBytes / 1024, 1)} KB` : 'يُحسب عند التصدير',
    status: 'ok',
    detail: 'قد يتغير الحجم الفعلي بعد الترميز النهائي.',
  });

  const hasErrors = checks.some((c) => c.status === 'error');
  const hasWarnings = checks.some((c) => c.status === 'warning');

  return {
    dpiX,
    dpiY,
    minDpi,
    totalWidthMm,
    totalHeightMm,
    aspectMatchPct,
    colorSpaceLabel: 'RGB (بدون تحويل CMYK/ICC)',
    checks,
    canExport: !hasErrors,
    hasWarnings,
    hasErrors,
  };
}
