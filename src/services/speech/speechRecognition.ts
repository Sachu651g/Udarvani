import type { LanguageCode } from '../../types';
import { LANGUAGE_LOCALES } from './speechSynthesis';

export type MicStatus =
  | 'idle'
  | 'starting'
  | 'listening'
  | 'stopping'
  | 'error'
  | 'unsupported';

export type RecognitionDebugInfo = {
  sessionId: string;
  micStatus: MicStatus;
  locale: string;
  interimTranscript: string;
  finalTranscript: string;
  error: string | null;
  startedAt: string | null;
  endedAt: string | null;
  submittedToIntent: boolean;
  confidence: number | null;
};

export type SpeechRecognitionSupport = {
  available: boolean;
  locale: string;
  reason?: string;
};

export interface STTProvider {
  readonly name: string;
  checkSupport(language: LanguageCode): SpeechRecognitionSupport;
  startSession(
    language: LanguageCode,
    handlers: STTSessionHandlers,
  ): STTSessionHandle | null;
}

export type STTSessionHandlers = {
  onDebugUpdate: (info: RecognitionDebugInfo) => void;
  onInterim: (interimText: string, finalSoFar: string) => void;
  onComplete: (finalText: string, confidence: number | undefined, debug: RecognitionDebugInfo) => void;
  onError: (message: string, errorCode: string, debug: RecognitionDebugInfo) => void;
};

export type STTSessionHandle = {
  sessionId: string;
  stop: () => void;
  abort: () => void;
};

export function checkSpeechRecognitionSupport(language: LanguageCode): SpeechRecognitionSupport {
  const locale = LANGUAGE_LOCALES[language];
  if (typeof window === 'undefined') {
    return { available: false, locale, reason: 'Not running in a browser environment.' };
  }
  const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SR) {
    return {
      available: false,
      locale,
      reason:
        'Web Speech API SpeechRecognition is not supported in this browser. Use Chrome/Edge or the text fallback.',
    };
  }
  return { available: true, locale };
}

/**
 * Accumulates ordered final segments by result index and waits for session end
 * (or silence timeout) before emitting a single complete transcript.
 */
export class WebSpeechSTTProvider implements STTProvider {
  readonly name = 'Browser Web Speech API';
  private silenceTimeoutMs: number;
  private noSpeechTimeoutMs: number;

  constructor(options?: { silenceTimeoutMs?: number; noSpeechTimeoutMs?: number }) {
    this.silenceTimeoutMs = options?.silenceTimeoutMs ?? 1800;
    this.noSpeechTimeoutMs = options?.noSpeechTimeoutMs ?? 7000;
  }

  checkSupport(language: LanguageCode): SpeechRecognitionSupport {
    return checkSpeechRecognitionSupport(language);
  }

