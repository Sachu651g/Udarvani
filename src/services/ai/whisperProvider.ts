import type { LanguageCode } from '../../types';
import type {
  RecognitionDebugInfo,
  STTProvider,
  STTSessionHandle,
  STTSessionHandlers,
  SpeechRecognitionSupport,
} from '../speech/speechRecognition';
import { LANGUAGE_LOCALES } from '../speech/speechSynthesis';
import { guardedTTS } from './ttsProvider';

export type WhisperTranscribeResponse = {
  ok: boolean;
  transcript: string;
  language: string;
  languageProbability?: number;
  confidence: number;
  durationSec?: number;
  latencyMs?: number;
  model?: string;
  device?: string;
  error?: string;
};

/**
 * Real microphone audio capture + Whisper Small (244M) backend STT provider.
 * Features:
 * - Web Audio API AnalyserNode real-time VAD / Silence Auto-Stop (stops ~1.5s after speech ends)
 * - echoCancellation, noiseSuppression, autoGainControl
 * - TTS self-speech echo guard
 */
export class WhisperSTTProvider implements STTProvider {
  readonly name = 'OpenAI Whisper Small (244M)';
  private backendUrl: string;
  private activeLock = false;

  constructor(backendUrl = 'http://127.0.0.1:8000') {
    this.backendUrl = backendUrl.replace(/\/$/, '');
  }

  setBackendUrl(url: string): void {
    this.backendUrl = url.replace(/\/$/, '');
  }

  checkSupport(language: LanguageCode): SpeechRecognitionSupport {
    const locale = LANGUAGE_LOCALES[language];
    if (
      typeof window === 'undefined' ||
      !navigator?.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      return {
        available: false,
        locale,
        reason: 'Browser MediaRecorder / getUserMedia is unavailable.',
      };
    }
    return { available: true, locale };
  }

