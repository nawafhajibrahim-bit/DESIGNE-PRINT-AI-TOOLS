import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  ExternalLink,
  Eye,
  FolderInput,
  ImagePlus,
  LoaderCircle,
  Maximize2,
  Printer,
  RotateCcw,
  Save,
  Type,
  X,
} from 'lucide-react';
import {
  removeConnectedBackground,
  type BackgroundColor,
  type RemovalMode,
} from './removeBackground';
import { useStudioStore } from '../../store/useStudioStore';
import { triggerBlobDownload } from '../../lib/imageUtils';

const MAX_PIXELS = 8_000_000;
const QUICK_SWATCHES: Array<{ label: string; color: BackgroundColor }> = [
  { label: 'أبيض', color: { r: 255, g: 255, b: 255 } },
  { label: 'أسود', color: { r: 0, g: 0, b: 0 } },
  { label: 'أخضر', color: { r: 0, g: 255, b: 0 } },
];

export const BackgroundRemovalView: React.FC = () => {
  const activeAssets = useStudioStore((s) => s.activeAssets);
  const activeAssetId = useStudioStore((s) => s.activeAssetId);
  const saveBlobAsRevision = useStudioStore((s) => s.saveBlobAsRevision);
  const setModule = useStudioStore((s) => s.setModule);
  const pushToast = useStudioStore((s) => s.pushToast);

  const activeAsset = useMemo(
    () => activeAssets.find((a) => a.id === activeAssetId) ?? activeAssets[0] ?? null,
    [activeAssets, activeAssetId]
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<ImageData | null>(null);
  const sourceUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [savedToProject, setSavedToProject] = useState(false);
  const [savingProject, setSavingProject] = useState(false);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [samples, setSamples] = useState<BackgroundColor[]>([]);
  const [addColorMode, setAddColorMode] = useState(false);
  const [removalMode, setRemovalMode] = useState<RemovalMode>('connected');
  const [tolerance, setTolerance] = useState(48);
  const [feather, setFeather] = useState(28);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => {
    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
  }, []);

  const clearResult = () => {
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    resultUrlRef.current = null;
    setResultBlob(null);
    setSavedToProject(false);
    setShowOriginal(false);
    if (sourceUrlRef.current) setPreviewUrl(sourceUrlRef.current);
  };

  const loadBlob = (blob: Blob, name: string) => {
    setError('');
    clearResult();
    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
    const sourceUrl = URL.createObjectURL(blob);
    sourceUrlRef.current = sourceUrl;
    setFileName(name.replace(/\.[^.]+$/, '') || 'image');
    setPreviewUrl(sourceUrl);
    setSamples([]);
    setDimensions(null);
    imageRef.current = null;

    const image = new Image();
    image.onload = () => {
      const pixels = image.naturalWidth * image.naturalHeight;
      if (pixels > MAX_PIXELS) {
        setError('الصورة كبيرة للمعالجة المحلية الآمنة (الحد 8 ميغابكسل). قلّل أبعادها ثم أعد المحاولة.');
        return;
      }
      const canvas = canvasRef.current;
      const context = canvas?.getContext('2d', { willReadFrequently: true });
      if (!canvas || !context) {
        setError('تعذّر تهيئة لوحة المعالجة في هذا المتصفح.');
        return;
      }
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      imageRef.current = context.getImageData(0, 0, canvas.width, canvas.height);
      setDimensions({ width: canvas.width, height: canvas.height });
      const data = imageRef.current.data;
      setSamples([{ r: data[0], g: data[1], b: data[2] }]);
    };
    image.onerror = () => setError('تعذّر قراءة الصورة. جرّب PNG أو JPG أو WebP.');
    image.src = sourceUrl;
  };

  const loadFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('اختر ملف صورة صالحاً.');
      return;
    }
    loadBlob(file, file.name);
  };

  const loadActiveProjectImage = () => {
    if (!activeAsset) return;
    loadBlob(activeAsset.blob, activeAsset.name);
    pushToast({ type: 'info', title: 'تم تحميل صورة المشروع النشطة', description: activeAsset.name });
  };

  const sampleFromPreview = (event: React.MouseEvent<HTMLImageElement>) => {
    const data = imageRef.current;
    if (!data || showOriginal) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(data.width - 1, Math.floor(((event.clientX - bounds.left) / bounds.width) * data.width)));
    const y = Math.max(0, Math.min(data.height - 1, Math.floor(((event.clientY - bounds.top) / bounds.height) * data.height)));
    const offset = (y * data.width + x) * 4;
    const picked: BackgroundColor = { r: data.data[offset], g: data.data[offset + 1], b: data.data[offset + 2] };
    setSamples((prev) => (addColorMode ? [...prev.slice(-4), picked] : [picked]));
    setError('');
  };

  const processImage = async () => {
    const data = imageRef.current;
    const canvas = canvasRef.current;
    if (!data || !canvas || samples.length === 0) return;
    setProcessing(true);
    setError('');
    clearResult();
    // Yield once so the progress state can render before CPU-bound local processing.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 30));
    try {
      const [primary, ...extra] = samples;
      const rgba = removeConnectedBackground(data.data, data.width, data.height, primary, tolerance, feather, {
        mode: removalMode,
        extraSamples: extra,
      });
      const context = canvas.getContext('2d');
      if (!context) throw new Error('تعذّر تهيئة لوحة المعالجة.');
      const output = context.createImageData(data.width, data.height);
      output.data.set(rgba);
      context.putImageData(output, 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('تعذّر إنشاء ملف PNG.'))), 'image/png')
      );
      const resultUrl = URL.createObjectURL(blob);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = resultUrl;
      setResultBlob(blob);
      setPreviewUrl(resultUrl);
      setShowOriginal(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حدث خطأ أثناء معالجة الصورة.');
    } finally {
      setProcessing(false);
    }
  };

  const saveToProjectAndOptionallyGo = async (targetModule?: 'editor' | 'upscaling' | 'print') => {
    if (!resultBlob || !dimensions) return;
    setSavingProject(true);
    try {
      const saved = await saveBlobAsRevision({
        blob: resultBlob,
        name: `${fileName || 'image'}-transparent.png`,
        origin: 'edited',
        isOriginal: false,
        module: 'background-removal',
        actionLabel:
          removalMode === 'global'
            ? 'تفريغ خلفية (كامل الصورة مع الفراغات)'
            : 'تفريغ خلفية متصل بالحواف',
        width: dimensions.width,
        height: dimensions.height,
      });
      if (saved) {
        setSavedToProject(true);
        pushToast({ type: 'success', title: 'تم حفظ النسخة الشفافة في المشروع' });
        if (targetModule) setModule(targetModule);
      }
    } finally {
      setSavingProject(false);
    }
  };

  const resetPreview = () => {
    clearResult();
    const data = imageRef.current;
    if (data) {
      setSamples([{ r: data.data[0], g: data.data[1], b: data.data[2] }]);
    }
  };

  const activeDisplayUrl = showOriginal && sourceUrlRef.current ? sourceUrlRef.current : previewUrl;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Eraser className="w-6 h-6 text-teal-700" /> إزالة خلفية الصورة
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            أداة محلية سريعة لتفريغ الخلفيات الموحدة والشعارات والملصقات وحفظ PNG شفاف مباشرة داخل المشروع.
          </p>
        </div>
        {activeAsset && (
          <button
            type="button"
            onClick={loadActiveProjectImage}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 px-3.5 py-2 text-xs font-bold text-teal-900"
          >
            <FolderInput className="w-4 h-4" />
            <span>استخدام الصورة النشطة ({activeAsset.name.slice(0, 24)})</span>
          </button>
        )}
      </header>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950">
        أداة إزالة لون محلية لا ترفع صورك لأي موقع (الحد 8 ميغابكسل). اختر <strong>«كامل الصورة»</strong> للشعارات والنصوص المفرغة لإزالة الفراغات المغلقة داخل الحروف، أو <strong>«متصل بالحواف»</strong> لحماية الألوان المشابهة داخل المنتج. الصور المعقدة والأشخاص تحتاج أداة عزل بالذكاء الاصطناعي.
      </div>

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-teal-300 bg-teal-50 px-4 py-4 text-sm font-bold text-teal-900 hover:bg-teal-100">
            <ImagePlus className="w-5 h-5" /> اختيار صورة من الجهاز
            <input
              className="sr-only"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/*"
              onChange={(event) => loadFile(event.target.files?.[0])}
            />
          </label>
          {dimensions && (
            <p className="text-xs text-slate-500 arabic-numerals-tabular">
              الأبعاد: {dimensions.width} × {dimensions.height} px
            </p>
          )}

          {/* Mode selector */}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-700">نمط التفريغ</div>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setRemovalMode('connected')}
                className={`rounded-lg py-1.5 transition ${
                  removalMode === 'connected' ? 'bg-white text-teal-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                متصل بالحواف
              </button>
              <button
                type="button"
                onClick={() => setRemovalMode('global')}
                className={`rounded-lg py-1.5 transition ${
                  removalMode === 'global' ? 'bg-white text-teal-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                كامل الصورة (شعارات)
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>درجة إزالة اللون</span>
              <span className="arabic-numerals-tabular">{tolerance}</span>
            </div>
            <input
              className="w-full accent-teal-700"
              type="range"
              min="0"
              max="180"
              value={tolerance}
              onChange={(event) => setTolerance(Number(event.target.value))}
              aria-label="درجة إزالة اللون"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>نعومة الحافة</span>
              <span className="arabic-numerals-tabular">{feather}</span>
            </div>
            <input
              className="w-full accent-teal-700"
              type="range"
              min="0"
              max="80"
              value={feather}
              onChange={(event) => setFeather(Number(event.target.value))}
              aria-label="نعومة الحافة"
            />
          </div>

          {/* Sampled colors */}
          <div className="space-y-2 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">ألوان الخلفية ({samples.length})</span>
              <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addColorMode}
                  onChange={(e) => setAddColorMode(e.target.checked)}
                  className="accent-teal-700"
                />
                <span>إضافة أكثر من لون</span>
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {samples.map((c, idx) => (
                <button
                  key={`${c.r}-${c.g}-${c.b}-${idx}`}
                  type="button"
                  onClick={() => setSamples((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                  title={samples.length > 1 ? 'انقر لحذف هذا اللون' : `RGB(${c.r}, ${c.g}, ${c.b})`}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] font-mono text-slate-700"
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-slate-300"
                    style={{ backgroundColor: `rgb(${c.r}, ${c.g}, ${c.b})` }}
                  />
                  <span>{c.r},{c.g},{c.b}</span>
                  {samples.length > 1 && <X className="w-3 h-3 text-slate-400" />}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {QUICK_SWATCHES.map((sw) => (
                <button
                  key={sw.label}
                  type="button"
                  onClick={() =>
                    setSamples((prev) => (addColorMode ? [...prev.slice(-4), sw.color] : [sw.color]))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                >
                  <span
                    className="w-3 h-3 rounded-sm border border-slate-300"
                    style={{ backgroundColor: `rgb(${sw.color.r}, ${sw.color.g}, ${sw.color.b})` }}
                  />
                  <span>{sw.label}</span>
                </button>
              ))}
            </div>
          </div>

          <button
            disabled={!imageRef.current || samples.length === 0 || processing}
            onClick={() => void processImage()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {processing ? (
              <>
                <LoaderCircle className="w-4 h-4 animate-spin" /> جارٍ التفريغ محلياً…
              </>
            ) : (
              <>
                <Eraser className="w-4 h-4" /> تفريغ الخلفية
              </>
            )}
          </button>

          <div className="flex gap-2">
            <button
              disabled={!resultBlob}
              onClick={() => {
                if (!resultBlob) return;
                triggerBlobDownload(resultBlob, `${fileName || 'image'}-transparent.png`);
              }}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-teal-300 bg-white hover:bg-teal-50 px-3 py-2 text-xs font-bold text-teal-900 disabled:opacity-40"
            >
              <Download className="w-4 h-4" /> حفظ PNG
            </button>
            <button
              disabled={!resultBlob}
              onClick={() => setShowOriginal((v) => !v)}
              title="تبديل قبل / بعد"
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-40 ${
                showOriginal
                  ? 'border-amber-400 bg-amber-50 text-amber-900'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              <Eye className="w-4 h-4" />
              <span>{showOriginal ? 'الأصل' : 'النتيجة'}</span>
            </button>
            <button
              disabled={!resultBlob}
              onClick={resetPreview}
              aria-label="إعادة تعيين المعاينة"
              className="rounded-xl border border-slate-300 px-3 py-2 text-slate-700 disabled:opacity-40"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          {resultBlob && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <button
                disabled={savingProject}
                onClick={() => void saveToProjectAndOptionallyGo()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-3 py-2.5 text-xs font-bold"
              >
                <Save className="w-4 h-4" />
                <span>{savedToProject ? 'تم الحفظ في المشروع ✓' : 'حفظ كنسخة شفافة في المشروع'}</span>
              </button>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  disabled={savingProject}
                  onClick={() => void saveToProjectAndOptionallyGo('editor')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 px-2 py-1.5 text-[11px] font-bold"
                >
                  <Type className="w-3.5 h-3.5" /> المحرر
                </button>
                <button
                  disabled={savingProject}
                  onClick={() => void saveToProjectAndOptionallyGo('upscaling')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 px-2 py-1.5 text-[11px] font-bold"
                >
                  <Maximize2 className="w-3.5 h-3.5" /> تكبير
                </button>
                <button
                  disabled={savingProject}
                  onClick={() => void saveToProjectAndOptionallyGo('print')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 px-2 py-1.5 text-[11px] font-bold"
                >
                  <Printer className="w-3.5 h-3.5" /> طباعة
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="min-h-[380px] rounded-2xl border border-slate-200 bg-white p-4">
          {!activeDisplayUrl ? (
            <div className="flex h-full min-h-[340px] flex-col items-center justify-center gap-3 text-sm text-slate-500">
              <ImagePlus className="h-10 w-10 text-slate-300" />
              <p>اختر صورة من الجهاز أو استخدم الصورة النشطة من المشروع</p>
              {activeAsset && (
                <button
                  type="button"
                  onClick={loadActiveProjectImage}
                  className="rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 text-xs font-bold"
                >
                  فتح «{activeAsset.name}»
                </button>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3">
              <p className="text-xs font-semibold text-slate-600">
                {resultBlob
                  ? showOriginal
                    ? 'معاينة الصورة الأصلية قبل التفريغ'
                    : 'معاينة PNG بخلفية شفافة — نمط المربعات يمثل الشفافية'
                  : 'انقر على لون الخلفية في الصورة لتحديده، ثم اضغط تفريغ الخلفية'}
              </p>
              <div className="max-h-[65vh] max-w-full overflow-auto rounded-lg border border-slate-200 bg-[linear-gradient(45deg,#e5e7eb_25%,transparent_25%),linear-gradient(-45deg,#e5e7eb_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e5e7eb_75%),linear-gradient(-45deg,transparent_75%,#e5e7eb_75%)] bg-[size:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0px]">
                <img
                  src={activeDisplayUrl}
                  alt="معاينة الصورة؛ انقر لاختيار لون الخلفية"
                  onClick={sampleFromPreview}
                  className="block max-h-[65vh] max-w-full cursor-crosshair object-contain"
                />
              </div>
            </div>
          )}
        </section>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
          {error}
        </p>
      )}

      <section className="rounded-2xl border border-sky-200 bg-sky-50 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-sky-950">تحتاج إزالة تلقائية بالذكاء الاصطناعي للخلفيات المعقدة؟</h2>
          <p className="mt-1 text-xs leading-relaxed text-sky-900">
            يمكن فتح أداة Cloudinary الخارجية؛ سترفع الصورة إلى خدمتهم، لذا لا تستخدم صوراً سرية دون مراجعة الخصوصية. توفر الخدمة خطة مجانية محدودة بالأرصدة.
          </p>
        </div>
        <a
          href="https://cloudinary.com/background-remover"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100"
        >
          فتح Cloudinary <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </section>
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
    </div>
  );
};
