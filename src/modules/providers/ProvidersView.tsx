import React, { useEffect, useState } from 'react';
import {
  KeyRound,
  Plug,
  ExternalLink,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { PROVIDER_REGISTRY } from './registry';
import {
  fetchProviderKeyStatus,
  probeLocalAiServers,
  removeProviderApiKey,
  saveProviderApiKey,
  saveProviderSettings,
  testProviderConnection,
  type LocalProbeResponse,
} from './client';
import type { ServerProviderKeyMeta } from './types';
import { useStudioStore } from '../../store/useStudioStore';

const SERVICE_LABELS = {
  'image-generation': 'توليد صور',
  upscaling: 'تكبير وتحسين',
  'prompt-enhancement': 'تحسين/فصل وصف',
  'speech-to-text': 'تحويل صوت لنص',
};

const KIND_LABELS = {
  local: 'محلي',
  cloud: 'سحابي',
  browser: 'المتصفح',
  'mock-test': 'اختبار فقط',
};

export const ProvidersView: React.FC = () => {
  const preferences = useStudioStore((s) => s.preferences);
  const updatePreferences = useStudioStore((s) => s.updatePreferences);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [keyStatus, setKeyStatus] = useState<Record<string, ServerProviderKeyMeta>>({});
  const [localProbe, setLocalProbe] = useState<LocalProbeResponse | null>(null);
  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
  const [accountIdInputs, setAccountIdInputs] = useState<Record<string, string>>({});
  const [baseUrlInputs, setBaseUrlInputs] = useState<Record<string, string>>({});
  const [modelInputs, setModelInputs] = useState<Record<string, string>>({});
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = async () => {
    try {
      const [status, probe] = await Promise.all([
        fetchProviderKeyStatus(),
        probeLocalAiServers(),
      ]);
      setKeyStatus(status);
      setLocalProbe(probe);
    } catch {
      pushToast({
        type: 'warning',
        title: 'الخادم الوسيط المحلي غير متصل',
        description: 'في وضع التطوير أو الخادم المحلي تُحفظ مفاتيح API بعيداً عن المتصفح.',
      });
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveKey = async (providerId: string) => {
    const val = (keyInputs[providerId] ?? '').trim();
    if (!val) return;
    setBusyId(providerId);
    try {
      const res = await saveProviderApiKey(providerId, val);
      setKeyInputs((prev) => ({ ...prev, [providerId]: '' }));
      await refresh();
      pushToast({
        type: 'success',
        title: 'تم حفظ المفتاح في الوسيط المحلي',
        description: res.storageNote,
      });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'تعذّر حفظ المفتاح',
        description: err instanceof Error ? err.message : 'تحقق من تشغيل الخادم المحلي.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteKey = async (providerId: string) => {
    setBusyId(providerId);
    try {
      await removeProviderApiKey(providerId);
      await refresh();
      pushToast({ type: 'info', title: 'تم حذف المفتاح من التخزين المحلي' });
    } catch {
      pushToast({ type: 'error', title: 'تعذّر حذف المفتاح' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async (providerId: string) => {
    setBusyId(providerId);
    try {
      await saveProviderSettings(providerId, {
        accountId: accountIdInputs[providerId],
        baseUrl: baseUrlInputs[providerId],
        model: modelInputs[providerId],
      });
      setAccountIdInputs((prev) => ({ ...prev, [providerId]: '' }));
      await refresh();
      pushToast({ type: 'success', title: 'تم حفظ إعدادات المزود محلياً' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'تعذّر حفظ الإعدادات',
        description: err instanceof Error ? err.message : 'تحقق من تشغيل الخادم المحلي.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (providerId: string, defaultUrl?: string) => {
    setBusyId(providerId);
    try {
      const res = await testProviderConnection(
        providerId,
        baseUrlInputs[providerId] || keyStatus[providerId]?.baseUrl || defaultUrl,
        accountIdInputs[providerId] || undefined
      );
      setTestResults((prev) => ({ ...prev, [providerId]: res }));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-6 h-6 text-teal-700" />
            <span>المزودون والإعدادات ومفاتيح API</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            لا تُخزّن مفاتيح API داخل المتصفح أو ملفات المشاريع أو النسخ الاحتياطية؛ تُحفظ في الوسيط المحلي فقط.
          </p>
        </div>
        <button
          onClick={() => void refresh()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800"
        >
          <RefreshCw className="w-4 h-4" />
          <span>تحديث الحالة</span>
        </button>
      </div>

      {/* Security note */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-sm text-amber-950">
        <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold">تنبيه أمني وتكلفة</div>
          <p className="text-xs leading-relaxed">
            على نظام Windows تُحفظ المفاتيح محلياً في <code className="bg-amber-100 px-1 rounded">.local/secrets.json</code> (مستبعد من Git ومن حزمة المتصفح ومن النسخ الاحتياطية، لكنه غير مشفر عبر مخزن نظام DPAPI بعد). لن ينتقل التطبيق إلى مزود مدفوع دون موافقتك الصريحة.
          </p>
        </div>
      </div>

      {/* Test mock toggle */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-bold text-slate-900">تفعيل موصل الاختبار الهندسي (للاختبار فقط)</div>
          <p className="text-xs text-slate-500 mt-0.5">
            مخفي افتراضياً. عند تفعيله يمكنك توليد بطاقة اختبار هندسية معلّمة بوضوح لاختبار الحفظ والتكبير والتحرير بدون مفتاح API.
          </p>
        </div>
        <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-sm text-slate-800">
          <input
            type="checkbox"
            checked={preferences.enableTestMockProvider}
            onChange={(e) => updatePreferences({ enableTestMockProvider: e.target.checked })}
            className="w-4 h-4 accent-amber-600"
          />
          <span>{preferences.enableTestMockProvider ? 'مفعّل' : 'معطّل'}</span>
        </label>
      </div>

      {/* Provider cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PROVIDER_REGISTRY.map((p) => {
          const meta = keyStatus[p.id];
          const testRes = testResults[p.id];
          const localReachable =
            p.id === 'local-sd-cpp'
              ? localProbe?.sdCppInstalled
              : p.id === 'local-sd-webui'
              ? localProbe?.sdWebUi.reachable
              : p.id === 'local-comfyui'
                ? localProbe?.comfyUi.reachable
                : p.id === 'local-ollama'
                  ? localProbe?.ollama.reachable
                  : undefined;

          return (
            <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-bold text-slate-900">{p.name}</h2>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                      {KIND_LABELS[p.kind]}
                    </span>
                    <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                      {SERVICE_LABELS[p.serviceType]}
                    </span>
                    {p.capabilities.mayIncurCost && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                        قد يتطلب رصيداً
                      </span>
                    )}
                    {p.id === 'cloudflare-workers-ai' && (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900">
                        حصة مجانية يومية
                      </span>
                    )}
                  </div>
                </div>
                {p.capabilities.requiresAccountId ? (
                  meta?.hasKey && meta?.hasAccountId ? (
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5">
                      مهيأ وجاهز
                    </span>
                  ) : meta?.hasKey || meta?.hasAccountId ? (
                    <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-0.5">
                      {meta?.hasKey ? 'ينقص Account ID' : 'ينقص رمز API'}
                    </span>
                  ) : null
                ) : meta?.hasKey ? (
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5">
                    مفتاح محفوظ
                  </span>
                ) : localReachable ? (
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5">
                    {p.id === 'local-sd-cpp' ? 'النموذج مثبّت' : 'خادم متصل'}
                  </span>
                ) : null}
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{p.description}</p>

              <div className="text-[11px] text-slate-500 space-y-1">
                <div>
                  <strong>النماذج:</strong> {p.models.map((m) => m.label).join('، ')}
                </div>
                {p.capabilities.supportedSizes.length > 0 && (
                  <div>
                    <strong>المقاسات المدعومة:</strong> {p.capabilities.supportedSizes.join('، ')}
                  </div>
                )}
                <ul className="list-disc list-inside space-y-0.5 pt-0.5">
                  {p.limitations.map((lim, idx) => (
                    <li key={idx}>{lim}</li>
                  ))}
                </ul>
              </div>

              {(p.officialDocsUrl || p.apiKeyUrl) && (
                <div className="flex flex-wrap gap-3 text-xs pt-1">
                  {p.officialDocsUrl && (
                    <a
                      href={p.officialDocsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-teal-700 font-semibold hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>الوثائق الرسمية</span>
                    </a>
                  )}
                  {p.apiKeyUrl && (
                    <a
                      href={p.apiKeyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-sky-700 font-semibold hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>صفحة المفاتيح</span>
                    </a>
                  )}
                </div>
              )}

              {p.id === 'local-ollama' && localProbe?.ollama.reachable && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-900">
                  <strong>النماذج المتاحة:</strong>{' '}
                  {localProbe.ollama.models && localProbe.ollama.models.length > 0
                    ? localProbe.ollama.models.join('، ')
                    : 'لا توجد نماذج منزّلة بعد (نفّذ ollama pull llama3.2).'}
                </div>
              )}

              {p.defaultBaseUrl && (
                <input
                  type="text"
                  dir="ltr"
                  value={baseUrlInputs[p.id] ?? p.defaultBaseUrl}
                  onChange={(e) => setBaseUrlInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono"
                />
              )}

              {p.capabilities.requiresAccountId && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    autoComplete="off"
                    value={accountIdInputs[p.id] ?? ''}
                    onChange={(e) => setAccountIdInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder={meta?.accountIdMasked ? `Account ID محفوظ (${meta.accountIdMasked})` : 'معرّف حساب Cloudflare (Account ID)'}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono"
                  />
                  <button
                    onClick={() => void handleSaveSettings(p.id)}
                    disabled={busyId === p.id || !(accountIdInputs[p.id] ?? '').trim()}
                    className="rounded-xl bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white px-3 py-1.5 text-xs font-bold"
                  >
                    حفظ المعرّف
                  </button>
                </div>
              )}

              {p.id === 'custom' && (
                <div className="space-y-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={baseUrlInputs.custom ?? meta?.baseUrl ?? ''}
                    onChange={(e) => setBaseUrlInputs((prev) => ({ ...prev, custom: e.target.value }))}
                    placeholder="عنوان الأساس (مثال: https://api.example.com/v1)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={modelInputs.custom ?? meta?.model ?? ''}
                      onChange={(e) => setModelInputs((prev) => ({ ...prev, custom: e.target.value }))}
                      placeholder="اسم النموذج (مثال: flux-schnell)"
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono"
                    />
                    <button
                      onClick={() => void handleSaveSettings('custom')}
                      disabled={busyId === 'custom'}
                      className="rounded-xl bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white px-3 py-1.5 text-xs font-bold"
                    >
                      حفظ الإعداد
                    </button>
                  </div>
                </div>
              )}

              {p.capabilities.requiresApiKey && (
                <div className="space-y-2 pt-1">
                  <div className="flex gap-2">
                    <input
                      type="password"
                      dir="ltr"
                      autoComplete="off"
                      value={keyInputs[p.id] ?? ''}
                      onChange={(e) => setKeyInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      placeholder={meta?.masked ? `محفوظ (${meta.masked})` : 'أدخل مفتاح API هنا (مخفي)'}
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      onClick={() => void handleSaveKey(p.id)}
                      disabled={busyId === p.id || !(keyInputs[p.id] ?? '').trim()}
                      className="rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white px-3 py-1.5 text-xs font-bold"
                    >
                      حفظ
                    </button>
                    {meta?.hasKey && (
                      <button
                        onClick={() => void handleDeleteKey(p.id)}
                        disabled={busyId === p.id}
                        aria-label="حذف المفتاح"
                        className="rounded-xl bg-red-50 hover:bg-red-100 text-red-700 p-1.5"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="mt-auto pt-2 flex items-center gap-2 border-t border-slate-100">
                {p.id !== 'local-bicubic-worker' && p.id !== 'local-rules' && p.id !== 'web-speech-api' ? (
                  <button
                    onClick={() => void handleTest(p.id, p.defaultBaseUrl)}
                    disabled={busyId === p.id}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800"
                  >
                    <Plug className="w-3.5 h-3.5" />
                    <span>{busyId === p.id ? 'جارٍ الاختبار…' : p.capabilities.mayIncurCost ? 'اختبار جاهزية المزود' : p.kind === 'local' ? 'اختبار جاهزية المحلي' : 'اختبار الجاهزية'}</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>مدمج وجاهز دائماً</span>
                  </span>
                )}
              </div>

              {testRes && (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${
                    testRes.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {testRes.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  )}
                  <span>{testRes.message}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
