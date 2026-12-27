import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, rename, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform } from 'node:stream';
import { inspectHardware } from './hardware.mjs';

export const ENGINE_RELEASE_VERSION = 'master-1307-0a45f1e';

// All URLs, exact byte lengths, and SHA-256 checksums come directly from the official
// leejet/stable-diffusion.cpp GitHub release (master-1307-0a45f1e).
export const ENGINE_CATALOG = Object.freeze({
  'win-cuda12': {
    id: 'win-cuda12',
    platform: 'win32',
    backend: 'gpu',
    label: 'NVIDIA CUDA 12 (الأسرع لبطاقات NVIDIA)',
    shortLabel: 'CUDA 12',
    vendors: ['NVIDIA'],
    url: 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1307-0a45f1e/sd-master-0a45f1e-bin-win-cuda12-x64.zip',
    sha256: 'b5af0f0f6ef5e758646ff217bada1ac2a922890c9ffab1871120efcd1a9f51c7',
    bytes: 450331959,
    runtime: {
      url: 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1307-0a45f1e/cudart-sd-bin-win-cu12-x64.zip',
      sha256: 'fe20366827d357c00797eebb58244dddab7fd9a348d70090c3871004c320f38d',
      bytes: 563452046,
    },
    executableName: 'sd-server.exe',
    driverTip: 'تأكد من تثبيت تعريف NVIDIA الحديث (Game Ready أو Studio). يتضمن التثبيت حزمة CUDA 12 Runtime تلقائياً.',
  },
  'win-vulkan': {
    id: 'win-vulkan',
    platform: 'win32',
    backend: 'gpu',
    label: 'Vulkan (الأفضل لـ AMD وIntel والبطاقات المتنوعة)',
    shortLabel: 'Vulkan',
    vendors: ['AMD', 'Intel', 'NVIDIA', 'Unknown'],
    url: 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1307-0a45f1e/sd-master-0a45f1e-bin-win-vulkan-x64.zip',
    sha256: 'c5243240d92027d2b59e835e8e863d83bfad5494b2ba551707189767ef56b8f8',
    bytes: 32977078,
    runtime: null,
    executableName: 'sd-server.exe',
    driverTip: 'يعمل مع معظم بطاقات AMD Radeon وIntel Arc/Iris وNVIDIA عبر تعريف الرسوميات الحديث الداعم لـ Vulkan. حجمه صغير جداً (~31 MB).',
  },
  'win-rocm': {
    id: 'win-rocm',
    platform: 'win32',
    backend: 'gpu',
    label: 'AMD ROCm 10.1 (خيار متقدم لبطاقات AMD الحديثة)',
    shortLabel: 'ROCm',
    vendors: ['AMD'],
    url: 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1307-0a45f1e/sd-master-0a45f1e-bin-win-rocm-10.1.0-x64.zip',
    sha256: '4816635314af638fa4d8deb11002dc83d7714473f682d60e25213953d766e962',
    bytes: 297364106,
    runtime: null,
    executableName: 'sd-server.exe',
    driverTip: 'مناسب لبطاقات AMD الحديثة المدعومة فقط؛ لبطاقات AMD الأقدم مثل RX 580 يُنصح باستخدام Vulkan.',
  },
  'win-cpu': {
    id: 'win-cpu',
    platform: 'win32',
    backend: 'cpu',
    label: 'CPU فقط (الأكثر أماناً وتوافقاً مع أي جهاز)',
    shortLabel: 'CPU',
    vendors: ['Unknown', 'Intel', 'AMD', 'NVIDIA'],
    url: 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1307-0a45f1e/sd-master-0a45f1e-bin-win-cpu-x64.zip',
    sha256: 'c607a9bff99c0c654561e666a26d95d266e559fca16b997b6eae28b244c137d8',
    bytes: 20744200,
    runtime: null,
    executableName: 'sd-server.exe',
    driverTip: 'لا يحتاج أي كرت شاشة أو تعريف خاص؛ يعمل على المعالج فقط (أبطأ من البطاقة لكنه مستقر ومضمون التوافق).',
  },
  'linux-vulkan': {
    id: 'linux-vulkan',
    platform: 'linux',
    backend: 'gpu',
    label: 'Linux Vulkan (AMD / Intel / NVIDIA)',
    shortLabel: 'Vulkan',
    vendors: ['AMD', 'Intel', 'NVIDIA', 'Unknown'],
    url: 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1307-0a45f1e/sd-master-0a45f1e-bin-Linux-Ubuntu-24.04-x86_64-vulkan.zip',
    sha256: '1ad5020b26750e9002e33926f6bcf2f9b94e9c5c3c0e83c04da697ddec0c31e8',
    bytes: 48913075,
    runtime: null,
    executableName: 'sd-server',
    driverTip: 'يتطلب حزمة تعريفات Vulkan (Mesa أو NVIDIA) على توزيعات Linux الحديثة.',
  },
  'linux-rocm': {
    id: 'linux-rocm',
    platform: 'linux',
    backend: 'gpu',
    label: 'Linux AMD ROCm 10.1',
    shortLabel: 'ROCm',
    vendors: ['AMD'],
    url: 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1307-0a45f1e/sd-master-0a45f1e-bin-Linux-Ubuntu-24.04-x86_64-rocm-10.1.0.zip',
    sha256: '349d9b69d6473c172f1cc22c3af386125edbb00fb363a77eb4ae31d469867319',
    bytes: 341959759,
    runtime: null,
    executableName: 'sd-server',
    driverTip: 'مناسب لبطاقات AMD المدعومة عبر ROCm على Linux.',
  },
  'linux-cpu': {
    id: 'linux-cpu',
    platform: 'linux',
    backend: 'cpu',
    label: 'Linux CPU فقط',
    shortLabel: 'CPU',
    vendors: ['Unknown', 'Intel', 'AMD', 'NVIDIA'],
    url: 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1307-0a45f1e/sd-master-0a45f1e-bin-Linux-Ubuntu-24.04-x86_64.zip',
    sha256: 'f260e334c67355a7b40f97121d188c55a683cdb94571ff79c7d8b64293bf99d1',
    bytes: 35524661,
    runtime: null,
    executableName: 'sd-server',
    driverTip: 'يعمل على المعالج فقط دون الحاجة لتعريفات كرت شاشة.',
  },
  'macos-arm64': {
    id: 'macos-arm64',
    platform: 'darwin',
    backend: 'gpu',
    label: 'macOS Apple Silicon (Metal / M1-M4)',
    shortLabel: 'Metal',
    vendors: ['Unknown', 'AMD', 'Intel', 'NVIDIA'],
    url: 'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1307-0a45f1e/sd-master-0a45f1e-bin-Darwin-macOS-26.7.3-arm64.zip',
    sha256: '01c76ce533a1b1071a6e9c790de6a48f0cbdf254b19f039948e4b94caa6b3b11',
    bytes: 48843882,
    runtime: null,
    executableName: 'sd-server',
    driverTip: 'مخصص لأجهزة Mac بمعالجات Apple Silicon (M1 / M2 / M3 / M4).',
  },
});

