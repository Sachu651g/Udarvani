import type {
  AppData,
  AuditLog,
  Customer,
  Invoice,
  InvoiceItem,
  InvoicePaymentStatus,
  Payment,
  PaymentMethod,
  Transaction,
} from '../types';
import { getTimeInTimezone, getTodayIST } from '../utils/date';
import { formatINR } from '../utils/money';
import { createCustomerRecord } from './ledgerService';

export function validateIndianPhone(rawPhone: string): { valid: boolean; normalized: string; error?: string } {
  let digits = (rawPhone || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length !== 10 || !/^[6-9]\d{9}$/.test(digits)) {
    return {
      valid: false,
      normalized: digits,
      error: 'Enter a valid 10-digit Indian mobile number starting with 6-9.',
    };
  }
  return { valid: true, normalized: digits };
}

export type BillTotals = {
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  amountPaidPaise: number;
  remainingPaise: number;
  refundDuePaise: number;
  paymentStatus: InvoicePaymentStatus;
};

export function calculateBillTotals(params: {
  items: InvoiceItem[];
  discountPaise?: number;
  taxRatePct?: number;
  amountPaidPaise?: number;
}): BillTotals {
  const subtotalPaise = params.items.reduce(
    (sum, item) => sum + Math.round(item.quantity * item.unitPricePaise),
    0,
  );
  const safeDiscount = Math.max(0, Math.min(subtotalPaise, Math.round(params.discountPaise ?? 0)));
  const taxableBase = Math.max(0, subtotalPaise - safeDiscount);
  const safeTaxRate = Math.max(0, Math.min(50, params.taxRatePct ?? 0));
  const taxPaise = Math.round((taxableBase * safeTaxRate) / 100);
  const totalPaise = taxableBase + taxPaise;

  const rawPaid = Math.max(0, Math.round(params.amountPaidPaise ?? 0));
  const effectivePaid = Math.min(totalPaise, rawPaid);
  const remainingPaise = Math.max(0, totalPaise - effectivePaid);
  const refundDuePaise = Math.max(0, rawPaid - totalPaise);

  let paymentStatus: InvoicePaymentStatus = 'UNPAID';
  if (totalPaise === 0 || remainingPaise === 0) {
    paymentStatus = 'PAID';
  } else if (effectivePaid > 0) {
    paymentStatus = 'PARTIALLY_PAID';
  }

  return {
    subtotalPaise,
    discountPaise: safeDiscount,
    taxPaise,
    totalPaise,
    amountPaidPaise: effectivePaid,
    remainingPaise,
    refundDuePaise,
    paymentStatus,
  };
}

export type CommitInvoiceInput = {
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  items: InvoiceItem[];
  discountPaise?: number;
  taxRatePct?: number;
  amountPaidPaise: number;
  paymentMethod: PaymentMethod;
  dueDate?: string;
  notes?: string;
  idempotencyKey?: string;
  referenceDate?: Date;
};

export type CommitInvoiceResult =
  | { ok: true; data: AppData; invoice: Invoice; customer: Customer }
  | { ok: false; error: string };

