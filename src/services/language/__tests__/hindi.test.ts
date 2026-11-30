import { describe, expect, it } from 'vitest';
import { classifyAndProcessVoice, type VoiceContext } from '../intentClassifier';
import { commitTransaction, computeDashboardMetrics, createCustomerRecord } from '../../ledgerService';
import { createEmptyAppData } from '../../storage';
import { toPaise } from '../../../utils/money';
import type { AppData } from '../../../types';

function makeHindiState(): AppData {
  const state = createEmptyAppData('Hindi');
  state.customers = [
    {
      ...createCustomerRecord('Ramesh Kumar', 'Hindi'),
      id: 'c_ramesh',
      balancePaise: toPaise(1000),
      delays: [1, 0, 2],
    },
    {
      ...createCustomerRecord('Rakesh Patil', 'Hindi'),
      id: 'c_rakesh',
      balancePaise: toPaise(500),
      delays: [0, 1],
    },
  ];
  return state;
}

function makeCtx(state: AppData, overrides: Partial<VoiceContext> = {}): VoiceContext {
  const metrics = computeDashboardMetrics(state.customers, state.transactions);
  return {
    language: 'Hindi',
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

describe('Hindi (hi-IN) Voice & Financial Flow', () => {
  it('understands Hindi new credit: "Ramesh ne chaar sau rupaye ka udhaar liya."', () => {
    const state = makeHindiState();
    const action = classifyAndProcessVoice('Ramesh ne chaar sau rupaye ka udhaar liya.', makeCtx(state));

    expect(action.type).toBe('SHOW_CONFIRMATION');
    if (action.type !== 'SHOW_CONFIRMATION') return;

    expect(action.pending.kind).toBe('credit');
    expect(action.pending.customerName).toBe('Ramesh Kumar');
    expect(action.pending.amountPaise).toBe(toPaise(400));
    expect(action.spokenReply).toContain('400 रुपये');

    // Confirm and commit
    const committed = commitTransaction(state, action.pending, 'voice');
    expect(committed.ok).toBe(true);
    if (committed.ok) {
      expect(committed.customer.balancePaise).toBe(toPaise(1400));
      // Duplicate prevention
      const dup = commitTransaction(committed.data, action.pending, 'voice');
      expect(dup.ok).toBe(false);
    }
  });

  it('understands Hindi payment using lautaye: "Ramesh ne chaar sau rupaye lautaye."', () => {
    const state = makeHindiState();
    const action = classifyAndProcessVoice('Ramesh ne chaar sau rupaye lautaye.', makeCtx(state));

    expect(action.type).toBe('SHOW_CONFIRMATION');
    if (action.type !== 'SHOW_CONFIRMATION') return;

    expect(action.pending.kind).toBe('payment');
    expect(action.pending.customerName).toBe('Ramesh Kumar');
    expect(action.pending.amountPaise).toBe(toPaise(400));
    expect(action.spokenReply).toContain('वापस किए');

    const committed = commitTransaction(state, action.pending, 'voice');
    expect(committed.ok).toBe(true);
    if (committed.ok) {
      expect(committed.customer.balancePaise).toBe(toPaise(600));
    }
  });

  it('understands Hindi payment using wapas kiye: "Ramesh ne paanch sau rupaye wapas kiye."', () => {
    const state = makeHindiState();
    const action = classifyAndProcessVoice('Ramesh ne paanch sau rupaye wapas kiye.', makeCtx(state));

    expect(action.type).toBe('SHOW_CONFIRMATION');
    if (action.type !== 'SHOW_CONFIRMATION') return;

    expect(action.pending.kind).toBe('payment');
    expect(action.pending.amountPaise).toBe(toPaise(500));

    const committed = commitTransaction(state, action.pending, 'voice');
    expect(committed.ok).toBe(true);
    if (committed.ok) {
      expect(committed.customer.balancePaise).toBe(toPaise(500));
    }
  });

  it('understands Hindi balance enquiry: "Ramesh ka kitna paisa baaki hai?"', () => {
    const state = makeHindiState();
    const action = classifyAndProcessVoice('Ramesh ka kitna paisa baaki hai?', makeCtx(state));

    expect(action.type).toBe('BALANCE_RESULT');
    if (action.type === 'BALANCE_RESULT') {
      expect(action.customer.name).toBe('Ramesh Kumar');
      expect(action.spokenReply).toContain('1000 रुपये बाकी');
    }
  });

  it('understands Hindi credit advice: "Ramesh ko aur udhaar de sakta hoon?"', () => {
    const state = makeHindiState();
    const action = classifyAndProcessVoice('Ramesh ko aur udhaar de sakta hoon?', makeCtx(state));

    expect(action.type).toBe('ADVISOR_RESULT');
    if (action.type === 'ADVISOR_RESULT') {
      expect(action.customer.name).toBe('Ramesh Kumar');
      expect(action.spokenReply).toContain('Ramesh Kumar');
    }
  });
});
