export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/svg+xml',
];

export const MAX_IMAGE_FILE_BYTES = 80 * 1024 * 1024; // 80 MB safety cap
export const WARN_IMAGE_PIXELS = 40_000_000; // 40 MP warning
export const MAX_CANVAS_SIDE_PX = 16384;

export interface ImageValidationResult {
  ok: boolean;
  error?: string;
  warning?: string;
}

export function validateImageFile(file: File): ImageValidationResult {
  if (!file) return { ok: false, error: 'لم يتم اختيار ملف.' };
  const isAllowed =
    ALLOWED_IMAGE_MIME_TYPES.includes(file.type) ||
    /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);
  if (!isAllowed) {
    return {
      ok: false,
      error: 'صيغة الملف غير مدعومة. استخدم PNG أو JPG أو WebP أو SVG.',
    };
  }
  if (file.size === 0) {
    return { ok: false, error: 'الملف فارغ.' };
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    return {
      ok: false,
      error: `حجم الملف كبير جداً (${Math.round(file.size / 1024 / 1024)} MB). الحد الآمن في المتصفح هو 80 MB لمنع انهيار الذاكرة.`,
    };
  }
  const warning =
    file.size > 25 * 1024 * 1024
      ? 'الملف كبير وقد يستغرق وقتاً أطول أثناء المعالجة أو التصدير.'
      : undefined;
  return { ok: true, warning };
}

export function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('تعذّر قراءة الصورة. قد يكون الملف تالفاً أو بصيغة غير متوافقة.'));
    };
    img.src = url;
  });
}

export async function getBlobImageInfo(
  blob: Blob
): Promise<{ width: number; height: number; hasTransparency: boolean }> {
  const img = await loadImageFromBlob(blob);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (width <= 0 || height <= 0) {
    throw new Error('أبعاد الصورة غير صالحة.');
  }

  let hasTransparency = false;
  if (blob.type === 'image/png' || blob.type === 'image/webp' || blob.type === 'image/gif') {
    const sampleSize = 128;
    const scale = Math.min(1, sampleSize / Math.max(width, height));
    const sw = Math.max(1, Math.round(width * scale));
    const sh = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, sw, sh);
      const data = ctx.getImageData(0, 0, sw, sh).data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 250) {
          hasTransparency = true;
          break;
        }
      }
    }
  }

  return { width, height, hasTransparency };
}

export async function createThumbnailDataUrl(
  blob: Blob,
  maxSide = 360
): Promise<string> {
  const img = await loadImageFromBlob(blob);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const tw = Math.max(1, Math.round(w * scale));
  const th = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذّر إنشاء صورة مصغرة');
  ctx.drawImage(img, 0, 0, tw, th);
  return canvas.toDataURL('image/jpeg', 0.78);
}

export async function convertImageBlob(
  blob: Blob,
  format: 'image/png' | 'image/jpeg',
  quality = 0.92,
  bgColor = '#ffffff'
): Promise<Blob> {
  const img = await loadImageFromBlob(blob);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذّر تهيئة محرك الرسم.');
  if (format === 'image/jpeg') {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('فشل تحويل الصورة إلى الصيغة المطلوبة.'));
      },
      format,
      format === 'image/jpeg' ? quality : undefined
    );
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function base64ToBlob(base64: string, mimeType = 'image/png'): Blob {
  const cleaned = base64.includes(',') ? base64.split(',')[1] : base64;
  const byteChars = atob(cleaned);
  const byteNums = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNums[i] = byteChars.charCodeAt(i);
  }
  return new Blob([byteNums], { type: mimeType });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  let buffer: ArrayBuffer;
  if (typeof blob.arrayBuffer === 'function') {
    buffer = await blob.arrayBuffer();
  } else {
    buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error ?? new Error('تعذّر قراءة الملف.'));
      reader.readAsArrayBuffer(blob);
    });
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'ai-print-studio';
}
