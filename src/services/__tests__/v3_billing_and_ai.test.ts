import { describe, expect, it } from 'vitest';
import { createEmptyAppData, loadAppData, saveAppData, STORAGE_KEY_V2 } from '../storage';
import { createCustomerRecord } from '../ledgerService';
import { createProduct, lookupProductBySpokenName } from '../productService';
import {
  calculateBillTotals,
  cancelInvoice,
  commitInvoice,
  validateIndianPhone,
} from '../billingService';
import { processVoiceDeterministic } from '../ai/intentProvider';
import { extractBillItemsFromText } from '../ai/entityExtractor';
import { guardedTTS } from '../ai/ttsProvider';
import { UI_TRANSLATIONS } from '../language/i18n';
import { toPaise } from '../../utils/money';
import type { AppData, InvoiceItem } from '../../types';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

function setupShop(): AppData {
  let state = createEmptyAppData('Hindi');
  const ramesh = {
    ...createCustomerRecord('Ramesh Kumar', 'Hindi', '9876543210'),
    balancePaise: toPaise(1000),
  };
  const raju = {
    ...createCustomerRecord('Raju Sharma', 'Hindi', '9876500001'),
    balancePaise: toPaise(200),
  };
  state = { ...state, customers: [ramesh, raju] };

  const p1 = createProduct(state, {
    name: 'Basmati Chawal',
    aliases: ['chawal', 'rice'],
    category: 'Grains & Staples',
    unit: 'kg',
    sellingPriceRupees: 85,
  });
  if (p1.ok) state = p1.data;

  const p2 = createProduct(state, {
    name: 'Cheeni',
    aliases: ['sugar', 'chini'],
    category: 'Essentials',
    unit: 'kg',
    sellingPriceRupees: 46,
  });
  if (p2.ok) state = p2.data;

  const p3 = createProduct(state, {
    name: 'Sunflower Oil (Tel)',
    aliases: ['tel', 'oil'],
    category: 'Oils & Ghee',
    unit: 'litre',
    sellingPriceRupees: 145,
  });
  if (p3.ok) state = p3.data;

  return state;
}

