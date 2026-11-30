import { describe, expect, it, vi } from 'vitest';
import { classifyAndProcessVoice, type VoiceContext } from '../language/intentClassifier';
import { matchCustomerFromText } from '../language/customerMatcher';
import { commitTransaction, computeDashboardMetrics, createCustomerRecord } from '../ledgerService';
import { createEmptyAppData, loadAppData, saveAppData } from '../storage';
import { BrowserSpeechSynthesisProvider, LANGUAGE_LOCALES } from '../speech/speechSynthesis';
import { toPaise } from '../../utils/money';
import type { AppData } from '../../types';

function makeShopState(): AppData {
  const state = createEmptyAppData('Hindi');
  state.customers = [
    { ...createCustomerRecord('Raju Sharma', 'Hindi'), id: 'c_raju', balancePaise: toPaise(1000), delays: [1, 0] },
    { ...createCustomerRecord('Ramesh Kumar', 'Hindi'), id: 'c_ramesh', balancePaise: toPaise(2000), delays: [2, 1] },
    { ...createCustomerRecord('Rakesh Patil', 'Hindi'), id: 'c_rakesh', balancePaise: toPaise(500), delays: [0, 0] },
    { ...createCustomerRecord('Rajesh Verma', 'Hindi'), id: 'c_rajesh', balancePaise: toPaise(300), delays: [0, 1] },
  ];
  return state;
}

function ctx(state: AppData, overrides: Partial<VoiceContext> = {}): VoiceContext {
  const metrics = computeDashboardMetrics(state.customers, state.transactions);
  return {
    language: state.settings.language,
    customers: state.customers,
    transactions: state.transactions,
    pending: null,
    clarification: null,
    todayCreditPaise: metrics.todayCreditPaise,
    todayPaidPaise: metrics.todayPaidPaise,
    referenceDate: new Date('2026-11-28T10:00:00+05:30'),
    ...overrides,
  };
}

