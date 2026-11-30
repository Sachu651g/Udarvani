import type { AppData, Customer, LanguageCode, Product, RestockItem, ShopSettings, Transaction } from '../types';
import { addDaysToISO, getTodayIST } from '../utils/date';
import { toPaise } from '../utils/money';
import { createStandardKiranaProducts } from './kiranaCatalogue';

export const STORAGE_KEY_V3 = 'udarwani_store_v3';
export const STORAGE_KEY_V2 = 'udarwani_store_v2';
export const REAL_BACKUP_KEY = 'udarwani_real_backup_v3';

export function createDefaultSettings(language: LanguageCode = 'Hindi'): ShopSettings {
  return {
    shopName: 'My Kirana Store',
    shopAddress: 'Main Bazaar, Near Bus Stand',
    shopPhone: '9876543210',
    gstin: '',
    upiId: 'shopowner@upi',
    timezone: 'Asia/Kolkata',
    taxEnabled: false,
    defaultTaxRatePct: 5,
    language,
    demoMode: false,
    aiBackendUrl: 'http://127.0.0.1:8000',
    sttMode: 'auto',
    useLocalLLM: true,
  };
}

export function createEmptyAppData(language: LanguageCode = 'Hindi'): AppData {
  return {
    version: 3,
    customers: [],
    products: createStandardKiranaProducts(),
    invoices: [],
    payments: [],
    transactions: [],
    restockItems: [],
    auditLogs: [],
    settings: createDefaultSettings(language),
    lastCommittedTxId: null,
    invoiceCounter: 0,
  };
}

/**
 * Generates clearly marked demo data ONLY when the user explicitly enables Demo Mode.
 * Never loaded automatically on fresh startup.
 */