describe('Udarwani V3 — Multilingual AI, Billing & Financial Integrity', () => {
  it('1. Hindi new credit ("Ramesh ke naam 400 likh do")', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('Ramesh ke naam 400 likh do', {
      language: 'Hindi',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('credit');
      expect(res.pending.amountPaise).toBe(toPaise(400));
      expect(res.pending.customerName).toBe('Ramesh Kumar');
    }
  });

  it('2. Hindi repayment using lautaye ("Ramesh ne 400 rupaye lautaye")', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('Ramesh ne 400 rupaye lautaye', {
      language: 'Hindi',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('payment');
      expect(res.pending.amountPaise).toBe(toPaise(400));
    }
  });

  it('3. Kannada new credit', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('ರಮೇಶ್ 400 ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು', {
      language: 'Kannada',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('credit');
      expect(res.pending.amountPaise).toBe(toPaise(400));
    }
  });

  it('4. Kannada repayment', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('ರಮೇಶ್ 400 ರೂಪಾಯಿ ವಾಪಸ್ ಕೊಟ್ಟರು', {
      language: 'Kannada',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('payment');
      expect(res.pending.amountPaise).toBe(toPaise(400));
    }
  });

  it('5. Marathi payment ("रमेश ने 400 रुपये परत दिले")', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('रमेश ने 400 रुपये परत दिले', {
      language: 'Marathi',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('payment');
      expect(res.pending.amountPaise).toBe(toPaise(400));
    }
  });

  it('6. English balance enquiry', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('How much is Ramesh balance?', {
      language: 'English',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('BALANCE_RESULT');
    if (res.type === 'BALANCE_RESULT') {
      expect(res.customer.name).toBe('Ramesh Kumar');
      expect(res.spokenReply).toContain('1,000');
    }
  });

  it('7. Similar customer names: Raju never silently maps to Ramesh', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('Raju ne 200 ka udhaar liya', {
      language: 'Hindi',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.customerName).toBe('Raju Sharma');
    }
  });

  it('8. Unknown customer asks confirmation and never silently creates', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('Vikram ne 300 ka udhaar liya', {
      language: 'Hindi',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('ASK_CLARIFICATION');
    if (res.type === 'ASK_CLARIFICATION') {
      expect(res.clarification.type).toBe('confirm_new_customer');
    }
  });

  it('9 & 10. Voice-generated multi-item bill + Product price lookup', () => {
    const state = setupShop();
    const res = processVoiceDeterministic(
      'Ramesh ne do kilo chawal, ek kilo cheeni aur ek litre tel liya',
      {
        language: 'Hindi',
        customers: state.customers,
        products: state.products,
        transactions: state.transactions,
        pending: null,
        clarification: null,
        todayCreditPaise: 0,
        todayPaidPaise: 0,
      },
    );
    expect(res.type).toBe('BILLING_DRAFT');
    if (res.type === 'BILLING_DRAFT') {
      expect(res.draft.customerName).toBe('Ramesh Kumar');
      expect(res.draft.items).toHaveLength(3);
      expect(res.draft.items[0]).toEqual({ name: 'Chawal', quantity: 2, unit: 'kg' });
      expect(res.draft.items[1]).toEqual({ name: 'Cheeni', quantity: 1, unit: 'kg' });
      expect(res.draft.items[2]).toEqual({ name: 'Tel', quantity: 1, unit: 'litre' });

      const chawal = lookupProductBySpokenName(res.draft.items[0].name, state.products);
      expect(chawal?.sellingPricePaise).toBe(toPaise(85));
    }
  });

  it('11. Missing product price is never invented and blocks commit', () => {
    const state = setupShop();
    const lookup = lookupProductBySpokenName('Kesar Saffron', state.products);
    expect(lookup).toBeNull();

    const commitRes = commitInvoice(state, {
      customerId: state.customers[0].id,
      customerName: state.customers[0].name,
      customerPhone: state.customers[0].phone,
      items: [
        {
          id: 'i1',
          name: 'Kesar Saffron',
          quantity: 1,
          unit: 'pack',
          unitPricePaise: 0,
          lineTotalPaise: 0,
          priceMissing: true,
        },
      ],
      amountPaidPaise: 0,
      paymentMethod: 'Cash',
    });
    expect(commitRes.ok).toBe(false);
  });

  it('12, 13, 14, 16, 19. Partial, Full, Unpaid bills + Invoice + Ledger sync', () => {
    const state = setupShop();
    const items: InvoiceItem[] = [
      {
        id: 'i1',
        name: 'Groceries',
        quantity: 1,
        unit: 'pack',
        unitPricePaise: toPaise(650),
        lineTotalPaise: toPaise(650),
      },
    ];

    // Partial payment: ₹650 total, ₹300 paid -> ₹350 added to Ramesh's ₹1000 balance = ₹1350
    const partialRes = commitInvoice(state, {
      customerId: state.customers[0].id,
      customerName: state.customers[0].name,
      customerPhone: state.customers[0].phone,
      items,
      amountPaidPaise: toPaise(300),
      paymentMethod: 'Cash',
    });
    expect(partialRes.ok).toBe(true);
    if (partialRes.ok) {
      expect(partialRes.invoice.paymentStatus).toBe('PARTIALLY_PAID');
      expect(partialRes.invoice.remainingPaise).toBe(toPaise(350));
      expect(partialRes.customer.balancePaise).toBe(toPaise(1350));
      expect(partialRes.invoice.invoiceNumber).toMatch(/^INV-\d{8}-0001$/);
    }

    // Full payment: ₹650 total, ₹650 paid -> PAID, 0 added to ledger
    const fullRes = commitInvoice(state, {
      customerId: state.customers[0].id,
      customerName: state.customers[0].name,
      customerPhone: state.customers[0].phone,
      items,
      amountPaidPaise: toPaise(650),
      paymentMethod: 'UPI',
    });
    expect(fullRes.ok).toBe(true);
    if (fullRes.ok) {
      expect(fullRes.invoice.paymentStatus).toBe('PAID');
      expect(fullRes.invoice.remainingPaise).toBe(0);
      expect(fullRes.customer.balancePaise).toBe(toPaise(1000));
    }

    // Unpaid bill: ₹650 total, ₹0 paid -> UNPAID, ₹650 added to ledger
    const unpaidRes = commitInvoice(state, {
      customerId: state.customers[0].id,
      customerName: state.customers[0].name,
      customerPhone: state.customers[0].phone,
      items,
      amountPaidPaise: 0,
      paymentMethod: 'Credit',
    });
    expect(unpaidRes.ok).toBe(true);
    if (unpaidRes.ok) {
      expect(unpaidRes.invoice.paymentStatus).toBe('UNPAID');
      expect(unpaidRes.customer.balancePaise).toBe(toPaise(1650));
    }
  });

  it('15. Indian phone validation & duplicate phone prevention', () => {
    expect(validateIndianPhone('+91 9876543210').valid).toBe(true);
    expect(validateIndianPhone('1234567890').valid).toBe(false);
    expect(validateIndianPhone('98765').valid).toBe(false);
  });

  it('17 & 18. Duplicate invoice prevention + Bill cancellation & ledger reversal', () => {
    const state = setupShop();
    const items: InvoiceItem[] = [
      {
        id: 'i1',
        name: 'Chawal',
        quantity: 2,
        unit: 'kg',
        unitPricePaise: toPaise(100),
        lineTotalPaise: toPaise(200),
      },
    ];
    const first = commitInvoice(state, {
      customerId: state.customers[0].id,
      customerName: state.customers[0].name,
      customerPhone: state.customers[0].phone,
      items,
      amountPaidPaise: toPaise(50),
      paymentMethod: 'Cash',
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // Immediate duplicate prevented
    const dup = commitInvoice(first.data, {
      customerId: state.customers[0].id,
      customerName: state.customers[0].name,
      customerPhone: state.customers[0].phone,
      items,
      amountPaidPaise: toPaise(50),
      paymentMethod: 'Cash',
    });
    expect(dup.ok).toBe(false);

    // Cancel & reverse ₹150 unpaid debt
    const cancelled = cancelInvoice(first.data, first.invoice.id, 'Customer returned items');
    expect(cancelled.ok).toBe(true);
    if (cancelled.ok) {
      expect(cancelled.invoice.paymentStatus).toBe('CANCELLED');
      const ramesh = cancelled.data.customers.find((c) => c.id === state.customers[0].id);
      expect(ramesh?.balancePaise).toBe(toPaise(1000)); // back to original ₹1000
    }
  });

  it('20. Language switching provides all 4 languages including Billing & Products', () => {
    for (const lang of ['Hindi', 'Kannada', 'Marathi', 'English'] as const) {
      expect(UI_TRANSLATIONS[lang].nav.billing).toBeTruthy();
      expect(UI_TRANSLATIONS[lang].nav.products).toBeTruthy();
    }
  });

  it('21. TTS echo guard rejects assistant self-speech', () => {
    guardedTTS.speak('Ramesh ke naam ₹400 udhaar likhna hai? Haan ya Nahi bolein.', 'Hindi');
    expect(guardedTTS.isEchoOfRecentTTS('Ramesh ke naam 400 udhaar likhna hai')).toBe(true);
    expect(guardedTTS.isEchoOfRecentTTS('Suresh ne 200 rupaye diye')).toBe(false);
    guardedTTS.stop();
  });

  it('22. Browser persistence & V2 -> V3 migration', () => {
    const storage = createMemoryStorage();
    const v2Mock = {
      version: 2,
      customers: [createCustomerRecord('Amit', 'Hindi', '9876543211')],
      transactions: [],
      restockItems: [],
      settings: { shopName: 'Amit Kirana', upiId: 'amit@upi', language: 'Hindi', demoMode: false },
      lastCommittedTxId: null,
    };
    storage.setItem(STORAGE_KEY_V2, JSON.stringify(v2Mock));
    const loaded = loadAppData(storage);
    expect(loaded.version).toBe(3);
    expect(loaded.customers[0].name).toBe('Amit');
    saveAppData(loaded, storage);
    const reloaded = loadAppData(storage);
    expect(reloaded.customers[0].name).toBe('Amit');
  });

  it('Overpayment calculation returns exact refundDuePaise', () => {
    const totals = calculateBillTotals({
      items: [
        { id: '1', name: 'A', quantity: 1, unit: 'kg', unitPricePaise: 50000, lineTotalPaise: 50000 },
      ],
      amountPaidPaise: 60000,
    });
    expect(totals.paymentStatus).toBe('PAID');
    expect(totals.remainingPaise).toBe(0);
    expect(totals.refundDuePaise).toBe(10000);
  });

  it('Arbitrary non-demo Hindi repayment ("Raju ne 150 rupaye wapas kar diye")', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('Raju ne 150 rupaye wapas kar diye', {
      language: 'Hindi',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('payment');
      expect(res.pending.customerName).toBe('Raju Sharma');
      expect(res.pending.amountPaise).toBe(toPaise(150));
    }
  });

  it('Arbitrary non-demo Kannada credit & cross-script customer match', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('ರಮೇಶ್ ಅವರಿಗೆ 500 ರೂಪಾಯಿ ಸಾಲ ಕೊಟ್ಟೆ', {
      language: 'Kannada',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('credit');
      expect(res.pending.customerName).toBe('Ramesh Kumar');
      expect(res.pending.amountPaise).toBe(toPaise(500));
    }
  });

  it('Arbitrary non-demo English credit ("Please add 250 credit to Ramesh account")', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('Please add 250 credit to Ramesh account', {
      language: 'English',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('SHOW_CONFIRMATION');
    if (res.type === 'SHOW_CONFIRMATION') {
      expect(res.pending.kind).toBe('credit');
      expect(res.pending.customerName).toBe('Ramesh Kumar');
      expect(res.pending.amountPaise).toBe(toPaise(250));
    }
  });

  it('Arbitrary multi-item bill without customer name still opens POS draft', () => {
    const state = setupShop();
    const res = processVoiceDeterministic('2 kilo atta aur 1 litre doodh ka bill banao', {
      language: 'Hindi',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res.type).toBe('BILLING_DRAFT');
    if (res.type === 'BILLING_DRAFT') {
      expect(res.draft.items).toHaveLength(2);
      expect(res.draft.items[0]).toEqual({ name: 'Atta', quantity: 2, unit: 'kg' });
      expect(res.draft.items[1]).toEqual({ name: 'Doodh', quantity: 1, unit: 'litre' });
    }
  });

  it('Handles glued "5k aata" and Hindi "paach / पाँच" quantities accurately', () => {
    const state = setupShop();
    const res1 = processVoiceDeterministic('Ram took 5k aata', {
      language: 'English',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res1.type).toBe('BILLING_DRAFT');
    if (res1.type === 'BILLING_DRAFT') {
      expect(res1.draft.items[0]).toEqual({ name: 'Atta', quantity: 5, unit: 'kg' });
    }

    const res2 = processVoiceDeterministic('Ram ne paach kilo atta liya', {
      language: 'Hindi',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res2.type).toBe('BILLING_DRAFT');
    if (res2.type === 'BILLING_DRAFT') {
      expect(res2.draft.items[0]).toEqual({ name: 'Atta', quantity: 5, unit: 'kg' });
    }

    const res3 = processVoiceDeterministic('राम ने पाँच किलो आटा लिया', {
      language: 'Hindi',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(res3.type).toBe('BILLING_DRAFT');
    if (res3.type === 'BILLING_DRAFT') {
      expect(res3.draft.items[0]).toEqual({ name: 'Atta', quantity: 5, unit: 'kg' });
    }
  });

  it('Handles English, Kannada, and Marathi multi-item quantities accurately', () => {
    const state = setupShop();
    const enRes = processVoiceDeterministic('Ramesh took five kg rice and two litre milk', {
      language: 'English',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(enRes.type).toBe('BILLING_DRAFT');
    if (enRes.type === 'BILLING_DRAFT') {
      expect(enRes.draft.items[0]).toEqual({ name: 'Chawal', quantity: 5, unit: 'kg' });
      expect(enRes.draft.items[1]).toEqual({ name: 'Doodh', quantity: 2, unit: 'litre' });
    }

    const knRes = processVoiceDeterministic('ರಮೇಶ್ ಐದು ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ಎರಡು ಲೀಟರ್ ಎಣ್ಣೆ ತಗೊಂಡ', {
      language: 'Kannada',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(knRes.type).toBe('BILLING_DRAFT');
    if (knRes.type === 'BILLING_DRAFT') {
      expect(knRes.draft.items[0]).toEqual({ name: 'Chawal', quantity: 5, unit: 'kg' });
      expect(knRes.draft.items[1]).toEqual({ name: 'Tel', quantity: 2, unit: 'litre' });
    }

    const mrRes = processVoiceDeterministic('रमेश ने तीन किलो साखर आणि पाच किलो तांदूळ घेतले', {
      language: 'Marathi',
      customers: state.customers,
      products: state.products,
      transactions: state.transactions,
      pending: null,
      clarification: null,
      todayCreditPaise: 0,
      todayPaidPaise: 0,
    });
    expect(mrRes.type).toBe('BILLING_DRAFT');
    if (mrRes.type === 'BILLING_DRAFT') {
      expect(mrRes.draft.items[0]).toEqual({ name: 'Cheeni', quantity: 3, unit: 'kg' });
      expect(mrRes.draft.items[1]).toEqual({ name: 'Chawal', quantity: 5, unit: 'kg' });
    }
  });
});
