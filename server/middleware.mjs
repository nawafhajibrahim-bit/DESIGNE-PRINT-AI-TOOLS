import dns from 'node:dns/promises';
import net from 'node:net';
import { getApiKey, getProviderConfigMeta, getProviderSetting, setApiKey, deleteApiKey, setProviderSettings } from './secrets.mjs';
import { inspectHardware, inspectTemperatures } from './hardware.mjs';
import {
  cancelLocalAiInstall,
  ensureLocalAiEngine,
  getActiveModelMeta,
  getLocalAiInstallStatus,
  selectBestLocalAiPlan,
  setActiveLocalSelection,
  startLocalAiInstall,
} from './local-ai-installer.mjs';

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB limit for JSON control requests
const MAX_STOCK_DOWNLOAD_BYTES = 20 * 1024 * 1024; // 20 MB cap for imported stock photos
const STUDIO_USER_AGENT = 'AIPrintStudio/1.0 (https://localhost; local print design app)';

function detectImageMimeFromBase64(b64) {
  if (typeof b64 !== 'string') return 'image/png';
  const prefix = b64.slice(0, 12);
  if (prefix.startsWith('/9j/')) return 'image/jpeg';
  if (prefix.startsWith('iVBOR')) return 'image/png';
  if (prefix.startsWith('UklGR')) return 'image/webp';
  return 'image/png';
}

function isPrivateOrReservedIp(ip) {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) return true;
    if (lower.startsWith('::ffff:')) return isPrivateOrReservedIp(lower.slice(7));
    return false;
  }
  return true;
}

async function isSafePublicHttpsUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
    if (net.isIP(host)) return !isPrivateOrReservedIp(host);
    const records = await dns.lookup(host, { all: true });
    if (records.length === 0) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

async function probeOllamaEndpoint(baseUrl) {
  if (!isSafeLocalOrHttpsUrl(baseUrl)) {
    return { reachable: false, status: null, url: baseUrl, models: [] };
  }
  const url = `${baseUrl.replace(/\/+$/, '')}/api/tags`;
  try {
    const resp = await fetchWithTimeout(url, { method: 'GET' }, 2500);
    if (!resp.ok) return { reachable: false, status: resp.status, url, models: [] };
    const data = await resp.json().catch(() => ({}));
    const models = Array.isArray(data.models)
      ? data.models.map((m) => String(m?.name || '')).filter(Boolean)
      : [];
    return { reachable: true, status: resp.status, url, models };
  } catch {
    return { reachable: false, status: null, url, models: [] };
  }
}

function stripHtmlTags(input) {
  return String(input || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('حجم الطلب يتجاوز الحد المسموح'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('بيانات JSON غير صالحة'));
      }
    });
    req.on('error', reject);
  });
}

function isSafeLocalOrHttpsUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol === 'https:') return true;
    if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function probeLocalEndpoint(baseUrl, pathSuffix = '/') {
  if (!isSafeLocalOrHttpsUrl(baseUrl)) {
    return { reachable: false, error: 'عنوان غير مسموح به' };
  }
  const url = `${baseUrl.replace(/\/+$/, '')}${pathSuffix}`;
  try {
    const resp = await fetchWithTimeout(url, { method: 'GET' }, 2500);
    return { reachable: resp.ok, status: resp.status, url };
  } catch {
    return { reachable: false, status: null, url };
  }
}

