import React, { useEffect, useMemo, useState } from 'react';
import {
  Printer,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Download,
  Maximize2,
  LayoutGrid,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import {
  AssetVersionsStrip,
  EmptyImageState,
  useBlobUrl,
} from '../../components/ShellComponents';
import { fromMm, toMm } from '../../lib/units';
import {
  convertImageBlob,
  getBlobImageInfo,
  sanitizeFilename,
  triggerBlobDownload,
} from '../../lib/imageUtils';
import { exportImageToExactPdf } from '../../lib/pdfExport';
import { runPreflightChecks } from './preflight';
import type { LengthUnit } from '../../types/studio';

const PRINT_PRESETS = [
  { label: 'بطاقة عمل (90×55 مم)', wMm: 90, hMm: 55 },
  { label: 'ملصق 10×10 سم', wMm: 100, hMm: 100 },
  { label: 'A5 (148×210 مم)', wMm: 148, hMm: 210 },
  { label: 'A4 (210×297 مم)', wMm: 210, hMm: 297 },
  { label: 'A3 (297×420 مم)', wMm: 297, hMm: 420 },
  { label: 'بوستر 50×70 سم', wMm: 500, hMm: 700 },
  { label: 'بانر 2×1 م', wMm: 2000, hMm: 1000 },
];

export const PrintView: React.FC = () => {
  const activeProject = useStudioStore((s) => s.activeProject);
  const activeAssets = useStudioStore((s) => s.activeAssets);
  const activeAssetId = useStudioStore((s) => s.activeAssetId);
  const selectActiveAsset = useStudioStore((s) => s.selectActiveAsset);
  const openImageFileIntoProject = useStudioStore((s) => s.openImageFileIntoProject);
  const persistActiveProject = useStudioStore((s) => s.persistActiveProject);
  const setModule = useStudioStore((s) => s.setModule);
  const pushToast = useStudioStore((s) => s.pushToast);

  const asset = activeAssets.find((a) => a.id === activeAssetId) ?? activeAssets[0] ?? null;
  const previewUrl = useBlobUrl(asset?.blob);

  const [unit, setUnit] = useState<LengthUnit>(activeProject?.printSettings.unit ?? 'cm');
  const [widthMm, setWidthMm] = useState<number>(activeProject?.printSettings.widthMm ?? 210);
  const [heightMm, setHeightMm] = useState<number>(activeProject?.printSettings.heightMm ?? 297);
  const [bleedMm, setBleedMm] = useState<number>(activeProject?.printSettings.bleedMm ?? 3);
  const [maintainAspect, setMaintainAspect] = useState<boolean>(
    activeProject?.printSettings.maintainAspect ?? true
  );
  const [format, setFormat] = useState<'pdf' | 'png' | 'jpg'>(
    activeProject?.printSettings.preferredFormat ?? 'pdf'
  );
  const [jpgQuality, setJpgQuality] = useState<number>(
    activeProject?.printSettings.jpgQuality ?? 0.92
  );
  const [hasTransparency, setHasTransparency] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    if (!asset?.blob) {
      setHasTransparency(false);
      return;
    }
    void getBlobImageInfo(asset.blob)
      .then((info) => {
        if (active) setHasTransparency(info.hasTransparency);
      })
      .catch(() => {
        if (active) setHasTransparency(false);
      });
    return () => {
      active = false;
    };
  }, [asset?.id, asset?.blob]);

  const handleWidthChange = (rawVal: number) => {
    const nextW = toMm(Math.max(0.1, rawVal), unit);
    setWidthMm(nextW);
    if (maintainAspect && asset && asset.width > 0 && asset.height > 0) {
      setHeightMm(nextW * (asset.height / asset.width));
    }
  };

  const handleHeightChange = (rawVal: number) => {
    const nextH = toMm(Math.max(0.1, rawVal), unit);
    setHeightMm(nextH);
    if (maintainAspect && asset && asset.width > 0 && asset.height > 0) {
      setWidthMm(nextH * (asset.width / asset.height));
    }
  };

  const report = useMemo(
    () =>
      runPreflightChecks({
        pixelWidth: asset?.width ?? 0,
        pixelHeight: asset?.height ?? 0,
        printWidthMm: widthMm,
        printHeightMm: heightMm,
        bleedMm,
        hasTransparency,
        format,
        fileSizeBytes: asset?.sizeBytes ?? 0,
      }),
    [asset, widthMm, heightMm, bleedMm, hasTransparency, format]
  );

  const handleExport = async () => {
    if (!asset || !report.canExport) return;
    setExporting(true);
    try {
      const baseName = sanitizeFilename(asset.name.replace(/\.[^.]+$/, ''));
      if (format === 'pdf') {
        const res = await exportImageToExactPdf({
          blob: asset.blob,
          widthMm,
          heightMm,
          bleedMm,
          title: baseName,
        });
        triggerBlobDownload(res.blob, `${baseName}_${Math.round(widthMm)}x${Math.round(heightMm)}mm.pdf`);
        pushToast({
          type: res.warning ? 'warning' : 'success',
          title: 'تم تصدير ملف PDF بمقاس فعلي دقيق',
          description: res.warning || `المقاس: ${Math.round(report.totalWidthMm)}×${Math.round(report.totalHeightMm)} مم (مساحة ألوان RGB).`,
        });
      } else if (format === 'png') {
        const pngBlob =
          asset.mimeType === 'image/png'
            ? asset.blob
            : await convertImageBlob(asset.blob, 'image/png');
        triggerBlobDownload(pngBlob, `${baseName}.png`);
        pushToast({ type: 'success', title: 'تم تصدير PNG بنجاح' });
      } else {
        const jpgBlob = await convertImageBlob(asset.blob, 'image/jpeg', jpgQuality, '#ffffff');
        triggerBlobDownload(jpgBlob, `${baseName}.jpg`);
        pushToast({
          type: 'success',
          title: 'تم تصدير JPG بنجاح',
          description: hasTransparency
            ? 'تمت تعبئة الشفافية باللون الأبيض لأن JPG لا يدعم الشفافية.'
            : undefined,
        });
      }
      if (activeProject) {
        await persistActiveProject((prev) => ({
          ...prev,
          printSettings: {
            widthMm,
            heightMm,
            unit,
            bleedMm,
            maintainAspect,
            preferredFormat: format,
            jpgQuality,
          },
        }));
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'تعذّر التصدير',
        description: err instanceof Error ? err.message : 'تحقق من الأبعاد وصلاحية الملف.',
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Printer className="w-6 h-6 text-amber-700" />
          <span>تجهيز الطباعة وفحص ما قبل التصدير</span>
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          يتم حساب DPI مباشرة من عدد البكسلات مقسوماً على مقاس الطباعة بالبوصة (1 بوصة = 25.4 مم) مع تصدير PDF بأبعاد صفحة حقيقية.
        </p>
      </div>

      <AssetVersionsStrip
        assets={activeAssets}
        activeAssetId={asset?.id ?? null}
        onSelect={selectActiveAsset}
      />

      {!asset ? (
        <EmptyImageState
          title="لا توجد صورة محددة للطباعة"
          description="افتح صورة من جهازك لفحص دقتها وتجهيز مقاسها وتصديرها بصيغة PDF أو PNG أو JPG."
          onFileSelected={(f) => void openImageFileIntoProject(f, { targetModule: 'print' })}
          secondaryAction={{ label: 'الذهاب إلى المشاريع', onClick: () => setModule('projects') }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Print settings */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900">مقاس الطباعة النهائي</h2>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as LengthUnit)}
                  aria-label="وحدة القياس"
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold"
                >
                  <option value="mm">مم (mm)</option>
                  <option value="cm">سم (cm)</option>
                  <option value="m">متر (m)</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {PRINT_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    onClick={() => {
                      setMaintainAspect(false);
                      setWidthMm(p.wMm);
                      setHeightMm(p.hMm);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-300 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    العرض ({unit})
                  </label>
                  <input
                    type="number"
                    min={0.1}
                    step="any"
                    value={fromMm(widthMm, unit)}
                    onChange={(e) => handleWidthChange(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    الارتفاع ({unit})
                  </label>
                  <input
                    type="number"
                    min={0.1}
                    step="any"
                    value={fromMm(heightMm, unit)}
                    onChange={(e) => handleHeightChange(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    النزف Bleed (مم من كل جهة)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step={0.5}
                    value={bleedMm}
                    onChange={(e) => setBleedMm(Math.max(0, Number(e.target.value)))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 cursor-pointer text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={maintainAspect}
                    onChange={(e) => setMaintainAspect(e.target.checked)}
                    className="accent-teal-700"
                  />
                  <span>قفل النسبة</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-2">صيغة التصدير</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['pdf', 'png', 'jpg'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setFormat(f)}
                      className={`rounded-xl border py-2 text-sm font-bold uppercase ${
                        format === f
                          ? 'border-teal-600 bg-teal-50 text-teal-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {format === 'jpg' && (
                <div>
                  <div className="flex justify-between text-xs font-semibold text-slate-600 mb-1">
                    <span>جودة JPG</span>
                    <span>{Math.round(jpgQuality * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1}
                    step={0.02}
                    value={jpgQuality}
                    onChange={(e) => setJpgQuality(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </div>
              )}

              <button
                onClick={() => void handleExport()}
                disabled={!report.canExport || exporting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold py-3 text-sm transition"
              >
                <Download className="w-4 h-4" />
                <span>
                  {exporting
                    ? 'جارٍ التصدير…'
                    : report.hasWarnings
                      ? `المتابعة وتصدير ${format.toUpperCase()} (مع وجود تحذيرات)`
                      : `تصدير ${format.toUpperCase()} جاهز`}
                </span>
              </button>

              <div className="flex gap-2">
                <button
                  onClick={() => setModule('upscaling')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 py-2 text-xs font-bold"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>تحسين/تكبير الدقة</span>
                </button>
                <button
                  onClick={() => setModule('nesting')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 py-2 text-xs font-bold"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>صف نسخ متعددة</span>
                </button>
              </div>
            </div>
          </div>

          {/* Preflight & Preview */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900">فحص ما قبل التصدير (Preflight)</h2>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 arabic-numerals-tabular">
                  {report.minDpi} DPI • RGB
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {report.checks.map((chk) => {
                  const Icon =
                    chk.status === 'ok'
                      ? CheckCircle2
                      : chk.status === 'warning'
                        ? AlertTriangle
                        : XCircle;
                  const cls =
                    chk.status === 'ok'
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : chk.status === 'warning'
                        ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                        : 'bg-red-50 border-red-200 text-red-950';
                  const iconCls =
                    chk.status === 'ok'
                      ? 'text-emerald-600'
                      : chk.status === 'warning'
                        ? 'text-amber-600'
                        : 'text-red-600';
                  return (
                    <div key={chk.id} className={`rounded-xl border p-3 ${cls}`}>
                      <div className="flex items-start gap-2">
                        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconCls}`} />
                        <div className="min-w-0">
                          <div className="text-xs font-bold flex flex-wrap items-center justify-between gap-1">
                            <span>{chk.label}</span>
                            <span className="arabic-numerals-tabular">{chk.value}</span>
                          </div>
                          <p className="text-[11px] opacity-85 mt-1 leading-relaxed">{chk.detail}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {previewUrl && (
                <div className="rounded-xl border border-slate-200 checkerboard-bg p-4 flex items-center justify-center">
                  <div className="relative border-2 border-dashed border-rose-400 p-2 bg-white/80">
                    <span className="absolute -top-3 right-2 bg-rose-600 text-white text-[10px] px-1.5 py-0.5 rounded font-bold">
                      حدود الطباعة ({Math.round(report.totalWidthMm)}×{Math.round(report.totalHeightMm)} مم)
                    </span>
                    <img
                      src={previewUrl}
                      alt={asset.name}
                      className="max-h-56 w-auto object-contain block"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
