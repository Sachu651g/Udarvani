import type { LanguageCode, STTMode } from '../../types';
import {
  defaultSTTProvider as webSpeechProvider,
  type STTProvider,
  type STTSessionHandle,
  type STTSessionHandlers,
  type SpeechRecognitionSupport,
} from '../speech/speechRecognition';
import { guardedTTS } from './ttsProvider';
import { WhisperSTTProvider } from './whisperProvider';

export type AIBackendHealth = {
  online: boolean;
  whisperLoaded: boolean;
  whisperModel: string;
  llmAvailable: boolean;
  llmModel: string;
  device: string;
  error?: string;
};

export class HybridSpeechProvider implements STTProvider {
  readonly name = 'Hybrid (Whisper Small + Web Speech Fallback)';
  private whisperProvider: WhisperSTTProvider;
  private mode: STTMode = 'auto';
  private whisperHealthy = false;
  private activeSession: STTSessionHandle | null = null;

  constructor(backendUrl = 'http://127.0.0.1:8000') {
    this.whisperProvider = new WhisperSTTProvider(backendUrl);
  }

  configure(options: { backendUrl?: string; mode?: STTMode; whisperHealthy?: boolean }): void {
    if (options.backendUrl) {
      this.whisperProvider.setBackendUrl(options.backendUrl);
    }
    if (options.mode) {
      this.mode = options.mode;
    }
    if (typeof options.whisperHealthy === 'boolean') {
      this.whisperHealthy = options.whisperHealthy;
    }
  }

  getActiveProviderName(): string {
    if (this.mode === 'whisper') return this.whisperProvider.name;
    if (this.mode === 'webspeech') return webSpeechProvider.name;
    if (webSpeechProvider.checkSupport('Hindi').available) return webSpeechProvider.name;
    return this.whisperHealthy ? this.whisperProvider.name : webSpeechProvider.name;
  }

  checkSupport(language: LanguageCode): SpeechRecognitionSupport {
    if (this.mode === 'whisper') {
      return this.whisperProvider.checkSupport(language);
    }
    if (this.mode === 'webspeech') {
      return webSpeechProvider.checkSupport(language);
    }
    const webSupport = webSpeechProvider.checkSupport(language);
    if (webSupport.available) return webSupport;
    if (this.whisperHealthy) return this.whisperProvider.checkSupport(language);
    return webSupport;
  }

  startSession(language: LanguageCode, handlers: STTSessionHandlers): STTSessionHandle | null {
    // Prevent duplicate recognition sessions
    if (this.activeSession) {
      this.activeSession.abort();
      this.activeSession = null;
    }

    // Stop any active TTS before listening so mic never captures assistant speech
    if (guardedTTS.isSpeakingOrCoolingDown()) {
      guardedTTS.stop();
    }

    const webSupported = webSpeechProvider.checkSupport(language).available;
    const useWhisper =
      this.mode === 'whisper' ||
      (this.mode === 'auto' && !webSupported && this.whisperHealthy);
    const provider: STTProvider = useWhisper ? this.whisperProvider : webSpeechProvider;

    const wrappedHandlers: STTSessionHandlers = {
      ...handlers,
      onComplete: (finalText, confidence, debug) => {
        this.activeSession = null;
        if (guardedTTS.isEchoOfRecentTTS(finalText)) {
          handlers.onError('Ignored assistant echo.', 'echo-ignored', {
            ...debug,
            micStatus: 'error',
            error: 'Ignored assistant echo.',
          });
          return;
        }
        handlers.onComplete(finalText, confidence, debug);
      },
      onError: (msg, code, debug) => {
        this.activeSession = null;
        handlers.onError(msg, code, debug);
      },
    };

    this.activeSession = provider.startSession(language, wrappedHandlers);
    return this.activeSession;
  }
}

export const hybridSpeechProvider = new HybridSpeechProvider();

export async function fetchAIBackendHealth(backendUrl = 'http://127.0.0.1:8000'): Promise<AIBackendHealth> {
  const cleanUrl = backendUrl.replace(/\/$/, '');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const resp = await fetch(`${cleanUrl}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) {
      return {
        online: false,
        whisperLoaded: false,
        whisperModel: 'openai/whisper-small (244M)',
        llmAvailable: false,
        llmModel: 'qwen2.5:0.5b (0.49B)',
        device: 'offline',
        error: `HTTP ${resp.status}`,
      };
    }
    const json = await resp.json();
    return {
      online: true,
      whisperLoaded: Boolean(json?.speech?.loaded),
      whisperModel: `${json?.speech?.model || 'openai/whisper-small'} (${json?.speech?.parameters || '244M'})`,
      llmAvailable: Boolean(json?.llm?.available),
      llmModel: `${json?.llm?.model || 'qwen2.5:0.5b'} (${json?.llm?.parameters || '0.49B'})`,
      device: json?.speech?.device || 'cpu',
    };
  } catch (err) {
    return {
      online: false,
      whisperLoaded: false,
      whisperModel: 'openai/whisper-small (244M)',
      llmAvailable: false,
      llmModel: 'qwen2.5:0.5b (0.49B)',
      device: 'offline',
      error: err instanceof Error ? err.message : 'Backend offline',
    };
  }
}