describe('Section 3 & 10 — End-to-End Voice Pipeline Regression Suite', () => {
  it('TEST 1: "Raju ne 200 ka payment kiya." -> PAYMENT, Raju Sharma, ₹200', () => {
    const state = makeShopState();
    const res = classifyAndProcessVoice('Raju ne 200 ka payment kiya.', ctx(state));
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('payment');
      expect(res.pending.customerName).toBe('Raju Sharma');
      expect(res.pending.amountPaise).toBe(toPaise(200));
    }
  });

  it('TEST 2: "Raju ne 1000 ka samaan liya." -> NEW_CREDIT, Raju Sharma, ₹1,000', () => {
    const state = makeShopState();
    const res = classifyAndProcessVoice('Raju ne 1000 ka samaan liya.', ctx(state));
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('credit');
      expect(res.pending.customerName).toBe('Raju Sharma');
      expect(res.pending.amountPaise).toBe(toPaise(1000));
    }
  });

  it('TEST 3: "Raju ne 400 rupaye lautaye." -> PAYMENT, Raju Sharma, ₹400', () => {
    const state = makeShopState();
    const res = classifyAndProcessVoice('Raju ne 400 rupaye lautaye.', ctx(state));
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('payment');
      expect(res.pending.customerName).toBe('Raju Sharma');
      expect(res.pending.amountPaise).toBe(toPaise(400));
    }
  });

  it('TEST 4: "Ramesh ka kitna baaki hai?" -> BALANCE_ENQUIRY, Ramesh Kumar', () => {
    const state = makeShopState();
    const res = classifyAndProcessVoice('Ramesh ka kitna baaki hai?', ctx(state));
    expect(res.type).toBe('BALANCE_RESULT');
    if (res.type === 'BALANCE_RESULT') {
      expect(res.customer.name).toBe('Ramesh Kumar');
      expect(res.spokenReply).toContain('2000');
    }
  });

  it('TEST 5: Never substitutes Ramesh for Raju — even when a pending card for Ramesh is open', () => {
    const state = makeShopState();
    const pendingRamesh = {
      kind: 'credit' as const,
      customerName: 'Ramesh Kumar',
      customerId: 'c_ramesh',
      isNewCustomer: false,
      amountPaise: toPaise(250),
      note: 'Voice udhaar entry',
      transcript: 'Ramesh ne 250 ka samaan liya',
      idempotencyKey: 'old',
    };

    const res = classifyAndProcessVoice(
      'Raju ne 1000 ka samaan liya.',
      ctx(state, { pending: pendingRamesh }),
    );
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.customerName).toBe('Raju Sharma');
      expect(res.pending.amountPaise).toBe(toPaise(1000));
    }
  });

  it('TEST 5b: Fuzzy match ("Rajes") never silently selects Rajesh/Rakesh without confirmation', () => {
    const state = makeShopState();
    const match = matchCustomerFromText('Rajes ne 100 diya', state.customers);
    expect(match.status === 'suggested' || match.status === 'ambiguous').toBe(true);
    expect(match.status).not.toBe('matched');
  });

  it('TEST 6: Unknown customer name asks whether to create a new customer', () => {
    const state = makeShopState();
    const res = classifyAndProcessVoice('Vikram ne 500 ka samaan liya.', ctx(state));
    expect(res.type).toBe('ASK_CLARIFICATION');
    if (res.type === 'ASK_CLARIFICATION') {
      expect(res.clarification.type).toBe('confirm_new_customer');
      if (res.clarification.type === 'confirm_new_customer') {
        expect(res.clarification.customerName).toBe('Vikram');
      }
    }
  });

  it('TEST 7 & 8: Cancel saves nothing; Confirm saves exactly one record and updates dashboard', () => {
    const state = makeShopState();
    const parsed = classifyAndProcessVoice('Raju ne 1000 ka samaan liya.', ctx(state));
    expect(parsed.type).toBe('SHOW_CONFIRMATION');
    if (parsed.type !== 'SHOW_CONFIRMATION') return;

    const cancelled = classifyAndProcessVoice('Nahi', ctx(state, { pending: parsed.pending }));
    expect(cancelled.type).toBe('REJECT_PENDING');
    expect(state.transactions).toHaveLength(0);

    const committed = commitTransaction(state, parsed.pending, 'voice');
    expect(committed.ok).toBe(true);
    if (committed.ok) {
      expect(committed.data.transactions).toHaveLength(1);
      expect(committed.customer.balancePaise).toBe(toPaise(2000));
      const metrics = computeDashboardMetrics(committed.data.customers, committed.data.transactions);
      expect(metrics.todayCreditPaise).toBe(toPaise(1000));
    }
  });

  it('TEST 9: Hindi TTS reports unavailable voice honestly and never claims success on error', () => {
    const prevWindow = (globalThis as any).window;
    (globalThis as any).window = {
      speechSynthesis: {
        getVoices: () => [{ name: 'English US', lang: 'en-US', localService: true }],
        cancel: vi.fn(),
        speak: vi.fn(),
      },
    };
    const tts = new BrowserSpeechSynthesisProvider();
    const onError = vi.fn();
    const report = tts.speak('नमस्ते', 'Hindi', { onError });
    expect(report.supported).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    (globalThis as any).window = prevWindow;
  });

  it('TEST 10: Kannada locale and voice classification work end-to-end', () => {
    expect(LANGUAGE_LOCALES.Kannada).toBe('kn-IN');
    const state = makeShopState();
    state.settings.language = 'Kannada';
    const res = classifyAndProcessVoice('ರಮೇಶ್ ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು.', ctx(state));
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('credit');
      expect(res.pending.customerName).toBe('Ramesh Kumar');
      expect(res.pending.amountPaise).toBe(toPaise(400));
    }
  });

  it('TEST 11: Legacy v1 seed fixtures (c1..c5) are NOT migrated as fake shop data; real records persist', () => {
    const memory = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => { memory.set(k, v); },
      removeItem: (k: string) => { memory.delete(k); },
      clear: () => { memory.clear(); },
      key: (i: number) => Array.from(memory.keys())[i] ?? null,
      get length() { return memory.size; },
    } as Storage;

    // Simulate old v1 seed data in localStorage
    mockStorage.setItem('ud_customers', JSON.stringify([{ id: 'c1', name: 'Ramesh Kumar', balance: 2450 }]));
    mockStorage.setItem('ud_txs', JSON.stringify([{ id: 't1', customerId: 'c1', kind: 'credit', amount: 1200 }]));
    const loadedFromLegacySeed = loadAppData(mockStorage);
    expect(loadedFromLegacySeed.customers).toHaveLength(0);
    expect(loadedFromLegacySeed.transactions).toHaveLength(0);

    // Real confirmed records persist across reload
    const realState = makeShopState();
    saveAppData(realState, mockStorage);
    const reloaded = loadAppData(mockStorage);
    expect(reloaded.customers).toHaveLength(4);
    expect(reloaded.customers[0].name).toBe('Raju Sharma');
  });

  it('Section 3: All 5 Hindi NEW_CREDIT and 9 Hindi PAYMENT expressions classify accurately', () => {
    const state = makeShopState();
    const creditSentences = [
      'Ramesh ne 400 rupaye ka udhaar liya.',
      'Ramesh ne 400 ka samaan liya.',
      'Ramesh ne chaar sau rupaye ka samaan liya.',
      'Ramesh ko 400 rupaye ka samaan diya.',
      'Ramesh ko 400 ka udhaar diya.',
    ];
    for (const s of creditSentences) {
      const res = classifyAndProcessVoice(s, ctx(state));
      expect(res.type, `Failed credit: ${s}`).toBe('SHOW_CONFIRMATION');
      if (res.type === 'SHOW_CONFIRMATION') {
        expect(res.pending.kind, `Expected credit for: ${s}`).toBe('credit');
        expect(res.pending.customerName).toBe('Ramesh Kumar');
        expect(res.pending.amountPaise).toBe(toPaise(400));
      }
    }

    const paymentSentences = [
      'Ramesh ne 400 rupaye lautaya.',
      'Ramesh ne 400 rupaye lautaye.',
      'Ramesh ne 400 rupaye wapas kiye.',
      'Ramesh ne 400 rupaye lauta diye.',
      'Ramesh ne 400 rupaye chuka diye.',
      'Ramesh ne 400 rupaye jama kiye.',
      'Ramesh ne 400 rupaye de diye.',
      'Ramesh ne 400 ka payment kiya.',
      'Ramesh se 400 rupaye mil gaye.',
    ];
    for (const s of paymentSentences) {
      const res = classifyAndProcessVoice(s, ctx(state));
      expect(res.type, `Failed payment: ${s}`).toBe('SHOW_CONFIRMATION');
      if (res.type === 'SHOW_CONFIRMATION') {
        expect(res.pending.kind, `Expected payment for: ${s}`).toBe('payment');
        expect(res.pending.customerName).toBe('Ramesh Kumar');
        expect(res.pending.amountPaise).toBe(toPaise(400));
      }
    }
  });
});
