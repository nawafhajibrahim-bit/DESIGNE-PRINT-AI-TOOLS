export type ResourceCategory = 'image-generation' | 'api' | 'stock-images' | 'vectors' | 'upscaling' | 'print-tools';
export type FreeAccess = 'free' | 'free-limited' | 'daily-quota' | 'paid' | 'unknown';

export interface ResourceEntry {
  id: string;
  name: string;
  category: ResourceCategory;
  access: FreeAccess;
  summary: string;
  details: string;
  url: string;
  sourceUrl: string;
  builtIn: boolean;
}

export const RESOURCE_CATEGORIES: Array<{ id: ResourceCategory | 'all'; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'image-generation', label: 'توليد الصور' },
  { id: 'api', label: 'API سحابي' },
  { id: 'stock-images', label: 'صور مجانية' },
  { id: 'vectors', label: 'Vectors وSVG' },
  { id: 'upscaling', label: 'تكبير وتحسين' },
  { id: 'print-tools', label: 'أدوات المطبعة' },
];

export const ACCESS_LABELS: Record<FreeAccess, string> = {
  free: 'مجاني',
  'free-limited': 'مجاني بحدود',
  'daily-quota': 'حصة مجانية يومية',
  paid: 'مدفوع',
  unknown: 'لم يتم التحقق',
};

const NEW_RESOURCES_V2: ResourceEntry[] = [
  {
    id: 'pixabay',
    name: 'Pixabay',
    category: 'stock-images',
    access: 'free-limited',
    summary: 'صور ورسوم ومتجهات عالية الجودة؛ قد تتوفر PNG لبعض العناصر.',
    details: 'المحتوى مجاني وقابل للتعديل ولا يتطلب نسبة عادةً، لكن يمنع بيع أو توزيع المحتوى منفرداً بصورته الجوهرية الأصلية. افحص حقوق الأشخاص والعلامات التجارية وشروط كل عنصر؛ لا يوجد ضمان أن كل نتيجة PNG.',
    url: 'https://pixabay.com/',
    sourceUrl: 'https://pixabay.com/service/license-summary/',
    builtIn: true,
  },
  {
    id: 'unsplash',
    name: 'Unsplash',
    category: 'stock-images',
    access: 'free',
    summary: 'صور فوتوغرافية عالية الدقة مجانية للاستخدام التجاري وغير التجاري.',
    details: 'ترخيص Unsplash يسمح بالتنزيل والاستخدام التجاري وغير التجاري دون إذن أو نسبة، ويمنع بيع الصور دون تعديل جوهري أو تجميعها لإنشاء خدمة منافسة. لا يضمن PNG؛ تحقق من حقوق الأشخاص والعلامات عند الحاجة.',
    url: 'https://unsplash.com/',
    sourceUrl: 'https://unsplash.com/license',
    builtIn: true,
  },
  {
    id: 'openverse',
    name: 'Openverse',
    category: 'stock-images',
    access: 'free-limited',
    summary: 'بحث عن صور Creative Commons والملك العام؛ تحقق من ترخيص كل نتيجة.',
    details: 'شروط إعادة الاستخدام تختلف بين النتائج: قد يلزم النسب أو يُمنع الاستخدام التجاري أو التعديل. Openverse لا يتحقق من دقة الترخيص أو الإسناد لكل عمل؛ افتح صفحة المصدر قبل استخدامه في مطبوعة. لا يوجد ضمان عام لتوفر PNG.',
    url: 'https://openverse.org/',
    sourceUrl: 'https://openverse.org/about',
    builtIn: true,
  },
  {
    id: 'wikimedia-commons',
    name: 'Wikimedia Commons',
    category: 'stock-images',
    access: 'free-limited',
    summary: 'صور ووسائط مفتوحة؛ نزّل النسخة الأعلى دقة من صفحة الملف.',
    details: 'معظم الملفات قابلة لإعادة الاستخدام، لكن شروط النسب والترخيص تختلف لكل ملف. افحص صفحة الملف واتبع الرخصة، بما فيها الإسناد أو مشاركة المشتقات بالمثل عند اشتراط ذلك؛ لا يوجد ضمان لصيغة PNG أو لصحة بيانات الحقوق.',
    url: 'https://commons.wikimedia.org/',
    sourceUrl: 'https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia',
    builtIn: true,
  },
  {
    id: 'google-fonts',
    name: 'Google Fonts',
    category: 'print-tools',
    access: 'free',
    summary: 'خطوط مفتوحة المصدر للطباعة والشعارات والاستخدام التجاري.',
    details: 'الخطوط مجانية ومفتوحة المصدر، لكن الترخيص المحدد يختلف من خط لآخر (مثل OFL أو Apache أو Ubuntu). راجع ملف الترخيص للخط، خصوصاً قبل تعديل الخط أو إعادة توزيعه.',
    url: 'https://fonts.google.com/',
    sourceUrl: 'https://fonts.google.com/faq',
    builtIn: true,
  },
  {
    id: 'photopea',
    name: 'Photopea',
    category: 'print-tools',
    access: 'free-limited',
    summary: 'محرر صور بالمتصفح يدعم PSD وPNG وSVG وPDF؛ المجاني يتضمن إعلانات.',
    details: 'تتوفر نسخة مجانية مع إعلانات واشتراك Premium لإزالتها. مجانية المحرر لا تحسم ترخيص الصور أو القوالب المستوردة؛ راجع حقوق كل أصل قبل الاستخدام التجاري، وتحقق من إعدادات التصدير المناسبة للطباعة.',
    url: 'https://www.photopea.com/',
    sourceUrl: 'https://www.photopea.com/api/accounts',
    builtIn: true,
  },
];

