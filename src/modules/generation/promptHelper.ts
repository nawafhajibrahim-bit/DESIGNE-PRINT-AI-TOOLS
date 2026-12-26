export interface PreparedPrompt {
  scenePrompt: string;
  literalText: string;
  extractedQuotedTexts: string[];
  containsArabic: boolean;
  warnings: string[];
  finalPrompt: string;
}

const ARABIC_REGEX = /[\u0600-\u06FF]/;
const QUOTED_REGEX = /["“«']([^"”»']+)["”»']/g;

/**
 * Separates scene description from literal text/brands/numbers so text that must appear verbatim
 * is never mangled or translated accidentally, and warns when Arabic text rendering may be weak.
 */
export function prepareSmartPrompt(params: {
  rawScene: string;
  literalText: string;
  smartSeparate: boolean;
  providerArabicQuality: 'good' | 'weak' | 'none';
  preferCleanBackground: boolean;
}): PreparedPrompt {
  const sceneTrimmed = params.rawScene.trim();
  const explicitLiteral = params.literalText.trim();
  const extractedQuotedTexts: string[] = [];

  let cleanedScene = sceneTrimmed;
  if (params.smartSeparate) {
    cleanedScene = sceneTrimmed.replace(QUOTED_REGEX, (match, inner) => {
      const val = String(inner || '').trim();
      if (val) extractedQuotedTexts.push(val);
      return match;
    });
  }

  const allLiteral = [explicitLiteral, ...extractedQuotedTexts].filter(Boolean);
  const containsArabic = ARABIC_REGEX.test(allLiteral.join(' ')) || ARABIC_REGEX.test(sceneTrimmed);
  const warnings: string[] = [];

  if (allLiteral.length > 0 && params.providerArabicQuality !== 'good' && ARABIC_REGEX.test(allLiteral.join(' '))) {
    warnings.push(
      'تنبيه: هذا النموذج قد يضعف في كتابة الحروف العربية المتصلة. يُنصح بتوليد خلفية نظيفة بدون نص ثم إضافة النص العربي بدقة داخل المحرر.'
    );
  }

  if (params.smartSeparate && allLiteral.length > 0 && !params.preferCleanBackground) {
    warnings.push(
      `تم الحفاظ على النص الحرفي كما هو دون ترجمة أو تعديل: ${allLiteral.map((t) => `"${t}"`).join('، ')}`
    );
  }

  let finalPrompt = cleanedScene;
  if (params.preferCleanBackground) {
    finalPrompt = `${cleanedScene}. Clean composition with empty negative space reserved for typography, NO text, NO letters, NO watermark.`;
  } else if (explicitLiteral) {
    finalPrompt = `${cleanedScene}. Include the exact literal text: "${explicitLiteral}" (do not translate or alter spelling).`;
  }

  return {
    scenePrompt: cleanedScene,
    literalText: explicitLiteral,
    extractedQuotedTexts,
    containsArabic,
    warnings,
    finalPrompt: finalPrompt.trim(),
  };
}
