import type { ExtractedBillItem } from '../../types';
import { parseDueDateFromText } from '../../utils/date';
import { extractRupeesAmount, normalizeMultilingualTranscript, parseMultilingualNumberToken } from './transcriptNormalizer';

const UNIT_ALIASES: Record<string, string> = {
  k: 'kg',
  kg: 'kg',
  kilo: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  किलो: 'kg',
  ಕೆಜಿ: 'kg',
  g: 'g',
  gm: 'g',
  gram: 'g',
  grams: 'g',
  ग्राम: 'g',
  l: 'litre',
  ltr: 'litre',
  litre: 'litre',
  litres: 'litre',
  liter: 'litre',
  liters: 'litre',
  लीटर: 'litre',
  ಲೀಟರ್: 'litre',
  ml: 'ml',
  pack: 'pack',
  packet: 'pack',
  packets: 'pack',
  पैकेट: 'pack',
  pcs: 'pcs',
  pc: 'pcs',
  piece: 'pcs',
  pieces: 'pcs',
  bottle: 'pcs',
  dozen: 'dozen',
  darjan: 'dozen',
};

const ITEM_LEXICON: Array<{ pattern: RegExp; canonical: string; defaultUnit: string }> = [
  { pattern: /\b(chawal|rice|akki|tandul)\b|चावल|ಅಕ್ಕಿ|तांदूळ/i, canonical: 'Chawal', defaultUnit: 'kg' },
  { pattern: /\b(cheeni|chini|sugar|sakkare|sakhar)\b|चीनी|ಸಕ್ಕರೆ|साखर/i, canonical: 'Cheeni', defaultUnit: 'kg' },
  { pattern: /\b(tel|oil|cooking oil|enne)\b|तेल|ಎಣ್ಣೆ/i, canonical: 'Tel', defaultUnit: 'litre' },
  { pattern: /\b(atta|aata|flour|hittu|peeth)\b|आटा|ಹಿಟ್ಟು|पीठ/i, canonical: 'Atta', defaultUnit: 'kg' },
  { pattern: /\b(dal|daal|toor dal|bele)\b|दाल|ಬೇಳೆ|डाळ/i, canonical: 'Dal', defaultUnit: 'kg' },
  { pattern: /\b(doodh|dudh|milk|haalu)\b|दूध|ಹಾಲು/i, canonical: 'Doodh', defaultUnit: 'litre' },
  { pattern: /\b(chai|chay|tea|chaha)\b|चाय|ಚಹಾ/i, canonical: 'Chai', defaultUnit: 'pack' },
  { pattern: /\b(namak|salt|uppu|meeth)\b|नमक|ಉಪ್ಪು|मीठ/i, canonical: 'Namak', defaultUnit: 'kg' },
  { pattern: /\b(soap|sabun)\b|साबुन/i, canonical: 'Sabun', defaultUnit: 'pcs' },
  { pattern: /\b(biscuit|biscuits)\b|बिस्कुट/i, canonical: 'Biscuit', defaultUnit: 'pack' },
];

/**
 * Extracts itemized billing clauses such as:
 * "Ramesh ne do kilo chawal, ek kilo cheeni aur ek litre tel liya"
 */
export function extractBillItemsFromText(rawText: string): ExtractedBillItem[] {
  // Separate glued number+unit like "5k", "5kg", "2l", "500g" -> "5 k", "5 kg"
  const spacedUnits = rawText.replace(
    /(\d+(?:\.\d+)?)\s*(kg|kilo|k|gm|g|ltr|litre|liter|l|ml|pcs|pc|pack)\b/gi,
    '$1 $2',
  );
  // Split on commas and conjunctions BEFORE normalizeTranscript strips punctuation
  const clauses = spacedUnits
    .split(/,|\b(?:aur|and|plus|with|mattu|ani)\b|और|ಮತ್ತು|आणि/i)
    .map((c) => normalizeMultilingualTranscript(c))
    .filter(Boolean);

  const items: ExtractedBillItem[] = [];

  for (const clause of clauses) {
    const matchedItem = ITEM_LEXICON.find((entry) => entry.pattern.test(clause));
    if (!matchedItem) continue;

    // Look for `<qty> <unit>` in the clause (preserve \p{M} combining marks for Indic matras/chandrabindu)
    const tokens = clause
      .replace(/[^\p{L}\p{M}\p{N}.]+/gu, ' ')
      .trim()
      .split(/\s+/);

    let quantity = 1;
    let unit = matchedItem.defaultUnit;

    for (let i = 0; i < tokens.length; i += 1) {
      const parsedNum = parseMultilingualNumberToken(tokens[i]);
      if (parsedNum !== null) {
        quantity = parsedNum;
        const nextTok = (tokens[i + 1] || '').toLowerCase();
        if (nextTok && UNIT_ALIASES[nextTok]) {
          unit = UNIT_ALIASES[nextTok];
        }
        break;
      }
      if (UNIT_ALIASES[tokens[i].toLowerCase()]) {
        unit = UNIT_ALIASES[tokens[i].toLowerCase()];
      }
    }

    items.push({
      name: matchedItem.canonical,
      quantity,
      unit,
    });
  }

  return items;
}

export function extractEntitiesFromText(rawText: string, referenceDate?: Date) {
  return {
    amountRupees: extractRupeesAmount(rawText),
    promisedDate: parseDueDateFromText(rawText, referenceDate),
    items: extractBillItemsFromText(rawText),
  };
}
