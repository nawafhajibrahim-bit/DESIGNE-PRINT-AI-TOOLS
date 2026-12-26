# دليل إعداد الذكاء الاصطناعي المحلي — LOCAL_AI_SETUP_AR.md

## فحص العتاد الذي تم عليه الاختبار
- **النظام:** Microsoft Windows 10 Pro (Build 19045)
- **المعالج:** AMD Ryzen 5 5500 (6 أنوية / 12 خيط)
- **الذاكرة:** 15.8 GB RAM
- **بطاقة الرسوميات:** AMD Radeon RX 580 2048SP (تعريف `31.0.21925.1001`؛ قراءة Win32 تحدّ VRAM عند 4GB وقد تكون البطاقة الفعلية 4GB أو 8GB)
- **المساحة الحرة المكتشفة:** القرص `C:` نحو **14.97 GB** متاحة، والقرص `D:` نحو **531.24 GB** متاحة.

## تنبيهات مهمة
1. **لا توجد CUDA على بطاقات AMD:** لا يُنصح بأي خطوة تفترض CUDA على بطاقة RX 580.
2. **الأدوات المدمجة تعمل فوراً:** التكبير والتحسين التقليدي (Web Worker)، محرر النصوص العربية، تجهيز الطباعة، ومحرك Nesting تعمل بالكامل بدون تنزيل أي نماذج أو محركات.
3. **المساحة على القرص `C:` محدودة:** إذا قررت مستقبلاً تجربة محرك محلي مثل `stable-diffusion.cpp` أو `AUTOMATIC1111 WebUI`، ضع مجلد المحرك والنماذج على قرص بمساحة كبيرة (مثل `D:`) وليس داخل `C:`.

## ربط خادم محلي جاهز (اختياري)
إذا شغّلت محركاً محلياً على جهازك:
- **Stable Diffusion WebUI API:** شغّله مع خيار `--api` على `http://127.0.0.1:7860`، ثم افتح صفحة **المزودون والإعدادات** في التطبيق واضغط **اختبار الاتصال**.
- **ComfyUI:** متاح لفحص الاتصال على `http://127.0.0.1:8188`.
- **Ollama:** متاح لفحص الاتصال على `http://127.0.0.1:11434`.

## المصادر الرسمية
- stable-diffusion.cpp: https://github.com/leejet/stable-diffusion.cpp
- Real-ESRGAN: https://github.com/xinntao/Real-ESRGAN
- AUTOMATIC1111 API: https://github.com/AUTOMATIC1111/stable-diffusion-webui/wiki/API
- ComfyUI: https://github.com/comfyanonymous/ComfyUI
- Ollama: https://ollama.com/
