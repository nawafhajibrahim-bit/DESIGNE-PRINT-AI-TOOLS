import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Mic,
  MicOff,
  Square,
  Save,
  Maximize2,
  Type,
  Printer,
  Download,
  AlertTriangle,
  Info,
  Settings,
  Clock,
  Thermometer,
  Cpu,
  Wand2,
  Eraser,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import {
  GENERATION_SIZE_PRESETS,
  matchCustomPrintToGenSize,
} from './presets';
import { prepareSmartPrompt } from './promptHelper';
import { detectArabicSpeechSupport, startArabicDictation } from './speech';
import { routeProvider } from '../providers/router';
import {
  callGenerateImageApi,
  enhancePromptWithOllama,
  fetchProviderKeyStatus,
  probeLocalAiServers,
  type LocalProbeResponse,
} from '../providers/client';
import type { ProviderKind, ServerProviderKeyMeta } from '../providers/types';
import { base64ToBlob, sanitizeFilename, triggerBlobDownload } from '../../lib/imageUtils';
import type { DisplayLengthUnit, ProjectAssetRecord } from '../../types/studio';
import { useBlobUrl } from '../../components/ShellComponents';

interface GenOutput {
  blob: Blob;
  width: number;
  height: number;
  providerId: string;
  providerName: string;
  model: string;
  isMock: boolean;
  generationMs: number;
  temperatures?: Array<{ device: string; celsius: number; source: string }>;
  deviceLabel?: string | null;
}

function renderDeterministicTestCard(
  prompt: string,
  width: number,
  height: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('تعذّر إنشاء صورة الاختبار'));
      return;
    }
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#0f766e');
    grad.addColorStop(1, '#1e293b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(32, 32, width - 64, height - 64);

    ctx.fillStyle = '#fef08a';
    ctx.font = `bold ${Math.round(width * 0.05)}px Cairo, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('TEST ONLY — NOT AI OUTPUT', width / 2, height * 0.38);

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(width * 0.036)}px Cairo, Arial, sans-serif`;
    ctx.fillText('بطاقة اختبار هندسية فقط', width / 2, height * 0.48);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `${Math.round(width * 0.025)}px Cairo, Arial, sans-serif`;
    ctx.fillText(`${width} × ${height} px`, width / 2, height * 0.56);
    ctx.fillText(prompt.slice(0, 48), width / 2, height * 0.64);

    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('فشل تحويل صورة الاختبار'))),
      'image/png'
    );
  });
}

