import type { LanguageCode } from '../../types';

export const LANGUAGE_LOCALES: Record<LanguageCode, string> = {
  Hindi: 'hi-IN',
  Kannada: 'kn-IN',
  Marathi: 'mr-IN',
  English: 'en-IN',
};

export type VoiceCapabilityReport = {
  supported: boolean;
  locale: string;
  matchedVoiceName: string | null;
  matchedVoiceLang: string | null;
  reason?: string;
};

export interface TTSProvider {
  speak(
    text: string,
    language: LanguageCode,
    callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (reason: string) => void },
  ): VoiceCapabilityReport;
  stop(): void;
  inspectLanguageSupport(language: LanguageCode): VoiceCapabilityReport;
}

/**
 * Returns all installed voices matching the requested language, ordered by quality
 * (exact locale, localService/reliability, Natural/Google/Microsoft).
 * Never returns English voices when Hindi/Kannada/Marathi is requested.
 */
export function rankVoicesForLanguage(
  voices: SpeechSynthesisVoice[],
  language: LanguageCode,
): SpeechSynthesisVoice[] {
  const targetLocale = LANGUAGE_LOCALES[language].toLowerCase();
  const baseLang = targetLocale.split('-')[0];

  const matching = voices.filter((v) => {
    const vLang = (v.lang || '').toLowerCase().replace('_', '-');
    return vLang === targetLocale || vLang.startsWith(`${baseLang}-`) || vLang === baseLang;
  });

  return matching
    .map((v) => {
      let score = 0;
      const vLang = (v.lang || '').toLowerCase().replace('_', '-');
      const name = (v.name || '').toLowerCase();
      if (vLang === targetLocale) score += 10;
      // Local voices work reliably even when offline
      if (v.localService) score += 6;
      if (name.includes('google')) score += 5;
      if (name.includes('natural') || name.includes('neural')) score += 4;
      if (name.includes('microsoft')) score += 3;
      return { voice: v, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.voice);
}

export function selectBestVoiceForLanguage(
  voices: SpeechSynthesisVoice[],
  language: LanguageCode,
): SpeechSynthesisVoice | null {
  return rankVoicesForLanguage(voices, language)[0] ?? null;
}

export class BrowserSpeechSynthesisProvider implements TTSProvider {
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;
  private activeToken = 0;

  inspectLanguageSupport(language: LanguageCode): VoiceCapabilityReport {
    const locale = LANGUAGE_LOCALES[language];
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return {
        supported: false,
        locale,
        matchedVoiceName: null,
        matchedVoiceLang: null,
        reason: 'Browser speechSynthesis API is unavailable.',
      };
    }

    const voices = window.speechSynthesis.getVoices();
    const matched = selectBestVoiceForLanguage(voices, language);

    if (!matched) {
      return {
        supported: false,
        locale,
        matchedVoiceName: null,
        matchedVoiceLang: null,
        reason: `No ${language} (${locale}) voice is installed in this browser/OS. Configure an external TTS provider or install ${language} OS speech pack.`,
      };
    }

    return {
      supported: true,
      locale,
      matchedVoiceName: matched.name,
      matchedVoiceLang: matched.lang,
    };
  }

  speak(
    text: string,
    language: LanguageCode,
    callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (reason: string) => void },
  ): VoiceCapabilityReport {
    const report = this.inspectLanguageSupport(language);
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      callbacks?.onError?.(report.reason || 'Speech synthesis unavailable.');
      return report;
    }

    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    const token = ++this.activeToken;

    // Cancel any queued/active speech cleanly before scheduling the new utterance
    window.speechSynthesis.cancel();

    // Do NOT silently speak Hindi/Kannada using an English voice
    if (!report.supported) {
      callbacks?.onError?.(report.reason || `No ${language} voice installed.`);
      return report;
    }

    const rankedVoices = rankVoicesForLanguage(window.speechSynthesis.getVoices(), language);

    const trySpeakAtIndex = (idx: number) => {
      if (token !== this.activeToken) return;
      const voice = rankedVoices[idx];
      if (!voice) {
        callbacks?.onError?.(`Speech playback failed for ${report.locale}.`);
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = report.locale;
      utterance.voice = voice;
      utterance.rate = 0.94;
      utterance.pitch = 1.0;

      utterance.onstart = () => {
        if (token === this.activeToken) callbacks?.onStart?.();
      };
      utterance.onend = () => {
        if (token === this.activeToken) callbacks?.onEnd?.();
      };
      utterance.onerror = (ev: SpeechSynthesisErrorEvent) => {
        if (token !== this.activeToken) return;
        if (ev?.error === 'interrupted' || ev?.error === 'canceled') return;
        // Retry with the next installed voice for this language if available
        if (idx + 1 < rankedVoices.length) {
          trySpeakAtIndex(idx + 1);
          return;
        }
        callbacks?.onError?.(
          `Speech playback failed for ${report.locale}${ev?.error ? ` (${ev.error})` : ''}.`,
        );
      };

      window.speechSynthesis.speak(utterance);
    };

    // Defer 45ms after cancel() to avoid Chromium's synchronous cancel-before-speak race error
    this.pendingTimer = setTimeout(() => {
      this.pendingTimer = null;
      trySpeakAtIndex(0);
    }, 45);

    return report;
  }

  stop(): void {
    this.activeToken++;
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }
}

export const defaultTTSProvider: TTSProvider = new BrowserSpeechSynthesisProvider();
