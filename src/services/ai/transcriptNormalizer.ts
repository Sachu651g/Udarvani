import { normalizeTranscript } from '../../utils/normalize';
import { parseRupeesFromText } from '../../utils/numbers';

const QUANTITY_WORDS: Record<string, number> = {
  // English
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  half: 0.5,
  quarter: 0.25,
  // Hindi / Hinglish
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  paach: 5,
  pach: 5,
  chhah: 6,
  che: 6,
  cheh: 6,
  saat: 7,
  sat: 7,
  aath: 8,
  ath: 8,
  nau: 9,
  das: 10,
  aadha: 0.5,
  adha: 0.5,
  dedh: 1.5,
  dhai: 2.5,
  paav: 0.25,
  pav: 0.25,
  // Devanagari Hindi & Marathi
  एक: 1,
  दो: 2,
  दोन: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  पाच: 5,
  सहा: 6,
  सात: 7,
  आठ: 8,
  नऊ: 9,
  नौ: 9,
  दस: 10,
  दहा: 10,
  आधा: 0.5,
  अर्धा: 0.5,
  // Kannada (script & Romanized)
  ಒಂದು: 1,
  ಎರಡು: 2,
  ಮೂರು: 3,
  ನಾಲ್ಕು: 4,
  ಐದು: 5,
  ಅರ್ಧ: 0.5,
  ondu: 1,
  eradu: 2,
  mooru: 3,
  nalku: 4,
  aidu: 5,
  ardha: 0.5,
};

export function normalizeMultilingualTranscript(raw: string): string {
  return normalizeTranscript(raw);
}

export function parseMultilingualNumberToken(token: string): number | null {
  const clean = (token || '').trim().toLowerCase();
  if (!clean) return null;
  if (/^\d+(?:\.\d+)?$/.test(clean)) {
    const n = Number(clean);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  if (clean in QUANTITY_WORDS) {
    return QUANTITY_WORDS[clean];
  }
  return null;
}

export function extractRupeesAmount(text: string): number | undefined {
  return parseRupeesFromText(text) ?? undefined;
}