export const GenerationView: React.FC = () => {
  const preferences = useStudioStore((s) => s.preferences);
  const saveBlobAsRevision = useStudioStore((s) => s.saveBlobAsRevision);
  const setModule = useStudioStore((s) => s.setModule);
  const pushToast = useStudioStore((s) => s.pushToast);

  const [scenePrompt, setScenePrompt] = useState('');
  const [literalText, setLiteralText] = useState('');
  const [smartSeparate, setSmartSeparate] = useState(true);
  const [preferCleanBg, setPreferCleanBg] = useState(true);

  const [sizeMode, setSizeMode] = useState<'preset' | 'custom'>('preset');
  const [presetId, setPresetId] = useState('1-1');
  const [customW, setCustomW] = useState(21);
  const [customH, setCustomH] = useState(29.7);
  const [customUnit, setCustomUnit] = useState<DisplayLengthUnit>('cm');

  const [quality, setQuality] = useState<'low' | 'medium' | 'high'>('medium');
  const [count, setCount] = useState(1);
  const [sourceMode, setSourceMode] = useState<'auto' | 'local' | 'cloud'>(
    preferences.defaultProviderMode
  );
  const [requestedProviderId, setRequestedProviderId] = useState<string>('auto');
  const [paidConsent, setPaidConsent] = useState(false);

  const [keyStatus, setKeyStatus] = useState<Record<string, ServerProviderKeyMeta>>({});
  const [localProbe, setLocalProbe] = useState<LocalProbeResponse | null>(null);
  const [speechSupport] = useState(() => detectArabicSpeechSupport());
  const [listening, setListening] = useState(false);
  const stopDictationRef = useRef<(() => void) | null>(null);

  const [generating, setGenerating] = useState(false);
  const [enhancingPrompt, setEnhancingPrompt] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [activeProviderKind, setActiveProviderKind] = useState<ProviderKind | null>(null);
  const [temperatureReadings, setTemperatureReadings] = useState<Array<{ device: string; celsius: number; source: string }>>([]);
  const [deviceLabel, setDeviceLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<GenOutput[]>([]);
  const [savedFirstAsset, setSavedFirstAsset] = useState<ProjectAssetRecord | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const generationStartedAtRef = useRef<number | null>(null);

  useEffect(() => {
    void fetchProviderKeyStatus().then(setKeyStatus).catch(() => undefined);
    void probeLocalAiServers().then(setLocalProbe).catch(() => undefined);
    void fetch('/api/device/info', { cache: 'no-store' }).then((response) => response.ok ? response.json() : null).then((info: { cpuName?: string; gpus?: Array<{ name?: string }> } | null) => {
      if (!info) return;
      const gpu = info.gpus?.[0]?.name;
      setDeviceLabel(gpu ? `${gpu} (بطاقة مكتشفة)` : info.cpuName || null);
    }).catch(() => undefined);
    return () => {
      stopDictationRef.current?.();
      abortRef.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!generating) return;
    const timer = window.setInterval(() => {
      if (generationStartedAtRef.current !== null) setElapsedMs(performance.now() - generationStartedAtRef.current);
    }, 250);
    const refreshTemperature = async () => {
      try {
        const response = await fetch('/api/device/temperature', { cache: 'no-store' });
        if (response.ok) {
          const data = await response.json() as { readings?: Array<{ device: string; celsius: number; source: string }> };
          setTemperatureReadings(data.readings || []);
        }
      } catch { /* Temperature sensors are optional. */ }
    };
    let temperatureTimer: number | undefined;
    if (activeProviderKind === 'local') {
      void refreshTemperature();
      temperatureTimer = window.setInterval(() => void refreshTemperature(), 5000);
    }
    return () => {
      window.clearInterval(timer);
      if (temperatureTimer !== undefined) window.clearInterval(temperatureTimer);
    };
  }, [generating, activeProviderKind]);

  const selectedSize = useMemo(() => {
    if (sizeMode === 'preset') {
      const p = GENERATION_SIZE_PRESETS.find((x) => x.id === presetId) ?? GENERATION_SIZE_PRESETS[0];
      return {
        printWidthMm: p.printWidthMm,
        printHeightMm: p.printHeightMm,
        genWidthPx: p.genWidthPx,
        genHeightPx: p.genHeightPx,
        openaiSize: p.openaiSize,
        note: p.note ?? null,
        ratioChanged: false,
      };
    }
    const matched = matchCustomPrintToGenSize(customW, customH, customUnit);
    return {
      printWidthMm: matched.printWidthMm,
      printHeightMm: matched.printHeightMm,
      genWidthPx: matched.genWidthPx,
      genHeightPx: matched.genHeightPx,
      openaiSize: matched.openaiSize,
      note: matched.needsUpscaleNote,
      ratioChanged: matched.ratioChanged,
    };
  }, [sizeMode, presetId, customW, customH, customUnit]);

  const routing = useMemo(
    () =>
      routeProvider({
        serviceType: 'image-generation',
        preferredMode: sourceMode,
        requestedProviderId,
        requiredSize: selectedSize.openaiSize,
        requireBatch: count > 1,
        batchCount: count,
        allowPaid: paidConsent,
        enabledProviderIds: ['cloudflare-workers-ai', 'openai', 'local-sd-webui', 'local-sd-cpp', 'custom'],
        keyStatus,
        localProbe: localProbe
          ? {
              sdWebUiReachable: localProbe.sdWebUi.reachable,
              comfyUiReachable: localProbe.comfyUi.reachable,
              ollamaReachable: localProbe.ollama.reachable,
              sdCppInstalled: localProbe.sdCppInstalled,
            }
          : undefined,
        enableTestMock: preferences.enableTestMockProvider,
      }),
    [sourceMode, requestedProviderId, selectedSize.openaiSize, count, paidConsent, keyStatus, localProbe, preferences.enableTestMockProvider]
  );

  const preparedPrompt = useMemo(
    () =>
      prepareSmartPrompt({
        rawScene: scenePrompt,
        literalText,
        smartSeparate,
        providerArabicQuality: routing.selectedProvider?.capabilities.arabicTextQuality ?? 'weak',
        preferCleanBackground: preferCleanBg,
      }),
    [scenePrompt, literalText, smartSeparate, routing.selectedProvider, preferCleanBg]
  );

  const toggleVoice = () => {
    if (listening) {
      stopDictationRef.current?.();
      setListening(false);
      return;
    }
    setListening(true);
    const stop = startArabicDictation({
      onResult: (text) => {
        setScenePrompt((prev) => (prev ? `${prev} ${text}` : text));
        pushToast({ type: 'success', title: 'تم التقاط النص الصوتي', description: 'راجعه وعدّله قبل التوليد.' });
      },
      onError: (msg) => {
        pushToast({ type: 'warning', title: 'تعذّر الإملاء الصوتي', description: msg });
        setListening(false);
      },
      onEnd: () => setListening(false),
    });
    stopDictationRef.current = stop;
  };

  const handleEnhancePrompt = async () => {
    if (!scenePrompt.trim()) {
      setErrorMsg('اكتب وصفاً أولاً قبل التحسين.');
      return;
    }
    setEnhancingPrompt(true);
    setErrorMsg(null);
    try {
      const res = await enhancePromptWithOllama({
        prompt: scenePrompt,
        preferCleanBackground: preferCleanBg,
      });
      setScenePrompt(res.enhancedPrompt);
      pushToast({
        type: 'success',
        title: 'تم تحسين وترجمة الوصف محلياً',
        description: `باستخدام نموذج Ollama: ${res.model}`,
      });
    } catch (err) {
      pushToast({
        type: 'warning',
        title: 'تعذّر تشغيل التحسين المحلي',
        description: err instanceof Error ? err.message : 'تأكد من تشغيل Ollama وتنزيل نموذج محلي.',
      });
    } finally {
      setEnhancingPrompt(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setGenerating(false);
    pushToast({ type: 'info', title: 'تم إلغاء طلب التوليد' });
  };

  const handleGenerate = async () => {
    setErrorMsg(null);
    if (!scenePrompt.trim()) {
      setErrorMsg('يرجى كتابة وصف المشهد قبل التوليد.');
      return;
    }
    const provider = routing.selectedProvider;
    if (!provider) {
      setErrorMsg(routing.reason);
      return;
    }
    if (routing.requiresPaidConsent) {
      setErrorMsg('هذا المزود سحابي وقد تترتب عليه تكلفة. فعّل خيار الموافقة على التكلفة قبل الإرسال.');
      return;
    }

    const generationStartedAt = performance.now();
    generationStartedAtRef.current = generationStartedAt;
    setElapsedMs(0);
    setActiveProviderKind(provider.kind);
    setTemperatureReadings([]);
    setGenerating(true);
    setOutputs([]);
    setSavedFirstAsset(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      if (provider.kind === 'mock-test') {
        const blob = await renderDeterministicTestCard(
          preparedPrompt.finalPrompt,
          selectedSize.genWidthPx,
          selectedSize.genHeightPx
        );
        const generationMs = Math.round(performance.now() - generationStartedAt);
        const out: GenOutput = {
          blob,
          width: selectedSize.genWidthPx,
          height: selectedSize.genHeightPx,
          providerId: 'mock-test',
          providerName: provider.name,
          model: 'deterministic-test-card',
          isMock: true,
          generationMs,
        };
        setOutputs([out]);
        const saved = await saveBlobAsRevision({
          blob,
          name: `test-card_${selectedSize.genWidthPx}x${selectedSize.genHeightPx}.png`,
          origin: 'mock-test',
          isOriginal: true,
          providerId: 'mock-test',
          modelName: 'deterministic-test-card',
          notes: 'صورة اختبار فقط — ليست توليداً حقيقياً',
          module: 'generation',
          actionLabel: 'إنشاء بطاقة اختبار هندسية (Mock)',
          width: out.width,
          height: out.height,
        });
        setSavedFirstAsset(saved);
        pushToast({ type: 'warning', title: 'تم إنشاء بطاقة اختبار فقط', description: 'هذه ليست نتيجة ذكاء اصطناعي حقيقية.' });
        return;
      }

      const apiRes = await callGenerateImageApi(
        {
          providerId: provider.id,
          prompt: preparedPrompt.finalPrompt,
          negativePrompt: preferCleanBg
            ? 'text, letters, typography, words, watermark, logo, signature, blurry, low quality, deformed'
            : 'blurry, low quality, watermark, deformed',
          width: selectedSize.genWidthPx,
          height: selectedSize.genHeightPx,
          model: provider.models[0]?.id,
          quality,
          count,
        },
        controller.signal
      );

      const results: GenOutput[] = [];
      for (const img of apiRes.images) {
        let blob: Blob;
        if (img.b64) {
          blob = base64ToBlob(img.b64, img.mimeType || 'image/png');
        } else if (img.url) {
          const fetchImg = await fetch(img.url);
          blob = await fetchImg.blob();
        } else {
          continue;
        }
        results.push({
          blob,
          width: img.width,
          height: img.height,
          providerId: apiRes.providerId,
          providerName: provider.name,
          model: apiRes.model,
          isMock: false,
          generationMs: 0,
        });
      }

      if (results.length === 0) {
        throw new Error('لم يُرجع المزود أي صورة.');
      }

      const generationMs = Math.round(performance.now() - generationStartedAt);
      let finalTemperatures: Array<{ device: string; celsius: number; source: string }> = temperatureReadings;
      if (provider.kind === 'local') {
        try {
          const temperatureResponse = await fetch('/api/device/temperature', { cache: 'no-store' });
          if (temperatureResponse.ok) {
            const temperatureData = await temperatureResponse.json() as { readings?: Array<{ device: string; celsius: number; source: string }> };
            finalTemperatures = temperatureData.readings || [];
            setTemperatureReadings(finalTemperatures);
          }
        } catch { /* Sensor readings are optional. */ }
      }
      for (const result of results) {
        result.generationMs = generationMs;
        result.temperatures = finalTemperatures;
        result.deviceLabel = provider.kind === 'local' ? deviceLabel : null;
      }

      setOutputs(results);
      const saved = await saveBlobAsRevision({
        blob: results[0].blob,
        name: `generated_${Date.now()}.png`,
        origin: 'generated',
        isOriginal: true,
        providerId: apiRes.providerId,
        modelName: apiRes.model,
        notes: scenePrompt.slice(0, 120),
        module: 'generation',
        actionLabel: `توليد صورة عبر ${provider.name} (${apiRes.model})`,
        width: results[0].width,
        height: results[0].height,
      });
      setSavedFirstAsset(saved);
      pushToast({ type: 'success', title: 'تم توليد الصورة وحفظها في المشروع' });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      const message = err instanceof Error ? err.message : 'تعذّر إكمال طلب التوليد.';
      setErrorMsg(message);
      pushToast({
        type: 'error',
        title: 'فشل توليد الصورة',
        description: `${message} — تبقى بقية الأقسام (المحرر، التكبير، الطباعة، الترتيب) متاحة للعمل.`,
      });
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-teal-700" />
            <span>توليد الصور بالذكاء الاصطناعي</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            اكتب وصفاً واضحاً مع فصل النص الحرفي، واختر المقاس والنسبة، وراقب المحرك المختار قبل الإرسال.
          </p>
        </div>
        <button
          onClick={() => setModule('providers')}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800"
        >
          <Settings className="w-4 h-4 text-teal-700" />
          <span>إعداد المزودين والمفاتيح</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Form */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-sm font-bold text-slate-900">وصف الصورة (المشهد)</label>
                {speechSupport.supported ? (
                  <button
                    type="button"
                    onClick={toggleVoice}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                      listening
                        ? 'bg-red-100 text-red-700 animate-pulse'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    <span>{listening ? 'إيقاف' : 'إدخال صوتي'}</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">الصوت غير مدعوم بهذا المتصفح</span>
                )}
              </div>
              <textarea
                rows={4}
                value={scenePrompt}
                onChange={(e) => setScenePrompt(e.target.value)}
                placeholder="مثال: خلفية إعلانية فاخرة لمتجر عطور عربية بإضاءة دافئة ودرجات ذهبية مع مساحة فارغة في الوسط…"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handleEnhancePrompt()}
                  disabled={enhancingPrompt || !scenePrompt.trim() || !localProbe?.ollama.reachable}
                  title={
                    localProbe?.ollama.reachable
                      ? 'يترجم ويحسّن الوصف إلى الإنجليزية محلياً باستخدام Ollama'
                      : 'شغّل Ollama المحلي على جهازك لتفعيل الترجمة والتحسين التلقائي'
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 disabled:opacity-50 px-2.5 py-1 text-[11px] font-bold text-teal-900"
                >
                  <Wand2 className={`w-3.5 h-3.5 ${enhancingPrompt ? 'animate-spin' : ''}`} />
                  <span>
                    {enhancingPrompt
                      ? 'جارٍ التحسين…'
                      : localProbe?.ollama.reachable
                        ? 'ترجمة وتحسين الوصف (Ollama المحلي)'
                        : 'تحسين الوصف (يتطلب Ollama)'}
                  </span>
                </button>
                {localProbe?.ollama.reachable && localProbe.ollama.models?.[0] && (
                  <span className="text-[10px] text-emerald-700 font-semibold">
                    متصل: {localProbe.ollama.models[0]}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800">نص حرفي داخل الصورة (اختياري)</label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={smartSeparate}
                    onChange={(e) => setSmartSeparate(e.target.checked)}
                    className="accent-teal-700"
                  />
                  <span>فصل النص الحرفي</span>
                </label>
              </div>
              <input
                type="text"
                value={literalText}
                onChange={(e) => setLiteralText(e.target.value)}
                placeholder='مثال: "عطور اليمامة — خصم 50%" (لا يُترجم)'
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferCleanBg}
                  onChange={(e) => setPreferCleanBg(e.target.checked)}
                  className="accent-teal-700"
                />
                <span>توليد خلفية نظيفة بدون نص ثم إضافة النص العربي داخل المحرر (موصى به)</span>
              </label>
              {preparedPrompt.warnings.map((w, i) => (
                <div key={i} className="text-[11px] text-amber-800 flex items-start gap-1.5 pt-1">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>

            {/* Sizes */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-slate-900">المقاس والنسبة</label>
                <div className="flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
                  <button
                    onClick={() => setSizeMode('preset')}
                    className={`rounded-md px-2.5 py-1 ${sizeMode === 'preset' ? 'bg-white shadow-xs' : 'text-slate-600'}`}
                  >
                    مقاسات جاهزة
                  </button>
                  <button
                    onClick={() => setSizeMode('custom')}
                    className={`rounded-md px-2.5 py-1 ${sizeMode === 'custom' ? 'bg-white shadow-xs' : 'text-slate-600'}`}
                  >
                    مقاس مخصص
                  </button>
                </div>
              </div>

              {sizeMode === 'preset' ? (
                <select
                  value={presetId}
                  onChange={(e) => setPresetId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  {GENERATION_SIZE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — توليد {p.genWidthPx}×{p.genHeightPx} px
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={customW}
                    onChange={(e) => setCustomW(Math.max(1, Number(e.target.value)))}
                    className="rounded-xl border border-slate-300 px-2.5 py-2 text-sm"
                    placeholder="العرض"
                  />
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={customH}
                    onChange={(e) => setCustomH(Math.max(1, Number(e.target.value)))}
                    className="rounded-xl border border-slate-300 px-2.5 py-2 text-sm"
                    placeholder="الارتفاع"
                  />
                  <select
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value as DisplayLengthUnit)}
                    className="rounded-xl border border-slate-300 px-2 py-2 text-sm"
                  >
                    <option value="mm">مم</option>
                    <option value="cm">سم</option>
                    <option value="m">متر</option>
                    <option value="px">بكسل</option>
                  </select>
                </div>
              )}

              <div className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2 border border-slate-200 arabic-numerals-tabular">
                أبعاد التوليد الفعلية: <strong>{selectedSize.genWidthPx}×{selectedSize.genHeightPx} px</strong>
                {' • '}
                مقاس الطباعة المستهدف: {Math.round(selectedSize.printWidthMm)}×{Math.round(selectedSize.printHeightMm)} مم
                {selectedSize.ratioChanged && (
                  <div className="text-amber-700 mt-1">
                    تنبيه: نسبة التوليد تختلف قليلاً عن نسبة المقاس المطلوب ولن تُغيّر بصمت.
                  </div>
                )}
                {selectedSize.note && <div className="text-amber-800 mt-1">{selectedSize.note}</div>}
              </div>
            </div>

            {/* Quality, Source, Routing */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">الجودة</label>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as 'low' | 'medium' | 'high')}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="low">منخفضة (أسرع)</option>
                  <option value="medium">متوسطة</option>
                  <option value="high">عالية (لا تكفي وحدها للمقاسات الضخمة)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">عدد النتائج</label>
                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold"
                >
                  <option value={1}>1 صورة</option>
                  <option value={2}>2 صورتان</option>
                  <option value={4}>4 صور</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المصدر</label>
                <select
                  value={sourceMode}
                  onChange={(e) => setSourceMode(e.target.value as 'auto' | 'local' | 'cloud')}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="auto">تلقائي (المحلي أولاً)</option>
                  <option value="local">محلي فقط</option>
                  <option value="cloud">سحابي</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المزود</label>
                <select
                  value={requestedProviderId}
                  onChange={(e) => setRequestedProviderId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="auto">اختيار تلقائي</option>
                  <option value="cloudflare-workers-ai">Cloudflare Workers AI (FLUX مجاني يومياً)</option>
                  <option value="openai">OpenAI Images</option>
                  <option value="local-sd-webui">Stable Diffusion المحلي</option>
                  <option value="local-sd-cpp">التوليد المحلي المدمج (CUDA / Vulkan / CPU)</option>
                  <option value="custom">مزود مخصص (متوافق مع OpenAI)</option>
                  {preferences.enableTestMockProvider && (
                    <option value="mock-test">موصل اختبار فقط (ليس AI)</option>
                  )}
                </select>
              </div>
            </div>

            {/* Routing explanation before sending */}
            <div
              className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                routing.selectedProvider
                  ? routing.selectedProvider.kind === 'mock-test'
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : 'bg-teal-50/70 border-teal-200 text-teal-950'
                  : 'bg-slate-50 border-slate-300 text-slate-700'
              }`}
            >
              <div className="font-bold">{routing.reason}</div>
              {routing.warnings.map((w, i) => (
                <div key={i} className="text-[11px] flex items-start gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                  <span>{w}</span>
                </div>
              ))}
              {routing.requiresPaidConsent && (
                <label className="flex items-center gap-2 pt-1 font-bold text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={paidConsent}
                    onChange={(e) => setPaidConsent(e.target.checked)}
                    className="accent-amber-700"
                  />
                  <span>أوافق على إرسال هذا الطلب عبر مزود سحابي مدفوع</span>
                </label>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                {errorMsg}
              </div>
            )}

            {generating ? (
              <button
                onClick={handleCancel}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold py-3 text-sm"
              >
                <Square className="w-4 h-4" />
                <span>إلغاء الطلب</span>
              </button>
            ) : (
              <button
                onClick={() => void handleGenerate()}
                disabled={!routing.selectedProvider || routing.requiresPaidConsent}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white font-bold py-3 text-sm transition"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {routing.selectedProvider?.kind === 'mock-test'
                    ? 'إنشاء صورة اختبار فقط'
                    : 'توليد الصورة'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Outputs */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 min-h-[460px] flex flex-col">
            <h2 className="text-base font-bold text-slate-900 mb-4">النتائج</h2>
            {generating && <div className="mb-4 rounded-xl border border-teal-200 bg-teal-50 p-4 space-y-2" role="status" aria-live="polite"><div className="flex justify-between gap-3 text-xs font-semibold text-teal-950"><span>جارٍ التوليد عبر {routing.selectedProvider?.name || 'المزوّد المحدد'}…</span><span className="inline-flex items-center gap-1 tabular-nums"><Clock className="w-3.5 h-3.5" />{(elapsedMs / 1000).toFixed(1)} ث</span></div><div className="generation-progress-track"><div className="generation-progress-indicator" /></div><p className="text-[11px] text-teal-800">يعرض الشريط نشاط الطلب؛ التقدم الرقمي الدقيق يعتمد على ما يكشفه المزود.</p>{activeProviderKind === 'local' && temperatureReadings.length > 0 && <div className="text-[11px] text-slate-700">{temperatureReadings.map((reading) => `${reading.device}: ${reading.celsius}°C`).join(' • ')}</div>}</div>}
            {outputs.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center rounded-xl border-2 border-dashed border-slate-200 p-8 text-slate-500">
                <Sparkles className="w-10 h-10 text-slate-300 mb-3" />
                <p className="text-sm font-semibold text-slate-700">لا توجد نتائج مولّدة بعد</p>
                <p className="text-xs mt-1 max-w-md leading-relaxed">
                  أضف مفتاح API في صفحة المزودين، أو شغّل خادماً محلياً. إذا أردت اختبار مسار الحفظ والتكبير والتحرير بدون مفتاح، يمكنك تفعيل &quot;موصل الاختبار فقط&quot; من صفحة المزودين.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {outputs.map((out, idx) => (
                  <GeneratedResultCard
                    key={idx}
                    output={out}
                    isSaved={Boolean(savedFirstAsset)}
                    onDownload={() =>
                      triggerBlobDownload(
                        out.blob,
                        `${sanitizeFilename(out.providerId)}_${out.width}x${out.height}.png`
                      )
                    }
                    onSendTo={(mod) => setModule(mod)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const GeneratedResultCard: React.FC<{
  output: GenOutput;
  isSaved: boolean;
  onDownload: () => void;
  onSendTo: (mod: 'upscaling' | 'editor' | 'print' | 'background-removal') => void;
}> = ({ output, isSaved, onDownload, onSendTo }) => {
  const url = useBlobUrl(output.blob);
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
      {url && (
        <div className="checkerboard-bg flex items-center justify-center p-4">
          <img src={url} alt="نتيجة التوليد" className="max-h-96 object-contain rounded-lg shadow-xs" />
        </div>
      )}
      <div className="p-4 space-y-3 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-bold text-slate-900">
            {output.providerName} — {output.model}
            {output.isMock && (
              <span className="mr-2 rounded bg-amber-100 text-amber-900 px-2 py-0.5 text-[11px]">
                للاختبار فقط (ليس AI حقيقي)
              </span>
            )}
          </div>
          <div className="text-slate-600 arabic-numerals-tabular">
            {output.width}×{output.height} px
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1.5"><Clock className="w-3.5 h-3.5" />زمن التوليد: {(output.generationMs / 1000).toFixed(1)} ثانية</span>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1.5">المزوّد: {output.providerName} — النموذج: {output.model}</span>
          {output.deviceLabel && <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5" title="اسم العتاد المكتشف، وليس تأكيدًا بأن المحرك استخدم البطاقة فعلًا"><Cpu className="w-3.5 h-3.5" />العتاد المكتشف: {output.deviceLabel}</span>}
          {output.providerId === 'local-sd-cpp' && (output.temperatures?.length ? output.temperatures.map((reading) => <span key={`${reading.device}-${reading.source}`} className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5" title={`مصدر القراءة: ${reading.source}`}><Thermometer className="w-3.5 h-3.5" />{reading.device}: {reading.celsius}°C</span>) : <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-slate-500"><Thermometer className="w-3.5 h-3.5" />مستشعر الحرارة غير متاح</span>)}
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 text-emerald-800 px-3 py-1.5 text-xs font-bold">
            <Save className="w-3.5 h-3.5" />
            {isSaved ? 'محفوظ في المشروع' : 'غير محفوظ'}
          </span>
          <button
            onClick={onDownload}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            تصدير
          </button>
          <button
            onClick={() => onSendTo('upscaling')}
            className="inline-flex items-center gap-1 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 px-3 py-1.5 text-xs font-bold"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            تكبير
          </button>
          <button
            onClick={() => onSendTo('editor')}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 px-3 py-1.5 text-xs font-bold"
          >
            <Type className="w-3.5 h-3.5" />
            تحرير وإضافة نص
          </button>
          <button
            onClick={() => onSendTo('background-removal')}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 px-3 py-1.5 text-xs font-bold"
          >
            <Eraser className="w-3.5 h-3.5" />
            تفريغ الخلفية
          </button>
          <button
            onClick={() => onSendTo('print')}
            className="inline-flex items-center gap-1 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 px-3 py-1.5 text-xs font-bold"
          >
            <Printer className="w-3.5 h-3.5" />
            تجهيز للطباعة
          </button>
        </div>
      </div>
    </div>
  );
};
