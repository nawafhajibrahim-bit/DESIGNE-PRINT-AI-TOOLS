import type { ServerProviderKeyMeta } from './types';

export interface LocalProbeResponse {
  sdWebUi: { reachable: boolean; status: number | null; url: string };
  comfyUi: { reachable: boolean; status: number | null; url: string };
  ollama: { reachable: boolean; status: number | null; url: string; models?: string[] };
  sdCppInstalled?: boolean;
}

export async function fetchProviderKeyStatus(): Promise<Record<string, ServerProviderKeyMeta>> {
  const resp = await fetch('/api/providers/status', { cache: 'no-store' });
  if (!resp.ok) throw new Error('تعذّر قراءة حالة المزودين من الخادم المحلي.');
  const data = await resp.json();
  return data.providers ?? {};
}

export async function saveProviderApiKey(
  providerId: string,
  apiKey: string
): Promise<{ providerId: string; hasKey: boolean; storageNote: string }> {
  const resp = await fetch('/api/providers/key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ providerId, apiKey }),
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || 'تعذّر حفظ المفتاح.');
  return data;
}

export async function saveProviderSettings(
  providerId: string,
  settings: { accountId?: string; baseUrl?: string; model?: string }
): Promise<void> {
  const resp = await fetch('/api/providers/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ providerId, ...settings }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || 'تعذّر حفظ إعدادات المزود.');
}

export async function removeProviderApiKey(providerId: string): Promise<void> {
  const resp = await fetch(`/api/providers/key/${encodeURIComponent(providerId)}`, {
    method: 'DELETE',
  });
  if (!resp.ok) throw new Error('تعذّر حذف المفتاح.');
}

export async function testProviderConnection(
  providerId: string,
  baseUrl?: string,
  accountId?: string
): Promise<{ ok: boolean; message: string }> {
  const resp = await fetch('/api/providers/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ providerId, baseUrl, accountId }),
  });
  const data = await resp.json();
  if (!resp.ok) return { ok: false, message: data.error || 'فشل اختبار الاتصال.' };
  return data;
}

export async function enhancePromptWithOllama(params: {
  prompt: string;
  model?: string;
  preferCleanBackground?: boolean;
}): Promise<{ enhancedPrompt: string; model: string }> {
  const resp = await fetch('/api/ai/enhance-prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || 'تعذّر تحسين الوصف عبر Ollama.');
  return data;
}

export interface StockSearchItem {
  id: string;
  source: 'openverse' | 'wikimedia';
  title: string;
  thumbnailUrl: string;
  imageUrl: string;
  width: number | null;
  height: number | null;
  license: string;
  licenseUrl: string;
  creator: string | null;
  sourceUrl: string;
  providerLabel: string;
}

export async function searchFreeStockImages(params: {
  source: 'openverse' | 'wikimedia';
  query: string;
  commercialOnly?: boolean;
  page?: number;
}): Promise<{ source: string; items: StockSearchItem[]; total: number }> {
  const qs = new URLSearchParams({
    source: params.source,
    q: params.query,
    commercialOnly: params.commercialOnly === false ? 'false' : 'true',
    page: String(params.page || 1),
  });
  const resp = await fetch(`/api/stock/search?${qs.toString()}`, { cache: 'no-store' });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || 'تعذّر البحث عن الصور.');
  return data;
}

export async function downloadStockImageViaProxy(
  url: string
): Promise<{ b64: string; mimeType: string; sizeBytes: number }> {
  const resp = await fetch('/api/stock/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || 'تعذّر تنزيل الصورة.');
  return data;
}

export async function probeLocalAiServers(): Promise<LocalProbeResponse> {
  const resp = await fetch('/api/local-ai/probe', { cache: 'no-store' });
  if (!resp.ok) throw new Error('تعذّر فحص الخوادم المحلية.');
  return resp.json();
}

export interface GeneratedImageItem {
  b64: string | null;
  url: string | null;
  mimeType: string;
  width: number;
  height: number;
}

export async function callGenerateImageApi(
  payload: {
    providerId: string;
    prompt: string;
    negativePrompt?: string;
    width: number;
    height: number;
    model?: string;
    quality?: 'low' | 'medium' | 'high';
    count?: number;
    baseUrl?: string;
  },
  signal?: AbortSignal
): Promise<{ providerId: string; model: string; isMock: boolean; images: GeneratedImageItem[] }> {
  const resp = await fetch('/api/ai/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `تعذّر التوليد (رمز الحالة ${resp.status}).`);
  }
  return data;
}
