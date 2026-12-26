export interface SpeechSupportInfo {
  supported: boolean;
  reason?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => SpeechRecognitionInstance;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function detectArabicSpeechSupport(): SpeechSupportInfo {
  if (typeof window === 'undefined') {
    return { supported: false, reason: 'الميزة تعمل في المتصفح فقط.' };
  }
  const ctor = getSpeechCtor();
  if (!ctor) {
    return {
      supported: false,
      reason: 'هذا المتصفح لا يدعم الإملاء الصوتي (Web Speech API). يمكنك الكتابة يدوياً دائماً.',
    };
  }
  return { supported: true };
}

export function startArabicDictation(callbacks: {
  onResult: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): (() => void) | null {
  const ctor = getSpeechCtor();
  if (!ctor) {
    callbacks.onError('الإملاء الصوتي غير مدعوم في هذا المتصفح.');
    return null;
  }
  const rec = new ctor();
  rec.lang = 'ar-SA';
  rec.interimResults = false;
  rec.continuous = false;
  rec.maxAlternatives = 1;

  rec.onresult = (ev) => {
    const parts: string[] = [];
    for (let i = 0; i < ev.results.length; i++) {
      const t = ev.results[i]?.[0]?.transcript;
      if (t) parts.push(t);
    }
    callbacks.onResult(parts.join(' ').trim());
  };

  rec.onerror = (ev) => {
    if (ev.error === 'not-allowed') {
      callbacks.onError('تم رفض صلاحية الميكروفون. اسمح بالوصول ثم أعد المحاولة.');
    } else if (ev.error === 'no-speech') {
      callbacks.onError('لم يُلتقط صوت واضح. حاول التحدث قرب الميكروفون.');
    } else if (ev.error === 'language-not-supported') {
      callbacks.onError('اللغة العربية غير مدعومة في محرك الصوت لهذا المتصفح.');
    } else {
      callbacks.onError('تعذّر إكمال التعرف على الصوت. يمكنك الكتابة يدوياً.');
    }
  };

  rec.onend = () => callbacks.onEnd();

  try {
    rec.start();
    return () => {
      try {
        rec.stop();
      } catch {
        // Already stopped
      }
    };
  } catch {
    callbacks.onError('تعذّر بدء الميكروفون.');
    return null;
  }
}
