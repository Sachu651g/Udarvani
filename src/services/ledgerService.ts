import type {
  AppData,
  Customer,
  LanguageCode,
  PendingTransaction,
  Transaction,
} from '../types';
import { getTodayIST } from '../utils/date';
import { formatINR, isValidPositivePaise } from '../utils/money';

export type CommitResult =
  | { ok: true; data: AppData; transaction: Transaction; customer: Customer }
  | { ok: false; error: string };

export function createCustomerRecord(
  name: string,
  preferredLanguage: LanguageCode,
  phone = '',
  isDemo = false,
): Customer {
  return {
    id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim(),
    phone: phone.replace(/\D/g, '').slice(-10),
    balancePaise: 0,
    lastPaidDate: '',
    delays: [],
    preferredLanguage,
    createdAt: new Date().toISOString(),
    isDemo,
  };
}

/**
 * Commits a confirmed transaction to the ledger and updates the customer balance.
 * - Validates positive integer paise
 * - Prevents duplicate rapid submissions
 * - Prevents accidental negative balances on overpayment
 */
export function commitTransaction(
  state: AppData,
  pending: PendingTransaction,
  source: 'voice' | 'manual' = 'voice',
  options?: { allowCapOverpayment?: boolean; referenceDate?: Date },
): CommitResult {
  if (!pending.customerName.trim()) {
    return { ok: false, error: 'Customer name is required.' };
  }
  if (!isValidPositivePaise(pending.amountPaise)) {
    return { ok: false, error: 'Enter a valid positive amount in ₹.' };
  }

  const todayISO = getTodayIST(options?.referenceDate);
  const nowISO = new Date().toISOString();

  const existing = pending.customerId
    ? state.customers.find((c) => c.id === pending.customerId)
    : state.customers.find(
        (c) => c.name.trim().toLowerCase() === pending.customerName.trim().toLowerCase(),
      );

  const target: Customer =
    existing ??
    createCustomerRecord(pending.customerName, state.settings.language, '', state.settings.demoMode);

  // Duplicate submission guard (within 3 seconds)
  const recentDuplicate = state.transactions.find(
    (t) =>
      !t.undone &&
      t.customerId === target.id &&
      t.kind === pending.kind &&
      t.amountPaise === pending.amountPaise &&
      Date.now() - new Date(t.createdAt).getTime() < 3000,
  );
  if (recentDuplicate) {
    return { ok: false, error: 'Duplicate transaction prevented.' };
  }

  let effectiveAmountPaise = pending.amountPaise;

  if (pending.kind === 'payment' && effectiveAmountPaise > target.balancePaise) {
    if (!options?.allowCapOverpayment) {
      return {
        ok: false,
        error: `Payment (${formatINR(effectiveAmountPaise)}) exceeds ${target.name}'s outstanding balance (${formatINR(target.balancePaise)}).`,
      };
    }
    effectiveAmountPaise = target.balancePaise;
    if (effectiveAmountPaise <= 0) {
      return {
        ok: false,
        error: `${target.name} already has ${formatINR(0)} outstanding balance.`,
      };
    }
  }

  const newBalancePaise =
    pending.kind === 'credit'
      ? target.balancePaise + effectiveAmountPaise
      : Math.max(0, target.balancePaise - effectiveAmountPaise);

  const updatedCustomer: Customer = {
    ...target,
    balancePaise: newBalancePaise,
    lastPaidDate: pending.kind === 'payment' ? todayISO : target.lastPaidDate,
  };

  const tx: Transaction = {
    id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    customerId: target.id,
    kind: pending.kind,
    amountPaise: effectiveAmountPaise,
    note: pending.note || (pending.kind === 'credit' ? 'Udhaar entry' : 'Payment received'),
    date: todayISO,
    promisedDate: pending.kind === 'credit' ? pending.promisedDate : undefined,
    source,
    transcript: pending.transcript || undefined,
    confirmed: true,
    createdAt: nowISO,
    isDemo: state.settings.demoMode || undefined,
  };

  const nextCustomers = existing
    ? state.customers.map((c) => (c.id === target.id ? updatedCustomer : c))
    : [...state.customers, updatedCustomer];

  return {
    ok: true,
    transaction: tx,
    customer: updatedCustomer,
    data: {
      ...state,
      customers: nextCustomers,
      transactions: [tx, ...state.transactions],
      lastCommittedTxId: tx.id,
    },
  };
}

export type UndoResult =
  | { ok: true; data: AppData; reversedTx: Transaction }
  | { ok: false; error: string };

/**
 * Safely reverses the last committed (non-undone) transaction.
 */
export function undoLastTransaction(state: AppData): UndoResult {
  const activeTx = state.transactions.filter((t) => !t.undone);
  const targetId = state.lastCommittedTxId || activeTx[0]?.id;

  if (!targetId) {
    return { ok: false, error: 'No recent transaction to undo.' };
  }

  const tx = state.transactions.find((t) => t.id === targetId);
  if (!tx || tx.undone) {
    return { ok: false, error: 'This transaction has already been reversed.' };
  }

  const nextTransactions = state.transactions.map((t) =>
    t.id === tx.id ? { ...t, undone: true, undoneAt: new Date().toISOString() } : t,
  );

  const nextCustomers = state.customers.map((c) => {
    if (c.id !== tx.customerId) return c;
    const restoredBalance =
      tx.kind === 'credit'
        ? Math.max(0, c.balancePaise - tx.amountPaise)
        : c.balancePaise + tx.amountPaise;
    return { ...c, balancePaise: restoredBalance };
  });

  const nextActive = nextTransactions.filter((t) => !t.undone);

  return {
    ok: true,
    reversedTx: tx,
    data: {
      ...state,
      customers: nextCustomers,
      transactions: nextTransactions,
      lastCommittedTxId: nextActive[0]?.id ?? null,
    },
  };
}

export function computeDashboardMetrics(
  customers: Customer[],
  transactions: Transaction[],
  referenceDate: Date = new Date(),
) {
  const todayISO = getTodayIST(referenceDate);
  const activeTx = transactions.filter((t) => !t.undone);

  const totalOutstandingPaise = customers.reduce((sum, c) => sum + c.balancePaise, 0);
  const todayTx = activeTx.filter((t) => t.date === todayISO);
  const todayCreditPaise = todayTx
    .filter((t) => t.kind === 'credit')
    .reduce((sum, t) => sum + t.amountPaise, 0);
  const todayPaidPaise = todayTx
    .filter((t) => t.kind === 'payment')
    .reduce((sum, t) => sum + t.amountPaise, 0);

  const overdueCustomers = customers
    .filter(
      (c) =>
        c.balancePaise > 0 &&
        activeTx.some(
          (t) =>
            t.customerId === c.id &&
            t.kind === 'credit' &&
            t.promisedDate &&
            t.promisedDate < todayISO,
        ),
    )
    .sort((a, b) => b.balancePaise - a.balancePaise);

  return {
    todayISO,
    activeTx,
    todayTx,
    totalOutstandingPaise,
    todayCreditPaise,
    todayPaidPaise,
    netChangePaise: todayCreditPaise - todayPaidPaise,
    overdueCustomers,
    top3Overdue: overdueCustomers.slice(0, 3),
    totalCreditAllTimePaise: activeTx
      .filter((t) => t.kind === 'credit')
      .reduce((sum, t) => sum + t.amountPaise, 0),
    totalCollectedAllTimePaise: activeTx
      .filter((t) => t.kind === 'payment')
      .reduce((sum, t) => sum + t.amountPaise, 0),
  };
}