// Exact official Hugging Face file sizes and SHA-256 LFS digests.
export const MODEL_CATALOG = Object.freeze({
  sd15: {
    id: 'sd15',
    name: 'Stable Diffusion 1.5 (الأخف والأكثر توافقاً)',
    filename: 'v1-5-pruned-emaonly.safetensors',
    url: 'https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5/resolve/main/v1-5-pruned-emaonly.safetensors',
    sha256: '6ce0161689b3853acaa03779ec93eafe75a02f4ced659bee03f50797806fa2fa',
    bytes: 4265146304,
    minVramGB: 4,
    minRamGB: 8,
    maxDimension: 768,
    defaultDimension: 512,
    defaultSteps: 18,
    cfgScale: 7,
    license: 'CreativeML OpenRAIL-M',
    commercialAllowed: true,
    summary: 'الأنسب لأغلب الأجهزة والبطاقات المتوسطة أو القديمة (مثل RX 580 وGTX 1050/1060 و4 GB VRAM) أو التشغيل على CPU.',
    sourceUrl: 'https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5',
  },
  'sdxl-base': {
    id: 'sdxl-base',
    name: 'Stable Diffusion XL 1.0 (دقة وجودة طباعة أعلى)',
    filename: 'sd_xl_base_1.0.safetensors',
    url: 'https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/resolve/main/sd_xl_base_1.0.safetensors',
    sha256: '31e35c80fc4829d14f90153f4c74cd59c90b779f6afe05a74cd6120b893f7e5b',
    bytes: 6938078334,
    minVramGB: 8,
    minRamGB: 16,
    maxDimension: 1024,
    defaultDimension: 1024,
    defaultSteps: 22,
    cfgScale: 6.5,
    license: 'CreativeML OpenRAIL++-M',
    commercialAllowed: true,
    summary: 'الأنسب للبطاقات القوية (8 GB VRAM فأكثر و16 GB RAM فأكثر) لإنتاج خلفيات إعلانية وتفاصيل أوضح بدقة 1024×1024.',
    sourceUrl: 'https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0',
  },
  'sdxl-turbo': {
    id: 'sdxl-turbo',
    name: 'SDXL Turbo FP16 (سريع جداً — 1 إلى 4 خطوات)',
    filename: 'sd_xl_turbo_1.0_fp16.safetensors',
    url: 'https://huggingface.co/stabilityai/sdxl-turbo/resolve/main/sd_xl_turbo_1.0_fp16.safetensors',
    sha256: 'e869ac7d6942cb327d68d5ed83a40447aadf20e0c3358d98b2cc9e270db0da26',
    bytes: 6938081905,
    minVramGB: 6,
    minRamGB: 16,
    maxDimension: 768,
    defaultDimension: 512,
    defaultSteps: 4,
    cfgScale: 1.5,
    license: 'Stability AI Non-Commercial Research',
    commercialAllowed: false,
    summary: 'توليد سريع جداً في 1–4 خطوات للاختبار والتجربة. تنبيه: الرخصة لغير الاستخدام التجاري فقط!',
    sourceUrl: 'https://huggingface.co/stabilityai/sdxl-turbo',
  },
});