async function handleTestProvider(body) {
  const { providerId, baseUrl } = body;
  if (providerId === 'openai') {
    const key = getApiKey('openai');
    if (!key) return { ok: false, message: 'لا يوجد مفتاح API محفوظ لـ OpenAI.' };
    try {
      const resp = await fetchWithTimeout('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      }, 10000);
      if (resp.status === 401) {
        return { ok: false, message: 'مفتاح API غير صالح أو منتهي الصلاحية (401). تحقق من المفتاح ثم أعد المحاولة.' };
      }
      if (!resp.ok) {
        return { ok: false, message: `تعذّر الاتصال بخدمة OpenAI (رمز الحالة ${resp.status}).` };
      }
      return { ok: true, message: 'تم الاتصال بنجاح بحساب OpenAI.' };
    } catch {
      return { ok: false, message: 'انقطع الاتصال أو تعذّر الوصول إلى api.openai.com. تحقق من الإنترنت.' };
    }
  }

  if (providerId === 'cloudflare-workers-ai') {
    const key = getApiKey('cloudflare-workers-ai');
    const accountId = String(body.accountId || getProviderSetting('cloudflare-workers-ai', 'accountId') || '').trim();
    if (!key) return { ok: false, message: 'لا يوجد رمز API محفوظ لـ Cloudflare Workers AI.' };
    if (!accountId || !/^[a-f0-9]{16,64}$/i.test(accountId)) {
      return { ok: false, message: 'أدخل معرّف حساب Cloudflare (Account ID) الصحيح أولاً.' };
    }
    try {
      const resp = await fetchWithTimeout(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/models/search?per_page=1`,
        { headers: { Authorization: `Bearer ${key}` } },
        10000
      );
      if (resp.status === 401 || resp.status === 403) {
        return { ok: false, message: `رمز Cloudflare غير صالح أو ينقصه إذن Workers AI (${resp.status}).` };
      }
      if (!resp.ok) {
        return { ok: false, message: `تعذّر الاتصال بـ Cloudflare Workers AI (رمز ${resp.status}).` };
      }
      return { ok: true, message: 'تم الاتصال بنجاح بحساب Cloudflare Workers AI — جاهز لتوليد FLUX.1 schnell (حصة يومية مجانية).' };
    } catch {
      return { ok: false, message: 'تعذّر الوصول إلى api.cloudflare.com. تحقق من اتصال الإنترنت.' };
    }
  }

  if (providerId === 'custom') {
    const target = String(baseUrl || getProviderSetting('custom', 'baseUrl') || '').trim();
    if (!target || !isSafeLocalOrHttpsUrl(target)) {
      return { ok: false, message: 'أدخل عنوان HTTPS صالحاً أو عنواناً محلياً (localhost / 127.0.0.1).' };
    }
    const key = getApiKey('custom');
    const headers = key ? { Authorization: `Bearer ${key}` } : {};
    try {
      const resp = await fetchWithTimeout(`${target.replace(/\/+$/, '')}/models`, { headers }, 8000);
      if (resp.status === 401 || resp.status === 403) {
        return { ok: false, message: `المزود المخصص رفض المفتاح (${resp.status}).` };
      }
      return resp.ok
        ? { ok: true, message: 'تم الوصول إلى المزود المخصص بنجاح.' }
        : { ok: false, message: `استجاب المزود المخصص بحالة غير متوقعة (${resp.status}).` };
    } catch {
      return { ok: false, message: 'تعذّر الاتصال بالعنوان المحدد.' };
    }
  }

  if (providerId === 'local-sd-webui') {
    const url = String(baseUrl || process.env.LOCAL_SD_URL || 'http://127.0.0.1:7860');
    const res = await probeLocalEndpoint(url, '/sdapi/v1/sd-models');
    return res.reachable
      ? { ok: true, message: 'تم اكتشاف خادم Stable Diffusion المحلي بنجاح.' }
      : { ok: false, message: 'الخادم المحلي غير مشغّل حالياً على المنفذ المحدد (7860 افتراضياً).' };
  }

  if (providerId === 'local-comfyui') {
    const url = String(baseUrl || process.env.LOCAL_COMFYUI_URL || 'http://127.0.0.1:8188');
    const res = await probeLocalEndpoint(url, '/system_stats');
    return res.reachable
      ? { ok: true, message: 'تم اكتشاف ComfyUI المحلي بنجاح.' }
      : { ok: false, message: 'خادم ComfyUI المحلي غير مشغّل حالياً (8188 افتراضياً).' };
  }

  if (providerId === 'local-ollama') {
    const url = String(baseUrl || process.env.LOCAL_OLLAMA_URL || 'http://127.0.0.1:11434');
    const res = await probeOllamaEndpoint(url);
    if (!res.reachable) {
      return { ok: false, message: 'خدمة Ollama المحلية غير مشغّلة حالياً (11434 افتراضياً).' };
    }
    return res.models.length > 0
      ? { ok: true, message: `تم اكتشاف Ollama المحلي (${res.models.length} نموذج): ${res.models.slice(0, 4).join('، ')}` }
      : { ok: true, message: 'تم اكتشاف Ollama المحلي لكن لا توجد نماذج منزّلة بعد. نفّذ ollama pull llama3.2 مثلاً.' };
  }
  if (providerId === 'local-sd-cpp') {
    const install = getLocalAiInstallStatus();
    if (install.status !== 'ready') return { ok: false, message: 'النموذج المحلي المضمّن غير مثبّت بعد. ثبّته من صفحة إعداد الذكاء الاصطناعي المحلي.' };
    const engine = await probeLocalEndpoint('http://127.0.0.1:8368', '/sdapi/v1/options');
    return engine.reachable
      ? { ok: true, message: `النموذج ${install.model} مثبت والمحرك يعمل الآن محلياً.` }
      : { ok: true, message: `النموذج ${install.model} مثبت وجاهز؛ سيبدأ المحرك المحلي تلقائياً عند أول توليد.` };
  }

  if (providerId === 'mock-test') {
    return { ok: true, message: 'موصل اختبار محلي فقط — لا يتصل بأي خدمة ذكاء اصطناعي حقيقية.' };
  }

  return { ok: false, message: 'هذا المزود يتطلب إعداداً إضافياً غير مفعل في هذه النسخة.' };
}

async function handleGenerateImage(body) {
  const { providerId, prompt, negativePrompt, width, height, model, quality, baseUrl, count, seed } = body;

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return { status: 400, payload: { error: 'يرجى كتابة وصف واضح للصورة قبل التوليد.' } };
  }

  if (providerId === 'cloudflare-workers-ai') {
    const key = getApiKey('cloudflare-workers-ai');
    const accountId = String(body.accountId || getProviderSetting('cloudflare-workers-ai', 'accountId') || '').trim();
    if (!key || !accountId) {
      return {
        status: 401,
        payload: { error: 'أضف رمز API ومعرّف حساب Cloudflare (Account ID) من صفحة المزودين والإعدادات.' },
      };
    }
    const chosenModel = '@cf/black-forest-labs/flux-1-schnell';
    const steps = quality === 'high' ? 8 : quality === 'medium' ? 6 : 4;
    const payloadBody = {
      prompt: prompt.trim().slice(0, 2048),
      steps,
      ...(Number.isFinite(Number(seed)) && seed !== '' && seed !== undefined ? { seed: Math.trunc(Number(seed)) } : {}),
    };
    try {
      const resp = await fetchWithTimeout(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${chosenModel}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payloadBody),
        },
        120000
      );
      const data = await resp.json().catch(() => ({}));
      if (resp.status === 401 || resp.status === 403) {
        return { status: resp.status, payload: { error: 'رمز Cloudflare غير صالح أو لا يملك صلاحية Workers AI.' } };
      }
      if (resp.status === 429) {
        return { status: 429, payload: { error: 'تم تجاوز الحصة اليومية المجانية لـ Cloudflare Workers AI (تتجدد عند 00:00 UTC).' } };
      }
      const b64 = data?.result?.image;
      if (!resp.ok || !b64) {
        const cfErr = Array.isArray(data?.errors) && data.errors[0]?.message ? data.errors[0].message : null;
        return {
          status: resp.status >= 400 ? resp.status : 502,
          payload: { error: cfErr || `فشل التوليد عبر Cloudflare Workers AI (رمز ${resp.status}).` },
        };
      }
      return {
        status: 200,
        payload: {
          providerId: 'cloudflare-workers-ai',
          model: 'flux-1-schnell',
          isMock: false,
          images: [{
            b64,
            url: null,
            mimeType: detectImageMimeFromBase64(b64),
            width: 1024,
            height: 1024,
          }],
        },
      };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { status: 504, payload: { error: 'انتهت مهلة الاتصال بـ Cloudflare Workers AI. أعد المحاولة.' } };
      }
      return { status: 502, payload: { error: 'تعذّر الاتصال بخدمة Cloudflare Workers AI. تحقق من اتصال الإنترنت.' } };
    }
  }

  if (providerId === 'custom') {
    const target = String(baseUrl || getProviderSetting('custom', 'baseUrl') || '').trim();
    if (!target || !isSafeLocalOrHttpsUrl(target)) {
      return { status: 400, payload: { error: 'أدخل عنوان المزود المخصص (HTTPS أو محلي) من صفحة المزودين والإعدادات.' } };
    }
    const key = getApiKey('custom');
    const chosenModel = String(model || getProviderSetting('custom', 'model') || 'default').trim();
    const size = `${Number(width) || 1024}x${Number(height) || 1024}`;
    const n = Math.min(Math.max(Number(count) || 1, 1), 4);
    try {
      const resp = await fetchWithTimeout(
        `${target.replace(/\/+$/, '')}/images/generations`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(key ? { Authorization: `Bearer ${key}` } : {}),
          },
          body: JSON.stringify({
            model: chosenModel,
            prompt: prompt.trim(),
            size,
            n,
          }),
        },
        120000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return {
          status: resp.status,
          payload: { error: data?.error?.message || `فشل التوليد عبر المزود المخصص (رمز ${resp.status}).` },
        };
      }
      const images = (data.data || []).map((item) => ({
        b64: item.b64_json || null,
        url: item.url || null,
        mimeType: item.b64_json ? detectImageMimeFromBase64(item.b64_json) : 'image/png',
        width: Number(width) || 1024,
        height: Number(height) || 1024,
      }));
      return {
        status: 200,
        payload: { providerId: 'custom', model: chosenModel, isMock: false, images },
      };
    } catch {
      return { status: 502, payload: { error: 'تعذّر الاتصال بالمزود المخصص.' } };
    }
  }

  if (providerId === 'openai') {
    const key = getApiKey('openai');
    if (!key) {
      return {
        status: 401,
        payload: { error: 'لا يوجد مفتاح API لـ OpenAI. أضفه من صفحة المزودين والإعدادات.' },
      };
    }
    const chosenModel = model || 'gpt-image-1';
    const size = width === height ? '1024x1024' : width > height ? '1536x1024' : '1024x1536';
    const mappedQuality =
      chosenModel === 'gpt-image-1'
        ? quality === 'high' ? 'high' : quality === 'medium' ? 'medium' : 'low'
        : quality === 'high' ? 'hd' : 'standard';
    const n = Math.min(Math.max(Number(count) || 1, 1), 4);
    try {
      const resp = await fetchWithTimeout(
        'https://api.openai.com/v1/images/generations',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: chosenModel,
            prompt: prompt.trim(),
            size,
            quality: mappedQuality,
            n,
            ...(chosenModel === 'dall-e-3' ? { response_format: 'b64_json' } : {}),
          }),
        },
        120000
      );
      const data = await resp.json().catch(() => ({}));
      if (resp.status === 401) {
        return { status: 401, payload: { error: 'مفتاح OpenAI غير صالح أو منتهي الصلاحية.' } };
      }
      if (!resp.ok) {
        return {
          status: resp.status,
          payload: { error: data?.error?.message || `فشل طلب التوليد (رمز ${resp.status}).` },
        };
      }
      const images = (data.data || []).map((item) => ({
        b64: item.b64_json || null,
        url: item.url || null,
        mimeType: 'image/png',
        width: Number(size.split('x')[0]),
        height: Number(size.split('x')[1]),
      }));
      return {
        status: 200,
        payload: {
          providerId: 'openai',
          model: chosenModel,
          isMock: false,
          images,
        },
      };
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { status: 504, payload: { error: 'انتهت مهلة الاتصال بمزود الصور. أعد المحاولة.' } };
      }
      return { status: 502, payload: { error: 'تعذّر الاتصال بخدمة OpenAI. تحقق من اتصال الإنترنت.' } };
    }
  }

  if (providerId === 'local-sd-cpp') {
    try {
      const started = await ensureLocalAiEngine();
      const activeModel = started?.model || getActiveModelMeta();
      const maxDim = activeModel.maxDimension || 768;
      const clampedW = Math.min(Number(width) || activeModel.defaultDimension || 512, maxDim);
      const clampedH = Math.min(Number(height) || activeModel.defaultDimension || 512, maxDim);
      const steps = activeModel.id === 'sdxl-turbo'
        ? (quality === 'high' ? 4 : quality === 'medium' ? 3 : 2)
        : (quality === 'high' ? Math.max(activeModel.defaultSteps, 26) : quality === 'medium' ? activeModel.defaultSteps : 12);
      const resp = await fetchWithTimeout('http://127.0.0.1:8368/sdapi/v1/txt2img', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          ...(negativePrompt && activeModel.id !== 'sdxl-turbo' ? { negative_prompt: String(negativePrompt).trim() } : {}),
          width: clampedW,
          height: clampedH,
          steps,
          cfg_scale: activeModel.cfgScale ?? 7,
        }),
      }, 300000);
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return { status: resp.status, payload: { error: data?.error || `فشل التوليد المحلي (${resp.status}).` } };
      return {
        status: 200,
        payload: {
          providerId: 'local-sd-cpp',
          model: `${activeModel.name} (${started?.engine?.shortLabel || 'local'})`,
          isMock: false,
          images: (data.images || []).slice(0, 1).map((b64) => ({
            b64,
            url: null,
            mimeType: detectImageMimeFromBase64(b64),
            width: clampedW,
            height: clampedH,
          })),
        },
      };
    } catch (err) {
      return { status: 503, payload: { error: err instanceof Error ? err.message : 'تعذر تشغيل المحرك المحلي.' } };
    }
  }

  if (providerId === 'local-sd-webui') {
    const target = String(baseUrl || process.env.LOCAL_SD_URL || 'http://127.0.0.1:7860');
    if (!isSafeLocalOrHttpsUrl(target)) {
      return { status: 400, payload: { error: 'عنوان الخادم المحلي غير صالح.' } };
    }
    try {
      const resp = await fetchWithTimeout(
        `${target.replace(/\/+$/, '')}/sdapi/v1/txt2img`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: prompt.trim(),
            ...(negativePrompt ? { negative_prompt: String(negativePrompt).trim() } : {}),
            width: Number(width) || 512,
            height: Number(height) || 512,
            steps: quality === 'high' ? 30 : quality === 'medium' ? 20 : 12,
          }),
        },
        180000
      );
      if (!resp.ok) {
        return { status: resp.status, payload: { error: `فشل التوليد عبر الخادم المحلي (${resp.status}).` } };
      }
      const data = await resp.json();
      const images = (data.images || []).slice(0, 4).map((b64) => ({
        b64,
        url: null,
        mimeType: detectImageMimeFromBase64(b64),
        width: Number(width) || 512,
        height: Number(height) || 512,
      }));
      return {
        status: 200,
        payload: {
          providerId: 'local-sd-webui',
          model: model || 'sd-local',
          isMock: false,
          images,
        },
      };
    } catch {
      return {
        status: 503,
        payload: { error: 'الخادم المحلي غير متاح حالياً. تأكد من تشغيله من صفحة إعداد الذكاء المحلي.' },
      };
    }
  }

  return {
    status: 400,
    payload: {
      error: 'هذا المزود غير مهيأ لتوليد الصور الحقيقية عبر الخادم الوسيط. اختر مزوداً سحابياً بمفتاح أو خادماً محلياً.',
    },
  };
}

async function handleEnhancePrompt(body) {
  const rawPrompt = String(body.prompt || '').trim();
  if (!rawPrompt) {
    return { status: 400, payload: { error: 'اكتب وصفاً أولاً قبل التحسين.' } };
  }
  const baseUrl = String(body.baseUrl || process.env.LOCAL_OLLAMA_URL || 'http://127.0.0.1:11434').trim();
  if (!isSafeLocalOrHttpsUrl(baseUrl)) {
    return { status: 400, payload: { error: 'عنوان Ollama غير صالح.' } };
  }
  const probe = await probeOllamaEndpoint(baseUrl);
  if (!probe.reachable) {
    return { status: 503, payload: { error: 'خدمة Ollama المحلية غير مشغّلة حالياً على جهازك.' } };
  }
  const chosenModel = String(body.model || probe.models[0] || '').trim();
  if (!chosenModel) {
    return { status: 400, payload: { error: 'لا يوجد نموذج منزّل داخل Ollama. نفّذ ollama pull llama3.2 مثلاً.' } };
  }
  const cleanBg = body.preferCleanBackground !== false;
  const systemInstruction = [
    'You are an expert prompt engineer for commercial print and advertising image generation.',
    'Translate and refine the user request into a concise, vivid, photorealistic or graphic-design English image prompt.',
    'Return ONLY the final prompt text with no quotes, no preamble, and no explanations.',
    cleanBg ? 'Ensure clean negative space for typography and explicitly avoid text, letters, logos, or watermarks.' : 'Preserve any text inside quotes verbatim without translating it.',
  ].join(' ');
  try {
    const resp = await fetchWithTimeout(
      `${baseUrl.replace(/\/+$/, '')}/api/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: chosenModel,
          system: systemInstruction,
          prompt: rawPrompt,
          stream: false,
        }),
      },
      60000
    );
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.response) {
      return { status: resp.status || 502, payload: { error: data.error || 'تعذّر تحسين الوصف عبر Ollama.' } };
    }
    return {
      status: 200,
      payload: { enhancedPrompt: String(data.response).trim(), model: chosenModel },
    };
  } catch {
    return { status: 504, payload: { error: 'انتهت مهلة الاتصال بـ Ollama المحلي.' } };
  }
}

