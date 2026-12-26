import type { HardwareReport, LocalModelEntry } from './types';

export interface DeviceEvaluation {
  summary: string;
  warnings: string[];
  hasNvidiaGpu: boolean;
  hasAmdGpu: boolean;
  hasIntelGpu: boolean;
  primaryGpuName: string;
  recommendedEngineId: string;
  recommendedEngineLabel: string;
  recommendedModelId: 'sd15' | 'sdxl-base';
  recommendedModelLabel: string;
  diskLow: boolean;
  models: LocalModelEntry[];
}

/**
 * Windows can list an integrated GPU before a discrete one.  The first entry
 * is therefore not necessarily the device that will run the model.  Prefer
 * CUDA-capable NVIDIA, then the GPU with the most reliably reported VRAM.
 */
function chooseComputeGpu(gpus: HardwareReport['gpus']) {
  const priority = (gpu: HardwareReport['gpus'][number]) =>
    gpu.vendor === 'NVIDIA' ? 3 : gpu.vendor === 'AMD' ? 2 : gpu.vendor === 'Intel' ? 1 : 0;
  return [...gpus].sort((a, b) =>
    priority(b) - priority(a) || (b.vramGB ?? -1) - (a.vramGB ?? -1)
  )[0] ?? null;
}

export function evaluateHardwareForLocalAi(hw: HardwareReport): DeviceEvaluation {
  const warnings: string[] = [];
  const primaryGpu = chooseComputeGpu(hw.gpus);
  const hasNvidiaGpu = hw.gpus.some((g) => g.vendor === 'NVIDIA');
  const hasAmdGpu = hw.gpus.some((g) => g.vendor === 'AMD');
  const hasIntelGpu = hw.gpus.some((g) => g.vendor === 'Intel');
  const bestVramGB = primaryGpu?.vramGB ?? 0;
  const vramGB = primaryGpu?.vramGB ?? null;
  const isRx580 = Boolean(primaryGpu && /RX\s?5[0-9]{2}|RX\s?4[0-9]{2}/i.test(primaryGpu.name));
  const freeDisk = hw.primaryFreeDiskGB ?? 0;

  let recommendedEngineId = 'win-cpu';
  let recommendedEngineLabel = 'CPU فقط (متوافق مع أي جهاز)';
  if (hw.platform === 'darwin') {
    recommendedEngineId = 'macos-arm64';
    recommendedEngineLabel = 'macOS Apple Silicon (Metal)';
  } else if (hw.platform === 'linux') {
    recommendedEngineId = hasNvidiaGpu || hasAmdGpu || hasIntelGpu ? 'linux-vulkan' : 'linux-cpu';
    recommendedEngineLabel = recommendedEngineId === 'linux-vulkan' ? 'Linux Vulkan' : 'Linux CPU';
  } else if (hasNvidiaGpu) {
    recommendedEngineId = 'win-cuda12';
    recommendedEngineLabel = 'NVIDIA CUDA 12 (مع حزمة التشغيل)';
  } else if (hasAmdGpu || hasIntelGpu) {
    recommendedEngineId = 'win-vulkan';
    recommendedEngineLabel = `Vulkan (${hasAmdGpu ? 'AMD' : 'Intel'})`;
  }

  const useSdxl = bestVramGB >= 8 && hw.ramGB >= 16 && !isRx580;
  const recommendedModelId: 'sd15' | 'sdxl-base' = useSdxl ? 'sdxl-base' : 'sd15';
  const recommendedModelLabel = useSdxl ? 'Stable Diffusion XL 1.0' : 'Stable Diffusion 1.5';
  const requiredFreeGB = useSdxl ? (hasNvidiaGpu ? 9.2 : 8.2) : (hasNvidiaGpu ? 6.5 : 5.5);

  const spaciousDisk = hw.disks.find((d) => d.freeGB >= requiredFreeGB);
  const diskLow = hw.primaryFreeDiskGB !== null && freeDisk < requiredFreeGB && !spaciousDisk;

  if (diskLow) {
    warnings.push(`لا تتوفر مساحة كافية للتثبيت المقترح (يلزم نحو ${requiredFreeGB} GB على قرص واحد). اختر قرصاً آخر أو نموذجاً أخف أو أفرغ مساحة ثم أعد الفحص.`);
  } else if (spaciousDisk && hw.primaryFreeDiskGB !== null && hw.primaryFreeDiskGB < requiredFreeGB) {
    warnings.push(`القرص الأساسي محدود؛ سيختار المثبّت تلقائياً القرص ${spaciousDisk.mount} لتخزين المحرك والنموذج.`);
  }
  if (hasNvidiaGpu) {
    warnings.push('تم اكتشاف بطاقة NVIDIA؛ سيُنزّل البرنامج محرك CUDA 12 الرسمي مع حزمة cudart تلقائياً للحصول على أفضل سرعة. تأكد من تحديث تعريف NVIDIA.');
  }
  if ((hasAmdGpu || hasIntelGpu) && !hasNvidiaGpu) {
    const vendor = hasAmdGpu ? 'AMD' : 'Intel';
    warnings.push(`سيُنزّل البرنامج محرك Vulkan مع بطاقة ${vendor}. نجاح التسريع يعتمد على الطراز والتعريف؛ ويمكنك التبديل في أي وقت إلى ROCm (لبطاقات AMD الحديثة) أو CPU من صفحة الإعداد.`);
  }
  if (!primaryGpu || vramGB === null) {
    warnings.push('لم تُقرأ ذاكرة الفيديو بدقة؛ سيبدأ البرنامج باختيار آمن ومتوافق مع جهازك، ولا نضمن التسريع قبل اختبار التوليد.');
  }
  if (primaryGpu?.vramNote) warnings.push(primaryGpu.vramNote);
  if (hw.ramGB < 12) warnings.push(`ذاكرة RAM (${hw.ramGB} GB) محدودة؛ قد يكون التوليد بطيئاً، وأغلق البرامج الثقيلة أثناء الاستخدام.`);
  if (primaryGpu?.vendor === 'AMD' && isRx580) {
    warnings.push('بطاقة AMD من جيل RX 400/500 قديمة وقد تكون قراءة VRAM غير دقيقة (4 أو 8 GB). اخترنا لك SD 1.5 الأخف مع Vulkan، ويمكنك الرجوع إلى CPU عند الحاجة.');
  }

  const sdxlModel: LocalModelEntry = {
    id: 'sdxl-base',
    name: 'Stable Diffusion XL 1.0 (دقة طباعة أعلى)',
    engine: `${recommendedEngineLabel} — stable-diffusion.cpp`,
    task: 'image-generation',
    downloadSizeGB: 6.9,
    minRamGB: 16,
    recommendedDiskFreeGB: 8.2,
    license: 'CreativeML OpenRAIL++-M',
    commercialUseNote: 'مسموح بالاستخدام التجاري وفق شروط OpenRAIL++-M.',
    sourceUrl: 'https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0',
    compatibility: diskLow ? 'unsupported' : useSdxl ? 'likely' : 'uncertain',
    compatibilityReason: useSdxl
      ? 'ذاكرة الفيديو والنظام لديك مناسبتان لتشغيل SDXL بدقة 1024×1024 مع جودة أعلى للخلفيات الإعلانية.'
      : 'يوصى به لبطاقات 8 GB VRAM فأكثر و16 GB RAM فأكثر؛ على الأجهزة الأخف قد يكون بطيئاً.',
    computeTarget: primaryGpu ? `${recommendedEngineLabel}` : 'CPU (بطيء جداً لـ SDXL)',
    status: 'not-installed',
    storageFolder: 'يختار التطبيق القرص المتاح الأكبر تلقائياً',
  };

  const sd15Model: LocalModelEntry = {
    id: 'sd15',
    name: 'Stable Diffusion 1.5 (الأخف والأكثر توافقاً)',
    engine: `${recommendedEngineLabel} — stable-diffusion.cpp`,
    task: 'image-generation',
    downloadSizeGB: 4.3,
    minRamGB: 8,
    recommendedDiskFreeGB: 5.5,
    license: 'المحرك MIT | النموذج CreativeML OpenRAIL-M',
    commercialUseNote: 'راجع رخصة OpenRAIL-M وشروط النموذج والاستخدام التجاري قبل النشر.',
    sourceUrl: 'https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5',
    compatibility: diskLow ? 'unsupported' : hasNvidiaGpu ? 'likely' : 'uncertain',
    compatibilityReason: diskLow
      ? 'المساحة غير كافية حالياً؛ لن يبدأ التنزيل.'
      : 'خيار خفيف ومتوافق مع معظم الأجهزة والبطاقات المتوسطة والقديمة أو المعالج فقط، ويُفحص ببصمة SHA-256.',
    computeTarget: primaryGpu ? `${recommendedEngineLabel}` : 'CPU (أبطأ)',
    status: 'not-installed',
    storageFolder: 'يختار التطبيق القرص المتاح الأكبر تلقائياً',
  };

  const builtin: LocalModelEntry = {
    id: 'builtin-catmull-rom',
    name: 'بدون تنزيل — تحسين/تكبير أساسي',
    engine: 'أداة التحسين المدمجة في التطبيق',
    task: 'upscaling',
    downloadSizeGB: 0,
    minRamGB: 2,
    recommendedDiskFreeGB: 0.1,
    license: 'مدمج مع المشروع',
    commercialUseNote: 'الحقوق تعتمد على الصورة الأصلية ومصدرها.',
    sourceUrl: '',
    compatibility: 'tested',
    compatibilityReason: 'جاهز دون تثبيت أو إنترنت. يحسّن/يكبّر صورة موجودة ولا ينشئ صورة من وصف نصي.',
    computeTarget: 'CPU داخل التطبيق',
    status: 'built-in',
    storageFolder: 'مدمج داخل التطبيق',
  };

  const summary = diskLow
    ? 'الأداة المدمجة جاهزة فوراً؛ لا تبدأ تنزيل المحرك حتى تتوفر مساحة كافية.'
    : !primaryGpu
      ? `لم تُكتشف بطاقة مستقلة — نوصي تلقائياً بمحرك ${recommendedEngineLabel} مع نموذج ${recommendedModelLabel}.`
      : `نوصي تلقائياً لجهازك بمحرك ${recommendedEngineLabel} مع نموذج ${recommendedModelLabel}.`;

  const orderedModels = useSdxl ? [sdxlModel, sd15Model, builtin] : [sd15Model, sdxlModel, builtin];

  return {
    summary,
    warnings,
    hasNvidiaGpu,
    hasAmdGpu,
    hasIntelGpu,
    primaryGpuName: primaryGpu?.name ?? 'لم تُكتشف بطاقة مستقلة',
    recommendedEngineId,
    recommendedEngineLabel,
    recommendedModelId,
    recommendedModelLabel,
    diskLow,
    models: orderedModels,
  };
}
