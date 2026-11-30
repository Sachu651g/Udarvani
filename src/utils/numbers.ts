import { normalizeDigits } from './normalize';

const WORD_NUMBERS: Record<string, number> = {
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
  // Hindi / Hinglish (Roman)
  shunya: 0, ek: 1, do: 2, teen: 3, tin: 3, chaar: 4, char: 4, paanch: 5, panch: 5,
  chhe: 6, che: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, das: 10,
  gyarah: 11, barah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19,
  bees: 20, bis: 20, pachees: 25, pachis: 25, tees: 30, tis: 30, chaalis: 40, chalis: 40,
  pachaas: 50, pachas: 50, pachhas: 50, saath: 60, sath: 60, sattar: 70, assi: 80, nabbe: 90,
  sau: 100, so: 100, hazaar: 1000, hajar: 1000,
  // Hindi (Devanagari)
  'शून्य': 0, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'पांच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9,
  'दस': 10, 'ग्यारह': 11, 'बारह': 12, 'पंद्रह': 15, 'बीस': 20, 'पच्चीस': 25, 'तीस': 30,
  'चालीस': 40, 'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
  'सौ': 100, 'हज़ार': 1000, 'हजार': 1000,
  // Marathi / Kannada common Romanized
  shambhar: 100, nooru: 100, savira: 1000,
};

/**
 * Parses an amount in rupees from numeric or Hindi/Hinglish/English word expressions.
 * Examples:
 * - "250" -> 250
 * - "₹350" -> 350
 * - "२५०" -> 250
 * - "sau" -> 100
 * - "do sau" -> 200
 * - "do sau pachaas" -> 250
 * - "teen sau" -> 300
 * - "paanch sau" -> 500
 * - "ek hazaar" -> 1000
 * - "dedh sau" -> 150
 * - "dhai sau" -> 250
 */
export function parseRupeesFromText(input: string): number | null {
  const normalized = normalizeDigits(input).toLowerCase().replace(/,/g, '');

  // 1. Direct numeric match (supports decimals up to 2 places)
  const digitMatch = normalized.match(/(?:₹|rs\.?\s*|inr\s*)?(\d{1,6}(?:\.\d{1,2})?)\s*(?:rupees?|rupaye?|rupaiye?|रुपये|रुपए|rs\.?|ka|ki|ke|diye|liya|karo|hai)?/i);
  if (digitMatch) {
    const val = Number(digitMatch[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }

  // 2. Special Indian fractional hundred/thousand phrases
  if (/\b(dedh|डेढ़)\s*(sau|सौ)\b/.test(normalized)) return 150;
  if (/\b(dhai|ढाई)\s*(sau|सौ)\b/.test(normalized)) return 250;
  if (/\b(saade|साढ़े)\s*(teen|तीन)\s*(sau|सौ)\b/.test(normalized)) return 350;
  if (/\b(saade|साढ़े)\s*(chaar|चार)\s*(sau|सौ)\b/.test(normalized)) return 450;
  if (/\b(dedh|डेढ़)\s*(hazaar|hajar|हज़ार|हजार)\b/.test(normalized)) return 1500;
  if (/\b(dhai|ढाई)\s*(hazaar|hajar|हज़ार|हजार)\b/.test(normalized)) return 2500;

  // 3. General word-number accumulator
  const tokens = normalized.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  let total = 0;
  let current = 0;
  let found = false;

  for (const token of tokens) {
    const val = WORD_NUMBERS[token];
    if (val === undefined) {
      if (found && (total > 0 || current > 0)) break;
      continue;
    }
    found = true;
    if (val === 100) {
      current = Math.max(1, current) * 100;
    } else if (val === 1000) {
      current = Math.max(1, current) * 1000;
      total += current;
      current = 0;
    } else {
      current += val;
    }
  }

  const result = total + current;
  return found && result > 0 ? result : null;
}
