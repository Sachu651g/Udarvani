import { describe, expect, it } from 'vitest';
import { UI_TRANSLATIONS } from '../i18n';
import { LANGUAGE_LOCALES, selectBestVoiceForLanguage } from '../../speech/speechSynthesis';
import { createEmptyAppData, loadAppData, saveAppData } from '../../storage';
import { commitTransaction, createCustomerRecord } from '../../ledgerService';
import { toPaise } from '../../../utils/money';

describe('Language Switching & TTS Voice Selection', () => {
  it('switches UI strings, locales, and persists language without losing customer/transaction data', () => {
    const memory = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => { memory.set(k, v); },
      removeItem: (k: string) => { memory.delete(k); },
      clear: () => { memory.clear(); },
      key: (i: number) => Array.from(memory.keys())[i] ?? null,
      get length() { return memory.size; },
    } as Storage;

    const state = createEmptyAppData('Hindi');
    state.customers = [createCustomerRecord('Ramesh Kumar', 'Hindi')];
    const committed = commitTransaction(
      state,
      {
        kind: 'credit',
        customerName: 'Ramesh Kumar',
        customerId: state.customers[0].id,
        isNewCustomer: false,
        amountPaise: toPaise(400),
        note: 'Udhaar',
        transcript: 'Ramesh ne 400 liya',
        idempotencyKey: 'k1',
      },
      'voice',
    );
    expect(committed.ok).toBe(true);
    if (!committed.ok) return;

    // Switch to Kannada and save
    const kannadaState = {
      ...committed.data,
      settings: { ...committed.data.settings, language: 'Kannada' as const },
    };
    saveAppData(kannadaState, mockStorage);

    const reloaded = loadAppData(mockStorage);
    expect(reloaded.settings.language).toBe('Kannada');
    expect(reloaded.customers).toHaveLength(1);
    expect(reloaded.customers[0].balancePaise).toBe(toPaise(400));
    expect(reloaded.transactions).toHaveLength(1);

    // Verify Kannada UI has no Hindi leakage
    expect(UI_TRANSLATIONS.Kannada.nav.voice).toBe('ಧ್ವನಿ ಸಹಾಯಕ');
    expect(UI_TRANSLATIONS.Kannada.voice.confirmYes).toBe('ಹೌದು, ಉಳಿಸಿ');
    expect(LANGUAGE_LOCALES.Kannada).toBe('kn-IN');
    expect(LANGUAGE_LOCALES.Hindi).toBe('hi-IN');
  });

  it('selects genuine hi-IN / kn-IN voices and never silently falls back to English', () => {
    const fakeVoices = [
      { name: 'Microsoft David - English (United States)', lang: 'en-US', localService: true },
      { name: 'Google हिन्दी', lang: 'hi-IN', localService: false },
      { name: 'Microsoft Swara Online (Natural) - Hindi (India)', lang: 'hi-IN', localService: false },
    ] as unknown as SpeechSynthesisVoice[];

    const hindiVoice = selectBestVoiceForLanguage(fakeVoices, 'Hindi');
    expect(hindiVoice?.lang).toBe('hi-IN');
    expect(hindiVoice?.name).toContain('Natural');

    // Kannada is NOT in fakeVoices -> must return null instead of en-US!
    const kannadaVoice = selectBestVoiceForLanguage(fakeVoices, 'Kannada');
    expect(kannadaVoice).toBeNull();
  });
});