  startSession(language: LanguageCode, handlers: STTSessionHandlers): STTSessionHandle | null {
    const support = this.checkSupport(language);
    const sessionId = `whisper_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const debug: RecognitionDebugInfo = {
      sessionId,
      micStatus: support.available ? 'starting' : 'unsupported',
      locale: support.locale,
      interimTranscript: '',
      finalTranscript: '',
      error: support.available ? null : (support.reason ?? 'MediaRecorder unsupported'),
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

    if (this.activeLock) {
      return null;
    }

    if (guardedTTS.isSpeakingOrCoolingDown()) {
      guardedTTS.stop();
    }

    this.activeLock = true;
    let aborted = false;
    let stopped = false;
    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let chunks: BlobPart[] = [];
    let maxTimer: ReturnType<typeof setTimeout> | null = null;
    let vadRaf: number | null = null;
    let audioCtx: AudioContext | null = null;

    const cleanup = () => {
      this.activeLock = false;
      if (maxTimer) {
        clearTimeout(maxTimer);
        maxTimer = null;
      }
      if (vadRaf !== null) {
        cancelAnimationFrame(vadRaf);
        vadRaf = null;
      }
      if (audioCtx) {
        try {
          audioCtx.close();
        } catch {
          // ignore
        }
        audioCtx = null;
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
    };

    navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      })
      .then((mediaStream) => {
        if (aborted) {
          mediaStream.getTracks().forEach((t) => t.stop());
          cleanup();
          return;
        }
        stream = mediaStream;
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';

        recorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
        chunks = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunks.push(ev.data);
          }
        };

        recorder.onstart = () => {
          debug.micStatus = 'listening';
          debug.startedAt = new Date().toISOString();
          handlers.onDebugUpdate({ ...debug });

          // If stop() was clicked before MediaRecorder finished starting, stop cleanly
          if (stopped) {
            try {
              recorder?.stop();
            } catch {
              // ignore
            }
            return;
          }

          // Real-time VAD / Silence Auto-Stop via Web Audio AnalyserNode
          try {
            const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (AudioCtx) {
              audioCtx = new AudioCtx();
              const source = audioCtx.createMediaStreamSource(mediaStream);
              const analyser = audioCtx.createAnalyser();
              analyser.fftSize = 512;
              source.connect(analyser);
              const buf = new Uint8Array(analyser.fftSize);

              let heardSpeech = false;
              let speechStartAt = 0;
              let silenceSince = 0;
              const startedAt = Date.now();

              const monitorVAD = () => {
                if (stopped || aborted || !recorder || recorder.state !== 'recording') return;
                analyser.getByteTimeDomainData(buf);
                let sumSq = 0;
                for (let i = 0; i < buf.length; i += 1) {
                  const norm = (buf[i] - 128) / 128;
                  sumSq += norm * norm;
                }
                const rms = Math.sqrt(sumSq / buf.length);
                const now = Date.now();

                if (rms > 0.008) {
                  if (!heardSpeech) {
                    heardSpeech = true;
                    speechStartAt = now;
                  }
                  silenceSince = 0;
                } else if (heardSpeech && now - speechStartAt > 600) {
                  if (silenceSince === 0) {
                    silenceSince = now;
                  } else if (now - silenceSince > 1500) {
                    stopped = true;
                    recorder.stop();
                    return;
                  }
                } else if (!heardSpeech && now - startedAt > 8500) {
                  // No speech detected after 7.5s
                  stopped = true;
                  recorder.stop();
                  return;
                }

                vadRaf = requestAnimationFrame(monitorVAD);
              };
              vadRaf = requestAnimationFrame(monitorVAD);
            }
          } catch {
            // VAD optional; maxTimer still guarantees stop
          }
        };

        recorder.onstop = async () => {
          cleanup();
          if (aborted) return;

          debug.micStatus = 'stopping';
          debug.endedAt = new Date().toISOString();
          handlers.onDebugUpdate({ ...debug });

          const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
          if (blob.size < 400) {
            debug.micStatus = 'error';
            debug.error = 'No audio captured.';
            handlers.onDebugUpdate({ ...debug });
            handlers.onError(debug.error, 'no-speech', { ...debug });
            return;
          }

          try {
            const form = new FormData();
            form.append('file', blob, 'utterance.webm');
            form.append('language', language);

            const resp = await fetch(`${this.backendUrl}/api/speech/transcribe`, {
              method: 'POST',
              body: form,
            });
            const data = (await resp.json()) as WhisperTranscribeResponse;
            if (!data.ok || !data.transcript.trim()) {
              debug.micStatus = 'error';
              debug.error = data.error || 'No speech recognized by Whisper.';
              handlers.onDebugUpdate({ ...debug });
              handlers.onError(debug.error, 'no-speech', { ...debug });
              return;
            }

            if (guardedTTS.isEchoOfRecentTTS(data.transcript)) {
              debug.micStatus = 'error';
              debug.error = 'Ignored assistant self-speech echo.';
              handlers.onDebugUpdate({ ...debug });
              handlers.onError(debug.error, 'echo-ignored', { ...debug });
              return;
            }

            debug.finalTranscript = data.transcript.trim();
            debug.confidence = data.confidence;
            debug.micStatus = 'idle';
            debug.submittedToIntent = true;
            handlers.onDebugUpdate({ ...debug });
            handlers.onComplete(debug.finalTranscript, data.confidence, { ...debug });
          } catch (err) {
            debug.micStatus = 'error';
            debug.error = err instanceof Error ? err.message : 'Whisper backend unreachable.';
            handlers.onDebugUpdate({ ...debug });
            handlers.onError(debug.error, 'network', { ...debug });
          }
        };

        recorder.start(100);
        maxTimer = setTimeout(() => {
          if (!stopped && recorder && recorder.state === 'recording') {
            stopped = true;
            recorder.stop();
          }
        }, 12000);
      })
      .catch((err) => {
        cleanup();
        debug.micStatus = 'error';
        debug.error = err instanceof Error ? err.message : 'Microphone permission denied.';
        handlers.onDebugUpdate({ ...debug });
        handlers.onError(debug.error, 'not-allowed', { ...debug });
      });

    return {
      sessionId,
      stop: () => {
        if (stopped) return;
        stopped = true;
        if (recorder && recorder.state === 'recording') {
          recorder.stop();
        }
      },
      abort: () => {
        aborted = true;
        stopped = true;
        if (recorder && recorder.state === 'recording') {
          try {
            recorder.stop();
          } catch {
            // ignore
          }
        }
        cleanup();
      },
    };
  }
}