export function createDemoAppData(language: LanguageCode = 'Hindi'): AppData {
  const today = getTodayIST();
  const now = new Date().toISOString();

  const customers: Customer[] = [
    {
      id: 'demo_c1',
      name: 'Ramesh Kumar',
      phone: '9876543210',
      address: 'Gandhi Nagar, Lane 2',
      balancePaise: toPaise(2450),
      lastPaidDate: addDaysToISO(today, -8),
      delays: [2, 4, 0],
      preferredLanguage: 'Hindi',
      createdAt: now,
      isDemo: true,
    },
    {
      id: 'demo_c2',
      name: 'Lakshmi Devi',
      phone: '9876501234',
      address: 'MG Road, 4th Cross',
      balancePaise: toPaise(1180),
      lastPaidDate: addDaysToISO(today, -3),
      delays: [0, 1, 0],
      preferredLanguage: 'Kannada',
      createdAt: now,
      isDemo: true,
    },
    {
      id: 'demo_c3',
      name: 'Mohammed Irfan',
      phone: '9988776655',
      address: 'Station Road',
      balancePaise: toPaise(3620),
      lastPaidDate: addDaysToISO(today, -22),
      delays: [8, 12, 5],
      preferredLanguage: 'Hindi',
      createdAt: now,
      isDemo: true,
    },
    {
      id: 'demo_c4',
      name: 'Suresh Patil',
      phone: '9123456780',
      address: 'Shivaji Chowk',
      balancePaise: toPaise(760),
      lastPaidDate: addDaysToISO(today, -5),
      delays: [1, 0, 2],
      preferredLanguage: 'Marathi',
      createdAt: now,
      isDemo: true,
    },
    {
      id: 'demo_c5',
      name: 'Priya Sharma',
      phone: '9012345678',
      address: 'Nehru Colony',
      balancePaise: 0,
      lastPaidDate: addDaysToISO(today, -1),
      delays: [0, 0, 0],
      preferredLanguage: 'Hindi',
      createdAt: now,
      isDemo: true,
    },
  ];

  const products: Product[] = [
    {
      id: 'demo_p1',
      name: 'Basmati Chawal (Rice)',
      aliases: ['chawal', 'rice', 'akki', 'tandul', 'चावल', 'ಅಕ್ಕಿ', 'तांदूळ'],
      category: 'Grains & Staples',
      unit: 'kg',
      sellingPricePaise: toPaise(85),
      sku: 'GR-RICE-01',
      active: true,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
    },
    {
      id: 'demo_p2',
      name: 'Cheeni (Sugar)',
      aliases: ['cheeni', 'chini', 'sugar', 'sakkare', 'sakhar', 'चीनी', 'ಸಕ್ಕರೆ', 'साखर'],
      category: 'Essentials',
      unit: 'kg',
      sellingPricePaise: toPaise(46),
      sku: 'ES-SUG-01',
      active: true,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
    },
    {
      id: 'demo_p3',
      name: 'Sunflower Cooking Oil (Tel)',
      aliases: ['tel', 'oil', 'cooking oil', 'enne', 'तेल', 'ಎಣ್ಣೆ'],
      category: 'Oils & Ghee',
      unit: 'litre',
      sellingPricePaise: toPaise(145),
      sku: 'OL-SUN-01',
      active: true,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
    },
    {
      id: 'demo_p4',
      name: 'Chakki Fresh Atta',
      aliases: ['atta', 'aata', 'flour', 'hittu', 'peeth', 'आटा', 'ಹಿಟ್ಟು', 'पीठ'],
      category: 'Grains & Staples',
      unit: 'kg',
      sellingPricePaise: toPaise(42),
      sku: 'GR-ATTA-01',
      active: true,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
    },
    {
      id: 'demo_p5',
      name: 'Toor Dal',
      aliases: ['dal', 'daal', 'toor dal', 'bele', 'दाल', 'ಬೇಳೆ', 'डाळ'],
      category: 'Pulses',
      unit: 'kg',
      sellingPricePaise: toPaise(155),
      sku: 'PL-TOOR-01',
      active: true,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
    },
    {
      id: 'demo_p6',
      name: 'Full Cream Milk (Doodh)',
      aliases: ['milk', 'doodh', 'dudh', 'haalu', 'दूध', 'ಹಾಲು'],
      category: 'Dairy',
      unit: 'litre',
      sellingPricePaise: toPaise(64),
      sku: 'DY-MLK-01',
      active: true,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
    },
    {
      id: 'demo_p7',
      name: 'Tata Tea Gold (Chai)',
      aliases: ['tea', 'chai', 'chay', 'chaha', 'चाय', 'ಚಹಾ'],
      category: 'Beverages',
      unit: 'pack',
      sellingPricePaise: toPaise(120),
      sku: 'BV-TEA-01',
      active: true,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
    },
    {
      id: 'demo_p8',
      name: 'Iodized Salt (Namak)',
      aliases: ['salt', 'namak', 'uppu', 'meeth', 'नमक', 'ಉಪ್ಪು', 'मीठ'],
      category: 'Essentials',
      unit: 'kg',
      sellingPricePaise: toPaise(28),
      sku: 'ES-SLT-01',
      active: true,
      createdAt: now,
      updatedAt: now,
      isDemo: true,
    },
  ];

  const transactions: Transaction[] = [
    {
      id: 'demo_t1',
      customerId: 'demo_c1',
      kind: 'credit',
      amountPaise: toPaise(1200),
      note: 'Monthly groceries (Demo)',
      date: addDaysToISO(today, -7),
      promisedDate: addDaysToISO(today, -2),
      source: 'manual',
      confirmed: true,
      createdAt: now,
      isDemo: true,
    },
    {
      id: 'demo_t2',
      customerId: 'demo_c2',
      kind: 'credit',
      amountPaise: toPaise(680),
      note: 'Rice and cooking oil (Demo)',
      date: addDaysToISO(today, -5),
      promisedDate: addDaysToISO(today, 2),
      source: 'manual',
      confirmed: true,
      createdAt: now,
      isDemo: true,
    },
    {
      id: 'demo_t3',
      customerId: 'demo_c3',
      kind: 'credit',
      amountPaise: toPaise(2200),
      note: 'Household supplies (Demo)',
      date: addDaysToISO(today, -20),
      promisedDate: addDaysToISO(today, -10),
      source: 'manual',
      confirmed: true,
      createdAt: now,
      isDemo: true,
    },
    {
      id: 'demo_t4',
      customerId: 'demo_c1',
      kind: 'payment',
      amountPaise: toPaise(500),
      note: 'Cash payment (Demo)',
      date: addDaysToISO(today, -8),
      source: 'manual',
      confirmed: true,
      createdAt: now,
      isDemo: true,
    },
    {
      id: 'demo_t5',
      customerId: 'demo_c4',
      kind: 'credit',
      amountPaise: toPaise(760),
      note: 'Daily essentials (Demo)',
      date: addDaysToISO(today, -4),
      promisedDate: addDaysToISO(today, 1),
      source: 'manual',
      confirmed: true,
      createdAt: now,
      isDemo: true,
    },
    {
      id: 'demo_t6',
      customerId: 'demo_c3',
      kind: 'credit',
      amountPaise: toPaise(1420),
      note: 'Monthly groceries (Demo)',
      date: addDaysToISO(today, -12),
      promisedDate: addDaysToISO(today, -5),
      source: 'manual',
      confirmed: true,
      createdAt: now,
      isDemo: true,
    },
  ];

  const restockItems: RestockItem[] = [
    { id: 'demo_i1', name: 'Atta', qty: '1 bag', done: false, createdAt: now },
    { id: 'demo_i2', name: 'Cheeni', qty: '5 kg', done: false, createdAt: now },
  ];

  return {
    version: 3,
    customers,
    products,
    invoices: [],
    payments: [],
    transactions,
    restockItems,
    auditLogs: [],
    settings: {
      ...createDefaultSettings(language),
      shopName: 'Sharma General Store (Demo)',
      upiId: 'sharmageneral@upi',
      demoMode: true,
    },
    lastCommittedTxId: null,
    invoiceCounter: 0,
  };
}