const NEW_RESOURCES_V3: ResourceEntry[] = [
  {
    id: 'svgrepo',
    name: 'SVG Repo',
    category: 'vectors',
    access: 'free-limited',
    summary: 'مكتبة كبيرة لأيقونات ورسوم SVG؛ تحقق من ترخيص كل ملف.',
    details: 'تختلف الرخص بين الملك العام وMIT وApache وCreative Commons وغيرها. صفحة الترخيص العامة تذكر منع إعادة البيع كما هي أو إعادة التوزيع بطريقة تشبه الموقع؛ راجع صفحة الأيقونة نفسها قبل الاستخدام التجاري أو الطباعة.',
    url: 'https://www.svgrepo.com/',
    sourceUrl: 'https://www.svgrepo.com/page/licensing/',
    builtIn: true,
  },
  {
    id: 'heroicons',
    name: 'Heroicons',
    category: 'vectors',
    access: 'free',
    summary: 'أيقونات SVG مرتبة بأسلوبين؛ مجموعة مفتوحة المصدر بترخيص MIT.',
    details: 'المصدر الرسمي يصفها بأنها مجانية بترخيص MIT، ويوفر ملفات SVG ومكتبات React وVue. احتفظ بإشعار حقوق النشر والترخيص عند إعادة توزيع المكتبة أو أجزاء منها ضمن برنامج أو حزمة.',
    url: 'https://heroicons.com/',
    sourceUrl: 'https://github.com/tailwindlabs/heroicons/blob/master/LICENSE',
    builtIn: true,
  },
  {
    id: 'google-material-symbols',
    name: 'Google Material Symbols',
    category: 'vectors',
    access: 'free',
    summary: 'أكثر من 2,500 رمز؛ تنزيل أيقونات منفردة بصيغ SVG أو PNG.',
    details: 'وثائق Google الرسمية تنص على ترخيص Apache 2.0، وتتيح مكتبة الرموز تنزيل SVG وPNG. اقرأ شروط Apache، ولا تخلط بين رخصة الأيقونة والعلامات التجارية أو حقوق عناصر أخرى.',
    url: 'https://fonts.google.com/icons',
    sourceUrl: 'https://developers.google.com/fonts/docs/material_symbols',
    builtIn: true,
  },
];