async function handleStockSearch(urlObj) {
  const source = urlObj.searchParams.get('source') === 'wikimedia' ? 'wikimedia' : 'openverse';
  const query = String(urlObj.searchParams.get('q') || '').trim();
  const commercialOnly = urlObj.searchParams.get('commercialOnly') !== 'false';
  const page = Math.max(1, Math.min(Number(urlObj.searchParams.get('page') || 1), 10));

  if (!query) {
    return { status: 400, payload: { error: 'اكتب كلمة بحث للصور المجانية.' } };
  }

  try {
    if (source === 'openverse') {
      const apiUrl = new URL('https://api.openverse.org/v1/images/');
      apiUrl.searchParams.set('q', query);
      apiUrl.searchParams.set('page_size', '12');
      apiUrl.searchParams.set('page', String(page));
      if (commercialOnly) apiUrl.searchParams.set('license_type', 'commercial');

      const resp = await fetchWithTimeout(
        apiUrl.toString(),
        { headers: { 'User-Agent': STUDIO_USER_AGENT, Accept: 'application/json' } },
        15000
      );
      if (resp.status === 429) {
        return { status: 429, payload: { error: 'تم الوصول لحد الطلبات المؤقت في Openverse. انتظر قليلاً ثم أعد المحاولة.' } };
      }
      if (!resp.ok) {
        return { status: resp.status, payload: { error: `تعذّر البحث في Openverse (رمز ${resp.status}).` } };
      }
      const data = await resp.json();
      const items = (Array.isArray(data.results) ? data.results : [])
        .filter((r) => typeof r?.url === 'string' && r.url.startsWith('https://'))
        .map((r) => ({
          id: `openverse-${r.id}`,
          source: 'openverse',
          title: String(r.title || 'صورة بدون عنوان').slice(0, 120),
          thumbnailUrl: typeof r.thumbnail === 'string' && r.thumbnail.startsWith('https://') ? r.thumbnail : r.url,
          imageUrl: r.url,
          width: Number(r.width) || null,
          height: Number(r.height) || null,
          license: String(r.license || 'unknown').toUpperCase(),
          licenseUrl: typeof r.license_url === 'string' && r.license_url.startsWith('https://') ? r.license_url : 'https://openverse.org/about',
          creator: r.creator ? String(r.creator) : null,
          sourceUrl: typeof r.foreign_landing_url === 'string' && r.foreign_landing_url.startsWith('https://') ? r.foreign_landing_url : r.url,
          providerLabel: String(r.provider || r.source || 'Openverse'),
        }));
      return { status: 200, payload: { source: 'openverse', items, total: Number(data.result_count) || items.length } };
    }

    // Wikimedia Commons
    const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
    apiUrl.searchParams.set('action', 'query');
    apiUrl.searchParams.set('generator', 'search');
    apiUrl.searchParams.set('gsrnamespace', '6');
    apiUrl.searchParams.set('gsrlimit', '12');
    apiUrl.searchParams.set('gsroffset', String((page - 1) * 12));
    apiUrl.searchParams.set('gsrsearch', `${query} filetype:bitmap`);
    apiUrl.searchParams.set('prop', 'imageinfo');
    apiUrl.searchParams.set('iiprop', 'url|size|mime|extmetadata');
    apiUrl.searchParams.set('iiurlwidth', '640');
    apiUrl.searchParams.set('format', 'json');

    const resp = await fetchWithTimeout(
      apiUrl.toString(),
      { headers: { 'User-Agent': STUDIO_USER_AGENT, Accept: 'application/json' } },
      15000
    );
    if (!resp.ok) {
      return { status: resp.status, payload: { error: `تعذّر البحث في Wikimedia Commons (رمز ${resp.status}).` } };
    }
    const data = await resp.json();
    const pages = Object.values(data?.query?.pages || {});
    const items = pages
      .map((p) => {
        const info = Array.isArray(p?.imageinfo) ? p.imageinfo[0] : null;
        if (!info || !info.url || !String(info.url).startsWith('https://')) return null;
        if (!String(info.mime || '').startsWith('image/')) return null;
        const meta = info.extmetadata || {};
        const license = stripHtmlTags(meta.LicenseShortName?.value || meta.UsageTerms?.value || 'راجع صفحة الملف');
        const licenseUrl = meta.LicenseUrl?.value && String(meta.LicenseUrl.value).startsWith('https://')
          ? String(meta.LicenseUrl.value)
          : String(info.descriptionurl || 'https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia');
        const creator = stripHtmlTags(meta.Artist?.value || '') || null;
        return {
          id: `wikimedia-${p.pageid}`,
          source: 'wikimedia',
          title: String(p.title || 'File').replace(/^File:/i, '').slice(0, 120),
          thumbnailUrl: typeof info.thumburl === 'string' && info.thumburl.startsWith('https://') ? info.thumburl : info.url,
          imageUrl: String(info.url),
          width: Number(info.width) || null,
          height: Number(info.height) || null,
          license: license.slice(0, 40),
          licenseUrl,
          creator: creator ? creator.slice(0, 80) : null,
          sourceUrl: typeof info.descriptionurl === 'string' && info.descriptionurl.startsWith('https://') ? info.descriptionurl : String(info.url),
          providerLabel: 'Wikimedia Commons',
        };
      })
      .filter(Boolean);
    return { status: 200, payload: { source: 'wikimedia', items, total: items.length } };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { status: 504, payload: { error: 'انتهت مهلة البحث. تحقق من الإنترنت وحاول مجدداً.' } };
    }
    return { status: 502, payload: { error: 'تعذّر الاتصال بخدمة البحث عن الصور.' } };
  }
}