export function commitInvoice(state: AppData, input: CommitInvoiceInput): CommitInvoiceResult {
  const cleanName = input.customerName.trim();
  if (!cleanName) {
    return { ok: false, error: 'Customer name is required for billing.' };
  }
  if (!input.items || input.items.length === 0) {
    return { ok: false, error: 'Add at least one item to generate a bill.' };
  }

  const missingPriceItem = input.items.find((i) => i.priceMissing || i.unitPricePaise <= 0 || i.quantity <= 0);
  if (missingPriceItem) {
    return {
      ok: false,
      error: `Enter a valid unit price and quantity for "${missingPriceItem.name}".`,
    };
  }

  const phoneCheck = validateIndianPhone(input.customerPhone);
  if (!phoneCheck.valid) {
    return { ok: false, error: phoneCheck.error || 'Valid Indian phone number is required.' };
  }

  // Prevent duplicate customer creation with same verified phone number
  let targetCustomer: Customer | undefined;
  if (input.customerId) {
    targetCustomer = state.customers.find((c) => c.id === input.customerId);
  }
  if (!targetCustomer) {
    const byPhone = state.customers.find((c) => c.phone === phoneCheck.normalized);
    if (byPhone) {
      targetCustomer = byPhone;
    }
  }

  const isNewCustomer = !targetCustomer;
  if (!targetCustomer) {
    targetCustomer = {
      ...createCustomerRecord(cleanName, state.settings.language, phoneCheck.normalized, state.settings.demoMode),
      address: input.customerAddress?.trim() || undefined,
    };
  } else if (input.customerPhone && !targetCustomer.phone) {
    targetCustomer = { ...targetCustomer, phone: phoneCheck.normalized };
  }

  const normalizedItems: InvoiceItem[] = input.items.map((item) => ({
    ...item,
    lineTotalPaise: Math.round(item.quantity * item.unitPricePaise),
    priceMissing: false,
  }));

  const totals = calculateBillTotals({
    items: normalizedItems,
    discountPaise: input.discountPaise,
    taxRatePct: input.taxRatePct,
    amountPaidPaise: input.amountPaidPaise,
  });

  if (totals.totalPaise <= 0) {
    return { ok: false, error: 'Bill total must be greater than ₹0.' };
  }

  // Duplicate invoice submission guard (within 4 seconds for same customer & total)
  const recentDuplicate = state.invoices.find(
    (inv) =>
      inv.paymentStatus !== 'CANCELLED' &&
      inv.customerId === targetCustomer!.id &&
      inv.totalPaise === totals.totalPaise &&
      inv.items.length === normalizedItems.length &&
      Date.now() - new Date(inv.createdAt).getTime() < 4000,
  );
  if (recentDuplicate) {
    return { ok: false, error: `Duplicate invoice prevented (${recentDuplicate.invoiceNumber}).` };
  }

  const refDate = input.referenceDate ?? new Date();
  const tz = state.settings.timezone || 'Asia/Kolkata';
  const dateISO = getTodayIST(refDate, tz);
  const timeISO = getTimeInTimezone(refDate, tz);
  const nowISO = new Date().toISOString();

  const nextCounter = (state.invoiceCounter || 0) + 1;
  const dateCompact = dateISO.replace(/-/g, '');
  const invoiceNumber = `INV-${dateCompact}-${String(nextCounter).padStart(4, '0')}`;
  const invoiceId = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  let paymentRecord: Payment | undefined;
  if (totals.amountPaidPaise > 0) {
    paymentRecord = {
      id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      invoiceId,
      customerId: targetCustomer.id,
      amountPaise: totals.amountPaidPaise,
      method: input.paymentMethod,
      date: dateISO,
      time: timeISO,
      createdAt: nowISO,
      isDemo: state.settings.demoMode || undefined,
    };
  }

  let ledgerTx: Transaction | undefined;
  if (totals.remainingPaise > 0) {
    const itemSummary = normalizedItems.map((i) => `${i.name} (${i.quantity} ${i.unit})`).join(', ');
    ledgerTx = {
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      customerId: targetCustomer.id,
      kind: 'credit',
      amountPaise: totals.remainingPaise,
      note: `Bill ${invoiceNumber}: ${itemSummary}`.slice(0, 120),
      date: dateISO,
      time: timeISO,
      promisedDate: input.dueDate || undefined,
      source: 'billing',
      invoiceId,
      confirmed: true,
      createdAt: nowISO,
      isDemo: state.settings.demoMode || undefined,
    };
  }

  const invoice: Invoice = {
    id: invoiceId,
    invoiceNumber,
    customerId: targetCustomer.id,
    customerName: targetCustomer.name,
    customerPhone: targetCustomer.phone,
    items: normalizedItems,
    subtotalPaise: totals.subtotalPaise,
    discountPaise: totals.discountPaise,
    taxRatePct: input.taxRatePct ?? 0,
    taxPaise: totals.taxPaise,
    totalPaise: totals.totalPaise,
    amountPaidPaise: totals.amountPaidPaise,
    remainingPaise: totals.remainingPaise,
    refundDuePaise: totals.refundDuePaise,
    paymentMethod: input.paymentMethod,
    paymentStatus: totals.paymentStatus,
    date: dateISO,
    time: timeISO,
    dueDate: totals.remainingPaise > 0 ? input.dueDate : undefined,
    notes: input.notes?.trim() || undefined,
    createdAt: nowISO,
    updatedAt: nowISO,
    ledgerTxId: ledgerTx?.id,
    paymentId: paymentRecord?.id,
    isDemo: state.settings.demoMode || undefined,
  };

  const updatedCustomer: Customer = {
    ...targetCustomer,
    balancePaise: targetCustomer.balancePaise + totals.remainingPaise,
    lastPaidDate: totals.amountPaidPaise > 0 ? dateISO : targetCustomer.lastPaidDate,
  };

  const nextCustomers = isNewCustomer
    ? [...state.customers, updatedCustomer]
    : state.customers.map((c) => (c.id === updatedCustomer.id ? updatedCustomer : c));

  const audit: AuditLog = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    entityType: 'invoice',
    entityId: invoice.id,
    action: 'CREATED',
    summary: `${invoiceNumber} for ${updatedCustomer.name}: Total ${formatINR(totals.totalPaise)}, Paid ${formatINR(totals.amountPaidPaise)}, Due ${formatINR(totals.remainingPaise)} (${totals.paymentStatus})`,
    timestamp: nowISO,
  };

  return {
    ok: true,
    invoice,
    customer: updatedCustomer,
    data: {
      ...state,
      customers: nextCustomers,
      invoices: [invoice, ...state.invoices],
      payments: paymentRecord ? [paymentRecord, ...state.payments] : state.payments,
      transactions: ledgerTx ? [ledgerTx, ...state.transactions] : state.transactions,
      auditLogs: [audit, ...state.auditLogs],
      lastCommittedTxId: ledgerTx ? ledgerTx.id : state.lastCommittedTxId,
      invoiceCounter: nextCounter,
    },
  };
}

