import type { Product } from '../types';
import { toPaise } from '../utils/money';

type SeedProduct = {
  id: string;
  name: string;
  aliases: string[];
  category: string;
  unit: string;
  priceRupees: number;
  sku: string;
};

const STANDARD_KIRANA_SEED: SeedProduct[] = [
  { id: 'kr_rice_basmati', name: 'Basmati Chawal', aliases: ['chawal', 'rice', 'basmati', 'akki', 'tandul', 'चावल', 'ಅಕ್ಕಿ', 'तांदूळ'], category: 'Grains & Staples', unit: 'kg', priceRupees: 90, sku: 'KR-GRN-01' },
  { id: 'kr_rice_sona', name: 'Sona Masoori Rice', aliases: ['sona masoori', 'sona', 'rice', 'chawal', 'akki'], category: 'Grains & Staples', unit: 'kg', priceRupees: 58, sku: 'KR-GRN-02' },
  { id: 'kr_atta', name: 'Chakki Fresh Atta', aliases: ['atta', 'aata', 'flour', 'gehu', 'hittu', 'peeth', 'आटा', 'ಹಿಟ್ಟು', 'पीठ'], category: 'Grains & Staples', unit: 'kg', priceRupees: 42, sku: 'KR-GRN-03' },
  { id: 'kr_sugar', name: 'Cheeni (Sugar)', aliases: ['cheeni', 'chini', 'sugar', 'sakkare', 'sakhar', 'चीनी', 'ಸಕ್ಕರೆ', 'साखर'], category: 'Essentials', unit: 'kg', priceRupees: 46, sku: 'KR-ESS-01' },
  { id: 'kr_toor_dal', name: 'Toor Dal', aliases: ['dal', 'daal', 'toor dal', 'arhar', 'bele', 'दाल', 'ಬೇಳೆ', 'डाळ'], category: 'Pulses', unit: 'kg', priceRupees: 155, sku: 'KR-PLS-01' },
  { id: 'kr_moong_dal', name: 'Moong Dal', aliases: ['moong', 'moong dal', 'hesaru bele'], category: 'Pulses', unit: 'kg', priceRupees: 130, sku: 'KR-PLS-02' },
  { id: 'kr_chana_dal', name: 'Chana Dal', aliases: ['chana', 'chana dal', 'kadale bele'], category: 'Pulses', unit: 'kg', priceRupees: 95, sku: 'KR-PLS-03' },
  { id: 'kr_sunflower_oil', name: 'Sunflower Cooking Oil (Tel)', aliases: ['tel', 'oil', 'cooking oil', 'sunflower', 'enne', 'तेल', 'ಎಣ್ಣೆ'], category: 'Oils & Ghee', unit: 'litre', priceRupees: 145, sku: 'KR-OIL-01' },
  { id: 'kr_mustard_oil', name: 'Mustard Oil (Sarson Tel)', aliases: ['sarson', 'mustard oil', 'sarson tel'], category: 'Oils & Ghee', unit: 'litre', priceRupees: 165, sku: 'KR-OIL-02' },
  { id: 'kr_milk', name: 'Full Cream Milk (Doodh)', aliases: ['milk', 'doodh', 'dudh', 'haalu', 'दूध', 'ಹಾಲು'], category: 'Dairy', unit: 'litre', priceRupees: 64, sku: 'KR-DRY-01' },
  { id: 'kr_butter', name: 'Amul Butter (100g)', aliases: ['butter', 'makkhan', 'amul butter'], category: 'Dairy', unit: 'pack', priceRupees: 58, sku: 'KR-DRY-02' },
  { id: 'kr_tea', name: 'Tata Tea Gold (Chai)', aliases: ['tea', 'chai', 'chay', 'chaha', 'चाय', 'ಚಹಾ'], category: 'Beverages', unit: 'pack', priceRupees: 120, sku: 'KR-BEV-01' },
  { id: 'kr_coffee', name: 'Bru Instant Coffee', aliases: ['coffee', 'bru'], category: 'Beverages', unit: 'pack', priceRupees: 95, sku: 'KR-BEV-02' },
  { id: 'kr_salt', name: 'Iodized Salt (Namak)', aliases: ['salt', 'namak', 'uppu', 'meeth', 'नमक', 'ಉಪ್ಪು', 'मीठ'], category: 'Essentials', unit: 'kg', priceRupees: 28, sku: 'KR-ESS-02' },
  { id: 'kr_haldi', name: 'Haldi Powder (Turmeric)', aliases: ['haldi', 'turmeric', 'arishina'], category: 'Spices', unit: 'pack', priceRupees: 45, sku: 'KR-SPC-01' },
  { id: 'kr_mirch', name: 'Lal Mirch Powder', aliases: ['mirch', 'chilli', 'lal mirch', 'khar'], category: 'Spices', unit: 'pack', priceRupees: 55, sku: 'KR-SPC-02' },
  { id: 'kr_biscuit', name: 'Parle-G Biscuit', aliases: ['biscuit', 'biscuits', 'parle', 'parle g', 'बिस्कुट'], category: 'Snacks', unit: 'pack', priceRupees: 10, sku: 'KR-SNK-01' },
  { id: 'kr_maggi', name: 'Maggi Masala Noodles', aliases: ['maggi', 'noodles'], category: 'Snacks', unit: 'pack', priceRupees: 14, sku: 'KR-SNK-02' },
  { id: 'kr_soap', name: 'Dettol Bath Soap', aliases: ['soap', 'sabun', 'dettol', 'साबुन'], category: 'Personal Care', unit: 'pcs', priceRupees: 42, sku: 'KR-PRC-01' },
  { id: 'kr_surf', name: 'Surf Excel Detergent', aliases: ['surf', 'detergent', 'washing powder'], category: 'Household', unit: 'pack', priceRupees: 135, sku: 'KR-HSH-01' },
];

export function createStandardKiranaProducts(): Product[] {
  const now = new Date().toISOString();
  return STANDARD_KIRANA_SEED.map((item) => ({
    id: item.id,
    name: item.name,
    aliases: item.aliases,
    category: item.category,
    unit: item.unit,
    sellingPricePaise: toPaise(item.priceRupees),
    sku: item.sku,
    active: true,
    createdAt: now,
    updatedAt: now,
  }));
}