const EXTRA_HEADROOM_BYTES = 1_200_000_000;
const MANIFEST_NAME = 'install-manifest.json';

// Legacy compatibility export for existing references
export const INSTALLER_MANIFEST = Object.freeze({
  engineVersion: ENGINE_RELEASE_VERSION,
  engineUrl: ENGINE_CATALOG['win-vulkan'].url,
  engineSha256: ENGINE_CATALOG['win-vulkan'].sha256,
  engineBytes: ENGINE_CATALOG['win-vulkan'].bytes,
  modelUrl: MODEL_CATALOG.sd15.url,
  modelSha256: MODEL_CATALOG.sd15.sha256,
  modelBytes: MODEL_CATALOG.sd15.bytes,
});

const job = {
  status: 'idle',
  stage: '',
  progress: 0,
  receivedBytes: 0,
  totalBytes: 0,
  error: null,
  root: null,
  targetEngineId: null,
  targetModelId: null,
  controller: null,
};

let engineProcess = null;
let runningEngineKey = null;
let lastEngineLog = '';

function appendEngineLog(chunk) {
  lastEngineLog = `${lastEngineLog}${String(chunk || '')}`.slice(-6000);
}

function engineFailureMessage(engine) {
  const detail = lastEngineLog.trim().split(/\r?\n/).filter(Boolean).slice(-4).join(' | ');
  const suggestion = engine.backend === 'gpu'
    ? 'جرّب محرك Vulkan أو CPU من صفحة إعداد الجهاز بعد تحديث تعريف البطاقة.'
    : 'تحقق من توفر ذاكرة RAM كافية ثم أعد المحاولة.';
  return `توقف محرك ${engine.shortLabel} أثناء بدء التشغيل. ${suggestion}${detail ? ` تفاصيل المحرك: ${detail}` : ''}`;
}

function engineTotalBytes(engine) {
  return engine.bytes + (engine.runtime ? engine.runtime.bytes : 0);
}

function getCandidateRoots() {
  const roots = [];
  if (job.root) roots.push(job.root);
  roots.push(path.join(os.homedir(), 'AI Print Studio', 'local-ai'));
  if (process.platform === 'win32') {
    for (const letter of ['C', 'D', 'E', 'F', 'G', 'H']) {
      roots.push(path.join(`${letter}:\\`, 'AI Print Studio', 'local-ai'));
    }
  }
  return [...new Set(roots)];
}

function hasInstallArtifacts(dir) {
  if (existsSync(path.join(dir, '.downloads'))) return true;
  for (const model of Object.values(MODEL_CATALOG)) {
    if (existsSync(`${path.join(dir, 'models', model.filename)}.partial`)) return true;
  }
  return false;
}

