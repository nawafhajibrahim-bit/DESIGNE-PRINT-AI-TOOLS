import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Maximize2,
  Type,
  LayoutGrid,
  Upload,
  FolderOpen,
  Settings,
  Activity,
  ArrowLeft,
  Clock,
  Cpu,
  ShieldCheck,
  Eraser,
  BookOpen,
  HardDriveDownload,
  Loader2,
  X,
  Download,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import type { StudioModule } from '../../types/studio';

const MAIN_CARDS: Array<{
  id: StudioModule;
  title: string;
  subtitle: string;
  badge: string;
  icon: React.FC<{ className?: string }>;
  accent: string;
  iconBg: string;
}> = [
  {
    id: 'generation',
    title: 'توليد الصور',
    subtitle: 'أنشئ خلفيات وتصاميم إعلانية بالذكاء الاصطناعي محلياً أو سحابياً مع فصل النص الحرفي.',
    badge: 'محلي أو سحابي',
    icon: Sparkles,
    accent: 'hover:border-teal-500',
    iconBg: 'bg-teal-50 text-teal-700',
  },
  {
    id: 'upscaling',
    title: 'تكبير وتحسين الصور',
    subtitle: 'كبّر الصور 2× أو 4× وأزل التشويش ووضّح الحواف محلياً داخل جهازك مع مقارنة قبل وبعد.',
    badge: 'يعمل فوراً بدون إنترنت',
    icon: Maximize2,
    accent: 'hover:border-sky-500',
    iconBg: 'bg-sky-50 text-sky-700',
  },
  {
    id: 'editor',
    title: 'إضافة النصوص والتصميم',
    subtitle: 'محرر خفيف يدعم العربية الكاملة، الطبقات، الظلال، الحدود، التراجع، وخطوط القص والنزف.',
    badge: 'دعم عربي RTL',
    icon: Type,
    accent: 'hover:border-indigo-500',
    iconBg: 'bg-indigo-50 text-indigo-700',
  },
  {
    id: 'nesting',
    title: 'صف وترتيب للطباعة',
    subtitle: 'رتّب تصميماً مكرراً أو تصاميم متعددة على الورق أو رول الطباعة بأقل هدر وتصدير PDF دقيق.',
    badge: 'حساب هندسي حقيقي',
    icon: LayoutGrid,
    accent: 'hover:border-amber-500',
    iconBg: 'bg-amber-50 text-amber-700',
  },
  {
    id: 'background-removal',
    title: 'تفريغ وإزالة الخلفية',
    subtitle: 'فرّغ خلفيات الصور والشعارات والملصقات محلياً (مع نمط الفراغات المغلقة) واحفظ PNG شفافاً مباشرة بالمشروع.',
    badge: 'مجاني ومحلي بالكامل',
    icon: Eraser,
    accent: 'hover:border-emerald-500',
    iconBg: 'bg-emerald-50 text-emerald-700',
  },
  {
    id: 'resource-library',
    title: 'بحث الصور ومكتبة الأدوات المجانية',
    subtitle: 'ابحث واستورد صوراً مجانية مباشرة من Openverse وWikimedia Commons، مع دليل لأهم أدوات المطبعة المجانية.',
    badge: 'بدون مفتاح API',
    icon: BookOpen,
    accent: 'hover:border-cyan-500',
    iconBg: 'bg-cyan-50 text-cyan-700',
  },
];

