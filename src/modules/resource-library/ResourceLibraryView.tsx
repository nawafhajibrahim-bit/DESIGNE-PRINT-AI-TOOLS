import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Cloud,
  Image,
  KeyRound,
  Maximize2,
  Pencil,
  Plus,
  Printer,
  Search,
  Shapes,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import {
  ACCESS_LABELS,
  DEFAULT_RESOURCES,
  loadResourceLibrary,
  newResourceId,
  normalizeWebUrl,
  RESOURCE_CATEGORIES,
  saveResourceLibrary,
  type FreeAccess,
  type ResourceCategory,
  type ResourceEntry,
} from './catalog';
import { StockSearchPanel } from './StockSearchPanel';

const CATEGORY_ICONS: Record<ResourceCategory, React.FC<{ className?: string }>> = {
  'image-generation': Sparkles,
  api: Cloud,
  'stock-images': Image,
  vectors: Shapes,
  upscaling: Maximize2,
  'print-tools': Printer,
};

const ACCESS_STYLES: Record<FreeAccess, string> = {
  free: 'bg-emerald-100 text-emerald-900',
  'free-limited': 'bg-sky-100 text-sky-900',
  'daily-quota': 'bg-teal-100 text-teal-900',
  paid: 'bg-amber-100 text-amber-900',
  unknown: 'bg-slate-100 text-slate-700',
};

type Draft = Omit<ResourceEntry, 'id' | 'builtIn'>;
const EMPTY_DRAFT: Draft = {
  name: '',
  category: 'image-generation',
  access: 'unknown',
  summary: '',
  details: '',
  url: '',
  sourceUrl: '',
};

