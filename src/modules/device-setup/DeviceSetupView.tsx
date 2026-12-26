import React, { useEffect, useState } from 'react';
import {
  Cpu,
  HardDrive,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ShieldCheck,
  Download,
  X,
  HardDriveDownload,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import type { HardwareReport } from './types';
import { evaluateHardwareForLocalAi } from './recommendations';

interface EngineCatalogItem {
  id: string;
  platform: string;
  backend: 'gpu' | 'cpu';
  label: string;
  shortLabel: string;
  vendors: string[];
  bytes: number;
  runtime: { bytes: number } | null;
  driverTip: string;
}

interface ModelCatalogItem {
  id: string;
  name: string;
  bytes: number;
  minVramGB: number;
  minRamGB: number;
  maxDimension: number;
  license: string;
  commercialAllowed: boolean;
  summary: string;
  sourceUrl: string;
}

interface LocalAiPlan {
  recommendedEngineId: string;
  recommendedModelId: string;
  reason: string;
  driverTip: string;
  setupSteps: string[];
  totalDownloadBytes: number;
  requiredFreeGB: number;
  availableEngines: EngineCatalogItem[];
  availableModels: ModelCatalogItem[];
}

type InstallStatus = {
  status: 'idle' | 'not-installed' | 'installing' | 'ready' | 'error' | 'cancelling';
  stage: string;
  progress: number;
  receivedBytes: number;
  totalBytes: number;
  error: string | null;
  folder: string | null;
  engineId?: string | null;
  engineLabel?: string | null;
  engineShortLabel?: string | null;
  modelId?: string | null;
  model: string;
  installedEngines?: string[];
  installedModels?: string[];
  targetEngineId?: string | null;
  targetModelId?: string | null;
};

type BenchmarkResult = {
  model: string;
  width: number;
  height: number;
  steps: number;
  engineReadyMs: number;
  generationMs: number;
  totalMs: number;
  measuredAt: string;
};

const EMPTY_INSTALL: InstallStatus = {
  status: 'not-installed',
  stage: '',
  progress: 0,
  receivedBytes: 0,
  totalBytes: 0,
  error: null,
  folder: null,
  model: 'Stable Diffusion 1.5',
  installedEngines: [],
  installedModels: [],
};

const formatBytes = (bytes: number) =>
  bytes >= 1_000_000_000
    ? `${(bytes / 1_000_000_000).toFixed(2)} GB`
    : `${(bytes / 1_000_000).toFixed(0)} MB`;

export const DeviceSetupView: React.FC = () => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [hw, setHw] = useState<HardwareReport | null>(null);
  const [plan, setPlan] = useState<LocalAiPlan | null>(null);
  const [selectedEngineId, setSelectedEngineId] = useState<string>('');
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [install, setInstall] = useState<InstallStatus>(EMPTY_INSTALL);
  const [installBusy, setInstallBusy] = useState(false);
  const [switchingBusy, setSwitchingBusy] = useState(false);
  const [benchmarkBusy, setBenchmarkBusy] = useState(false);
  const [benchmark, setBenchmark] = useState<BenchmarkResult | null>(null);
  const [benchmarkError, setBenchmarkError] = useState<string | null>(null);

  const fetchCatalogAndStatus = async () => {
    try {
      const response = await fetch('/api/local-ai/catalog', { cache: 'no-store' });
      if (response.ok) {
        const data = await response.json() as { plan: LocalAiPlan; status: InstallStatus };
        setPlan(data.plan);
        setInstall(data.status);
        setSelectedEngineId((prev) => prev || data.plan.recommendedEngineId);
        setSelectedModelId((prev) => prev || data.plan.recommendedModelId);
        return;
      }
    } catch { /* Fallback to status endpoint below. */ }
    try {
      const response = await fetch('/api/local-ai/install/status', { cache: 'no-store' });
      if (response.ok) setInstall(await response.json() as InstallStatus);
    } catch { /* The local service may still be starting. */ }
  };

  const scanDevice = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/device/info', { cache: 'no-store' });
      if (!resp.ok) throw new Error('تعذّر الاتصال بالخادم المحلي لقراءة مواصفات الجهاز.');
      const data = (await resp.json()) as HardwareReport;
      setHw(data);
      await fetchCatalogAndStatus();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'تعذّر فحص العتاد تلقائياً في وضع المتصفح فقط.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void scanDevice();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshInstall = async () => {
    try {
      const response = await fetch('/api/local-ai/install/status', { cache: 'no-store' });
      if (response.ok) setInstall(await response.json() as InstallStatus);
    } catch { /* The local service may still be starting. */ }
  };

  const startInstall = async (engineId: string, modelId: string) => {
    setInstallBusy(true);
    setBenchmark(null);
    setBenchmarkError(null);
    try {
      const response = await fetch('/api/local-ai/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engineId, modelId }),
      });
      const data = await response.json() as InstallStatus & { error?: string };
      if (!response.ok) throw new Error(data.error || 'تعذّر بدء التثبيت.');
      setInstall(data);
    } catch (err) {
      setInstall((current) => ({
        ...current,
        status: 'error',
        error: err instanceof Error ? err.message : 'تعذّر بدء التثبيت.',
      }));
    } finally {
      setInstallBusy(false);
    }
  };

  const switchSelection = async (engineId: string, modelId: string) => {
    setSwitchingBusy(true);
    setBenchmark(null);
    setBenchmarkError(null);
    try {
      const response = await fetch('/api/local-ai/active-model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engineId, modelId }),
      });
      const data = await response.json() as InstallStatus & { error?: string };
      if (!response.ok) throw new Error(data.error || 'تعذّر تبديل المحرك أو النموذج.');
      setInstall(data);
    } catch (err) {
      setInstall((current) => ({
        ...current,
        error: err instanceof Error ? err.message : 'تعذّر التبديل.',
      }));
    } finally {
      setSwitchingBusy(false);
    }
  };

  const cancelInstall = async () => {
    try {
      const response = await fetch('/api/local-ai/install/cancel', { method: 'POST' });
      if (response.ok) setInstall(await response.json() as InstallStatus);
    } catch { /* Polling will reconcile the status. */ }
  };

  const runBenchmark = async () => {
    setBenchmarkBusy(true);
    setBenchmarkError(null);
    setBenchmark(null);
    try {
      const response = await fetch('/api/local-ai/benchmark', { method: 'POST' });
      const data = await response.json() as BenchmarkResult & { error?: string };
      if (!response.ok) throw new Error(data.error || 'تعذّر اختبار أداء النموذج.');
      setBenchmark(data);
    } catch (err) {
      setBenchmarkError(err instanceof Error ? err.message : 'تعذّر اختبار أداء النموذج المحلي.');
    } finally {
      setBenchmarkBusy(false);
    }
  };

  useEffect(() => {
    if (install.status !== 'installing' && install.status !== 'cancelling') return;
    const timer = window.setInterval(() => void refreshInstall(), 1000);
    return () => window.clearInterval(timer);
  }, [install.status]);

  const evaluation = hw ? evaluateHardwareForLocalAi(hw) : null;
  const installedEngines = new Set(install.installedEngines ?? []);
  const installedModels = new Set(install.installedModels ?? []);

  const chosenEngineObj = plan?.availableEngines.find((e) => e.id === selectedEngineId) ?? null;
  const chosenModelObj = plan?.availableModels.find((m) => m.id === selectedModelId) ?? null;
  const needChosenEngine = Boolean(chosenEngineObj && !installedEngines.has(chosenEngineObj.id));
  const needChosenModel = Boolean(chosenModelObj && !installedModels.has(chosenModelObj.id));
  const chosenDownloadBytes =
    (needChosenEngine && chosenEngineObj ? chosenEngineObj.bytes + (chosenEngineObj.runtime?.bytes ?? 0) : 0) +
    (needChosenModel && chosenModelObj ? chosenModelObj.bytes : 0);
  const chosenIsAlreadyActive =
    Boolean(chosenEngineObj && chosenModelObj) &&
    install.engineId === chosenEngineObj?.id &&
    install.modelId === chosenModelObj?.id;
  const chosenCanSwitchWithoutDownload =
    Boolean(chosenEngineObj && chosenModelObj) &&
    !needChosenEngine &&
    !needChosenModel &&
    !chosenIsAlreadyActive;

  const recommendedPairInstalled = Boolean(
    plan &&
    installedEngines.has(plan.recommendedEngineId) &&
    installedModels.has(plan.recommendedModelId)
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Cpu className="w-6 h-6 text-teal-700" />
          <span>إعداد الذكاء الاصطناعي المحلي (تلقائي لأي كرت شاشة)</span>
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          يفحص البرنامج جهازك ويختار تلقائياً المحرك الأنسب لكرتك (NVIDIA CUDA 12 أو AMD/Intel Vulkan أو ROCm أو CPU) والنموذج الأنسب، مع إمكانية الاختيار اليدوي وشرح كل خطوة.
        </p>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { n: 1 as const, title: '1. فحص الجهاز' },
          { n: 2 as const, title: '2. التوصية والطريقة' },
          { n: 3 as const, title: '3. التنزيل والتبديل' },
        ].map((s) => (
          <button
            key={s.n}
            onClick={() => setStep(s.n)}
            className={`rounded-2xl border p-3.5 text-sm font-bold transition ${
              step === s.n
                ? 'border-teal-600 bg-teal-50 text-teal-950'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {s.title}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            onClick={() => void scanDevice()}
            className="rounded-lg bg-amber-700 text-white px-3 py-1.5 text-xs font-bold"
          >
            إعادة الفحص
          </button>
        </div>
      )}

      {step === 1 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">مواصفات جهازك المكتشفة فعلياً</h2>
            <button
              onClick={() => void scanDevice()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث الفحص</span>
            </button>
          </div>

          {hw && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div className="text-xs text-slate-500">نظام التشغيل</div>
                <div className="font-bold text-slate-900 mt-1">{hw.osName}</div>
                <div className="text-xs text-slate-600 mt-0.5">{hw.osVersion}</div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div className="text-xs text-slate-500">المعالج (CPU)</div>
                <div className="font-bold text-slate-900 mt-1">{hw.cpuName}</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {hw.cpuCores} أنوية / {hw.cpuThreads} خيط معالجة
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div className="text-xs text-slate-500">الذاكرة العشوائية (RAM)</div>
                <div className="font-bold text-slate-900 mt-1 arabic-numerals-tabular">{hw.ramGB} GB</div>
                <div className="text-xs text-slate-600 mt-0.5 arabic-numerals-tabular">
                  المتاح الآن: {hw.freeRamGB} GB
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div className="text-xs text-slate-500 flex items-center gap-1">
                  <HardDrive className="w-3.5 h-3.5" /> مساحة القرص المتاحة
                </div>
                {hw.disks.length > 0 ? (
                  <div className="space-y-1 mt-1">
                    {hw.disks.map((d) => (
                      <div key={d.mount} className="font-bold text-slate-900 arabic-numerals-tabular">
                        {d.mount} — {d.freeGB} GB متاحة
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 mt-1">غير متاحة في وضع الفحص الاحتياطي</div>
                )}
              </div>
              <div className="sm:col-span-2 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="text-xs text-slate-500">بطاقة الرسوميات (GPU) والتعريف</div>
                {hw.gpus.length === 0 ? (
                  <div className="text-sm text-slate-600">لم يتم اكتشاف بطاقة مستقلة؛ سيُقترح محرك CPU تلقائياً.</div>
                ) : (
                  hw.gpus.map((g, i) => (
                    <div key={i} className="space-y-1">
                      <div className="font-bold text-slate-900">
                        {g.name} ({g.vendor})
                      </div>
                      <div className="text-xs text-slate-600">
                        التعريف: {g.driverVersion}
                        {g.vramGB !== null ? ` • VRAM المقروءة: ${g.vramGB} GB` : ''}
                        {g.vramSource === 'driver-registry' ? ' • من سجل تعريف البطاقة' : ''}
                      </div>
                      {g.vramNote && (
                        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                          {g.vramNote}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              onClick={() => setStep(2)}
              className="rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-6 py-2.5 text-sm font-bold"
            >
              التالي: التوصية والطريقة
            </button>
          </div>
        </div>
      )}

      {step === 2 && evaluation && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="rounded-xl bg-teal-50 border border-teal-200 p-4 space-y-2">
            <div className="text-sm font-extrabold text-teal-950 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-700" />
              <span>{evaluation.summary}</span>
            </div>
            {plan && <p className="text-xs leading-relaxed text-teal-900">{plan.reason}</p>}
          </div>

          {plan && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-teal-700" />
                <span>كيف يتم التثبيت والتشغيل تلقائياً؟</span>
              </h3>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-700 leading-relaxed">
                {plan.setupSteps.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ol>
              <div className="rounded-lg bg-sky-50 border border-sky-200 p-2.5 text-xs text-sky-950">
                <strong>ملاحظة التعريف لكرتك:</strong> {plan.driverTip}
              </div>
            </div>
          )}

          {evaluation.warnings.length > 0 && (
            <div className="space-y-2">
              {evaluation.warnings.map((w, i) => (
                <div
                  key={i}
                  className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-between">
            <button
              onClick={() => setStep(1)}
              className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-bold text-slate-700"
            >
              السابق
            </button>
            <button
              onClick={() => setStep(3)}
              className="rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-6 py-2.5 text-sm font-bold"
            >
              التالي: التنزيل والتبديل
            </button>
          </div>
        </div>
      )}

      {step === 3 && evaluation && (
        <div className="space-y-5">
          {/* One-click automatic card */}
          {plan && (
            <section className="rounded-2xl border-2 border-teal-500 bg-gradient-to-l from-teal-50 via-white to-white p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-3xl">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 text-teal-900 px-3 py-0.5 text-[11px] font-bold">
                    <Sparkles className="w-3.5 h-3.5" /> اختيار تلقائي لكرتك: {evaluation.primaryGpuName}
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    {plan.availableEngines.find((e) => e.id === plan.recommendedEngineId)?.shortLabel} + {plan.availableModels.find((m) => m.id === plan.recommendedModelId)?.name}
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">{plan.reason}</p>
                  <p className="text-[11px] text-slate-500 arabic-numerals-tabular">
                    الحجم التقريبي للتنزيل الكامل: <strong>{formatBytes(plan.totalDownloadBytes)}</strong> • المساحة الحرة المطلوبة: <strong>{plan.requiredFreeGB} GB</strong>
                  </p>
                </div>
                <div className="shrink-0">
                  {install.status === 'installing' || install.status === 'cancelling' ? (
                    <button
                      onClick={() => void cancelInstall()}
                      disabled={install.status === 'cancelling'}
                      className="inline-flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-bold text-red-700 disabled:opacity-50"
                    >
                      <X className="w-4 h-4" /> إلغاء التنزيل
                    </button>
                  ) : recommendedPairInstalled &&
                    install.engineId === plan.recommendedEngineId &&
                    install.modelId === plan.recommendedModelId ? (
                    <span className="inline-flex items-center gap-2 rounded-xl bg-emerald-100 px-4 py-2.5 text-sm font-bold text-emerald-800">
                      <CheckCircle2 className="w-4 h-4" /> مفعّل وجاهز الآن
                    </span>
                  ) : (
                    <button
                      onClick={() => void startInstall(plan.recommendedEngineId, plan.recommendedModelId)}
                      disabled={installBusy || !hw || evaluation.diskLow}
                      className="inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 px-5 py-3 text-sm font-bold text-white shadow-xs"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {recommendedPairInstalled ? 'تفعيل الخيار التلقائي' : 'تثبيت تلقائي للأنسب لكرتي'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
              <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                <span>تُنزّل جميع الملفات مباشرة من إصدارات GitHub وHugging Face الرسمية مع فحص بصمة SHA-256 قبل التشغيل.</span>
              </div>
            </section>
          )}

          {/* Install progress / status */}
          {(install.status === 'installing' || install.status === 'cancelling' || install.error || install.status === 'ready') && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4" aria-live="polite">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-bold text-slate-900">حالة المحرك والنموذج المحلي</h2>
                  {install.status === 'ready' && (
                    <p className="text-xs text-slate-600 mt-0.5">
                      النشط حالياً: <strong>{install.engineShortLabel || install.engineId}</strong> + <strong>{install.model}</strong>
                    </p>
                  )}
                </div>
                <HardDriveDownload className="w-5 h-5 text-teal-700 shrink-0" />
              </div>

              {(install.status === 'installing' || install.status === 'cancelling') && (
                <div className="space-y-2">
                  <div className="flex justify-between gap-3 text-xs text-slate-700">
                    <span>{install.stage || 'جارٍ التثبيت'}</span>
                    <span className="arabic-numerals-tabular font-bold">{install.progress}%</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal-600 transition-all"
                      style={{ width: `${install.progress}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 arabic-numerals-tabular">
                    {formatBytes(install.receivedBytes)} من {formatBytes(install.totalBytes)}
                  </div>
                </div>
              )}

              {install.error && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  {install.error}
                </div>
              )}

              {install.status === 'ready' && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  <div className="font-bold">اكتمل التثبيت والتحقق؛ المحرك المحلي جاهز للعمل من صفحة توليد الصور.</div>
                  {install.folder && <div className="mt-1 break-all font-mono">{install.folder}</div>}
                </div>
              )}

              {install.status === 'ready' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div>
                    <div className="font-bold text-sm text-slate-900">اختبار أداء المحرك والنموذج النشط</div>
                    <p className="text-xs text-slate-600 mt-1">
                      ينشئ صورة اختبار محلية على جهازك ويقيس زمن التحميل وزمن التوليد الفعلي.
                    </p>
                  </div>
                  <button
                    onClick={() => void runBenchmark()}
                    disabled={benchmarkBusy}
                    className="rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-900 disabled:opacity-50"
                  >
                    {benchmarkBusy ? 'جارٍ تشغيل اختبار الأداء…' : benchmark ? 'إعادة اختبار الأداء' : 'اختبار سرعة الاستجابة الآن'}
                  </button>
                  {benchmarkError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                      {benchmarkError}
                    </div>
                  )}
                  {benchmark && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <div className="rounded-lg bg-white border p-3">
                        <div className="text-slate-500">زمن توليد صورة الاختبار</div>
                        <div className="font-bold text-slate-900 mt-1">{(benchmark.generationMs / 1000).toFixed(1)} ثانية</div>
                      </div>
                      <div className="rounded-lg bg-white border p-3">
                        <div className="text-slate-500">تهيئة المحرك / النموذج</div>
                        <div className="font-bold text-slate-900 mt-1">{(benchmark.engineReadyMs / 1000).toFixed(1)} ثانية</div>
                      </div>
                      <div className="rounded-lg bg-white border p-3">
                        <div className="text-slate-500">الاختبار الكامل</div>
                        <div className="font-bold text-slate-900 mt-1">{(benchmark.totalMs / 1000).toFixed(1)} ثانية</div>
                      </div>
                      <div className="sm:col-span-3 text-[11px] text-slate-500">
                        {benchmark.model} — {benchmark.width}×{benchmark.height}، {benchmark.steps} خطوات.
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Custom engine + model chooser for ANY GPU */}
          {plan && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5">
              <div>
                <h2 className="font-bold text-slate-900 text-base">اختيار يدوي مخصص لأي كرت شاشة أو نموذج</h2>
                <p className="text-xs text-slate-600 mt-1">
                  إذا أردت التبديل إلى محرك آخر (مثلاً الرجوع إلى CPU أو تجربة ROCm أو تنزيل SDXL 1.0 بجانب SD 1.5)، اختره هنا ثم اضغط تنزيل أو تفعيل. لن يُعاد تنزيل ما هو مثبّت بالفعل.
                </p>
              </div>

              {/* Engines */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-700">1. اختر المحرك المناسب لكرتك (نظام التشغيل الحالي)</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {plan.availableEngines.map((eng) => {
                    const selected = selectedEngineId === eng.id;
                    const isInstalled = installedEngines.has(eng.id);
                    const isRecommended = plan.recommendedEngineId === eng.id;
                    const engSize = eng.bytes + (eng.runtime?.bytes ?? 0);
                    return (
                      <button
                        key={eng.id}
                        type="button"
                        onClick={() => setSelectedEngineId(eng.id)}
                        className={`text-right rounded-xl border p-4 space-y-1.5 transition ${
                          selected
                            ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-200'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-sm text-slate-900">{eng.label}</span>
                          <div className="flex gap-1">
                            {isRecommended && (
                              <span className="rounded-full bg-teal-100 text-teal-900 px-2 py-0.5 text-[10px] font-bold">
                                موصى به
                              </span>
                            )}
                            {isInstalled && (
                              <span className="rounded-full bg-emerald-100 text-emerald-900 px-2 py-0.5 text-[10px] font-bold">
                                مثبّت
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-500 arabic-numerals-tabular">
                          الحجم: {formatBytes(engSize)}{eng.runtime ? ' (شامل CUDA Runtime)' : ''}
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">{eng.driverTip}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Models */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-700">2. اختر النموذج المناسب لمهامك وذاكرتك</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {plan.availableModels.map((mod) => {
                    const selected = selectedModelId === mod.id;
                    const isInstalled = installedModels.has(mod.id);
                    const isRecommended = plan.recommendedModelId === mod.id;
                    return (
                      <div
                        key={mod.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedModelId(mod.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') setSelectedModelId(mod.id);
                        }}
                        className={`cursor-pointer text-right rounded-xl border p-4 space-y-2 transition flex flex-col ${
                          selected
                            ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-200'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex flex-wrap gap-1 justify-between items-start">
                          <span className="font-bold text-sm text-slate-900">{mod.name}</span>
                          <div className="flex gap-1">
                            {isRecommended && (
                              <span className="rounded-full bg-teal-100 text-teal-900 px-2 py-0.5 text-[10px] font-bold">
                                موصى به
                              </span>
                            )}
                            {isInstalled && (
                              <span className="rounded-full bg-emerald-100 text-emerald-900 px-2 py-0.5 text-[10px] font-bold">
                                مثبّت
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-500 arabic-numerals-tabular">
                          {formatBytes(mod.bytes)} • RAM ≥ {mod.minRamGB} GB • حتى {mod.maxDimension}px
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">{mod.summary}</p>
                        <div className={`text-[10px] font-bold rounded-md px-2 py-1 w-fit ${
                          mod.commercialAllowed
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-50 text-amber-900 border border-amber-200'
                        }`}>
                          {mod.commercialAllowed ? 'ترخيص يسمح بالتجاري' : 'غير تجاري فقط'} — {mod.license}
                        </div>
                        <a
                          href={mod.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="mt-auto pt-1 inline-flex items-center gap-1 text-[11px] font-bold text-teal-700 hover:underline w-fit"
                        >
                          <ExternalLink className="w-3 h-3" /> صفحة النموذج الرسمية
                        </a>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Action bar for custom selection */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="text-xs text-slate-600">
                  {chosenIsAlreadyActive ? (
                    <span className="font-bold text-emerald-700">هذا المحرك والنموذج مفعّلان حالياً.</span>
                  ) : chosenCanSwitchWithoutDownload ? (
                    <span>كلاهما مثبّت بالفعل؛ يمكنك التبديل فوراً بدون أي تنزيل.</span>
                  ) : (
                    <span className="arabic-numerals-tabular">
                      المطلوب تنزيله الآن: <strong>{formatBytes(chosenDownloadBytes)}</strong>
                      {needChosenEngine ? ' (المحرك)' : ''}
                      {needChosenEngine && needChosenModel ? ' + ' : ''}
                      {needChosenModel ? ' (النموذج)' : ''}
                    </span>
                  )}
                </div>

                {chosenCanSwitchWithoutDownload ? (
                  <button
                    disabled={switchingBusy}
                    onClick={() => void switchSelection(selectedEngineId, selectedModelId)}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white px-5 py-2.5 text-xs font-bold"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{switchingBusy ? 'جارٍ التبديل…' : 'تفعيل الاختيار فوراً (بدون تنزيل)'}</span>
                  </button>
                ) : (
                  <button
                    disabled={
                      installBusy ||
                      install.status === 'installing' ||
                      install.status === 'cancelling' ||
                      chosenIsAlreadyActive ||
                      !selectedEngineId ||
                      !selectedModelId
                    }
                    onClick={() => void startInstall(selectedEngineId, selectedModelId)}
                    className="inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white px-5 py-2.5 text-xs font-bold"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {chosenIsAlreadyActive
                        ? 'مفعّل حالياً'
                        : installBusy
                          ? 'جارٍ بدء التثبيت…'
                          : 'تنزيل وتثبيت الاختيار المحدد'}
                    </span>
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