async function handleStockDownload(body) {
  let targetUrl = String(body.url || '').trim();
  if (!targetUrl.startsWith('https://')) {
    return { status: 400, payload: { error: 'رابط الصورة يجب أن يكون بصيغة HTTPS صالحة.' } };
  }

  for (let redirects = 0; redirects < 4; redirects++) {
    const safe = await isSafePublicHttpsUrl(targetUrl);
    if (!safe) {
      return { status: 400, payload: { error: 'عنوان الصورة غير مسموح به لأسباب أمنية.' } };
    }
    const resp = await fetchWithTimeout(
      targetUrl,
      {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': STUDIO_USER_AGENT },
      },
      30000
    );
    if (resp.status >= 300 && resp.status < 400) {
      const nextLoc = resp.headers.get('location');
      if (!nextLoc) return { status: 502, payload: { error: 'تحويل رابط غير صالح.' } };
      targetUrl = new URL(nextLoc, targetUrl).toString();
      continue;
    }
    if (!resp.ok) {
      return { status: resp.status, payload: { error: `تعذّر تنزيل الصورة (رمز ${resp.status}).` } };
    }
    const contentType = String(resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!contentType.startsWith('image/')) {
      return { status: 400, payload: { error: 'الرابط لا يعيد ملف صورة صالحاً.' } };
    }
    const contentLength = Number(resp.headers.get('content-length') || 0);
    if (contentLength > MAX_STOCK_DOWNLOAD_BYTES) {
      return { status: 413, payload: { error: 'حجم الصورة يتجاوز الحد المسموح (20 ميغابايت).' } };
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length > MAX_STOCK_DOWNLOAD_BYTES) {
      return { status: 413, payload: { error: 'حجم الصورة يتجاوز الحد المسموح (20 ميغابايت).' } };
    }
    return {
      status: 200,
      payload: {
        b64: buf.toString('base64'),
        mimeType: contentType,
        sizeBytes: buf.length,
      },
    };
  }
  return { status: 502, payload: { error: 'تجاوز عدد تحويلات الرابط الحد المسموح.' } };
}