export const ResourceLibraryView: React.FC = () => {
  const setModule = useStudioStore((s) => s.setModule);
  const [activeTab, setActiveTab] = useState<'directory' | 'stock-search'>('directory');
  const [entries, setEntries] = useState<ResourceEntry[]>(() => loadResourceLibrary());
  const [category, setCategory] = useState<ResourceCategory | 'all'>('all');
  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [error, setError] = useState('');

  const visibleEntries = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return entries.filter((entry) => {
      const categoryMatches = category === 'all' || entry.category === category;
      const termMatches = !term || `${entry.name} ${entry.summary} ${entry.details}`.toLocaleLowerCase().includes(term);
      return categoryMatches && termMatches;
    });
  }, [entries, category, query]);

  const commit = (next: ResourceEntry[]) => {
    setEntries(next);
    try {
      saveResourceLibrary(next);
      setError('');
    } catch {
      setError('تعذّر حفظ القائمة في المتصفح. صدّر بياناتك أو أزل بعض العناصر وحاول مجدداً.');
    }
  };

  const startAdd = () => {
    setEditingId(null);
    setDraft({ ...EMPTY_DRAFT });
    setFormOpen(true);
    setError('');
  };

  const startEdit = (entry: ResourceEntry) => {
    setEditingId(entry.id);
    const values = {
      name: entry.name,
      category: entry.category,
      access: entry.access,
      summary: entry.summary,
      details: entry.details,
      url: entry.url,
      sourceUrl: entry.sourceUrl,
    };
    setDraft(values);
    setFormOpen(true);
    setError('');
  };

  const saveDraft = (event: React.FormEvent) => {
    event.preventDefault();
    const url = normalizeWebUrl(draft.url);
    const sourceUrl = normalizeWebUrl(draft.sourceUrl);
    if (!draft.name.trim() || !draft.summary.trim() || !url || !sourceUrl) {
      setError('أدخل الاسم والوصف والرابطين بصيغة HTTPS صحيحة.');
      return;
    }
    if (draft.summary.trim().length > 180) {
      setError('اجعل الوصف المختصر أقل من 180 حرفاً.');
      return;
    }
    const nextEntry: ResourceEntry = {
      id: editingId ?? newResourceId(),
      ...draft,
      name: draft.name.trim(),
      summary: draft.summary.trim(),
      details: draft.details.trim(),
      url,
      sourceUrl,
      builtIn: editingId ? entries.find((entry) => entry.id === editingId)?.builtIn ?? false : false,
    };
    const next = editingId
      ? entries.map((entry) => entry.id === editingId ? nextEntry : entry)
      : [nextEntry, ...entries];
    commit(next);
    setFormOpen(false);
    setEditingId(null);
  };

  const deleteEntry = (id: string) => {
    commit(entries.filter((entry) => entry.id !== id));
    setDeleteId(null);
  };

  const restoreDefaults = () => {
    commit(DEFAULT_RESOURCES.map((entry) => ({ ...entry })));
    setCategory('all');
    setQuery('');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-teal-700" />
            <span>بوابة الخدمات والمواقع</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-3xl">
            روابط مختارة للتوليد والبحث عن الصور وتحسينها. راجع شروط كل خدمة قبل استخدام الملفات في أعمال تجارية.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setModule('providers')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <KeyRound className="w-4 h-4 text-teal-700" /> إعداد مزودي API
          </button>
          <button
            onClick={startAdd}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-800"
          >
            <Plus className="w-4 h-4" /> إضافة موقع
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist" aria-label="أقسام مكتبة الخدمات">
        <button
          role="tab"
          aria-selected={activeTab === 'stock-search'}
          onClick={() => setActiveTab('stock-search')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
            activeTab === 'stock-search'
              ? 'bg-teal-700 text-white shadow-xs'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Search className="w-4 h-4" />
          <span>بحث واستيراد صور مجانية مباشرة</span>
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'directory'}
          onClick={() => setActiveTab('directory')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
            activeTab === 'directory'
              ? 'bg-teal-700 text-white shadow-xs'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>دليل المواقع والأدوات ({entries.length})</span>
        </button>
      </div>

      {activeTab === 'stock-search' ? (
        <StockSearchPanel />
      ) : (
        <>
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-xs leading-relaxed text-sky-950">
            <strong>عن كلمة «مجاني»:</strong> بعض الخدمات لها حدود يومية أو شهرية، وقد تتغير الشروط. الروابط تفتح مواقع خارجية؛ لا تُرسل صورة عميل أو ملفاً سرياً إلى خدمة سحابية قبل مراجعة الخصوصية. التكامل المباشر مع Cloudflare Workers AI (FLUX.1 schnell) متاح الآن من صفحة المزودين وتوليد الصور.
          </div>

      {formOpen && (
        <form onSubmit={saveDraft} className="rounded-2xl border border-teal-300 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">{editingId ? 'تعديل موقع' : 'إضافة موقع جديد'}</h2>
            <button type="button" onClick={() => setFormOpen(false)} aria-label="إغلاق" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="text-xs font-semibold text-slate-700">اسم الموقع
              <input required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="مثال: مكتبة صور مجانية" />
            </label>
            <label className="text-xs font-semibold text-slate-700">القسم
              <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as ResourceCategory })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {RESOURCE_CATEGORIES.filter((item) => item.id !== 'all').map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">حالة السعر
              <select value={draft.access} onChange={(e) => setDraft({ ...draft, access: e.target.value as FreeAccess })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                {Object.entries(ACCESS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2">رابط الموقع (HTTPS)
              <input required type="url" value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} dir="ltr" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="https://example.com" />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-1">رابط الشروط أو مصدر معلومات السعر
              <input required type="url" value={draft.sourceUrl} onChange={(e) => setDraft({ ...draft, sourceUrl: e.target.value })} dir="ltr" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="https://example.com/terms" />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-1">وصف قصير
              <input required maxLength={180} value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="مجاني بحد يومي مثلاً" />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-2">ملاحظات الاستخدام أو شروط الترخيص
              <textarea rows={2} maxLength={1000} value={draft.details} onChange={(e) => setDraft({ ...draft, details: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="ما الذي ينبغي أن يعرفه المصمم قبل الاستخدام؟" />
            </label>
          </div>
          {error && <div className="text-xs text-red-700" role="alert">{error}</div>}
          <div className="flex gap-2">
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-bold text-white"><Check className="w-4 h-4" /> حفظ</button>
            <button type="button" onClick={() => setFormOpen(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700">إلغاء</button>
          </div>
        </form>
      )}

      <div className="flex flex-col lg:flex-row gap-3">
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="تصنيف الخدمات">
          {RESOURCE_CATEGORIES.map((item) => (
            <button key={item.id} role="tab" aria-selected={category === item.id} onClick={() => setCategory(item.id)} className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold ${category === item.id ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
              {item.label}
            </button>
          ))}
        </div>
        <label className="relative flex-1 lg:max-w-xs lg:mr-auto">
          <Search className="absolute right-3 top-2.5 w-4 h-4 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-9 pl-3 text-sm" placeholder="ابحث في المكتبة" aria-label="ابحث في المواقع" />
        </label>
      </div>

      {error && !formOpen && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-800" role="alert">{error}</div>}

      {visibleEntries.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
          <p>لا توجد مواقع في هذا القسم.</p>
          <div className="mt-3 flex justify-center gap-2">
            <button onClick={startAdd} className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-bold text-white">إضافة موقع</button>
            <button onClick={restoreDefaults} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">استعادة القائمة الأصلية</button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleEntries.map((entry) => {
            const Icon = CATEGORY_ICONS[entry.category];
            const categoryLabel = RESOURCE_CATEGORIES.find((item) => item.id === entry.category)?.label;
            return (
              <article key={entry.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-11 h-11 shrink-0 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center"><Icon className="w-5 h-5" /></div>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-bold text-slate-900 leading-snug">{entry.name}</h2>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">{categoryLabel}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ACCESS_STYLES[entry.access]}`}>{ACCESS_LABELS[entry.access]}</span>
                      {!entry.builtIn && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-900">مضاف يدوياً</span>}
                    </div>
                  </div>
                </div>
                <p className="text-sm font-semibold text-slate-800">{entry.summary}</p>
                {entry.details && <p className="text-xs leading-relaxed text-slate-600">{entry.details}</p>}
                <div className="mt-auto pt-2 flex flex-wrap items-center gap-2 border-t border-slate-100">
                  <a href={entry.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-bold text-white hover:bg-teal-800">
                    فتح الموقع <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                  <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">الشروط / المصدر</a>
                  <div className="flex gap-1 mr-auto">
                    <button onClick={() => startEdit(entry)} aria-label={`تعديل ${entry.name}`} title="تعديل" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><Pencil className="w-4 h-4" /></button>
                    {deleteId === entry.id ? (
                      <span className="inline-flex items-center gap-1">
                        <button onClick={() => deleteEntry(entry.id)} className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-bold text-white">حذف</button>
                        <button onClick={() => setDeleteId(null)} aria-label="إلغاء الحذف" className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"><X className="w-4 h-4" /></button>
                      </span>
                    ) : (
                      <button onClick={() => setDeleteId(entry.id)} aria-label={`حذف ${entry.name}`} title="حذف" className="rounded-lg p-2 text-red-700 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>القائمة محفوظة في هذا المتصفح وعلى هذا الجهاز. المواقع المضافة يدوياً لا تُراجع تلقائياً.</span>
            <button onClick={restoreDefaults} className="underline underline-offset-2 hover:text-teal-800">استعادة روابط البداية</button>
          </div>
        </>
      )}
    </div>
  );
};
