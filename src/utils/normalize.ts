const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const KANNADA_DIGITS = '೦೧೨೩೪೫೬೭೮೯';

/**
 * Converts Devanagari and Kannada numerals to ASCII 0-9.
 */
export function normalizeDigits(input: string): string {
  return input
    .replace(/[०-९]/g, (ch) => String(DEVANAGARI_DIGITS.indexOf(ch)))
    .replace(/[೦-೯]/g, (ch) => String(KANNADA_DIGITS.indexOf(ch)));
}

/**
 * Normalizes transcript whitespace, punctuation, and regional numerals while
 * preserving the original text separately for audit/display.
 */
export function normalizeTranscript(raw: string): string {
  return normalizeDigits(raw)
    .replace(/[“”"'`]/g, '')
    .replace(/[।|]/g, ' ')
    .replace(/[,;!?]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type ScriptHint = 'devanagari' | 'kannada' | 'roman';

export function detectScriptHint(text: string): ScriptHint {
  if (/[\u0900-\u097F]/.test(text)) return 'devanagari';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kannada';
  return 'roman';
}

const KANNADA_VOWELS: Record<string, string> = {
  'ಅ': 'a', 'ಆ': 'aa', 'ಇ': 'i', 'ಈ': 'ee', 'ಉ': 'u', 'ಊ': 'oo', 'ಋ': 'ri',
  'ಎ': 'e', 'ಏ': 'e', 'ಐ': 'ai', 'ಒ': 'o', 'ಓ': 'o', 'ಔ': 'au',
};

const KANNADA_MATRAS: Record<string, string> = {
  'ಾ': 'a', 'ಿ': 'i', 'ೀ': 'i', 'ು': 'u', 'ೂ': 'u', 'ೃ': 'ri',
  'ೆ': 'e', 'ೇ': 'e', 'ೈ': 'ai', 'ೊ': 'o', 'ೋ': 'o', 'ೌ': 'au',
  'ಂ': 'm', 'ಃ': 'h', '್': '',
};

const KANNADA_CONSONANTS: Record<string, string> = {
  'ಕ': 'k', 'ಖ': 'kh', 'ಗ': 'g', 'ಘ': 'gh', 'ಙ': 'ng',
  'ಚ': 'ch', 'ಛ': 'ch', 'ಜ': 'j', 'ಝ': 'jh', 'ಞ': 'ny',
  'ಟ': 't', 'ಠ': 'th', 'ಡ': 'd', 'ಢ': 'dh', 'ಣ': 'n',
  'ತ': 't', 'ಥ': 'th', 'ದ': 'd', 'ಧ': 'dh', 'ನ': 'n',
  'ಪ': 'p', 'ಫ': 'ph', 'ಬ': 'b', 'ಭ': 'bh', 'ಮ': 'm',
  'ಯ': 'y', 'ರ': 'r', 'ಱ': 'r', 'ಲ': 'l', 'ವ': 'v',
  'ಶ': 'sh', 'ಷ': 'sh', 'ಸ': 's', 'ಹ': 'h', 'ಳ': 'l',
};

const DEV_VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri',
  'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
};

const DEV_MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ं': 'n', 'ँ': 'n', 'ः': 'h', '्': '', '़': '',
};

const DEV_CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
  'च': 'ch', 'छ': 'ch', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l',
};

function transliterateIndicWord(
  word: string,
  vowels: Record<string, string>,
  consonants: Record<string, string>,
  matras: Record<string, string>,
  virama: string,
): string {
  let out = '';
  const chars = Array.from(word);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (vowels[ch]) {
      out += vowels[ch];
      continue;
    }
    if (consonants[ch]) {
      out += consonants[ch];
      const next = chars[i + 1];
      if (next === virama) {
        i++; // suppress inherent 'a'
      } else if (next && matras[next] !== undefined) {
        out += matras[next];
        i++;
      } else if (i < chars.length - 1) {
        // Inherent 'a' for non-final consonants (Hindi often drops final schwa)
        out += 'a';
      }
      continue;
    }
    if (matras[ch] !== undefined) {
      out += matras[ch];
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Transliterates Kannada or Devanagari words into Roman phonetic equivalents
 * so cross-script customer matching (e.g. "ರಮೇಶ್" or "रमेश" -> "ramesh") works reliably.
 */
export function transliterateToRoman(input: string): string {
  return normalizeDigits(input)
    .split(/\s+/)
    .map((word) => {
      if (/[\u0C80-\u0CFF]/.test(word)) {
        return transliterateIndicWord(word, KANNADA_VOWELS, KANNADA_CONSONANTS, KANNADA_MATRAS, '್');
      }
      if (/[\u0900-\u097F]/.test(word)) {
        return transliterateIndicWord(word, DEV_VOWELS, DEV_CONSONANTS, DEV_MATRAS, '्');
      }
      return word;
    })
    .join(' ');
}

/**
 * Normalizes a person name for comparison (lowercase, stripped punctuation, collapsed spaces).
 */
export function normalizeNameKey(name: string): string {
  return normalizeDigits(name)
    .toLowerCase()
    .replace(/[^a-z\u0900-\u097F\u0C80-\u0CFF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Phonetic skeleton that works across Roman, Devanagari, and Kannada scripts.
 */
export function phoneticKey(name: string): string {
  const roman = transliterateToRoman(normalizeNameKey(name)).toLowerCase();
  return roman
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/dh/g, 'd')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/th/g, 't')
    .replace(/sh/g, 's')
    .replace(/ch/g, 'c')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/w/g, 'v')
    .replace(/q/g, 'k')
    .replace(/z/g, 'j')
    .replace(/(.)\1+/g, '$1')
    .trim();
}
