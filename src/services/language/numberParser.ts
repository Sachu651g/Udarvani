import { normalizeDigits } from '../../utils/normalize';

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

  // Kannada (Kannada script)
  'ಸೊನ್ನೆ': 0, 'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5,
  'ಆರು': 6, 'ಏಳು': 7, 'ಎಂಟು': 8, 'ಒಂಬತ್ತು': 9, 'ಹತ್ತು': 10,
  'ಹನ್ನೊಂದು': 11, 'ಹನ್ನೆರಡು': 12, 'ಹದಿನೈದು': 15, 'ಇಪ್ಪತ್ತು': 20, 'ಇಪ್ಪತ್ತೈದು': 25,
  'ಮೂವತ್ತು': 30, 'ನಲವತ್ತು': 40, 'ಐವತ್ತು': 50, 'ಅರವತ್ತು': 60, 'ಎಪ್ಪತ್ತು': 70, 'ಎಂಬತ್ತು': 80, 'ತೊಂಬತ್ತು': 90,
  'ನೂರು': 100, 'ಸಾವಿರ': 1000,
  // Kannada compound hundred forms
  'ಇನ್ನೂರು': 200, 'ಮುನ್ನೂರು': 300, 'ನಾಲ್ಕುನೂರು': 400, 'ಐನೂರು': 500,
  'ಆರುನೂರು': 600, 'ಏಳುನೂರು': 700, 'ಎಂಟುನೂರು': 800, 'ಒಂಬೈನೂರು': 900,

  // Kannada (Romanized)
  ondu: 1, eradu: 2, mooru: 3, muru: 3, nalku: 4, naalku: 4, aidu: 5, aaru: 6, elu: 7, entu: 8, ombattu: 9, hattu: 10,
  ippattu: 20, muvattu: 30, nalavattu: 40, aivattu: 50, aravattu: 60, eppattu: 70, embattu: 80, tombattu: 90,
  nooru: 100, nuru: 100, innooru: 200, munnooru: 300, nalkunooru: 400, aynooru: 500, savira: 1000, saavira: 1000,

  // Marathi
  shambhar: 100, 'शंभर': 100, 'दोनशे': 200, 'तीनशे': 300, 'चारशे': 400, 'पाचशे': 500,
};

/**
 * Parses monetary amounts in rupees from digits or word expressions across
 * Hindi (Roman & Devanagari), Kannada (Kannada script & Romanized), Marathi, and English.
 */
export function parseMultilingualRupees(input: string): number | null {
  const normalized = normalizeDigits(input).toLowerCase().replace(/,/g, '');

  // 1. Direct numeric match (supports decimals up to 2 places)
  const digitMatch = normalized.match(
    /(?:₹|rs\.?\s*|inr\s*)?(\d{1,6}(?:\.\d{1,2})?)\s*(?:rupees?|rupaye?|rupaiye?|रुपये|रुपए|ರೂಪಾಯಿ|rs\.?|ka|ki|ke|diye|liya|karo|hai)?/i,
  );
  if (digitMatch) {
    const val = Number(digitMatch[1]);
    if (Number.isFinite(val) && val > 0) return val;
  }

  // 2. Special fractional Hindi phrases
  if (/\b(dedh|डेढ़)\s*(sau|सौ)\b/.test(normalized)) return 150;
  if (/\b(dhai|ढाई)\s*(sau|सौ)\b/.test(normalized)) return 250;
  if (/\b(saade|साढ़े)\s*(teen|तीन)\s*(sau|सौ)\b/.test(normalized)) return 350;
  if (/\b(saade|साढ़े)\s*(chaar|चार)\s*(sau|सौ)\b/.test(normalized)) return 450;
  if (/\b(dedh|डेढ़)\s*(hazaar|hajar|हज़ार|हजार)\b/.test(normalized)) return 1500;
  if (/\b(dhai|ढाई)\s*(hazaar|hajar|हज़ार|हजार)\b/.test(normalized)) return 2500;

  // 3. Word-number accumulator (handles Kannada "ಎರಡು ನೂರು ಐವತ್ತು" = 250, "ಒಂದು ಸಾವಿರ" = 1000, Hindi "chaar sau" = 400)
  const tokens = normalized
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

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
    } else if (val >= 200 && val < 1000) {
      // Compound Kannada/Marathi hundred words like ಇನ್ನೂರು (200), ಮುನ್ನೂರು (300)
      current += val;
    } else {
      current += val;
    }
  }

  const result = total + current;
  return found && result > 0 ? result : null;
}