export function createApiMiddleware() {
  return async (req, res, next) => {
    const rawUrl = req.url || '';
    if (!rawUrl.startsWith('/api/')) {
      return next();
    }
    const urlObj = new URL(rawUrl, 'http://127.0.0.1');
    const pathname = urlObj.pathname;

    try {
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          service: 'ai-print-studio-local-proxy',
          version: '1.0.0',
          timestamp: new Date().toISOString(),
        });
      }

      if (pathname === '/api/device/info' && req.method === 'GET') {
        const info = await inspectHardware();
        return sendJson(res, 200, info);
      }

      if (pathname === '/api/device/temperature' && req.method === 'GET') {
        return sendJson(res, 200, { readings: await inspectTemperatures(), checkedAt: new Date().toISOString() });
      }

      if (pathname === '/api/local-ai/catalog' && req.method === 'GET') {
        const hw = await inspectHardware();
        return sendJson(res, 200, {
          plan: selectBestLocalAiPlan(hw),
          status: getLocalAiInstallStatus(),
        });
      }

      if (pathname === '/api/local-ai/install/status' && req.method === 'GET') {
        return sendJson(res, 200, getLocalAiInstallStatus());
      }

      if (pathname === '/api/local-ai/install' && req.method === 'POST') {
        const body = await readBody(req).catch(() => ({}));
        return sendJson(res, 202, await startLocalAiInstall({
          engineId: body?.engineId,
          modelId: body?.modelId,
        }));
      }

      if (pathname === '/api/local-ai/active-model' && req.method === 'POST') {
        const body = await readBody(req);
        return sendJson(res, 200, setActiveLocalSelection({
          engineId: body?.engineId,
          modelId: body?.modelId,
        }));
      }

      if (pathname === '/api/local-ai/install/cancel' && req.method === 'POST') {
        return sendJson(res, 200, cancelLocalAiInstall());
      }

      if (pathname === '/api/local-ai/benchmark' && req.method === 'POST') {
        if (getLocalAiInstallStatus().status !== 'ready') {
          return sendJson(res, 409, { error: 'ثبّت النموذج المحلي أولاً قبل اختبار الأداء.' });
        }
        const startedAt = performance.now();
        try {
          const started = await ensureLocalAiEngine();
          const activeModel = started?.model || getActiveModelMeta();
          const testDim = activeModel.id === 'sdxl-base' ? 512 : 256;
          const testSteps = activeModel.id === 'sdxl-turbo' ? 2 : 8;
          const engineReadyMs = Math.round(performance.now() - startedAt);
          const inferenceStartedAt = performance.now();
          const response = await fetchWithTimeout('http://127.0.0.1:8368/sdapi/v1/txt2img', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: 'A simple red apple on a clean white background, studio product photography',
              width: testDim,
              height: testDim,
              steps: testSteps,
              cfg_scale: activeModel.cfgScale ?? 7,
            }),
          }, 300000);
          const data = await response.json().catch(() => ({}));
          if (!response.ok || !Array.isArray(data.images) || data.images.length === 0) {
            throw new Error(data?.error || `لم يُنتج المحرك صورة اختبار صالحة (HTTP ${response.status}).`);
          }
          const generationMs = Math.round(performance.now() - inferenceStartedAt);
          return sendJson(res, 200, {
            ok: true,
            model: `${activeModel.name} (${started?.engine?.shortLabel || 'local'})`,
            width: testDim,
            height: testDim,
            steps: testSteps,
            engineReadyMs,
            generationMs,
            totalMs: Math.round(performance.now() - startedAt),
            measuredAt: new Date().toISOString(),
          });
        } catch (err) {
          return sendJson(res, 503, { error: err instanceof Error ? err.message : 'تعذر إجراء اختبار أداء النموذج المحلي.' });
        }
      }

      if (pathname === '/api/local-ai/probe' && req.method === 'GET') {
        const [sdWebUi, comfyUi, ollama] = await Promise.all([
          probeLocalEndpoint(process.env.LOCAL_SD_URL || 'http://127.0.0.1:7860', '/sdapi/v1/sd-models'),
          probeLocalEndpoint(process.env.LOCAL_COMFYUI_URL || 'http://127.0.0.1:8188', '/system_stats'),
          probeOllamaEndpoint(process.env.LOCAL_OLLAMA_URL || 'http://127.0.0.1:11434'),
        ]);
        return sendJson(res, 200, { sdWebUi, comfyUi, ollama, sdCppInstalled: getLocalAiInstallStatus().status === 'ready' });
      }

      if (pathname === '/api/providers/status' && req.method === 'GET') {
        return sendJson(res, 200, {
          providers: getProviderConfigMeta(),
          note: 'لا تُعاد مفاتيح API الخام إلى المتصفح أبداً.',
        });
      }

      if (pathname === '/api/providers/key' && req.method === 'POST') {
        const body = await readBody(req);
        const saved = setApiKey(body.providerId, body.apiKey);
        return sendJson(res, 200, saved);
      }

      if (pathname === '/api/providers/settings' && req.method === 'POST') {
        const body = await readBody(req);
        const saved = setProviderSettings(body.providerId, {
          accountId: body.accountId,
          baseUrl: body.baseUrl,
          model: body.model,
        });
        return sendJson(res, 200, { ok: true, providerId: body.providerId, saved });
      }

      if (pathname.startsWith('/api/providers/key/') && req.method === 'DELETE') {
        const providerId = decodeURIComponent(pathname.replace('/api/providers/key/', ''));
        return sendJson(res, 200, deleteApiKey(providerId));
      }

      if (pathname === '/api/providers/test' && req.method === 'POST') {
        const body = await readBody(req);
        const result = await handleTestProvider(body);
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/ai/generate' && req.method === 'POST') {
        const body = await readBody(req);
        const result = await handleGenerateImage(body);
        return sendJson(res, result.status, result.payload);
      }

      if (pathname === '/api/ai/enhance-prompt' && req.method === 'POST') {
        const body = await readBody(req);
        const result = await handleEnhancePrompt(body);
        return sendJson(res, result.status, result.payload);
      }

      if (pathname === '/api/stock/search' && req.method === 'GET') {
        const result = await handleStockSearch(urlObj);
        return sendJson(res, result.status, result.payload);
      }

      if (pathname === '/api/stock/download' && req.method === 'POST') {
        const body = await readBody(req);
        const result = await handleStockDownload(body);
        return sendJson(res, result.status, result.payload);
      }

      return sendJson(res, 404, { error: 'المسار غير موجود' });
    } catch (err) {
      return sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'خطأ غير متوقع في الخادم المحلي',
      });
    }
  };
}
