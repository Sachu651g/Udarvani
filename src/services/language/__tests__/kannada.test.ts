import { describe, expect, it } from 'vitest';
import { classifyAndProcessVoice, type VoiceContext } from '../intentClassifier';
import { parseMultilingualRupees } from '../numberParser';
import { commitTransaction, computeDashboardMetrics, createCustomerRecord } from '../../ledgerService';
import { createEmptyAppData } from '../../storage';
import { toPaise } from '../../../utils/money';
import type { AppData } from '../../../types';

function makeKannadaState(): AppData {
  const state = createEmptyAppData('Kannada');
  state.customers = [
    {
      ...createCustomerRecord('Ramesh Kumar', 'Kannada'),
      id: 'c_ramesh',
      balancePaise: toPaise(2000),
      delays: [1, 0, 2],
    },
    {
      ...createCustomerRecord('Rakesh Patil', 'Kannada'),
      id: 'c_rakesh',
      balancePaise: toPaise(500),
      delays: [0, 1],
    },
    {
      ...createCustomerRecord('Ramya Devi', 'Kannada'),
      id: 'c_ramya',
      balancePaise: toPaise(300),
      delays: [0, 0],
    },
  ];
  return state;
}

function makeCtx(state: AppData, overrides: Partial<VoiceContext> = {}): VoiceContext {
  const metrics = computeDashboardMetrics(state.customers, state.transactions);
  return {
    language: 'Kannada',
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

describe('Kannada (kn-IN) Voice, Numbers & Financial Flow', () => {
  it('parses Kannada number expressions accurately', () => {
    expect(parseMultilingualRupees('ನೂರು')).toBe(100);
    expect(parseMultilingualRupees('ಎರಡು ನೂರು')).toBe(200);
    expect(parseMultilingualRupees('ಮೂರು ನೂರು')).toBe(300);
    expect(parseMultilingualRupees('ನಾಲ್ಕು ನೂರು')).toBe(400);
    expect(parseMultilingualRupees('ಐದು ನೂರು')).toBe(500);
    expect(parseMultilingualRupees('ಎರಡು ನೂರು ಐವತ್ತು')).toBe(250);
    expect(parseMultilingualRupees('ಒಂದು ಸಾವಿರ')).toBe(1000);
  });

  it('understands Kannada new credit: "ರಮೇಶ್ ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು."', () => {
    const state = makeKannadaState();
    const action = classifyAndProcessVoice(
      'ರಮೇಶ್ ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು.',
      makeCtx(state),
    );

    expect(action.type).toBe('SHOW_CONFIRMATION');
    if (action.type !== 'SHOW_CONFIRMATION') return;

    expect(action.pending.kind).toBe('credit');
    expect(action.pending.customerName).toBe('Ramesh Kumar');
    expect(action.pending.amountPaise).toBe(toPaise(400));
    expect(action.spokenReply).toContain('ಸಾಲ ಬರೆಯಲಾ');

    const committed = commitTransaction(state, action.pending, 'voice');
    expect(committed.ok).toBe(true);
    if (committed.ok) {
      expect(committed.customer.balancePaise).toBe(toPaise(2400));
    }
  });

  it('understands Kannada new credit (shopkeeper phrasing): "ರಮೇಶ್ ಅವರಿಗೆ ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿ ಸಾಲ ಕೊಟ್ಟಿದ್ದೇನೆ."', () => {
    const state = makeKannadaState();
    const action = classifyAndProcessVoice(
      'ರಮೇಶ್ ಅವರಿಗೆ ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿ ಸಾಲ ಕೊಟ್ಟಿದ್ದೇನೆ.',
      makeCtx(state),
    );

    expect(action.type).toBe('SHOW_CONFIRMATION');
    if (action.type === 'SHOW_CONFIRMATION') {
      expect(action.pending.kind).toBe('credit');
      expect(action.pending.customerName).toBe('Ramesh Kumar');
      expect(action.pending.amountPaise).toBe(toPaise(400));
    }
  });

  it('understands Kannada payment using ವಾಪಸ್ ಕೊಟ್ಟರು', () => {
    const state = makeKannadaState();
    const action = classifyAndProcessVoice(
      'ರಮೇಶ್ ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿ ವಾಪಸ್ ಕೊಟ್ಟರು.',
      makeCtx(state),
    );

    expect(action.type).toBe('SHOW_CONFIRMATION');
    if (action.type !== 'SHOW_CONFIRMATION') return;

    expect(action.pending.kind).toBe('payment');
    expect(action.pending.customerName).toBe('Ramesh Kumar');
    expect(action.pending.amountPaise).toBe(toPaise(400));
    expect(action.spokenReply).toContain('ಹಿಂತಿರುಗಿಸಿದ್ದಾರೆ');

    const committed = commitTransaction(state, action.pending, 'voice');
    expect(committed.ok).toBe(true);
    if (committed.ok) {
      expect(committed.customer.balancePaise).toBe(toPaise(1600));
    }
  });

  it('understands Kannada payment using ಮರುಪಾವತಿ ಮಾಡಿದರು', () => {
    const state = makeKannadaState();
    const action = classifyAndProcessVoice(
      'ರಮೇಶ್ ನಾಲ್ಕು ನೂರು ರೂಪಾಯಿ ಮರುಪಾವತಿ ಮಾಡಿದರು.',
      makeCtx(state),
    );

    expect(action.type).toBe('SHOW_CONFIRMATION');
    if (action.type === 'SHOW_CONFIRMATION') {
      expect(action.pending.kind).toBe('payment');
      expect(action.pending.customerName).toBe('Ramesh Kumar');
      expect(action.pending.amountPaise).toBe(toPaise(400));
    }
  });

  it('asks amount in Kannada when payment has no amount: "ರಮೇಶ್ ಹಣ ಹಿಂತಿರುಗಿಸಿದರು."', () => {
    const state = makeKannadaState();
    const action = classifyAndProcessVoice('ರಮೇಶ್ ಹಣ ಹಿಂತಿರುಗಿಸಿದರು.', makeCtx(state));

    expect(action.type).toBe('ASK_CLARIFICATION');
    if (action.type === 'ASK_CLARIFICATION') {
      expect(action.clarification.type).toBe('missing_amount');
      expect(action.spokenReply).toBe('ಎಷ್ಟು ರೂಪಾಯಿ?');
    }
  });

  it('understands Kannada balance enquiry: "ರಮೇಶ್ ಅವರ ಬಾಕಿ ಎಷ್ಟು ಇದೆ?"', () => {
    const state = makeKannadaState();
    const action = classifyAndProcessVoice('ರಮೇಶ್ ಅವರ ಬಾಕಿ ಎಷ್ಟು ಇದೆ?', makeCtx(state));

    expect(action.type).toBe('BALANCE_RESULT');
    if (action.type === 'BALANCE_RESULT') {
      expect(action.customer.name).toBe('Ramesh Kumar');
      expect(action.spokenReply).toContain('2000 ರೂಪಾಯಿ ಇದೆ');
    }
  });

  it('understands Kannada credit advice: "ರಮೇಶ್ ಅವರಿಗೆ ಇನ್ನಷ್ಟು ಸಾಲ ಕೊಡಬಹುದಾ?"', () => {
    const state = makeKannadaState();
    const action = classifyAndProcessVoice('ರಮೇಶ್ ಅವರಿಗೆ ಇನ್ನಷ್ಟು ಸಾಲ ಕೊಡಬಹುದಾ?', makeCtx(state));

    expect(action.type).toBe('ADVISOR_RESULT');
    if (action.type === 'ADVISOR_RESULT') {
      expect(action.customer.name).toBe('Ramesh Kumar');
      expect(action.spokenReply).toContain('Ramesh Kumar');
    }
  });

  it('asks for clarification in Kannada when customer name is ambiguous', () => {
    const state = makeKannadaState();
    const action = classifyAndProcessVoice('ರಾಮ್ ಅವರ ಬಾಕಿ ಎಷ್ಟು ಇದೆ?', makeCtx(state));

    expect(action.type).toBe('ASK_CLARIFICATION');
    if (action.type === 'ASK_CLARIFICATION') {
      expect(action.clarification.type).toBe('ambiguous_customer');
      expect(action.spokenReply).toContain('ಯಾರು?');
    }
  });
});