export function cancelInvoice(
  state: AppData,
  invoiceId: string,
  reason = 'Cancelled by shopkeeper',
): { ok: true; data: AppData; invoice: Invoice } | { ok: false; error: string } {
  const existing = state.invoices.find((i) => i.id === invoiceId);
  if (!existing) {
    return { ok: false, error: 'Invoice not found.' };
  }
  if (existing.paymentStatus === 'CANCELLED') {
    return { ok: false, error: 'Invoice is already cancelled.' };
  }

  const nowISO = new Date().toISOString();
  const cancelledInvoice: Invoice = {
    ...existing,
    paymentStatus: 'CANCELLED',
    cancelledAt: nowISO,
    cancelReason: reason,
    updatedAt: nowISO,
  };

  // Reverse unpaid debt from customer balance & mark ledger tx undone
  const nextCustomers = state.customers.map((c) =>
    c.id === existing.customerId
      ? { ...c, balancePaise: Math.max(0, c.balancePaise - existing.remainingPaise) }
      : c,
  );

  const nextTransactions = state.transactions.map((t) =>
    t.id === existing.ledgerTxId || t.invoiceId === existing.id
      ? { ...t, undone: true, undoneAt: nowISO }
      : t,
  );

  const nextPayments = state.payments.map((p) =>
    p.invoiceId === existing.id
      ? { ...p, reversed: true, reversedAt: nowISO }
      : p,
  );

  const audit: AuditLog = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    entityType: 'invoice',
    entityId: existing.id,
    action: 'CANCELLED',
    summary: `Cancelled ${existing.invoiceNumber} (${formatINR(existing.totalPaise)}). Reversed ${formatINR(existing.remainingPaise)} from ${existing.customerName}'s ledger.`,
    timestamp: nowISO,
    details: reason,
  };

  return {
    ok: true,
    invoice: cancelledInvoice,
    data: {
      ...state,
      customers: nextCustomers,
      invoices: state.invoices.map((i) => (i.id === invoiceId ? cancelledInvoice : i)),
      payments: nextPayments,
      transactions: nextTransactions,
      auditLogs: [audit, ...state.auditLogs],
    },
  };
}
