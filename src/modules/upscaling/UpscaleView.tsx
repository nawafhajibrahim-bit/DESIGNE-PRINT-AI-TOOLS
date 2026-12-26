import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Play,
  Square,
  Download,
  Type,
  Printer,
  Save,
  Info,
  Upload,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import {
  AssetVersionsStrip,
  EmptyImageState,
  useBlobUrl,
} from '../../components/ShellComponents';
import { getPresetDefaults } from './processor';
import type { EnhancePreset, UpscaleScale, UpscaleStats } from './types';
import {
  loadImageFromBlob,
  sanitizeFilename,
  triggerBlobDownload,
} from '../../lib/imageUtils';
import { formatBytes } from '../../lib/units';

const PRESET_OPTIONS: Array<{ id: EnhancePreset; label: string; hint: string }> = [
  { id: 'photo', label: 'صور فوتوغرافية', hint: 'توازن بين نعومة الألوان ووضوح التفاصيل' },
  { id: 'artwork', label: 'رسومات وتصاميم', hint: 'تقليل آثار الضغط وتقوية الحدود' },
  { id: 'text-logo', label: 'شعارات ونصوص', hint: 'حدة أعلى للحواف بدون تغيير التباين' },
  { id: 'denoise-only', label: 'إزالة تشويش فقط', hint: 'تنظيف الحبوب وآثار ضغط JPG' },
];

