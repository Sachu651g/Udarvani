import type { AppData, AuditLog, Product } from '../types';
import { toPaise } from '../utils/money';

export type ProductInput = {
  name: string;
  aliases?: string[];
  category: string;
  unit: string;
  sellingPriceRupees: number;
  sku?: string;
  active?: boolean;
};

export function normalizeProductToken(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createProduct(state: AppData, input: ProductInput): { ok: true; data: AppData; product: Product } | { ok: false; error: string } {
  const cleanName = input.name.trim();
  if (!cleanName) {
    return { ok: false, error: 'Product name is required.' };
  }
  const pricePaise = toPaise(input.sellingPriceRupees);
  if (pricePaise < 0 || !Number.isFinite(input.sellingPriceRupees)) {
    return { ok: false, error: 'Enter a valid selling price in ₹.' };
  }

  const now = new Date().toISOString();
  const product: Product = {
    id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    aliases: (input.aliases || []).map((a) => a.trim().toLowerCase()).filter(Boolean),
    category: input.category.trim() || 'General',
    unit: input.unit.trim() || 'pcs',
    sellingPricePaise: pricePaise,
    sku: input.sku?.trim() || undefined,
    active: input.active ?? true,
    createdAt: now,
    updatedAt: now,
    isDemo: state.settings.demoMode || undefined,
  };

  const audit: AuditLog = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    entityType: 'product',
    entityId: product.id,
    action: 'CREATED',
    summary: `Added product ${product.name} (₹${input.sellingPriceRupees}/${product.unit})`,
    timestamp: now,
  };

  return {
    ok: true,
    product,
    data: {
      ...state,
      products: [product, ...state.products],
      auditLogs: [audit, ...state.auditLogs],
    },
  };
}

export function updateProduct(
  state: AppData,
  productId: string,
  patch: Partial<ProductInput>,
): { ok: true; data: AppData; product: Product } | { ok: false; error: string } {
  const existing = state.products.find((p) => p.id === productId);
  if (!existing) return { ok: false, error: 'Product not found.' };

  const now = new Date().toISOString();
  const updated: Product = {
    ...existing,
    name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
    aliases:
      patch.aliases !== undefined
        ? patch.aliases.map((a) => a.trim().toLowerCase()).filter(Boolean)
        : existing.aliases,
    category: patch.category !== undefined ? patch.category.trim() || existing.category : existing.category,
    unit: patch.unit !== undefined ? patch.unit.trim() || existing.unit : existing.unit,
    sellingPricePaise:
      patch.sellingPriceRupees !== undefined
        ? toPaise(patch.sellingPriceRupees)
        : existing.sellingPricePaise,
    sku: patch.sku !== undefined ? patch.sku.trim() || undefined : existing.sku,
    active: patch.active !== undefined ? patch.active : existing.active,
    updatedAt: now,
  };

  const audit: AuditLog = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    entityType: 'product',
    entityId: updated.id,
    action: 'UPDATED',
    summary: `Updated product ${updated.name}`,
    timestamp: now,
  };

  return {
    ok: true,
    product: updated,
    data: {
      ...state,
      products: state.products.map((p) => (p.id === productId ? updated : p)),
      auditLogs: [audit, ...state.auditLogs],
    },
  };
}

export function deleteProduct(state: AppData, productId: string): AppData {
  const existing = state.products.find((p) => p.id === productId);
  if (!existing) return state;
  const now = new Date().toISOString();
  const audit: AuditLog = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    entityType: 'product',
    entityId: productId,
    action: 'DELETED',
    summary: `Deleted product ${existing.name}`,
    timestamp: now,
  };
  return {
    ...state,
    products: state.products.filter((p) => p.id !== productId),
    auditLogs: [audit, ...state.auditLogs],
  };
}

/**
 * Matches a spoken item name against active catalogue products.
 * Never invents a price if no product matches or price is 0.
 */
export function lookupProductBySpokenName(spokenName: string, products: Product[]): Product | null {
  const query = normalizeProductToken(spokenName);
  if (!query) return null;

  const activeProducts = products.filter((p) => p.active);

  // 1. Exact name or alias match
  for (const prod of activeProducts) {
    if (normalizeProductToken(prod.name) === query) return prod;
    if (prod.aliases?.some((a) => normalizeProductToken(a) === query)) return prod;
  }

  // 2. Token containment match (e.g. "chawal" matches "Basmati Chawal (Rice)")
  for (const prod of activeProducts) {
    const nameTokens = normalizeProductToken(prod.name).split(' ');
    if (nameTokens.includes(query) || normalizeProductToken(prod.name).includes(query)) {
      return prod;
    }
    if (
      prod.aliases?.some((a) => {
        const na = normalizeProductToken(a);
        return na.includes(query) || query.includes(na);
      })
    ) {
      return prod;
    }
  }

  return null;
}
