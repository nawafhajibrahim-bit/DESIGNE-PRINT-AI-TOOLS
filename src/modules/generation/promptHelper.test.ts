import { describe, expect, it } from 'vitest';
import { prepareSmartPrompt } from './promptHelper';
import { matchCustomPrintToGenSize } from '../generation/presets';

describe('Generation Prompt Helper & Size Matching', () => {
  it('preserves literal brand/Arabic text and warns on weak Arabic rendering models', () => {
    const res = prepareSmartPrompt({
      rawScene: 'خلفية إعلانية فاخرة لعلامة "اليمامة"',
      literalText: 'عرض خاص 50% - أهلاً وسهلاً',
      smartSeparate: true,
      providerArabicQuality: 'weak',
      preferCleanBackground: false,
    });
    expect(res.containsArabic).toBe(true);
    expect(res.extractedQuotedTexts).toContain('اليمامة');
    expect(res.finalPrompt).toContain('عرض خاص 50% - أهلاً وسهلاً');
    expect(res.warnings.some((w) => w.includes('المحر'))).toBe(true);
  });

  it('requests clean no-text background when preferCleanBackground is enabled', () => {
    const res = prepareSmartPrompt({
      rawScene: 'خلفية قهوة مختصة دافئة',
      literalText: 'قهوة الصباح',
      smartSeparate: true,
      providerArabicQuality: 'weak',
      preferCleanBackground: true,
    });
    expect(res.finalPrompt).toContain('NO text');
  });

  it('never pretends a 2-meter banner is generated directly at 2 meters', () => {
    const matched = matchCustomPrintToGenSize(2, 1, 'm');
    expect(matched.printWidthMm).toBe(2000);
    expect(matched.printHeightMm).toBe(1000);
    expect(matched.genWidthPx).toBe(1536);
    expect(matched.genHeightPx).toBe(1024);
    expect(matched.needsUpscaleNote).toBeTruthy();
  });
});
