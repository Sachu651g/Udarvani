export type LanguageCode = 'Hindi' | 'Kannada' | 'Marathi' | 'English';

export type Customer = {
  id: string;
  name: string;
  aliases?: string[];
  phone: string;
  address?: string;
  balancePaise: number;
  lastPaidDate: string;
  delays: number[];
  preferredLanguage: LanguageCode;
  createdAt: string;
  isDemo?: boolean;
};

export type ProductUnit = 'kg' | 'g' | 'litre' | 'ml' | 'pcs' | 'pack' | 'dozen';

export type Product = {
  id: string;
  name: string;
  aliases?: string[];
  category: string;
  unit: ProductUnit | string;
  sellingPricePaise: number;
  sku?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
};

export type InvoiceItem = {
  id: string;
  productId?: string;
  name: string;
  quantity: number;
  unit: string;
  unitPricePaise: number;
  lineTotalPaise: number;
  priceMissing?: boolean;
};

export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Credit';

export type InvoicePaymentStatus =
  | 'PAID'
  | 'PARTIALLY_PAID'
  | 'UNPAID'
  | 'CANCELLED';

export type Invoice = {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: InvoiceItem[];
  subtotalPaise: number;
  discountPaise: number;
  taxRatePct: number;
  taxPaise: number;
  totalPaise: number;
  amountPaidPaise: number;
  remainingPaise: number;
  refundDuePaise: number;
  paymentMethod: PaymentMethod;
  paymentStatus: InvoicePaymentStatus;
  date: string; // YYYY-MM-DD (shop timezone)
  time: string; // HH:mm:ss
  dueDate?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt?: string;
  cancelReason?: string;
  ledgerTxId?: string;
  paymentId?: string;
  isDemo?: boolean;
};

export type Payment = {
  id: string;
  invoiceId: string;
  customerId: string;
  amountPaise: number;
  method: PaymentMethod;
  date: string;
  time: string;
  createdAt: string;
  reversed?: boolean;
  reversedAt?: string;
  isDemo?: boolean;
};

export type TransactionKind = 'credit' | 'payment';

export type Transaction = {
  id: string;
  customerId: string;
  kind: TransactionKind;
  amountPaise: number;
  note: string;
  date: string; // YYYY-MM-DD (local / IST)
  time?: string;
  promisedDate?: string; // YYYY-MM-DD
  source: 'voice' | 'manual' | 'billing';
  invoiceId?: string;
  transcript?: string;
  confirmed: true;
  createdAt: string;
  undone?: boolean;
  undoneAt?: string;
  isDemo?: boolean;
};

export type RestockItem = {
  id: string;
  name: string;
  qty: string;
  done: boolean;
  createdAt: string;
};

export type AuditLog = {
  id: string;
  entityType: 'invoice' | 'payment' | 'customer' | 'product' | 'ledger';
  entityId: string;
  action: 'CREATED' | 'UPDATED' | 'CANCELLED' | 'REVERSED' | 'DELETED';
  summary: string;
  timestamp: string;
  details?: string;
};

export type STTMode = 'auto' | 'whisper' | 'webspeech';

export type ShopSettings = {
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  gstin?: string;
  upiId: string;
  timezone: string;
  taxEnabled: boolean;
  defaultTaxRatePct: number;
  language: LanguageCode;
  demoMode: boolean;
  aiBackendUrl: string;
  sttMode: STTMode;
  useLocalLLM: boolean;
};

export type AppData = {
  version: 3;
  customers: Customer[];
  products: Product[];
  invoices: Invoice[];
  payments: Payment[];
  transactions: Transaction[];
  restockItems: RestockItem[];
  auditLogs: AuditLog[];
  settings: ShopSettings;
  lastCommittedTxId: string | null;
  invoiceCounter: number;
};

export type VoiceState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'confirming'
  | 'success'
  | 'error';

export type PendingTransaction = {
  kind: TransactionKind;
  customerName: string;
  customerId?: string;
  isNewCustomer: boolean;
  amountPaise: number;
  promisedDate?: string;
  note: string;
  transcript: string;
  idempotencyKey: string;
};

export type ExtractedBillItem = {
  name: string;
  quantity: number;
  unit: string;
};

export type PendingBillDraft = {
  customerName: string;
  customerId?: string;
  isNewCustomer: boolean;
  items: ExtractedBillItem[];
  transcript: string;
};

export type PendingClarification =
  | {
      type: 'ambiguous_customer';
      intent: 'credit' | 'payment' | 'balance' | 'advisor';
      candidates: Customer[];
      amountPaise?: number;
      promisedDate?: string;
      transcript: string;
    }
  | {
      type: 'suggested_customer';
      intent: 'credit' | 'payment' | 'balance' | 'advisor';
      candidate: Customer;
      extractedName: string;
      amountPaise?: number;
      promisedDate?: string;
      transcript: string;
    }
  | {
      type: 'missing_amount';
      intent: 'credit' | 'payment';
      customerName: string;
      customerId?: string;
      isNewCustomer: boolean;
      promisedDate?: string;
      transcript: string;
    }
  | {
      type: 'confirm_new_customer';
      intent: 'credit' | 'payment' | 'create_customer';
      customerName: string;
      amountPaise?: number;
      promisedDate?: string;
      transcript: string;
    };

export type CreditDecision = 'YES' | 'CAUTION' | 'NO' | 'INSUFFICIENT_HISTORY';

export type CreditAdvice = {
  decision: CreditDecision;
  label: string;
  tone: 'good' | 'warn' | 'bad' | 'neutral';
  suggestedExtraLimitPaise: number;
  reason: string;
};