const NEW_RESOURCES_V4: ResourceEntry[] = [
  {
    id: 'inkscape',
    name: 'Inkscape',
    category: 'vectors',
    access: 'free',
    summary: 'محرر متجهات احترافي مفتوح المصدر لتصميم الشعارات وملفات SVG وPDF للطباعة.',
    details: 'بديل مجاني ومفتوح المصدر لبرامج المتجهات التجارية برخصة GPL. مناسب للعمل التجاري وتجهيز الشعارات واللافتات والملصقات بدقة غير محدودة عند الطباعة.',
    url: 'https://inkscape.org/',
    sourceUrl: 'https://inkscape.org/about/license/',
    builtIn: true,
  },
  {
    id: 'gimp',
    name: 'GIMP',
    category: 'print-tools',
    access: 'free',
    summary: 'محرر صور متقدم ومفتوح المصدر لمعالجة الصور وتجهيزها للمطابع.',
    details: 'برنامج سطح مكتب مجاني برخصة GPLv3؛ يسمح بالاستخدام التجاري الكامل دون رسوم، وتبقى ملكية أعمالك النهائية لك بالكامل.',
    url: 'https://www.gimp.org/',
    sourceUrl: 'https://www.gimp.org/about/COPYING',
    builtIn: true,
  },
  {
    id: 'scribus',
    name: 'Scribus',
    category: 'print-tools',
    access: 'free',
    summary: 'برنامج نشر مكتبي مفتوح المصدر يدعم ألوان CMYK وتصدير PDF/X للمطابع.',
    details: 'مصمم خصيصاً لأعمال المطبعة والمجلات والبروشورات والمنشورات متعددة الصفحات مع إدارة ألوان ICC وألوان Spot وتصدير PDF/X.',
    url: 'https://www.scribus.net/',
    sourceUrl: 'https://wiki.scribus.net/canvas/Licensing',
    builtIn: true,
  },
  {
    id: 'squoosh',
    name: 'Squoosh',
    category: 'upscaling',
    access: 'free',
    summary: 'ضغط وتحويل صيغ الصور (WebP/AVIF/JPEG/PNG) محلياً داخل المتصفح.',
    details: 'أداة مفتوحة المصدر من Google Chrome Labs برخصة Apache 2.0. تعمل داخل المتصفح وتساعد على تقليل حجم الصور قبل إرسالها للعملاء أو النشر.',
    url: 'https://squoosh.app/',
    sourceUrl: 'https://github.com/GoogleChromeLabs/squoosh/blob/dev/LICENSE',
    builtIn: true,
  },
  {
    id: 'pdf24',
    name: 'PDF24 Tools',
    category: 'print-tools',
    access: 'free',
    summary: 'أدوات مجانية لدمج وتقسيم وضغط وتحويل ملفات PDF للاستخدام الشخصي والتجاري.',
    details: 'يوفر نسخة ويب وبرنامج Windows مجاني تماماً للدمج والضغط وتحويل الصور إلى PDF وتجهيز ملفات الطباعة دون قيود ترخيص تجارية.',
    url: 'https://tools.pdf24.org/',
    sourceUrl: 'https://www.pdf24.org/en/terms-of-use',
    builtIn: true,
  },
  {
    id: 'lucide-icons',
    name: 'Lucide Icons',
    category: 'vectors',
    access: 'free',
    summary: 'أيقونات SVG نظيفة ومفتوحة المصدر جاهزة للتصميم والطباعة والتطبيقات.',
    details: 'مكتبة أيقونات متجهة برخصة ISC (شبيهة بـ MIT) ومناسبة للاستخدام التجاري والمطبوعات دون إسناد إلزامي مع إبقاء إشعار الرخصة عند إعادة توزيع الحزمة.',
    url: 'https://lucide.dev/',
    sourceUrl: 'https://github.com/lucide-icons/lucide/blob/main/LICENSE',
    builtIn: true,
  },
  {
    id: 'undraw',
    name: 'unDraw',
    category: 'vectors',
    access: 'free-limited',
    summary: 'رسوم توضيحية SVG/PNG قابلة لتغيير اللون مجاناً للمنشورات والمطبوعات.',
    details: 'يسمح بالاستخدام التجاري وغير التجاري بدون نسبة، ويمنع تجميعها في خدمة منافسة أو بيعها كحزمة مستقلة أو استخدامها لتدريب نماذج الذكاء الاصطناعي.',
    url: 'https://undraw.co/',
    sourceUrl: 'https://undraw.co/license',
    builtIn: true,
  },
];

export const DEFAULT_RESOURCES: ResourceEntry[] = [
  {
    id: 'cloudflare-workers-ai',
    name: 'Cloudflare Workers AI — FLUX Schnell',
    category: 'api',
    access: 'daily-quota',
    summary: 'توليد صور مباشر عبر API (مدمج الآن في مولّد البرنامج)؛ 10,000 Neurons مجاناً يومياً.',
    details: 'يتطلب حساب Cloudflare ومعرّف الحساب ورمز API بصلاحية Workers AI. الحصة تُعاد يومياً عند 00:00 UTC؛ إذا تجاوزتها في خطة Workers Free تتوقف الطلبات دون رسوم. التكامل المباشر مفعّل الآن داخل صفحة المزودين وتوليد الصور.',
    url: 'https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/',
    sourceUrl: 'https://developers.cloudflare.com/workers-ai/platform/pricing/',
    builtIn: true,
  },
  {
    id: 'microsoft-designer',
    name: 'Microsoft Designer',
    category: 'image-generation',
    access: 'free-limited',
    summary: 'إنشاء وتعديل صور؛ مجاني بحساب Microsoft مع حدود استخدام.',
    details: 'مرجع Microsoft يذكر أن الاستخدام الشخصي مجاني وأن الاشتراك قد يلزم للاستخدام المتكرر. ترخيص Designer بحساب شخصي للاستخدام غير التجاري فقط؛ لا تستخدمه لأعمال مطبعية تجارية دون ترخيص مناسب.',
    url: 'https://designer.microsoft.com/',
    sourceUrl: 'https://support.microsoft.com/en-us/designer/frequently-asked-questions-about-microsoft-designer',
    builtIn: true,
  },
  {
    id: 'pexels',
    name: 'Pexels',
    category: 'stock-images',
    access: 'free',
    summary: 'صور وفيديو مجانية للاستخدام والتعديل.',
    details: 'الترخيص لا يطلب الإسناد، ويسمح بالتعديل والاستخدام في مواد تسويقية ومطبوعات. يمنع بيع النسخة غير المعدلة كملصق أو منتج مادي، كما توجد قيود على تصوير الأشخاص والعلامات التجارية؛ راجع الترخيص للصورة والاستخدام المحدد.',
    url: 'https://www.pexels.com/',
    sourceUrl: 'https://www.pexels.com/license/',
    builtIn: true,
  },
  ...NEW_RESOURCES_V2.map((entry) => ({ ...entry })),
  ...NEW_RESOURCES_V3.map((entry) => ({ ...entry })),
  ...NEW_RESOURCES_V4.map((entry) => ({ ...entry })),
  {
    id: 'upscayl',
    name: 'Upscayl Desktop',
    category: 'upscaling',
    access: 'free',
    summary: 'تكبير صور بالذكاء الاصطناعي محلياً؛ مجاني ومفتوح المصدر.',
    details: 'يتطلب تنزيل البرنامج، ويعالج الصور على الجهاز دون رفعها إلى موقع. يعتمد التسريع والتوافق على عتاد الجهاز؛ راجع تعليمات النسخة الرسمية قبل التثبيت.',
    url: 'https://upscayl.org/download',
    sourceUrl: 'https://upscayl.org/download',
    builtIn: true,
  },
];

