import React, { useState } from 'react';
import {
  Download,
  Eraser,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Search,
  ShieldCheck,
  Type,
} from 'lucide-react';
import {
  downloadStockImageViaProxy,
  searchFreeStockImages,
  type StockSearchItem,
} from '../providers/client';
import { useStudioStore } from '../../store/useStudioStore';
import { base64ToBlob, sanitizeFilename } from '../../lib/imageUtils';
import type { StudioModule } from '../../types/studio';

const QUICK_TOPICS = [
  { label: 'عطور', q: 'perfume bottle studio' },
  { label: 'قهوة ومقاهي', q: 'arabic coffee cup' },
  { label: 'خلفيات هندسية', q: 'geometric abstract background' },
  { label: 'زخارف إسلامية', q: 'islamic pattern ornament' },
  { label: 'رخام وخامات', q: 'marble texture background' },
  { label: 'أزهار', q: 'botanical floral background' },
];

export const StockSearchPanel: React.FC = () => {
  const saveBlobAsRevision = useStudioStore((s) => s.saveBlobAsRevision);
  const setModule = useStudioStore((s) => s.setModule);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [source, setSource] = useState<'openverse' | 'wikimedia'>('openverse');
  const [query, setQuery] = useState('');
  const [commercialOnly, setCommercialOnly] = useState(true);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<StockSearchItem[]>([]);
  const [searchedQuery, setSearchedQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [importingId, setImportingId] = useState<string | null>(null);

  const runSearch = async (targetQuery?: string, targetPage = 1, targetSource?: 'openverse' | 'wikimedia') => {
    const q = (targetQuery ?? query).trim();
    const src = targetSource ?? source;
    if (!q) {
      setError('اكتب كلمة بحث أولاً (يفضّل الإنجليزية لنتائج أكثر دقة).');
      return;
    }
    setLoading(true);
    setError(null);
    setSearchedQuery(q);
    setPage(targetPage);
    try {
      const res = await searchFreeStockImages({
        source: src,
        query: q,
        commercialOnly,
        page: targetPage,
      });
      setItems(targetPage > 1 ? (prev) => [...prev, ...res.items] : res.items);
      if (res.items.length === 0 && targetPage === 1) {
        setError('لم تُوجد نتائج مطابقة. جرّب كلمات إنجليزية أبسط مثل coffee أو perfume أو background.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر البحث عن الصور الآن.');
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async (item: StockSearchItem, targetModule: StudioModule) => {
    setImportingId(`${item.id}:${targetModule}`);
    try {
      const downloaded = await downloadStockImageViaProxy(item.imageUrl);
      const blob = base64ToBlob(downloaded.b64, downloaded.mimeType || 'image/jpeg');
      const ext = (downloaded.mimeType || 'image/jpeg').split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
      const filename = `${sanitizeFilename(item.title || item.source)}_${item.source}.${ext}`;
      const saved = await saveBlobAsRevision({
        blob,
        name: filename,
        origin: 'upload',
        isOriginal: true,
        notes: `مستورد من ${item.providerLabel} — الرخصة: ${item.license}${item.creator ? ` — المؤلف: ${item.creator}` : ''} — المصدر: ${item.sourceUrl}`,
        module: targetModule,
        actionLabel: `استيراد صورة من ${item.providerLabel} (${item.license})`,
        width: item.width ?? undefined,
        height: item.height ?? undefined,
      });
      if (saved) {
        pushToast({
          type: 'success',
          title: 'تم استيراد الصورة داخل المشروع',
          description: `راجع شروط الرخصة (${item.license}) قبل الاستخدام التجاري.`,
        });
        setModule(targetModule);
      }
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'تعذّر استيراد الصورة',
        description: err instanceof Error ? err.message : 'يمكنك فتح صفحة المصدر وتنزيلها يدوياً.',
      });
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 text-xs leading-relaxed text-teal-950 flex items-start gap-2.5">
        <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
        <div>
          <strong>بحث واستيراد مباشر ومجاني بدون مفتاح API:</strong> يتم البحث عبر الخادم الوسيط المحلي في
          {' '}<strong>Openverse</strong> و<strong>Wikimedia Commons</strong> ثم استيراد الصورة مباشرة إلى مشروعك دون مشاكل CORS.
          {' '}تختلف رخصة كل صورة؛ تحقق من صفحة المصدر والإسناد المطلوب قبل الطباعة التجارية.
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(undefined, 1);
        }}
        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن صورة مجانية (مثال: coffee, perfume, texture, marble)…"
              className="w-full rounded-xl border border-slate-300 bg-white pr-9 pl-3 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={source}
              onChange={(e) => {
                const next = e.target.value as 'openverse' | 'wikimedia';
                setSource(next);
                if (searchedQuery) void runSearch(searchedQuery, 1, next);
              }}
              aria-label="مصدر الصور المجانية"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold"
            >
              <option value="openverse">Openverse (فلتر رخص تجارية)</option>
              <option value="wikimedia">Wikimedia Commons (دقة عالية)</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white px-4 py-2.5 text-sm font-bold"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>{loading ? 'جارٍ البحث…' : 'بحث مباشر'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TOPICS.map((topic) => (
              <button
                key={topic.q}
                type="button"
                onClick={() => {
                  setQuery(topic.q);
                  void runSearch(topic.q, 1);
                }}
                className="rounded-full bg-slate-100 hover:bg-teal-100 hover:text-teal-900 px-3 py-1 text-[11px] font-semibold text-slate-700 transition"
              >
                {topic.label}
              </button>
            ))}
          </div>

          {source === 'openverse' && (
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={commercialOnly}
                onChange={(e) => setCommercialOnly(e.target.checked)}
                className="accent-teal-700"
              />
              <span>رخص تجارية فقط</span>
            </label>
          )}
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950" role="alert">
          {error}
        </div>
      )}

      {items.length === 0 && !loading && !error && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-12 text-center text-slate-500">
          <ImageIcon className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">ابحث مباشرة عن صور مجانية واستوردها للمشروع بضغطة واحدة</p>
          <p className="text-xs mt-1">اختر أحد المواضيع السريعة أعلاه أو اكتب كلمة بحث واضغط «بحث مباشر».</p>
        </div>
      )}

      {items.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((item) => {
              const busyEdit = importingId === `${item.id}:editor`;
              const busyBg = importingId === `${item.id}:background-removal`;
              const busyUp = importingId === `${item.id}:upscaling`;
              const anyBusy = importingId !== null;
              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs flex flex-col"
                >
                  <div className="h-48 bg-slate-100 overflow-hidden relative">
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2 right-2 rounded-full bg-slate-900/80 text-white px-2.5 py-0.5 text-[10px] font-bold">
                      {item.license}
                    </span>
                    {item.width && item.height && (
                      <span className="absolute bottom-2 left-2 rounded-md bg-white/90 text-slate-800 px-2 py-0.5 text-[10px] font-semibold arabic-numerals-tabular">
                        {item.width}×{item.height}
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 space-y-2 flex-1 flex flex-col">
                    <h3 className="text-xs font-bold text-slate-900 line-clamp-2" title={item.title}>
                      {item.title}
                    </h3>
                    <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-2 gap-y-0.5">
                      <span>المصدر: {item.providerLabel}</span>
                      {item.creator && <span className="truncate max-w-[160px]">• {item.creator}</span>}
                    </div>
                    <div className="mt-auto pt-2 flex flex-wrap gap-1.5 border-t border-slate-100">
                      <button
                        disabled={anyBusy}
                        onClick={() => void handleImport(item, 'editor')}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white px-2.5 py-1.5 text-[11px] font-bold"
                      >
                        {busyEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Type className="w-3.5 h-3.5" />}
                        <span>للمحرر</span>
                      </button>
                      <button
                        disabled={anyBusy}
                        onClick={() => void handleImport(item, 'background-removal')}
                        title="استيراد وتفريغ الخلفية"
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 px-2.5 py-1.5 text-[11px] font-bold"
                      >
                        {busyBg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eraser className="w-3.5 h-3.5" />}
                        <span>تفريغ</span>
                      </button>
                      <button
                        disabled={anyBusy}
                        onClick={() => void handleImport(item, 'upscaling')}
                        title="استيراد للتكبير والتحسين"
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 px-2.5 py-1.5 text-[11px] font-bold"
                      >
                        {busyUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Maximize2 className="w-3.5 h-3.5" />}
                        <span>تكبير</span>
                      </button>
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="صفحة المصدر والترخيص"
                        className="inline-flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 p-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="flex justify-center pt-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void runSearch(searchedQuery, page + 1)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-5 py-2.5 text-xs font-bold text-slate-800"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>تحميل المزيد من النتائج</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};