function migrateV2ToV3(v2: Record<string, unknown>): AppData {
  const defaults = createEmptyAppData();
  const v2Settings = (v2.settings as Partial<ShopSettings>) || {};
  const existingProducts = Array.isArray(v2.products) ? (v2.products as Product[]) : [];
  return {
    version: 3,
    customers: Array.isArray(v2.customers) ? (v2.customers as Customer[]) : [],
    products: existingProducts.length > 0 ? existingProducts : createStandardKiranaProducts(),
    invoices: Array.isArray(v2.invoices) ? (v2.invoices as AppData['invoices']) : [],
    payments: Array.isArray(v2.payments) ? (v2.payments as AppData['payments']) : [],
    transactions: Array.isArray(v2.transactions) ? (v2.transactions as Transaction[]) : [],
    restockItems: Array.isArray(v2.restockItems) ? (v2.restockItems as RestockItem[]) : [],
    auditLogs: Array.isArray(v2.auditLogs) ? (v2.auditLogs as AppData['auditLogs']) : [],
    settings: {
      ...defaults.settings,
      ...v2Settings,
    },
    lastCommittedTxId: (v2.lastCommittedTxId as string | null) ?? null,
    invoiceCounter: typeof v2.invoiceCounter === 'number' ? v2.invoiceCounter : 0,
  };
}

export function loadAppData(storage: Storage = localStorage): AppData {
  try {
    const rawV3 = storage.getItem(STORAGE_KEY_V3);
    if (rawV3) {
      const parsed = JSON.parse(rawV3) as Partial<AppData>;
      if (parsed && parsed.version === 3 && Array.isArray(parsed.customers)) {
        return migrateV2ToV3(parsed as Record<string, unknown>);
      }
    }

    const rawV2 = storage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Record<string, unknown>;
      if (parsed && parsed.version === 2 && Array.isArray(parsed.customers)) {
        const migrated = migrateV2ToV3(parsed);
        saveAppData(migrated, storage);
        return migrated;
      }
    }
  } catch {
    // Corrupted storage falls back to clean empty state
  }

  return createEmptyAppData();
}

export function saveAppData(data: AppData, storage: Storage = localStorage): void {
  storage.setItem(STORAGE_KEY_V3, JSON.stringify(data));
}

export function parseBackupJSON(rawJson: string): AppData | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.customers) || !Array.isArray(parsed.transactions)) return null;
    return migrateV2ToV3(parsed);
  } catch {
    return null;
  }
}