const STORAGE_KEY = 'ai-print-studio-resource-library-v4';
const LEGACY_STORAGE_KEYS = [
  'ai-print-studio-resource-library-v3',
  'ai-print-studio-resource-library-v2',
  'ai-print-studio-resource-library-v1',
];
const CATEGORIES = new Set<ResourceCategory>(RESOURCE_CATEGORIES.filter((c) => c.id !== 'all').map((c) => c.id as ResourceCategory));
const ACCESS_TYPES = new Set<FreeAccess>(Object.keys(ACCESS_LABELS) as FreeAccess[]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeWebUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || !url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function validateResource(value: unknown): value is ResourceEntry {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 100 &&
    typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 100 &&
    typeof value.category === 'string' && CATEGORIES.has(value.category as ResourceCategory) &&
    typeof value.access === 'string' && ACCESS_TYPES.has(value.access as FreeAccess) &&
    typeof value.summary === 'string' && value.summary.trim().length > 0 && value.summary.length <= 180 &&
    typeof value.details === 'string' && value.details.length <= 1000 &&
    typeof value.url === 'string' && normalizeWebUrl(value.url) !== null &&
    typeof value.sourceUrl === 'string' && normalizeWebUrl(value.sourceUrl) !== null &&
    typeof value.builtIn === 'boolean'
  );
}

type LibraryStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function loadResourceLibrary(storage: LibraryStorage = localStorage): ResourceEntry[] {
  try {
    const current = storage.getItem(STORAGE_KEY);
    if (current !== null) {
      const parsed: unknown = JSON.parse(current);
      return Array.isArray(parsed)
        ? parsed.filter(validateResource).map((entry) => ({ ...entry, builtIn: Boolean(entry.builtIn) }))
        : DEFAULT_RESOURCES.map((entry) => ({ ...entry }));
    }

    const legacyKey = LEGACY_STORAGE_KEYS.find((key) => storage.getItem(key) !== null);
    const legacy = legacyKey ? storage.getItem(legacyKey) : null;
    if (legacy === null) return DEFAULT_RESOURCES.map((entry) => ({ ...entry }));
    const parsed: unknown = JSON.parse(legacy);
    if (!Array.isArray(parsed)) return DEFAULT_RESOURCES.map((entry) => ({ ...entry }));

    // Preserve prior customizations/removals and add newly introduced resources once.
    const previous = parsed.filter(validateResource).map((entry) => ({ ...entry, builtIn: Boolean(entry.builtIn) }));
    const previousIds = new Set(previous.map((entry) => entry.id));
    const additions = [
      ...(legacyKey === 'ai-print-studio-resource-library-v1' ? NEW_RESOURCES_V2 : []),
      ...(legacyKey === 'ai-print-studio-resource-library-v1' || legacyKey === 'ai-print-studio-resource-library-v2' ? NEW_RESOURCES_V3 : []),
      ...NEW_RESOURCES_V4,
    ];
    const migrated = [
      ...previous,
      ...additions
        .filter((entry) => !previousIds.has(entry.id))
        .map((entry) => ({ ...entry })),
    ];
    storage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    return migrated;
  } catch {
    return DEFAULT_RESOURCES.map((entry) => ({ ...entry }));
  }
}

export function saveResourceLibrary(entries: ResourceEntry[], storage: Pick<Storage, 'setItem'> = localStorage): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

export function newResourceId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `resource-${Date.now()}-${Math.trunc(Math.random() * 1_000_000)}`;
}
