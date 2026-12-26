# إشعارات الطرف الثالث والتراخيص — THIRD_PARTY_NOTICES.md

تم التحقق من الحزم المثبتة في `package.json`. الكود المفتوح المصدر لا يعني تلقائياً أن أوزان نماذج AI الخارجية مسموحة تجارياً — راجع رخصة كل نموذج بشكل مستقل قبل الاستخدام التجاري.

| الحزمة | الاستخدام | الترخيص الشائع | ملاحظة |
| --- | --- | --- | --- |
| `react` / `react-dom` | واجهة المستخدم | MIT | مسموح تجارياً |
| `vite` | أداة البناء والتطوير | MIT | مسموح تجارياً |
| `typescript` | التحقق من الأنواع | Apache-2.0 | مسموح تجارياً |
| `tailwindcss` / `@tailwindcss/vite` | التصميم والتنسيق | MIT | مسموح تجارياً |
| `konva` / `react-konva` | محرر التصميم ثنائي الأبعاد | MIT | مسموح تجارياً |
| `dexie` | التخزين المحلي IndexedDB | Apache-2.0 | مسموح تجارياً |
| `zustand` | إدارة الحالة | MIT | مسموح تجارياً |
| `zod` | التحقق من البيانات والنسخ الاحتياطية | MIT | مسموح تجارياً |
| `pdf-lib` | تصدير PDF بمقاس فعلي | MIT | مسموح تجارياً |
| `lucide-react` | الأيقونات | ISC | مسموح تجارياً |
| `vitest` / `@testing-library/*` / `jsdom` / `fake-indexeddb` | الاختبارات (devDependencies) | MIT / Apache-2.0 | غير مضمّنة في حزمة الإنتاج |
| `eslint` / `@typescript-eslint/*` | فحص الجودة (devDependencies) | MIT | غير مضمّنة في حزمة الإنتاج |

## محركات ونماذج خارجية مشار إليها (غير مثبتة أو مضمّنة)
- **stable-diffusion.cpp:** الكود تحت رخصة MIT — أوزان النماذج (مثل SD 1.5 / SDXL) تخضع لتراخيص منفصلة (مثل CreativeML OpenRAIL-M / OpenRAIL++-M).
- **Real-ESRGAN:** رخصة BSD-3-Clause (راجع رخصة كل وزن نموذج رسمي).
- **ComfyUI:** الكود تحت رخصة GPL-3.0.
- **خطوط Google Fonts:** `Cairo`, `IBM Plex Sans Arabic`, `Tajawal`, `Noto Kufi Arabic`, `Amiri` (تُحمّل عبر الرابط عند توفر الإنترنت، تحت رخصة SIL OFL 1.1).