export const UpscaleView: React.FC = () => {
  const activeAssets = useStudioStore((s) => s.activeAssets);
  const activeAssetId = useStudioStore((s) => s.activeAssetId);
  const selectActiveAsset = useStudioStore((s) => s.selectActiveAsset);
  const openImageFileIntoProject = useStudioStore((s) => s.openImageFileIntoProject);
  const saveBlobAsRevision = useStudioStore((s) => s.saveBlobAsRevision);
  const setModule = useStudioStore((s) => s.setModule);
  const pushToast = useStudioStore((s) => s.pushToast);

  const sourceAsset = activeAssets.find((a) => a.id === activeAssetId) ?? activeAssets[0] ?? null;
  const sourceUrl = useBlobUrl(sourceAsset?.blob);

  const [scale, setScale] = useState<UpscaleScale>(2);
  const [preset, setPreset] = useState<EnhancePreset>('photo');
  const [denoiseStrength, setDenoiseStrength] = useState(0.25);
  const [sharpenStrength, setSharpenStrength] = useState(0.45);
  const [autoEnhance, setAutoEnhance] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [running, setRunning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressStage, setProgressStage] = useState('');
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [resultStats, setResultStats] = useState<UpscaleStats | null>(null);
  const [comparePct, setComparePct] = useState(50);

  const resultUrl = useBlobUrl(resultBlob);
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
    };
  }, []);

  // Reset preview when switching source image
  useEffect(() => {
    setResultBlob(null);
    setResultStats(null);
  }, [sourceAsset?.id]);

  const applyPreset = (id: EnhancePreset) => {
    setPreset(id);
    const defs = getPresetDefaults(id);
    setDenoiseStrength(defs.denoiseStrength);
    setSharpenStrength(defs.sharpenStrength);
    setAutoEnhance(defs.autoEnhance);
  };

  const handleCancel = () => {
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'cancel' });
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setRunning(false);
    setProgressStage('تم إلغاء المعالجة بأمان دون تعديل الأصل.');
    pushToast({ type: 'info', title: 'تم إلغاء التكبير' });
  };

  const handleRun = async () => {
    if (!sourceAsset) return;
    const outW = sourceAsset.width * scale;
    const outH = sourceAsset.height * scale;
    if (outW * outH > 24_000_000) {
      pushToast({
        type: 'warning',
        title: 'الأبعاد الناتجة ضخمة جداً',
        description: `(${outW}×${outH} بكسل) قد تستهلك ذاكرة كبيرة في المتصفح. اختر 2× أو صورة أصغر.`,
      });
      return;
    }

    setRunning(true);
    setProgressPct(5);
    setProgressStage('قراءة بكسلات الصورة…');
    setResultBlob(null);
    setResultStats(null);

    try {
      const img = await loadImageFromBlob(sourceAsset.blob);
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('تعذّر قراءة الصورة في الذاكرة.');
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

      const worker = new Worker(new URL('./upscale.worker.ts', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      worker.onmessage = (ev) => {
        const msg = ev.data;
        if (msg.type === 'progress') {
          setProgressPct(msg.percent);
          setProgressStage(msg.stage);
        } else if (msg.type === 'done') {
          const outCanvas = document.createElement('canvas');
          outCanvas.width = msg.width;
          outCanvas.height = msg.height;
          const outCtx = outCanvas.getContext('2d');
          if (outCtx) {
            const outData = new ImageData(new Uint8ClampedArray(msg.buffer), msg.width, msg.height);
            outCtx.putImageData(outData, 0, 0);
            outCanvas.toBlob((blob) => {
              if (blob) {
                setResultBlob(blob);
                setResultStats({
                  inputWidth: sourceAsset.width,
                  inputHeight: sourceAsset.height,
                  outputWidth: msg.width,
                  outputHeight: msg.height,
                  durationMs: msg.durationMs,
                  usedTiles: msg.usedTiles,
                });
                pushToast({
                  type: 'success',
                  title: 'اكتمل التكبير والتحسين',
                  description: `الأبعاد الجديدة: ${msg.width}×${msg.height} بكسل (${(msg.durationMs / 1000).toFixed(1)} ث).`,
                });
              }
              setRunning(false);
              setProgressPct(100);
              setProgressStage('اكتملت المعالجة بنجاح');
              worker.terminate();
              workerRef.current = null;
            }, 'image/png');
          }
        } else if (msg.type === 'cancelled') {
          setRunning(false);
          worker.terminate();
          workerRef.current = null;
        } else if (msg.type === 'error') {
          setRunning(false);
          setProgressStage('');
          pushToast({ type: 'error', title: 'فشل التكبير', description: msg.error });
          worker.terminate();
          workerRef.current = null;
        }
      };

      worker.onerror = () => {
        setRunning(false);
        setProgressStage('');
        pushToast({
          type: 'error',
          title: 'تعذّر تشغيل معالج الخلفية',
          description: 'حاول تقليل معامل التكبير أو إعادة تحميل الصفحة.',
        });
        worker.terminate();
        workerRef.current = null;
      };

      const copyBuffer = imageData.data.buffer.slice(0);
      worker.postMessage(
        {
          type: 'run',
          buffer: copyBuffer,
          width: canvas.width,
          height: canvas.height,
          options: { scale, preset, autoEnhance, denoiseStrength, sharpenStrength },
        },
        [copyBuffer]
      );
    } catch (err) {
      setRunning(false);
      pushToast({
        type: 'error',
        title: 'تعذّر بدء المعالجة',
        description: err instanceof Error ? err.message : 'تحقق من سلامة الصورة.',
      });
    }
  };

  const handleSaveRevision = async (navigateTo?: 'editor' | 'print') => {
    if (!resultBlob || !sourceAsset || !resultStats) return;
    const baseName = sourceAsset.name.replace(/\.[^.]+$/, '');
    const saved = await saveBlobAsRevision({
      blob: resultBlob,
      name: `${baseName}_${scale}x.png`,
      origin: 'upscaled',
      isOriginal: false,
      parentAssetId: sourceAsset.id,
      modelName: 'catmull-rom-v1',
      module: 'upscaling',
      actionLabel: `تكبير ${scale}× (${resultStats.outputWidth}×${resultStats.outputHeight})`,
      width: resultStats.outputWidth,
      height: resultStats.outputHeight,
    });
    if (saved) {
      pushToast({
        type: 'success',
        title: 'تم حفظ النسخة المكبّرة',
        description: 'تم الاحتفاظ بالأصل دون أي تعديل.',
      });
      if (navigateTo) setModule(navigateTo);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Maximize2 className="w-6 h-6 text-sky-700" />
            <span>تكبير وتحسين الصور</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            معالجة محلية فورية داخل جهازك في خيط خلفي منفصل — لا تتأثر الواجهة ولا تُرسل صورك لأي خادم.
          </p>
        </div>
        <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">
          <Upload className="w-4 h-4 text-sky-700" />
          <span>فتح صورة جديدة</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void openImageFileIntoProject(f, { targetModule: 'upscaling' });
              e.target.value = '';
            }}
          />
        </label>
      </div>

      <AssetVersionsStrip
        assets={activeAssets}
        activeAssetId={sourceAsset?.id ?? null}
        onSelect={selectActiveAsset}
      />

      {!sourceAsset ? (
        <EmptyImageState
          title="افتح صورة لبدء التكبير والتحسين"
          description="اختر صورة من جهازك أو ارجع إلى الصفحة الرئيسية لتوليد صورة أولاً."
          onFileSelected={(f) => void openImageFileIntoProject(f, { targetModule: 'upscaling' })}
          secondaryAction={{ label: 'الذهاب إلى المشاريع', onClick: () => setModule('projects') }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Controls */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-900 mb-2">معامل التكبير</label>
                <div className="grid grid-cols-3 gap-2">
                  {([1, 2, 4] as UpscaleScale[]).map((s) => (
                    <button
                      key={s}
                      onClick={() => setScale(s)}
                      disabled={running}
                      className={`rounded-xl border py-2.5 text-sm font-bold transition ${
                        scale === s
                          ? 'border-sky-600 bg-sky-50 text-sky-900'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {s === 1 ? 'تحسين فقط' : `${s}×`}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-500 mt-2 arabic-numerals-tabular">
                  الأصل: {sourceAsset.width}×{sourceAsset.height} ← الناتج المتوقع:{' '}
                  <strong>
                    {sourceAsset.width * scale}×{sourceAsset.height * scale} px
                  </strong>
                </p>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-900 mb-2">نوع المحتوى</label>
                <div className="space-y-2">
                  {PRESET_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => applyPreset(opt.id)}
                      disabled={running}
                      className={`w-full text-right rounded-xl border px-3.5 py-2.5 transition ${
                        preset === opt.id
                          ? 'border-sky-600 bg-sky-50'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-sm font-bold text-slate-900">{opt.label}</div>
                      <div className="text-xs text-slate-500">{opt.hint}</div>
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 cursor-pointer">
                <span className="text-sm font-semibold text-slate-800">تحسين التباين تلقائياً</span>
                <input
                  type="checkbox"
                  checked={autoEnhance}
                  onChange={(e) => setAutoEnhance(e.target.checked)}
                  disabled={running}
                  className="w-4 h-4 accent-sky-700"
                />
              </label>

              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="text-xs font-bold text-sky-700 hover:underline"
              >
                {showAdvanced ? 'إخفاء الخيارات المتقدمة' : 'عرض الخيارات المتقدمة'}
              </button>

              {showAdvanced && (
                <div className="space-y-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>إزالة التشويش</span>
                      <span>{Math.round(denoiseStrength * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={denoiseStrength}
                      onChange={(e) => setDenoiseStrength(Number(e.target.value))}
                      className="w-full accent-sky-700"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>توضيح الحواف</span>
                      <span>{Math.round(sharpenStrength * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={sharpenStrength}
                      onChange={(e) => setSharpenStrength(Number(e.target.value))}
                      className="w-full accent-sky-700"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    تحسين الوجوه التلقائي غير مفعل في هذه النسخة حفاظاً على ملامح الأصل.
                  </p>
                </div>
              )}

              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex items-start gap-2 text-xs text-amber-900">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  التكبير التقليدي يحسّن النعومة والوضوح دون ادعاء استعادة تفاصيل أصلية غير موجودة في الملف.
                </span>
              </div>

              {running ? (
                <div className="space-y-2">
                  <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-sky-600 transition-all duration-200"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>{progressStage}</span>
                    <span className="font-bold arabic-numerals-tabular">{progressPct}%</span>
                  </div>
                  <button
                    onClick={handleCancel}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold py-2.5 text-sm hover:bg-red-100"
                  >
                    <Square className="w-4 h-4" />
                    <span>إلغاء المعالجة</span>
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => void handleRun()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold py-3 text-sm transition"
                >
                  <Play className="w-4 h-4" />
                  <span>تنفيذ التكبير والتحسين</span>
                </button>
              )}
            </div>
          </div>

          {/* Preview Area */}
          <div className="lg:col-span-8 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <div className="font-bold text-slate-900">
                  {resultUrl ? 'مقارنة قبل وبعد (اسحب الشريط للمقارنة)' : 'معاينة الصورة الأصلية'}
                </div>
                <div className="arabic-numerals-tabular">
                  الأصل: {sourceAsset.width}×{sourceAsset.height} px ({formatBytes(sourceAsset.sizeBytes)})
                  {resultStats && resultBlob && (
                    <>
                      {' '}
                      | النتيجة: <strong>{resultStats.outputWidth}×{resultStats.outputHeight} px</strong> (
                      {formatBytes(resultBlob.size)})
                    </>
                  )}
                </div>
              </div>

              <div className="relative rounded-xl overflow-hidden checkerboard-bg border border-slate-200 aspect-[16/10] flex items-center justify-center">
                {resultUrl && sourceUrl ? (
                  <>
                    <img
                      src={resultUrl}
                      alt="بعد التحسين"
                      className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
                    />
                    <div
                      className="absolute inset-0 overflow-hidden pointer-events-none select-none"
                      style={{ clipPath: `inset(0 ${100 - comparePct}% 0 0)` }}
                    >
                      <img
                        src={sourceUrl}
                        alt="قبل التحسين"
                        className="absolute inset-0 w-full h-full object-contain"
                      />
                    </div>
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-sky-600 shadow-sm pointer-events-none"
                      style={{ right: `${100 - comparePct}%` }}
                    />
                    <span className="absolute top-3 right-3 rounded-full bg-slate-900/75 text-white px-2.5 py-0.5 text-[11px] font-bold">
                      قبل (الأصل)
                    </span>
                    <span className="absolute top-3 left-3 rounded-full bg-sky-700/90 text-white px-2.5 py-0.5 text-[11px] font-bold">
                      بعد ({scale}×)
                    </span>
                  </>
                ) : (
                  sourceUrl && (
                    <img
                      src={sourceUrl}
                      alt={sourceAsset.name}
                      className="max-w-full max-h-full object-contain"
                    />
                  )
                )}
              </div>

              {resultUrl && (
                <div className="flex items-center gap-3 px-2">
                  <span className="text-xs font-semibold text-slate-600">بعد</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={comparePct}
                    onChange={(e) => setComparePct(Number(e.target.value))}
                    aria-label="شريط مقارنة قبل وبعد"
                    className="flex-1 accent-sky-700"
                  />
                  <span className="text-xs font-semibold text-slate-600">قبل</span>
                </div>
              )}

              {resultBlob && resultStats && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                  <button
                    onClick={() => void handleSaveRevision()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 text-sm font-semibold"
                  >
                    <Save className="w-4 h-4" />
                    <span>حفظ كنسخة جديدة</span>
                  </button>
                  <button
                    onClick={() =>
                      triggerBlobDownload(
                        resultBlob,
                        `${sanitizeFilename(sourceAsset.name.replace(/\.[^.]+$/, ''))}_${scale}x.png`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-800"
                  >
                    <Download className="w-4 h-4" />
                    <span>تصدير PNG</span>
                  </button>
                  <button
                    onClick={() => void handleSaveRevision('editor')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 px-4 py-2 text-sm font-semibold"
                  >
                    <Type className="w-4 h-4" />
                    <span>إرسال للمحرر</span>
                  </button>
                  <button
                    onClick={() => void handleSaveRevision('print')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 px-4 py-2 text-sm font-semibold"
                  >
                    <Printer className="w-4 h-4" />
                    <span>تجهيز للطباعة</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