function readManifestFrom(dir) {
  try {
    const file = path.join(dir, MANIFEST_NAME);
    if (!existsSync(file)) return null;
    const data = JSON.parse(readFileSync(file, 'utf8'));
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function writeManifestTo(dir, data) {
  writeFileSync(path.join(dir, MANIFEST_NAME), JSON.stringify(data, null, 2), 'utf8');
}

function resolveInstallRoot() {
  for (const dir of getCandidateRoots()) {
    if (existsSync(path.join(dir, MANIFEST_NAME))) {
      job.root = dir;
      return dir;
    }
    if (hasInstallArtifacts(dir)) {
      job.root = dir;
      return dir;
    }
    // Legacy v1 layout detection
    if (existsSync(path.join(dir, 'engine', 'sd-server.exe')) && existsSync(path.join(dir, 'models', 'v1-5-pruned-emaonly.safetensors'))) {
      job.root = dir;
      return dir;
    }
  }
  return job.root || path.join(os.homedir(), 'AI Print Studio', 'local-ai');
}

function getEngineExePath(root, engineId) {
  const engine = ENGINE_CATALOG[engineId];
  if (!engine) return null;
  const scoped = path.join(root, 'engine', engineId, engine.executableName);
  if (existsSync(scoped)) return scoped;
  // Backward compatibility with previous single-engine layout
  if (engineId === 'win-vulkan') {
    const legacy = path.join(root, 'engine', engine.executableName);
    if (existsSync(legacy)) return legacy;
  }
  return scoped;
}

function getEngineCompletionMarker(root, engineId) {
  return path.join(root, 'engine', engineId, '.aips-complete.json');
}

function getModelPath(root, modelId) {
  const model = MODEL_CATALOG[modelId];
  if (!model) return null;
  return path.join(root, 'models', model.filename);
}

function inspectInstalled(root = resolveInstallRoot()) {
  const manifest = readManifestFrom(root) || {};
  const installedEngines = Object.keys(ENGINE_CATALOG).filter((id) => {
    const exe = getEngineExePath(root, id);
    // A legacy successful installation has an active manifest; new installs
    // also require a completion marker so a partially extracted engine is not
    // mistaken for a usable one after an interrupted install.
    return exe && existsSync(exe) && (
      existsSync(getEngineCompletionMarker(root, id)) || manifest.activeEngineId === id
    );
  });
  const installedModels = Object.keys(MODEL_CATALOG).filter((id) => {
    const file = getModelPath(root, id);
    return file && existsSync(file);
  });
  const activeEngineId =
    manifest.activeEngineId && installedEngines.includes(manifest.activeEngineId)
      ? manifest.activeEngineId
      : installedEngines[0] || null;
  const activeModelId =
    manifest.activeModelId && installedModels.includes(manifest.activeModelId)
      ? manifest.activeModelId
      : installedModels[0] || null;
  return { root, installedEngines, installedModels, activeEngineId, activeModelId };
}

export function selectBestLocalAiPlan(hardware) {
  const platform = hardware?.platform || process.platform;
  const gpus = Array.isArray(hardware?.gpus) ? hardware.gpus : [];
  const vendorPriority = (gpu) => gpu.vendor === 'NVIDIA' ? 3 : gpu.vendor === 'AMD' ? 2 : gpu.vendor === 'Intel' ? 1 : 0;
  const primaryGpu = [...gpus].sort((a, b) =>
    vendorPriority(b) - vendorPriority(a) || (Number(b.vramGB) || -1) - (Number(a.vramGB) || -1)
  )[0] || null;
  const hasNvidia = gpus.some((g) => g.vendor === 'NVIDIA');
  const hasAmd = gpus.some((g) => g.vendor === 'AMD');
  const hasIntel = gpus.some((g) => g.vendor === 'Intel');
  const isRx580 = Boolean(primaryGpu && /RX\s?5[0-9]{2}|RX\s?4[0-9]{2}/i.test(primaryGpu.name));
  const bestVram = Number(primaryGpu?.vramGB) || 0;
  const ramGB = Number(hardware?.ramGB) || 0;

  let recommendedEngineId = 'win-cpu';
  if (platform === 'darwin') {
    recommendedEngineId = 'macos-arm64';
  } else if (platform === 'linux') {
    recommendedEngineId = hasNvidia || hasAmd || hasIntel ? 'linux-vulkan' : 'linux-cpu';
  } else if (hasNvidia) {
    recommendedEngineId = 'win-cuda12';
  } else if (hasAmd || hasIntel) {
    recommendedEngineId = 'win-vulkan';
  } else {
    recommendedEngineId = 'win-cpu';
  }

  let recommendedModelId = 'sd15';
  if (bestVram >= 8 && ramGB >= 16 && !isRx580) {
    recommendedModelId = 'sdxl-base';
  }

  const recEngine = ENGINE_CATALOG[recommendedEngineId];
  const recModel = MODEL_CATALOG[recommendedModelId];
  const totalBytes = engineTotalBytes(recEngine) + recModel.bytes;
  const requiredFreeGB = Math.round(((totalBytes + EXTRA_HEADROOM_BYTES) / 1e9) * 10) / 10;

  let reason = '';
  if (platform === 'darwin') {
    reason = `تم اختيار ${recEngine.label} لأن جهازك يعمل بنظام macOS Apple Silicon.`;
  } else if (hasNvidia) {
    reason = `تم اكتشاف بطاقة NVIDIA (${primaryGpu?.name || 'NVIDIA'})، لذا اخترنا تلقائياً محرك CUDA 12 الرسمي مع حزمة التشغيل الخاصة به لأعلى سرعة ممكنة.`;
  } else if (hasAmd) {
    reason = isRx580
      ? `تم اكتشاف بطاقة AMD (${primaryGpu?.name})، وهي من الجيل الأقدم؛ لذلك اخترنا تلقائياً محرك Vulkan الخفيف مع نموذج Stable Diffusion 1.5 الأكثر استقراراً.`
      : `تم اكتشاف بطاقة AMD (${primaryGpu?.name})، لذا اخترنا محرك Vulkan كأكثر خيار توافقاً واستقراراً (ويمكنك تجربة ROCm للبطاقات الحديثة أو CPU كبديل).`;
  } else if (hasIntel) {
    reason = `تم اكتشاف رسوميات Intel (${primaryGpu?.name})، لذا اخترنا محرك Vulkan الخفيف لتجربة تسريع GPU مع رجوع آمن إلى CPU.`;
  } else {
    reason = 'لم تُكتشف بطاقة رسوميات مستقلة؛ لذلك اخترنا تلقائياً محرك CPU المتوافق مع أي جهاز دون الحاجة لتعريفات إضافية.';
  }

  if (recommendedModelId === 'sdxl-base') {
    reason += ` وبما أن لديك ذاكرة فيديو ${bestVram} GB وذاكرة نظام ${ramGB} GB، نقترح نموذج SDXL 1.0 لجودة طباعة أعلى بدقة 1024×1024.`;
  } else {
    reason += ' ونقترح نموذج Stable Diffusion 1.5 كبداية خفيفة ومتوافقة (مع إمكانية تنزيل SDXL لاحقاً يدوياً).';
  }

  const setupSteps = [
    `يتحقق البرنامج من القرص صاحب أكبر مساحة فارغة (المطلوب نحو ${requiredFreeGB} GB).`,
    `ينزّل محرك ${recEngine.shortLabel}${recEngine.runtime ? ' + حزمة CUDA 12 Runtime' : ''} مباشرة من إصدار GitHub الرسمي ويفحص بصمة SHA-256.`,
    `ينزّل نموذج ${recModel.name} مباشرة من Hugging Face ويفحص بصمة SHA-256 قبل اعتماده.`,
    'يُشغّل المحرك محلياً تلقائياً عند أول توليد أو اختبار أداء، وتستطيع في أي وقت تبديل المحرك أو تنزيل نموذج آخر من هذه الصفحة.',
  ];

  const availableEngines = Object.values(ENGINE_CATALOG).filter((e) => e.platform === platform);
  const availableModels = Object.values(MODEL_CATALOG);

  return {
    recommendedEngineId,
    recommendedModelId,
    reason,
    driverTip: recEngine.driverTip,
    setupSteps,
    totalDownloadBytes: totalBytes,
    requiredFreeGB,
    availableEngines,
    availableModels,
  };
}

export function getActiveModelMeta() {
  const state = inspectInstalled();
  return state.activeModelId ? MODEL_CATALOG[state.activeModelId] : MODEL_CATALOG.sd15;
}

export function getLocalAiInstallStatus() {
  const state = inspectInstalled();
  const activeEngine = state.activeEngineId ? ENGINE_CATALOG[state.activeEngineId] : null;
  const activeModel = state.activeModelId ? MODEL_CATALOG[state.activeModelId] : null;
  const ready = Boolean(activeEngine && activeModel);
  return {
    status: job.status === 'installing'
      ? 'installing'
      : job.status === 'cancelling'
        ? 'cancelling'
        : job.status === 'error'
          ? 'error'
          : ready
            ? 'ready'
            : 'not-installed',
    stage: job.stage,
    progress: job.progress,
    receivedBytes: job.receivedBytes,
    totalBytes: job.totalBytes,
    error: job.error,
    folder: ready || state.installedEngines.length > 0 || state.installedModels.length > 0 ? state.root : null,
    engineVersion: ready ? ENGINE_RELEASE_VERSION : null,
    engineId: state.activeEngineId,
    engineLabel: activeEngine?.label || null,
    engineShortLabel: activeEngine?.shortLabel || null,
    modelId: state.activeModelId,
    model: activeModel?.name || 'Stable Diffusion 1.5',
    installedEngines: state.installedEngines,
    installedModels: state.installedModels,
    targetEngineId: job.targetEngineId,
    targetModelId: job.targetModelId,
  };
}

export function setActiveLocalSelection({ engineId, modelId }) {
  const state = inspectInstalled();
  const nextEngine = engineId || state.activeEngineId;
  const nextModel = modelId || state.activeModelId;
  if (nextEngine && !state.installedEngines.includes(nextEngine)) {
    throw new Error('المحرك المختار غير مثبّت بعد.');
  }
  if (nextModel && !state.installedModels.includes(nextModel)) {
    throw new Error('النموذج المختار غير مثبّت بعد.');
  }
  writeManifestTo(state.root, {
    activeEngineId: nextEngine,
    activeModelId: nextModel,
    engineVersion: ENGINE_RELEASE_VERSION,
    updatedAt: new Date().toISOString(),
  });
  // Stop previous server so next generation/benchmark starts with the newly selected pair.
  stopLocalAiEngine();
  return getLocalAiInstallStatus();
}

export function stopLocalAiEngine() {
  if (engineProcess && engineProcess.exitCode === null) {
    try {
      engineProcess.kill();
    } catch { /* Process may already be exiting. */ }
  }
  engineProcess = null;
  runningEngineKey = null;
}

async function hashFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function existingFileSize(file) {
  try {
    const info = await stat(file);
    return info.isFile() ? info.size : 0;
  } catch {
    return 0;
  }
}

/**
 * Download into a persistent .partial file.  A cancelled connection leaves
 * verified-prefix bytes on disk and the next run asks the origin only for the
 * missing range.  If an origin does not support ranges, it safely restarts
 * that one file instead of producing a corrupt concatenation.
 */
async function downloadVerified(url, destination, expectedBytes, expectedSha, controller, label = 'الملف') {
  let startingBytes = await existingFileSize(destination);
  if (startingBytes > expectedBytes) {
    await rm(destination, { force: true });
    startingBytes = 0;
  }
  if (startingBytes === expectedBytes) {
    const checksum = await hashFile(destination);
    if (checksum === expectedSha) return { resumed: true, reused: true };
    await rm(destination, { force: true });
    startingBytes = 0;
  }

  const hash = createHash('sha256');
  if (startingBytes > 0) {
    for await (const chunk of createReadStream(destination)) hash.update(chunk);
    job.stage = `استئناف تنزيل ${label} من ${(startingBytes / expectedBytes * 100).toFixed(0)}%`;
  }
  job.receivedBytes = startingBytes;
  job.totalBytes = expectedBytes;
  job.progress = Math.min(99, Math.floor((startingBytes / expectedBytes) * 100));

  let response = await fetch(url, {
    signal: controller.signal,
    redirect: 'follow',
    headers: startingBytes > 0 ? { Range: `bytes=${startingBytes}-` } : {},
  });
  // Some CDNs ignore Range. Start this one file from zero rather than append a
  // complete response to the already-downloaded prefix.
  if (startingBytes > 0 && response.status !== 206) {
    await rm(destination, { force: true });
    startingBytes = 0;
    job.receivedBytes = 0;
    job.progress = 0;
    job.stage = `الخادم لا يدعم الاستئناف؛ إعادة تنزيل ${label} بأمان`;
    response = await fetch(url, { signal: controller.signal, redirect: 'follow' });
  }
  if (!response.ok || !response.body) {
    throw new Error(`تعذّر التنزيل من المصدر الرسمي (HTTP ${response.status}).`);
  }
  const length = Number(response.headers.get('content-length')) || (expectedBytes - startingBytes);
  if (startingBytes + length > expectedBytes * 1.01) {
    throw new Error('حجم التنزيل تجاوز الحد المتوقع؛ أُوقف لحماية المساحة.');
  }
  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      job.receivedBytes += chunk.length;
      if (job.receivedBytes > expectedBytes * 1.01) {
        return callback(new Error('تجاوز الملف الحجم المتوقع.'));
      }
      hash.update(chunk);
      job.progress = Math.min(99, Math.floor((job.receivedBytes / expectedBytes) * 100));
      callback(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body), meter,
    createWriteStream(destination, { flags: startingBytes > 0 ? 'a' : 'w' }),
    { signal: controller.signal }
  );
  if (job.receivedBytes !== expectedBytes) {
    // Retain a short/partial transfer for the next run.
    throw new Error(`اكتمل اتصال غير كامل لـ ${label}. احتفظنا بالجزء المنزّل وسيُستأنف تلقائياً.`);
  }
  const actual = hash.digest('hex');
  if (job.receivedBytes !== expectedBytes || actual !== expectedSha) {
    await rm(destination, { force: true });
    throw new Error('فشل التحقق من الحجم أو SHA-256؛ حُذف الملف غير المطابق.');
  }
  return { resumed: startingBytes > 0, reused: false };
}

function extractZip(archive, target) {
  return new Promise((resolve, reject) => {
    const child = spawn('tar.exe', ['-xf', archive, '-C', target], { windowsHide: true, stdio: 'ignore' });
    child.once('error', () => {
      // Fallback for Linux/macOS environments with unzip
      const fallback = spawn('unzip', ['-o', '-q', archive, '-d', target], { stdio: 'ignore' });
      fallback.once('error', reject);
      fallback.once('exit', (code) => (code === 0 ? resolve() : reject(new Error('تعذّر فك حزمة المحرك بعد التحقق منها.'))));
    });
    child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error('تعذّر فك حزمة المحرك بعد التحقق منها.'))));
  });
}