  startSession(
    language: LanguageCode,
    handlers: STTSessionHandlers,
  ): STTSessionHandle | null {
    const support = this.checkSupport(language);
    const sessionId = `stt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const debug: RecognitionDebugInfo = {
      sessionId,
      micStatus: support.available ? 'starting' : 'unsupported',
      locale: support.locale,
      interimTranscript: '',
      finalTranscript: '',
      error: support.available ? null : (support.reason ?? 'SpeechRecognition unsupported'),
      startedAt: null,
      endedAt: null,
      submittedToIntent: false,
      confidence: null,
    };

    if (!support.available) {
      handlers.onDebugUpdate({ ...debug });
      handlers.onError(debug.error!, 'unsupported', { ...debug });
      return null;
    }

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SR();
    recognition.lang = support.locale;
    // Continuous capture preserves the start of the utterance and natural pauses
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;

    const finalByIndex = new Map<number, string>();
    const confidenceList: number[] = [];
    let latestInterim = '';
    let aborted = false;
    let submitted = false;
    let silenceTimer: ReturnType<typeof setTimeout> | null = null;
    let noSpeechTimer: ReturnType<typeof setTimeout> | null = null;

    const clearTimers = () => {
      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
      if (noSpeechTimer) {
        clearTimeout(noSpeechTimer);
        noSpeechTimer = null;
      }
    };

    const buildFinalText = (): string => {
      const ordered = Array.from(finalByIndex.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, txt]) => txt)
        .filter(Boolean);
      return ordered.join(' ').replace(/\s+/g, ' ').trim();
    };

    const emitDebug = () => {
      handlers.onDebugUpdate({ ...debug });
    };

    const scheduleSilenceStop = () => {
      if (silenceTimer) clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => {
        if (!aborted && !submitted) {
          debug.micStatus = 'stopping';
          emitDebug();
          try {
            recognition.stop();
          } catch {
            // ignore if already stopped
          }
        }
      }, this.silenceTimeoutMs);
    };

    emitDebug();

    recognition.onstart = () => {
      if (aborted) return;
      debug.micStatus = 'listening';
      debug.startedAt = new Date().toISOString();
      emitDebug();

      // If no speech arrives at all within noSpeechTimeoutMs, stop cleanly
      noSpeechTimer = setTimeout(() => {
        if (!aborted && !submitted && finalByIndex.size === 0 && !latestInterim) {
          debug.micStatus = 'stopping';
          emitDebug();
          try {
            recognition.stop();
          } catch {
            // ignore
          }
        }
      }, this.noSpeechTimeoutMs);
    };

    recognition.onresult = (e: any) => {
      if (aborted || submitted) return;
      if (noSpeechTimer) {
        clearTimeout(noSpeechTimer);
        noSpeechTimer = null;
      }

      const interimParts: string[] = [];
      const startIdx = typeof e.resultIndex === 'number' ? e.resultIndex : 0;

      for (let i = startIdx; i < e.results.length; i++) {
        const res = e.results[i];
        const alt = res?.[0];
        const text = String(alt?.transcript || '').trim();
        if (!text) continue;

        if (res.isFinal) {
          // Preserve earlier segments; never overwrite an earlier index with a partial
          finalByIndex.set(i, text);
          if (typeof alt?.confidence === 'number' && alt.confidence > 0) {
            confidenceList.push(alt.confidence);
          }
        } else {
          interimParts.push(text);
        }
      }

      latestInterim = interimParts.join(' ').trim();
      debug.finalTranscript = buildFinalText();
      debug.interimTranscript = latestInterim;
      if (confidenceList.length > 0) {
        debug.confidence =
          confidenceList.reduce((sum, c) => sum + c, 0) / confidenceList.length;
      }
      emitDebug();

      // Do NOT process interim results as final; wait for onend after silence
      handlers.onInterim(latestInterim, debug.finalTranscript);
      scheduleSilenceStop();
    };

    recognition.onerror = (ev: any) => {
      clearTimers();
      if (aborted) return;
      const errCode = String(ev?.error || 'unknown');
      debug.micStatus = 'error';
      debug.endedAt = new Date().toISOString();

      let message = 'Could not hear clearly. Please try again or type your command.';
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        message = 'Microphone permission denied. Allow microphone access or use text input.';
      } else if (errCode === 'no-speech') {
        message = 'No speech detected. Tap the mic and speak clearly.';
      } else if (errCode === 'audio-capture') {
        message = 'No microphone was found or audio capture failed.';
      } else if (errCode === 'language-not-supported') {
        message = `${language} speech recognition is not supported on this browser/device.`;
      }

      debug.error = `${errCode}: ${message}`;
      emitDebug();
      submitted = true;
      handlers.onError(message, errCode, { ...debug });
    };

    recognition.onend = () => {
      clearTimers();
      debug.endedAt = new Date().toISOString();

      if (aborted || submitted) {
        debug.micStatus = 'idle';
        emitDebug();
        return;
      }

      submitted = true;
      debug.micStatus = 'idle';

      // Combine all finalized segments; if browser ended before marking final, use last interim only if non-empty
      const finalText = buildFinalText() || latestInterim;
      debug.finalTranscript = finalText;

      if (!finalText) {
        debug.error = 'empty-transcript: No speech captured before microphone stopped.';
        debug.submittedToIntent = false;
        emitDebug();
        handlers.onError('No speech detected. Tap the mic and speak your complete sentence.', 'no-speech', {
          ...debug,
        });
        return;
      }

      const avgConfidence =
        confidenceList.length > 0
          ? confidenceList.reduce((sum, c) => sum + c, 0) / confidenceList.length
          : undefined;

      debug.submittedToIntent = true;
      emitDebug();
      handlers.onComplete(finalText, avgConfidence, { ...debug });
    };

    try {
      recognition.start();
    } catch (err) {
      clearTimers();
      debug.micStatus = 'error';
      debug.error = err instanceof Error ? err.message : 'Microphone could not start.';
      emitDebug();
      handlers.onError('Microphone could not start. Check browser permission.', 'start-failed', {
        ...debug,
      });
      return null;
    }

    return {
      sessionId,
      stop: () => {
        clearTimers();
        if (!aborted && !submitted) {
          debug.micStatus = 'stopping';
          emitDebug();
          try {
            recognition.stop();
          } catch {
            // ignore
          }
        }
      },
      abort: () => {
        aborted = true;
        clearTimers();
        debug.micStatus = 'idle';
        debug.endedAt = new Date().toISOString();
        emitDebug();
        try {
          recognition.abort();
        } catch {
          // ignore
        }
      },
    };
  }
}

export const defaultSTTProvider: STTProvider = new WebSpeechSTTProvider();
