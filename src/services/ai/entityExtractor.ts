import type { ExtractedBillItem } from '../../types';
import { parseDueDateFromText } from '../../utils/date';
import { extractRupeesAmount, normalizeMultilingualTranscript, parseMultilingualNumberToken } from './transcriptNormalizer';

const UNIT_ALIASES: Record<string, string> = {
  k: 'kg',
  kg: 'kg',
  kgs: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  किलो: 'kg',
  ಕೆಜಿ: 'kg',
  ಕಿಲೋ: 'kg',
  g: 'g',
  gm: 'g',
  gms: 'g',
  gram: 'g',
  grams: 'g',
  ग्राम: 'g',
  ಗ್ರಾಂ: 'g',
  l: 'litre',
  ltr: 'litre',
  ltrs: 'litre',
  litre: 'litre',
  litres: 'litre',
  liter: 'litre',
  liters: 'litre',
  लीटर: 'litre',
  लिटर: 'litre',
  ಲೀಟರ್: 'litre',
  ml: 'ml',
  pack: 'pack',
  packs: 'pack',
  packet: 'pack',
  packets: 'pack',
  पैकेट: 'pack',
  पॅक: 'pack',
  ಪ್ಯಾಕ್: 'pack',
  pcs: 'pcs',
  pc: 'pcs',
  piece: 'pcs',
  pieces: 'pcs',
  bottle: 'pcs',
  bottles: 'pcs',
  dozen: 'dozen',
  darjan: 'dozen',
  ಡಜನ್: 'dozen',
  डझन: 'dozen',
};

const ITEM_LEXICON: Array<{ pattern: RegExp; canonical: string; defaultUnit: string }> = [
  { pattern: /\b(sona masoori|sona)\b/i, canonical: 'Sona Masoori Rice', defaultUnit: 'kg' },
  { pattern: /\b(chawal|rice|basmati|akki|tandul)\b|चावल|ಅಕ್ಕಿ|तांदूळ/i, canonical: 'Chawal', defaultUnit: 'kg' },
  { pattern: /\b(cheeni|chini|sugar|sakkare|sakhar)\b|चीनी|ಸಕ್ಕರೆ|साखर/i, canonical: 'Cheeni', defaultUnit: 'kg' },
  { pattern: /\b(mustard oil|sarson)\b|सरसों/i, canonical: 'Mustard Oil', defaultUnit: 'litre' },
  { pattern: /\b(tel|oil|cooking oil|sunflower|enne)\b|तेल|ಎಣ್ಣೆ/i, canonical: 'Tel', defaultUnit: 'litre' },
  { pattern: /\b(atta|aata|flour|gehu|hittu|peeth)\b|आटा|ಹಿಟ್ಟು|पीठ/i, canonical: 'Atta', defaultUnit: 'kg' },
  { pattern: /\b(moong)\b|मूंग|हेसरु/i, canonical: 'Moong Dal', defaultUnit: 'kg' },
  { pattern: /\b(chana)\b|चना/i, canonical: 'Chana Dal', defaultUnit: 'kg' },
  { pattern: /\b(dal|daal|toor dal|arhar|bele)\b|दाल|ಬೇಳೆ|डाळ/i, canonical: 'Dal', defaultUnit: 'kg' },
  { pattern: /\b(doodh|dudh|milk|haalu)\b|दूध|ಹಾಲು/i, canonical: 'Doodh', defaultUnit: 'litre' },
  { pattern: /\b(butter|makkhan|loni)\b|मक्खन|लोणी|ಬೆಣ್ಣೆ/i, canonical: 'Butter', defaultUnit: 'pack' },
  { pattern: /\b(chai|chay|tea|chaha)\b|चाय|ಚಹಾ|चहा/i, canonical: 'Chai', defaultUnit: 'pack' },
  { pattern: /\b(coffee|bru)\b|कॉफी|ಕಾಫಿ/i, canonical: 'Coffee', defaultUnit: 'pack' },
  { pattern: /\b(namak|salt|uppu|meeth)\b|नमक|ಉಪ್ಪು|मीठ/i, canonical: 'Namak', defaultUnit: 'kg' },
  { pattern: /\b(haldi|turmeric|arishina)\b|हल्दी|हळद|ಅರಿಶಿನ/i, canonical: 'Haldi', defaultUnit: 'pack' },
  { pattern: /\b(mirch|chilli|tikhat|khar)\b|मिर्च|तिखट|ಮೆಣಸು/i, canonical: 'Mirch', defaultUnit: 'pack' },
  { pattern: /\b(soap|sabun|dettol)\b|साबुन|ಸಾಬೂನು/i, canonical: 'Sabun', defaultUnit: 'pcs' },
  { pattern: /\b(biscuit|biscuits|parle)\b|बिस्कुट|ಬಿಸ್ಕತ್ತು/i, canonical: 'Biscuit', defaultUnit: 'pack' },
  { pattern: /\b(maggi|noodles)\b|मैगी/i, canonical: 'Maggi', defaultUnit: 'pack' },
  { pattern: /\b(surf|detergent)\b|सर्फ/i, canonical: 'Surf Excel', defaultUnit: 'pack' },
];

/**
 * Extracts itemized billing clauses across Hindi, Kannada, Marathi, English, and Hinglish.
 */
export function extractBillItemsFromText(rawText: string): ExtractedBillItem[] {
  // Separate glued number+unit like "5k", "5kg", "2l", "500g" -> "5 k", "5 kg"
  const spacedUnits = rawText.replace(
    /(\d+(?:\.\d+)?)\s*(kgs?|kilos?|k|gms?|g|ltrs?|litres?|liters?|l|ml|packs?|pcs|pc|dozen)\b/gi,
    '$1 $2',
  );
  // Split on commas and multilingual conjunctions BEFORE normalizeTranscript strips punctuation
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