async function moveAllEntries(sourceDir, destDir) {
  await mkdir(destDir, { recursive: true });
  for (const entry of await readdir(sourceDir, { withFileTypes: true })) {
    const from = path.join(sourceDir, entry.name);
    const to = path.join(destDir, entry.name);
    await rm(to, { recursive: true, force: true });
    try {
      await rename(from, to);
    } catch (error) {
      // The temporary directory may be on C: while the user selected D: for
      // models. Windows does not allow rename() across volumes (EXDEV).
      if (error?.code !== 'EXDEV') throw error;
      await cp(from, to, { recursive: entry.isDirectory(), force: true, errorOnExist: false });
      await rm(from, { recursive: entry.isDirectory(), force: true });
    }
  }
}

async function findExecutable(dir, targetName, depth = 0) {
  if (depth > 5) return null;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === targetName.toLowerCase()) return full;
    if (entry.isDirectory()) {
      const found = await findExecutable(full, targetName, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

export async function startLocalAiInstall(options = {}) {
  if (job.status === 'installing') return getLocalAiInstallStatus();

  const hardware = await inspectHardware();
  const plan = selectBestLocalAiPlan(hardware);
  const chosenEngineId = options.engineId && options.engineId !== 'auto'
    ? options.engineId
    : plan.recommendedEngineId;
  const chosenModelId = options.modelId && options.modelId !== 'auto'
    ? options.modelId
    : plan.recommendedModelId;

  const engine = ENGINE_CATALOG[chosenEngineId];
  const model = MODEL_CATALOG[chosenModelId];
  if (!engine) throw new Error('المحرك المطلوب غير مدعوم.');
  if (!model) throw new Error('النموذج المطلوب غير مدعوم.');
  if (engine.platform !== process.platform) {
    throw new Error(`المحرك ${engine.shortLabel} غير مخصص لنظام التشغيل الحالي (${process.platform}).`);
  }

  const existing = inspectInstalled();
  const existingHasArtifacts = hasInstallArtifacts(existing.root);
  const needEngine = !existing.installedEngines.includes(engine.id);
  const needModel = !existing.installedModels.includes(model.id);

  if (!needEngine && !needModel) {
    return setActiveLocalSelection({ engineId: engine.id, modelId: model.id });
  }

  const requiredBytes =
    (needEngine ? engineTotalBytes(engine) : 0) +
    (needModel ? model.bytes : 0) +
    EXTRA_HEADROOM_BYTES;

  // Reuse existing folder if it has enough space (or when only adding a second model/engine)
  let root = existing.root;
  if (existing.installedEngines.length === 0 && existing.installedModels.length === 0 && !existingHasArtifacts) {
    if (process.platform === 'win32') {
      const candidate = [...(hardware.disks || [])]
        .sort((a, b) => b.freeGB - a.freeGB)
        .find((disk) => disk.freeGB * 1e9 >= requiredBytes);
      if (!candidate) {
        const reqGB = (requiredBytes / 1e9).toFixed(1);
        throw new Error(`يلزم توفر نحو ${reqGB} GB على قرص واحد لتثبيت ${engine.shortLabel} مع ${model.name}.`);
      }
      const drive = String(candidate.mount).replace(/[\\/]+$/, '');
      if (!/^[A-Za-z]:$/.test(drive)) {
        throw new Error('لم يمكن تحديد قرص Windows آمن للتخزين.');
      }
      root = path.join(`${drive}\\`, 'AI Print Studio', 'local-ai');
    } else {
      root = path.join(os.homedir(), 'AI Print Studio', 'local-ai');
    }
  }

  job.root = root;
  job.status = 'installing';
  job.targetEngineId = engine.id;
  job.targetModelId = model.id;
  job.stage = 'تهيئة مجلد التثبيت';
  job.progress = 0;
  job.error = null;
  const controller = new AbortController();
  job.controller = controller;

  void (async () => {
    // Keep downloads on the chosen installation drive.  Unlike the temporary
    // extraction folder, this directory survives app restarts and allows
    // range-resume for large models and engine archives.
    await mkdir(root, { recursive: true });
    const downloadsDir = path.join(root, '.downloads');
    await mkdir(downloadsDir, { recursive: true });
    const temp = await mkdtemp(path.join(root, '.install-work-'));
    try {
      const engineDir = path.join(root, 'engine', engine.id);
      const modelDest = getModelPath(root, model.id);
      await mkdir(path.dirname(modelDest), { recursive: true });

      if (needEngine) {
        const archive = path.join(downloadsDir, `${engine.id}.zip.partial`);
        const extractDir = path.join(temp, 'unpacked');
        await mkdir(extractDir, { recursive: true });
        job.stage = `تنزيل محرك ${engine.shortLabel} الرسمي والتحقق منه`;
        await downloadVerified(engine.url, archive, engine.bytes, engine.sha256, controller, `محرك ${engine.shortLabel}`);
        job.stage = `فك ملفات محرك ${engine.shortLabel}`;
        job.progress = 0;
        await extractZip(archive, extractDir);
        const extractedExe = await findExecutable(extractDir, engine.executableName);
        if (!extractedExe) {
          throw new Error(`حزمة المحرك لا تحتوي ${engine.executableName} المتوقع.`);
        }
        await moveAllEntries(path.dirname(extractedExe), engineDir);

        if (engine.runtime) {
          const rtArchive = path.join(downloadsDir, `${engine.id}-runtime.zip.partial`);
          const rtExtract = path.join(temp, 'rt-unpacked');
          await mkdir(rtExtract, { recursive: true });
          job.stage = 'تنزيل حزمة CUDA 12 Runtime والتحقق منها';
          await downloadVerified(engine.runtime.url, rtArchive, engine.runtime.bytes, engine.runtime.sha256, controller, 'حزمة CUDA Runtime');
          job.stage = 'دمج مكتبات CUDA 12 مع المحرك';
          job.progress = 0;
          await extractZip(rtArchive, rtExtract);
          const entries = await readdir(rtExtract, { withFileTypes: true });
          const singleDir = entries.length === 1 && entries[0].isDirectory()
            ? path.join(rtExtract, entries[0].name)
            : rtExtract;
          await moveAllEntries(singleDir, engineDir);
        }
        writeFileSync(getEngineCompletionMarker(root, engine.id), JSON.stringify({
          engineId: engine.id, version: ENGINE_RELEASE_VERSION, completedAt: new Date().toISOString(),
        }), 'utf8');
        await rm(archive, { force: true });
        if (engine.runtime) await rm(path.join(downloadsDir, `${engine.id}-runtime.zip.partial`), { force: true });
      }

      if (needModel) {
        job.stage = `تنزيل نموذج ${model.name} والتحقق منه`;
        job.receivedBytes = 0;
        job.totalBytes = model.bytes;
        job.progress = 0;
        const partial = `${modelDest}.partial`;
        await downloadVerified(model.url, partial, model.bytes, model.sha256, controller, `نموذج ${model.name}`);
        await rename(partial, modelDest);
        if ((await hashFile(modelDest)) !== model.sha256) {
          await rm(modelDest, { force: true });
          throw new Error('فشل الفحص النهائي لبصمة النموذج SHA-256.');
        }
      }

      const finalExe = getEngineExePath(root, engine.id);
      if (!finalExe || !(await stat(finalExe)).isFile() || !(await stat(modelDest)).isFile()) {
        throw new Error('فشل فحص الملفات المثبتة النهائية.');
      }

      writeManifestTo(root, {
        activeEngineId: engine.id,
        activeModelId: model.id,
        engineVersion: ENGINE_RELEASE_VERSION,
        updatedAt: new Date().toISOString(),
      });
      stopLocalAiEngine();

      job.status = 'ready';
      job.stage = 'تم التثبيت والتحقق بنجاح';
      job.progress = 100;
    } catch (error) {
      job.status = controller.signal.aborted ? 'not-installed' : 'error';
      job.error = controller.signal.aborted
        ? 'أُلغي التنزيل. احتفظنا بالجزء المنزّل وسيُستأنف تلقائياً عند المحاولة التالية.'
        : (error instanceof Error ? error.message : 'فشل التثبيت المحلي.');
      job.stage = controller.signal.aborted ? 'أُلغي' : 'توقف التثبيت';
    } finally {
      job.controller = null;
      await rm(temp, { recursive: true, force: true }).catch(() => {});
    }
  })();

  return getLocalAiInstallStatus();
}

export function cancelLocalAiInstall() {
  if (job.status !== 'installing' || !job.controller) return getLocalAiInstallStatus();
  job.controller.abort();
  job.status = 'cancelling';
  return { ...getLocalAiInstallStatus(), status: 'cancelling', stage: 'جارٍ إيقاف التنزيل مع الاحتفاظ بالجزء المنزّل للاستئناف' };
}

export async function ensureLocalAiEngine() {
  const state = inspectInstalled();
  if (!state.activeEngineId || !state.activeModelId) {
    throw new Error('ثبّت المحرك والنموذج من صفحة إعداد الذكاء المحلي أولاً.');
  }
  const engine = ENGINE_CATALOG[state.activeEngineId];
  const model = MODEL_CATALOG[state.activeModelId];
  const exe = getEngineExePath(state.root, engine.id);
  const modelPath = getModelPath(state.root, model.id);
  if (!exe || !existsSync(exe) || !modelPath || !existsSync(modelPath)) {
    throw new Error('ملفات المحرك أو النموذج مفقودة. أعد التثبيت من صفحة إعداد الذكاء المحلي.');
  }

  const desiredKey = `${engine.id}:${model.id}`;
  const endpoint = 'http://127.0.0.1:8368/sdapi/v1/options';

  if (runningEngineKey === desiredKey && engineProcess && engineProcess.exitCode === null) {
    try {
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return { engine, model };
    } catch { /* Still loading or restarted. */ }
  } else if (runningEngineKey && runningEngineKey !== desiredKey) {
    stopLocalAiEngine();
  }

  // If an external instance is already listening and no selection mismatch occurred, reuse it
  if (!engineProcess) {
    try {
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(1200) });
      if (response.ok) return { engine, model };
    } catch { /* Start managed instance below. */ }
  }

  const args = [
    '--model', modelPath,
    '--model-dir', path.join(state.root, 'models'),
    '--backend', engine.backend,
    ...(engine.backend === 'gpu' ? ['--offload-to-cpu'] : []),
    '--listen-ip', '127.0.0.1',
    '--listen-port', '8368',
    '--eager-load',
  ];

  // Keep a short rolling log.  A silent process makes a missing GPU runtime or
  // incompatible driver impossible for a non-technical user to diagnose.
  lastEngineLog = '';
  engineProcess = spawn(exe, args, { cwd: state.root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  engineProcess.stdout?.on('data', appendEngineLog);
  engineProcess.stderr?.on('data', appendEngineLog);
  runningEngineKey = desiredKey;
  engineProcess.once('error', () => {
    engineProcess = null;
    runningEngineKey = null;
  });
  engineProcess.once('exit', () => {
    engineProcess = null;
    runningEngineKey = null;
  });

  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (!engineProcess) {
      throw new Error(engineFailureMessage(engine));
    }
    try {
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return { engine, model };
    } catch { /* Still loading the model. */ }
  }
  throw new Error(`استغرق تحميل النموذج وقتاً أطول من المتوقع؛ تحقق من ذاكرة الجهاز ثم أعد المحاولة.${lastEngineLog.trim() ? ` آخر سجل: ${lastEngineLog.trim().split(/\r?\n/).filter(Boolean).slice(-2).join(' | ')}` : ''}`);
}