export const HomeView: React.FC = () => {
  const setModule = useStudioStore((s) => s.setModule);
  const projects = useStudioStore((s) => s.projects);
  const openProject = useStudioStore((s) => s.openProject);
  const openImageFileIntoProject = useStudioStore((s) => s.openImageFileIntoProject);
  const backendHealthy = useStudioStore((s) => s.backendHealthy);
  const [quickSetup, setQuickSetup] = useState<'checking' | 'offer' | 'confirm' | 'error' | 'hidden'>('checking');
  const [quickSetupError, setQuickSetupError] = useState('');
  const [recommendation, setRecommendation] = useState<{ engineId: string; modelId: string; engine: string; model: string; bytes: number } | null>(null);

  useEffect(() => {
    const storage = typeof window !== 'undefined' ? window.localStorage : null;
    if (storage?.getItem('aips-onboarding-dismissed') === '1') {
      setQuickSetup('hidden');
      return;
    }
    void (async () => {
      try {
        const response = await fetch('/api/local-ai/catalog', { cache: 'no-store' });
        if (!response.ok) throw new Error('غير متاح');
        const data = await response.json() as {
          plan: { recommendedEngineId: string; recommendedModelId: string; totalDownloadBytes: number; availableEngines: Array<{ id: string; shortLabel: string }>; availableModels: Array<{ id: string; name: string }> };
          status: { status: string };
        };
        if (data.status.status === 'ready') {
          setQuickSetup('hidden');
          return;
        }
        const engine = data.plan.availableEngines.find((item) => item.id === data.plan.recommendedEngineId);
        const model = data.plan.availableModels.find((item) => item.id === data.plan.recommendedModelId);
        setRecommendation({
          engineId: data.plan.recommendedEngineId,
          modelId: data.plan.recommendedModelId,
          engine: engine?.shortLabel || data.plan.recommendedEngineId,
          model: model?.name || data.plan.recommendedModelId,
          bytes: data.plan.totalDownloadBytes,
        });
        setQuickSetup('offer');
      } catch {
        // A browser-only deployment still has useful image and print features.
        setQuickSetup('hidden');
      }
    })();
  }, []);

  const dismissQuickSetup = () => {
    window.localStorage?.setItem('aips-onboarding-dismissed', '1');
    setQuickSetup('hidden');
  };

  const installRecommendation = async () => {
    if (!recommendation) return;
    setQuickSetup('checking');
    setQuickSetupError('');
    try {
      const response = await fetch('/api/local-ai/install', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engineId: recommendation.engineId, modelId: recommendation.modelId }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || 'تعذّر بدء الإعداد.');
      window.localStorage?.setItem('aips-onboarding-dismissed', '1');
      setModule('device-setup');
    } catch (error) {
      setQuickSetupError(error instanceof Error ? error.message : 'تعذّر بدء الإعداد.');
      setQuickSetup('error');
    }
  };

  const handleOpenImage = async (file: File) => {
    await openImageFileIntoProject(file, {
      targetModule: 'editor',
      createNewIfMissing: true,
    });
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Hero section */}
      <div className="rounded-3xl bg-gradient-to-l from-slate-900 via-slate-800 to-teal-900 text-white p-7 sm:p-9 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-teal-100">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>الإصدار 1.0 • لا يتطلب حساباً أو اشتراكاً • الأصل محفوظ دائماً</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug">
              AI Print Studio — استوديو الطباعة والدعاية
            </h1>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
              ابدأ من أي قسم تريده مباشرة، أو افتح صورة من جهازك وتنقل بحرية بين التحسين والنصوص والطباعة والترتيب. تعطل أي خدمة ذكاء اصطناعي لا يعطل بقية أدوات العمل.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold px-5 py-3 text-sm transition shadow-sm">
              <Upload className="w-4 h-4" />
              <span>فتح صورة من الجهاز</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleOpenImage(file);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              onClick={() => setModule('print')}
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold px-4 py-3 text-sm transition"
            >
              <span>تجهيز للطباعة وPDF</span>
            </button>
          </div>
        </div>
      </div>

      {quickSetup !== 'hidden' && (
        <section className="rounded-2xl border border-teal-200 bg-gradient-to-l from-teal-50 to-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-4">
            <div className="flex gap-3">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
                {quickSetup === 'checking' ? <Loader2 className="w-5 h-5 animate-spin" /> : <Cpu className="w-5 h-5" />}
              </div>
              <div>
                <h2 className="font-extrabold text-slate-900">إعداد سريع للذكاء المحلي</h2>
                {quickSetup === 'offer' && recommendation && (
                  <p className="mt-1 text-sm leading-relaxed text-slate-700">
                    فحصنا جهازك واخترنا تلقائياً <strong>{recommendation.engine}</strong> مع <strong>{recommendation.model}</strong>.
                    لن تحتاج إلى أوامر أو إعدادات يدوية.
                  </p>
                )}
                {quickSetup === 'confirm' && recommendation && (
                  <p className="mt-1 text-sm leading-relaxed text-slate-700">
                    سيتم تنزيل نحو <strong>{(recommendation.bytes / 1_000_000_000).toFixed(1)} GB</strong>، ثم سيختبر التطبيق المحرك من صفحة الإعداد.
                  </p>
                )}
                {quickSetup === 'checking' && <p className="mt-1 text-sm text-slate-600">جارٍ تجهيز الإعداد الآمن…</p>}
                {quickSetup === 'error' && <p className="mt-1 text-sm text-red-700">{quickSetupError}</p>}
              </div>
            </div>
            <button onClick={dismissQuickSetup} className="rounded-lg p-1 text-slate-500 hover:bg-white" aria-label="إعداد لاحقاً" title="إعداد لاحقاً"><X className="w-4 h-4" /></button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 pr-[52px]">
            {quickSetup === 'offer' && <button onClick={() => setQuickSetup('confirm')} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-800"><HardDriveDownload className="w-4 h-4" />ابدأ الإعداد السهل</button>}
            {quickSetup === 'confirm' && <><button onClick={() => void installRecommendation()} className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-800"><Download className="w-4 h-4" />نزّل وثبّت تلقائياً</button><button onClick={() => setQuickSetup('offer')} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700">رجوع</button></>}
            {quickSetup === 'error' && <button onClick={() => setQuickSetup('offer')} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700">إعادة المحاولة</button>}
          </div>
        </section>
      )}

      {/* Four main module cards */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">الأقسام الرئيسية</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MAIN_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                onClick={() => setModule(card.id)}
                className={`group text-right rounded-2xl border border-slate-200 bg-white p-6 shadow-xs hover:shadow-md transition-all ${card.accent}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                    {card.badge}
                  </span>
                </div>
                <h3 className="text-xl font-bold text-slate-900 mt-4 flex items-center justify-between">
                  <span>{card.title}</span>
                  <ArrowLeft className="w-4 h-4 text-slate-400 group-hover:text-teal-700 group-hover:-translate-x-1 transition" />
                </h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{card.subtitle}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Quick actions & recent projects */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Projects */}
        <section className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-teal-700" />
              <span>مشاريعي الأخيرة</span>
            </h2>
            <button
              onClick={() => setModule('projects')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800"
            >
              إدارة كل المشاريع ({projects.length})
            </button>
          </div>
          {projects.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 p-6 text-center text-sm text-slate-600">
              لا توجد مشاريع محفوظة بعد. افتح صورة من الجهاز أو ادخل لأي قسم لبدء أول مشروع وسيُحفظ تلقائياً في متصفحك.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {projects.slice(0, 4).map((proj) => (
                <button
                  key={proj.id}
                  onClick={() => void openProject(proj.id, 'editor')}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-right hover:border-teal-400 hover:bg-teal-50/30 transition"
                >
                  <div className="w-14 h-14 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                    {proj.thumbnailDataUrl ? (
                      <img src={proj.thumbnailDataUrl} alt={proj.name} className="w-full h-full object-cover" />
                    ) : (
                      <LayoutGrid className="w-5 h-5 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-slate-900 truncate">{proj.name}</div>
                    <div className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(proj.updatedAt).toLocaleString('ar-SA')}</span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Service status & Settings */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Activity className="w-4 h-4 text-teal-700" />
            <span>حالة الخدمات والإعدادات</span>
          </h2>
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5">
              <span className="font-medium text-emerald-950">المحرر والتكبير والترتيب</span>
              <span className="text-xs font-bold text-emerald-700">جاهز محلياً</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
              <span className="font-medium text-slate-800">الوسيط المحلي للمفاتيح</span>
              <span
                className={`text-xs font-bold ${
                  backendHealthy ? 'text-emerald-700' : backendHealthy === false ? 'text-amber-700' : 'text-slate-500'
                }`}
              >
                {backendHealthy ? 'متصل' : backendHealthy === false ? 'وضع المتصفح فقط' : 'جارٍ الفحص'}
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-2 pt-1">
            <button
              onClick={() => setModule('providers')}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-800 transition"
            >
              <Settings className="w-4 h-4" />
              <span>المزودون ومفاتيح API</span>
            </button>
            <button
              onClick={() => setModule('device-setup')}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-800 transition"
            >
              <Cpu className="w-4 h-4" />
              <span>فحص الجهاز وإعداد الذكاء المحلي</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
