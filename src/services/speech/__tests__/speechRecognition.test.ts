import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSpeechSTTProvider } from '../speechRecognition';

class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((e: any) => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  onend: (() => void) | null = null;
  stopped = false;
  aborted = false;

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }

  start() {
    this.onstart?.();
  }

  stop() {
    this.stopped = true;
    this.onend?.();
  }

  abort() {
    this.aborted = true;
    this.onend?.();
  }

  emitResult(resultIndex: number, items: Array<{ transcript: string; isFinal: boolean; confidence?: number }>) {
    const results: any = items.map((item) => {
      const r: any = [{ transcript: item.transcript, confidence: item.confidence ?? 0.9 }];
      r.isFinal = item.isFinal;
      return r;
    });
    this.onresult?.({ resultIndex, results });
  }
}

describe('WebSpeechSTTProvider (Microphone Capture & Transcript Assembly)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockSpeechRecognition.instances = [];
    (globalThis as any).window = {
      SpeechRecognition: MockSpeechRecognition,
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as any).window;
  });

  it('preserves earlier finalized segments and does not submit interim results as final', () => {
    const provider = new WebSpeechSTTProvider({ silenceTimeoutMs: 1500, noSpeechTimeoutMs: 5000 });
    const onInterim = vi.fn();
    const onComplete = vi.fn();
    const onError = vi.fn();

    const handle = provider.startSession('Hindi', {
      onDebugUpdate: () => {},
      onInterim,
      onComplete,
      onError,
    });

    expect(handle).not.toBeNull();
    const sr = MockSpeechRecognition.instances[0];
    expect(sr.lang).toBe('hi-IN');
    expect(sr.continuous).toBe(true);
    expect(sr.interimResults).toBe(true);

    // Segment 0 interim -> must NOT call onComplete
    sr.emitResult(0, [{ transcript: 'रमेश का', isFinal: false }]);
    expect(onComplete).not.toHaveBeenCalled();

    // Segment 0 finalized + Segment 1 interim
    sr.emitResult(0, [
      { transcript: 'रमेश का', isFinal: true, confidence: 0.92 },
      { transcript: 'कितना उधार', isFinal: false },
    ]);
    expect(onComplete).not.toHaveBeenCalled();

    // Segment 1 finalized (index 1) -> earlier index 0 must still be preserved!
    sr.emitResult(1, [
      { transcript: 'रमेश का', isFinal: true, confidence: 0.92 },
      { transcript: 'कितना उधार है।', isFinal: true, confidence: 0.9 },
    ]);
    expect(onComplete).not.toHaveBeenCalled();

    // Silence timeout triggers stop -> onend submits complete sentence ONCE
    vi.advanceTimersByTime(1500);
    expect(sr.stopped).toBe(true);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete.mock.calls[0][0]).toBe('रमेश का कितना उधार है।');
    expect(onError).not.toHaveBeenCalled();
  });

  it('does not submit an empty transcript when no speech is captured', () => {
    const provider = new WebSpeechSTTProvider({ silenceTimeoutMs: 1000, noSpeechTimeoutMs: 3000 });
    const onComplete = vi.fn();
    const onError = vi.fn();

    provider.startSession('Kannada', {
      onDebugUpdate: () => {},
      onInterim: () => {},
      onComplete,
      onError,
    });

    const sr = MockSpeechRecognition.instances[0];
    expect(sr.lang).toBe('kn-IN');

    vi.advanceTimersByTime(3000);
    expect(onComplete).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][1]).toBe('no-speech');
  });

  it('prevents submission when aborted (e.g., on language switch)', () => {
    const provider = new WebSpeechSTTProvider({ silenceTimeoutMs: 1500, noSpeechTimeoutMs: 5000 });
    const onComplete = vi.fn();

    const handle = provider.startSession('Hindi', {
      onDebugUpdate: () => {},
      onInterim: () => {},
      onComplete,
      onError: () => {},
    });

    const sr = MockSpeechRecognition.instances[0];
    sr.emitResult(0, [{ transcript: 'रमेश ने', isFinal: true }]);
    handle?.abort();

    vi.advanceTimersByTime(2000);
    expect(onComplete).not.toHaveBeenCalled();
  });
});
