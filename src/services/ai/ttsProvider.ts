import type { LanguageCode } from '../../types';
import {
  defaultTTSProvider,
  LANGUAGE_LOCALES,
  type VoiceCapabilityReport,
} from '../speech/speechSynthesis';

/**
 * Enhanced TTS wrapper:
 * 1. Uses Neural Indian Edge-TTS (/api/speech/tts) when the AI backend is online
 *    so Hindi, Kannada, Marathi, and English ALL speak naturally even when OS
 *    speech packs are not installed.
 * 2. Falls back to Browser Web Speech Synthesis when offline.
 * 3. Tracks active speaking state & recent spoken text so the microphone NEVER
 *    captures assistant speech as a new command.
 */
class GuardedTTSService {
  private speaking = false;
  private lastSpokenText = '';
  private lastEndedAt = 0;
  private readonly cooldownMs = 700;
  private backendUrl = 'http://127.0.0.1:8000';
  private backendOnline = false;
  private activeAudio: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;

  configure(options: { backendUrl?: string; backendOnline?: boolean }): void {
    if (options.backendUrl) {
      this.backendUrl = options.backendUrl.replace(/\/$/, '');
    }
    if (typeof options.backendOnline === 'boolean') {
      this.backendOnline = options.backendOnline;
    }
  }

  isSpeakingOrCoolingDown(): boolean {
    if (this.speaking) return true;
    return Date.now() - this.lastEndedAt < this.cooldownMs;
  }

  /**
   * Returns true if the recognized transcript is likely acoustic echo of the assistant's own TTS.
   */
  isEchoOfRecentTTS(transcript: string): boolean {
    if (!this.lastSpokenText) return false;
    if (Date.now() - this.lastEndedAt > 6000 && !this.speaking) return false;

    const cleanIn = transcript.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').trim();
    const cleanSpoken = this.lastSpokenText.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').trim();
    if (!cleanIn || cleanIn.length < 4) return false;

    if (cleanSpoken.includes(cleanIn) || cleanIn.includes(cleanSpoken)) {
      return true;
    }

    const inTokens = new Set(cleanIn.split(/\s+/));
    const spokenTokens = cleanSpoken.split(/\s+/);
    const overlap = spokenTokens.filter((t) => inTokens.has(t)).length;
    return inTokens.size >= 3 && overlap / inTokens.size >= 0.65;
  }

  speak(
    text: string,
    language: LanguageCode,
    callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (reason: string) => void },
  ): VoiceCapabilityReport {
    this.stop();
    this.lastSpokenText = text;
    const locale = LANGUAGE_LOCALES[language];

    // Prefer Neural Edge-TTS from local backend when online (guarantees Kannada/Marathi/Hindi voices)
    if (this.backendOnline && typeof window !== 'undefined' && typeof Audio !== 'undefined') {
      this.speakViaNeuralBackend(text, language, callbacks);
      return {
        supported: true,
        locale,
        matchedVoiceName: `Neural ${language} (${locale})`,
        matchedVoiceLang: locale,
      };
    }

    return defaultTTSProvider.speak(text, language, {
      onStart: () => {
        this.speaking = true;
        callbacks?.onStart?.();
      },
      onEnd: () => {
        this.speaking = false;
        this.lastEndedAt = Date.now();
        callbacks?.onEnd?.();
      },
      onError: (reason) => {
        this.speaking = false;
        this.lastEndedAt = Date.now();
        callbacks?.onError?.(reason);
      },
    });
  }

  private async speakViaNeuralBackend(
    text: string,
    language: LanguageCode,
    callbacks?: { onStart?: () => void; onEnd?: () => void; onError?: (reason: string) => void },
  ): Promise<void> {
    try {
      const resp = await fetch(`${this.backendUrl}/api/speech/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language }),
      });
      if (!resp.ok) {
        throw new Error(`Neural TTS HTTP ${resp.status}`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      this.activeObjectUrl = url;
      const audio = new Audio(url);
      this.activeAudio = audio;

      audio.onplay = () => {
        this.speaking = true;
        callbacks?.onStart?.();
      };
      audio.onended = () => {
        this.cleanupAudio();
        this.speaking = false;
        this.lastEndedAt = Date.now();
        callbacks?.onEnd?.();
      };
      audio.onerror = () => {
        this.cleanupAudio();
        this.speaking = false;
        this.lastEndedAt = Date.now();
        // Fallback to browser TTS on playback error
        defaultTTSProvider.speak(text, language, callbacks);
      };

      await audio.play();
    } catch {
      this.cleanupAudio();
      this.speaking = false;
      defaultTTSProvider.speak(text, language, {
        onStart: () => {
          this.speaking = true;
          callbacks?.onStart?.();
        },
        onEnd: () => {
          this.speaking = false;
          this.lastEndedAt = Date.now();
          callbacks?.onEnd?.();
        },
        onError: (reason) => {
          this.speaking = false;
          this.lastEndedAt = Date.now();
          callbacks?.onError?.(reason);
        },
      });
    }
  }

  private cleanupAudio(): void {
    if (this.activeAudio) {
      try {
        this.activeAudio.pause();
        this.activeAudio.src = '';
      } catch {
        // ignore
      }
      this.activeAudio = null;
    }
    if (this.activeObjectUrl) {
      try {
        URL.revokeObjectURL(this.activeObjectUrl);
      } catch {
        // ignore
      }
      this.activeObjectUrl = null;
    }
  }

  stop(): void {
    this.cleanupAudio();
    this.speaking = false;
    this.lastEndedAt = Date.now();
    defaultTTSProvider.stop();
  }

  inspectLanguageSupport(language: LanguageCode): VoiceCapabilityReport {
    if (this.backendOnline) {
      const locale = LANGUAGE_LOCALES[language];
      return {
        supported: true,
        locale,
        matchedVoiceName: `Neural ${language} (${locale})`,
        matchedVoiceLang: locale,
      };
    }
    return defaultTTSProvider.inspectLanguageSupport(language);
  }
}

export const guardedTTS = new GuardedTTSService();
