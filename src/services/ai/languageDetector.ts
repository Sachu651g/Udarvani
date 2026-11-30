import type { LanguageCode } from '../../types';
import { detectScriptHint } from '../../utils/normalize';

export type DetectedLanguage = LanguageCode | 'Hinglish';

export interface LanguageDetectionResult {
  language: DetectedLanguage;
  locale: 'hi-IN' | 'kn-IN' | 'mr-IN' | 'en-IN';
  script: 'devanagari' | 'kannada' | 'latin';
  confidence: number;
}

const MARATHI_CUES =
  /(घेतले|दिले|दिलं|परत|किती|बाकी आहे|आहे|नाही|कडे|उधार घेतले|रुपये दिले|साखर|तांदूळ|तेल|दोनशे|चारशे|पाचशे|shambhar|ghetle|parat dile|kiti baki)/i;

const HINDI_CUES =
  /(udhaar|udhar|lautaye|wapas|chuka|baaki|baki|rupaye|samaan|likh do|de diya|de diye|liya|liye|kitna|kitta|उधार|लौटाए|वापस|चुका|बाकी|रुपये|सामान|लिया|दिए|कितना)/i;

const KANNADA_CUES =
  /(udri|udhari|baaki|baki|eshtu|kottaru|togondu|togondru|rupayi|akki|sakkare|enne|ಉದ್ರಿ|ಬಾಕಿ|ಎಷ್ಟು|ಕೊಟ್ಟರು|ತಗೊಂಡ|ರೂಪಾಯಿ)/i;

export function detectLanguageFromTranscript(
  text: string,
  fallbackLanguage: LanguageCode = 'Hindi',
): LanguageDetectionResult {
  const clean = (text || '').trim();
  const scriptHint = detectScriptHint(clean);

  if (scriptHint === 'kannada' || KANNADA_CUES.test(clean)) {
    return {
      language: 'Kannada',
      locale: 'kn-IN',
      script: scriptHint === 'kannada' ? 'kannada' : 'latin',
      confidence: scriptHint === 'kannada' ? 0.96 : 0.82,
    };
  }

  if (MARATHI_CUES.test(clean)) {
    return {
      language: 'Marathi',
      locale: 'mr-IN',
      script: scriptHint === 'devanagari' ? 'devanagari' : 'latin',
      confidence: 0.9,
    };
  }

  if (scriptHint === 'devanagari') {
    return {
      language: fallbackLanguage === 'Marathi' ? 'Marathi' : 'Hindi',
      locale: fallbackLanguage === 'Marathi' ? 'mr-IN' : 'hi-IN',
      script: 'devanagari',
      confidence: 0.92,
    };
  }

  if (HINDI_CUES.test(clean)) {
    const hasEnglishStructure = /\b(credit|payment|paid|balance|received|took|gave|bill)\b/i.test(clean);
    return {
      language: hasEnglishStructure ? 'Hinglish' : 'Hindi',
      locale: 'hi-IN',
      script: 'latin',
      confidence: 0.85,
    };
  }

  if (/\b(took|paid|balance|credit|received|owe|owes|bill|bought|how much|rupees|rs)\b/i.test(clean)) {
    return {
      language: 'English',
      locale: 'en-IN',
      script: 'latin',
      confidence: 0.88,
    };
  }

  const localeMap: Record<LanguageCode, 'hi-IN' | 'kn-IN' | 'mr-IN' | 'en-IN'> = {
    Hindi: 'hi-IN',
    Kannada: 'kn-IN',
    Marathi: 'mr-IN',
    English: 'en-IN',
  };

  return {
    language: fallbackLanguage,
    locale: localeMap[fallbackLanguage],
    script: 'latin',
    confidence: 0.6,
  };
}
