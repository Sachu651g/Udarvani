import { describe, expect, it } from 'vitest';
import { processVoiceTranscript, type VoiceContext } from '../voiceParser';
import {
  commitTransaction,
  computeDashboardMetrics,
  createCustomerRecord,
  undoLastTransaction,
} from '../ledgerService';
import { createEmptyAppData, loadAppData, saveAppData } from '../storage';
import { toPaise } from '../../utils/money';
import type { AppData } from '../../types';

function makeStateWithCustomers(names: string[], balancesRupees: number[] = []): AppData {
  const state = createEmptyAppData('Hindi');
  state.customers = names.map((name, idx) => ({
    ...createCustomerRecord(name, 'Hindi'),
    id: `c_${idx + 1}`,
    balancePaise: toPaise(balancesRupees[idx] ?? 0),
  }));
  return state;
}

function makeVoiceCtx(state: AppData, overrides: Partial<VoiceContext> = {}): VoiceContext {
  const metrics = computeDashboardMetrics(state.customers, state.transactions);
  return {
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

describe('Udarwani Voice, Ledger & Storage Suite', () => {
  it('starts with an empty shop (no fake financial data)', () => {
    const empty = createEmptyAppData();
    expect(empty.customers).toHaveLength(0);
    expect(empty.transactions).toHaveLength(0);
    expect(empty.restockItems).toHaveLength(0);
    const metrics = computeDashboardMetrics(empty.customers, empty.transactions);
    expect(metrics.totalOutstandingPaise).toBe(0);
    expect(metrics.todayCreditPaise).toBe(0);
    expect(metrics.todayPaidPaise).toBe(0);
  });

  it('TEST 1: "Ramesh ne 250 ka samaan liya." -> Ramesh, ₹250 credit, confirmation required', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [500]);
    const action = processVoiceTranscript('Ramesh ne 250 ka samaan liya.', makeVoiceCtx(state));

    expect(action.type).toBe('SHOW_CONFIRMATION');
    if (action.type === 'SHOW_CONFIRMATION') {
      expect(action.pending.kind).toBe('credit');
      expect(action.pending.customerName).toBe('Ramesh Kumar');
      expect(action.pending.amountPaise).toBe(toPaise(250));
    }
    // Unconfirmed transaction must NOT be in ledger yet
    expect(state.transactions).toHaveLength(0);
  });

  it('TEST 2: "Ramesh ka kitna udhaar hai?" -> Balance enquiry works without requiring an amount', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [750]);
    const action = processVoiceTranscript('Ramesh ka kitna udhaar hai?', makeVoiceCtx(state));

    expect(action.type).toBe('BALANCE_RESULT');
    if (action.type === 'BALANCE_RESULT') {
      expect(action.customer.name).toBe('Ramesh Kumar');
      expect(action.spokenReply).toContain('750');
    }
  });

  it('TEST 3: "Ramesh ne sau rupaye diye." -> ₹100 payment, confirmation required, reduces balance', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [500]);
    const action = processVoiceTranscript('Ramesh ne sau rupaye diye.', makeVoiceCtx(state));

    expect(action.type).toBe('SHOW_CONFIRMATION');
    if (action.type !== 'SHOW_CONFIRMATION') return;

    expect(action.pending.kind).toBe('payment');
    expect(action.pending.amountPaise).toBe(toPaise(100));

    const committed = commitTransaction(state, action.pending, 'voice');
    expect(committed.ok).toBe(true);
    if (committed.ok) {
      expect(committed.customer.balancePaise).toBe(toPaise(400));
      expect(committed.data.transactions).toHaveLength(1);
    }
  });

  it('TEST 4: "Rakesh ne 350 diye." -> Correctly distinguishes Rakesh from Ramesh', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar', 'Rakesh Patil'], [500, 600]);
    const action = processVoiceTranscript('Rakesh ne 350 diye.', makeVoiceCtx(state));

    expect(action.type).toBe('SHOW_CONFIRMATION');
    if (action.type === 'SHOW_CONFIRMATION') {
      expect(action.pending.customerName).toBe('Rakesh Patil');
      expect(action.pending.kind).toBe('payment');
      expect(action.pending.amountPaise).toBe(toPaise(350));
    }
  });

  it('TEST 5: Two customers with similar names -> Asks for clarification rather than guessing', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar', 'Rakesh Patil', 'Ramya Devi'], [100, 200, 300]);
    const action = processVoiceTranscript('Ram ka balance batao.', makeVoiceCtx(state));

    expect(action.type).toBe('ASK_CLARIFICATION');
    if (action.type === 'ASK_CLARIFICATION') {
      expect(action.clarification.type).toBe('ambiguous_customer');
      if (action.clarification.type === 'ambiguous_customer') {
        expect(action.clarification.candidates.length).toBeGreaterThanOrEqual(2);
      }
      expect(action.spokenReply).toContain('Kaun?');
    }
  });

  it('TEST 6: Amount missing -> Asks "Kitne ka?"', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [100]);
    const action = processVoiceTranscript('Ramesh ne samaan liya.', makeVoiceCtx(state));

    expect(action.type).toBe('ASK_CLARIFICATION');
    if (action.type === 'ASK_CLARIFICATION') {
      expect(action.clarification.type).toBe('missing_amount');
      expect(action.spokenReply).toBe('Kitne ka?');
    }
  });

  it('TEST 7: Unknown customer -> Asks whether this is a new customer', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [100]);
    const action = processVoiceTranscript('Suresh ne 200 ka samaan liya.', makeVoiceCtx(state));

    expect(action.type).toBe('ASK_CLARIFICATION');
    if (action.type === 'ASK_CLARIFICATION') {
      expect(action.clarification.type).toBe('confirm_new_customer');
      if (action.clarification.type === 'confirm_new_customer') {
        expect(action.clarification.customerName).toBe('Suresh');
      }
    }
  });

  it('TEST 8: Empty/unclear speech -> No transaction saved, asks for repetition', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [100]);
    const action = processVoiceTranscript('   ', makeVoiceCtx(state));
    expect(action.type).toBe('RETRY');
    if (action.type === 'RETRY') {
      expect(action.spokenReply).toContain('Thoda dobara bolein');
    }
    expect(state.transactions).toHaveLength(0);
  });

  it('TEST 9: User says Nahi -> No transaction saved', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [100]);
    const first = processVoiceTranscript('Ramesh ne 250 ka samaan liya.', makeVoiceCtx(state));
    expect(first.type).toBe('SHOW_CONFIRMATION');
    if (first.type !== 'SHOW_CONFIRMATION') return;

    const reject = processVoiceTranscript('Nahi', makeVoiceCtx(state, { pending: first.pending }));
    expect(reject.type).toBe('REJECT_PENDING');
    expect(state.transactions).toHaveLength(0);
  });

  it('TEST 10: User says Haan -> Exactly one transaction saved and totals updated', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [100]);
    const first = processVoiceTranscript('Ramesh ne 250 ka samaan liya.', makeVoiceCtx(state));
    expect(first.type).toBe('SHOW_CONFIRMATION');
    if (first.type !== 'SHOW_CONFIRMATION') return;

    const confirm = processVoiceTranscript('Haan', makeVoiceCtx(state, { pending: first.pending }));
    expect(confirm.type).toBe('CONFIRM_PENDING');

    const committed = commitTransaction(state, first.pending, 'voice');
    expect(committed.ok).toBe(true);
    if (committed.ok) {
      expect(committed.data.transactions).toHaveLength(1);
      expect(committed.customer.balancePaise).toBe(toPaise(350));
      const metrics = computeDashboardMetrics(committed.data.customers, committed.data.transactions);
      expect(metrics.totalOutstandingPaise).toBe(toPaise(350));
      expect(metrics.todayCreditPaise).toBe(toPaise(250));
    }
  });

  it('TEST 11: Persistence -> Confirmed records persist across storage reload; unconfirmed do not', () => {
    const memory = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => { memory.set(k, v); },
      removeItem: (k: string) => { memory.delete(k); },
      clear: () => { memory.clear(); },
      key: (i: number) => Array.from(memory.keys())[i] ?? null,
      get length() { return memory.size; },
    } as Storage;

    const state = makeStateWithCustomers(['Ramesh Kumar'], [100]);
    saveAppData(state, mockStorage);

    const parsed = processVoiceTranscript('Ramesh ne 250 ka samaan liya.', makeVoiceCtx(state));
    expect(parsed.type).toBe('SHOW_CONFIRMATION');
    if (parsed.type !== 'SHOW_CONFIRMATION') return;

    // Reload before confirmation -> 0 transactions
    const reloadedBefore = loadAppData(mockStorage);
    expect(reloadedBefore.transactions).toHaveLength(0);

    // Commit and save
    const committed = commitTransaction(state, parsed.pending, 'voice');
    expect(committed.ok).toBe(true);
    if (committed.ok) {
      saveAppData(committed.data, mockStorage);
      const reloadedAfter = loadAppData(mockStorage);
      expect(reloadedAfter.transactions).toHaveLength(1);
      expect(reloadedAfter.customers[0].balancePaise).toBe(toPaise(350));
    }
  });

  it('TEST 12: Undo last transaction -> Safe reversal with accurate balances', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [100]);
    const parsed = processVoiceTranscript('Ramesh ne 250 ka samaan liya.', makeVoiceCtx(state));
    expect(parsed.type).toBe('SHOW_CONFIRMATION');
    if (parsed.type !== 'SHOW_CONFIRMATION') return;

    const committed = commitTransaction(state, parsed.pending, 'voice');
    expect(committed.ok).toBe(true);
    if (!committed.ok) return;

    expect(committed.customer.balancePaise).toBe(toPaise(350));

    const undone = undoLastTransaction(committed.data);
    expect(undone.ok).toBe(true);
    if (undone.ok) {
      expect(undone.data.customers[0].balancePaise).toBe(toPaise(100));
      const metrics = computeDashboardMetrics(undone.data.customers, undone.data.transactions);
      expect(metrics.activeTx).toHaveLength(0);
      expect(metrics.totalOutstandingPaise).toBe(toPaise(100));
    }
  });

  it('supports Hindi compound numbers & pending corrections ("Amount 350 karo")', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [0]);
    const first = processVoiceTranscript('Ramesh ne do sau pachaas ka samaan liya, Friday ko denge.', makeVoiceCtx(state));
    expect(first.type).toBe('SHOW_CONFIRMATION');
    if (first.type !== 'SHOW_CONFIRMATION') return;
    expect(first.pending.amountPaise).toBe(toPaise(250));
    expect(first.pending.promisedDate).toBeDefined();

    const corrected = processVoiceTranscript('Amount 350 karo.', makeVoiceCtx(state, { pending: first.pending }));
    expect(corrected.type).toBe('UPDATE_PENDING');
    if (corrected.type === 'UPDATE_PENDING') {
      expect(corrected.updated.amountPaise).toBe(toPaise(350));
    }
  });

  it('prevents overpayment creating negative balance', () => {
    const state = makeStateWithCustomers(['Ramesh Kumar'], [100]);
    const parsed = processVoiceTranscript('Ramesh ne 500 rupaye diye.', makeVoiceCtx(state));
    expect(parsed.type).toBe('SHOW_CONFIRMATION');
    if (parsed.type !== 'SHOW_CONFIRMATION') return;

    const committed = commitTransaction(state, parsed.pending, 'voice');
    expect(committed.ok).toBe(false);
    if (!committed.ok) {
      expect(committed.error).toContain('exceeds');
    }
  });
});
