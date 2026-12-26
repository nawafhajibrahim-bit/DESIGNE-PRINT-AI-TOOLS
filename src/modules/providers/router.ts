import { PROVIDER_REGISTRY } from './registry';
import type { ProviderDefinition, RoutingDecision, RoutingRequest } from './types';

function checkEligibility(
  provider: ProviderDefinition,
  req: RoutingRequest
): { ok: boolean; reason?: string } {
  if (provider.serviceType !== req.serviceType) {
    return { ok: false, reason: 'نوع الخدمة مختلف.' };
  }
  if (provider.kind === 'mock-test' && !req.enableTestMock) {
    return { ok: false, reason: 'موصل الاختبار معطل افتراضياً.' };
  }
  if (!req.enabledProviderIds.includes(provider.id) && provider.kind !== 'mock-test') {
    return { ok: false, reason: 'المزود معطل من الإعدادات.' };
  }
  if (req.preferredMode === 'local' && provider.kind === 'cloud') {
    return { ok: false, reason: 'تم اختيار الوضع المحلي فقط.' };
  }
  if (req.preferredMode === 'cloud' && provider.kind === 'local') {
    return { ok: false, reason: 'تم اختيار الوضع السحابي فقط.' };
  }
  if (req.requireTransparency && !provider.capabilities.supportsTransparency) {
    return { ok: false, reason: 'لا يدعم الخلفية الشفافة.' };
  }
  if (req.requireBatch && (!provider.capabilities.supportsBatch || (req.batchCount ?? 1) > provider.capabilities.maxBatchSize)) {
    return { ok: false, reason: 'لا يدعم عدد النتائج المطلوب دفعة واحدة.' };
  }
  if (req.requiredSize && provider.capabilities.supportedSizes.length > 0 && !provider.capabilities.supportedSizes.includes(req.requiredSize)) {
    return { ok: false, reason: `لا يدعم المقاس ${req.requiredSize}.` };
  }
  if (provider.capabilities.requiresApiKey && !req.keyStatus[provider.id]?.hasKey) {
    return { ok: false, reason: 'لا يوجد مفتاح API محفوظ في الخادم المحلي.' };
  }
  if (provider.capabilities.requiresAccountId && !req.keyStatus[provider.id]?.hasAccountId) {
    return { ok: false, reason: 'أدخل معرّف حساب Cloudflare (Account ID) من صفحة المزودين.' };
  }
  if (provider.id === 'local-sd-webui' && req.localProbe && !req.localProbe.sdWebUiReachable) {
    return { ok: false, reason: 'خادم Stable Diffusion المحلي غير مشغّل حالياً.' };
  }
  if (provider.id === 'local-sd-cpp' && req.localProbe && !req.localProbe.sdCppInstalled) {
    return { ok: false, reason: 'ثبّت نموذج Stable Diffusion المحلي من صفحة إعداد الجهاز أولاً.' };
  }
  if (provider.id === 'local-comfyui' && req.localProbe && !req.localProbe.comfyUiReachable) {
    return { ok: false, reason: 'خادم ComfyUI المحلي غير مشغّل حالياً.' };
  }
  if (provider.id === 'local-comfyui' && req.serviceType === 'image-generation') {
    return { ok: false, reason: 'متاح للفحص فقط؛ يتطلب ربط Workflow JSON.' };
  }
  if (provider.id === 'local-ollama' && req.localProbe && !req.localProbe.ollamaReachable) {
    return { ok: false, reason: 'خدمة Ollama المحلية غير مشغّلة حالياً.' };
  }
  return { ok: true };
}

export function routeProvider(req: RoutingRequest): RoutingDecision {
  const candidates = PROVIDER_REGISTRY.filter((p) => p.serviceType === req.serviceType);
  const rejectedProviders: RoutingDecision['rejectedProviders'] = [];
  const warnings: string[] = [];

  // Explicit provider selection
  if (req.requestedProviderId && req.requestedProviderId !== 'auto') {
    const chosen = candidates.find((p) => p.id === req.requestedProviderId);
    if (!chosen) {
      return {
        selectedProvider: null,
        reason: 'المزود المحدد غير موجود.',
        warnings,
        requiresPaidConsent: false,
        rejectedProviders,
      };
    }
    const check = checkEligibility(chosen, {
      ...req,
      preferredMode: 'auto', // Explicit pick overrides mode filter
    });
    if (!check.ok) {
      rejectedProviders.push({ providerId: chosen.id, name: chosen.name, reason: check.reason || 'غير متوافق' });
      return {
        selectedProvider: null,
        reason: `تعذّر استخدام ${chosen.name}: ${check.reason}`,
        warnings,
        requiresPaidConsent: false,
        rejectedProviders,
      };
    }
    const requiresPaidConsent = chosen.capabilities.mayIncurCost && !req.allowPaid;
    if (chosen.capabilities.mayIncurCost) {
      warnings.push('هذا المزود السحابي قد يترتب عليه استهلاك رصيد/تكلفة لدى مزود الخدمة.');
    }
    if (chosen.kind === 'mock-test') {
      warnings.push('تحذير: موصل اختبار فقط — النتيجة ليست توليداً حقيقياً بالذكاء الاصطناعي.');
    }
    return {
      selectedProvider: chosen,
      reason: `تم اختيار "${chosen.name}" يدوياً وهو متوافق مع المطلوب.`,
      warnings,
      requiresPaidConsent,
      rejectedProviders,
    };
  }

  // Auto routing: prefer free local providers first, never silently jump to paid without warning/consent
  const eligible: ProviderDefinition[] = [];
  for (const p of candidates) {
    if (p.kind === 'mock-test') continue; // Never auto-pick mock!
    const check = checkEligibility(p, req);
    if (check.ok) eligible.push(p);
    else rejectedProviders.push({ providerId: p.id, name: p.name, reason: check.reason || 'غير متوافق' });
  }

  if (eligible.length === 0) {
    return {
      selectedProvider: null,
      reason:
        req.serviceType === 'image-generation'
          ? 'لا يوجد مزود توليد صور جاهز حالياً (لا خادم محلي مشغّل ولا مفتاح API محفوظ). يمكنك إضافة مفتاح من صفحة المزودين، أو استخدام وضع الاختبار المعلّم صراحةً، أو متابعة العمل في المحرر والتكبير والطباعة.'
          : 'لا يوجد مزود متوافق متاح حالياً.',
      warnings,
      requiresPaidConsent: false,
      rejectedProviders,
    };
  }

  // Sort: local free first, then browser, then free-quota cloud, then paid cloud
  eligible.sort((a, b) => {
    const score = (p: ProviderDefinition) =>
      p.kind === 'local' ? 0 : p.kind === 'browser' ? 1 : p.capabilities.mayIncurCost ? 3 : 2;
    return score(a) - score(b);
  });

  const best = eligible[0];
  const requiresPaidConsent = best.capabilities.mayIncurCost && !req.allowPaid;
  if (best.capabilities.mayIncurCost) {
    warnings.push('الاختيار التلقائي وجد مزوداً سحابياً مدفوعاً فقط — لن يُرسل الطلب قبل موافقتك.');
  }

  return {
    selectedProvider: best,
    reason:
      best.kind === 'local'
        ? `الاختيار التلقائي: "${best.name}" لأنه محلي ومجاني وجاهز على جهازك.`
        : `الاختيار التلقائي: "${best.name}" لأن الخادم المحلي غير متاح حالياً وهذا المزود مهيأ بمفتاح.`,
    warnings,
    requiresPaidConsent,
    rejectedProviders,
  };
}
