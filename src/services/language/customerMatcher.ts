import type { Customer } from '../../types';
import { normalizeNameKey, phoneticKey, transliterateToRoman } from '../../utils/normalize';

export type CustomerMatchResult =
  | { status: 'matched'; customer: Customer; matchType: 'exact' | 'confirmed_alias' | 'token' }
  | { status: 'suggested'; customer: Customer; extractedName: string }
  | { status: 'ambiguous'; candidates: Customer[]; extractedName?: string }
  | { status: 'unknown'; extractedName?: string };

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  return 1 - levenshtein(a, b) / maxLen;
}

const STOP_WORDS = new Set([
  // English / Hinglish / Hindi Roman
  'ne', 'ko', 'ka', 'ki', 'ke', 'se', 'mein', 'me', 'hai', 'hain', 'ho', 'tha', 'the',
  'aur', 'ya', 'naya', 'new', 'customer', 'add', 'rupaye', 'rupees', 'rs', 'inr', 'paisa', 'paise',
  'samaan', 'udhaar', 'udhar', 'credit', 'payment', 'paid', 'gave', 'liya', 'liye',
  'diya', 'diye', 'de', 'karo', 'batao', 'kitna', 'baaki', 'baki', 'balance', 'hisaab',
  'lautaya', 'lautaye', 'lauta', 'chuka', 'mil', 'gaye', 'wapas', 'kiye', 'kiya', 'denge', 'dunga', 'jama', 'bhare', 'received',
  'aaj', 'kal', 'parso', 'today', 'tomorrow', 'monday', 'tuesday', 'wednesday',
  'thursday', 'friday', 'saturday', 'sunday', 'amount', 'date', 'jagah', 'nahi', 'haan',
  'sakta', 'hoon', 'kya', 'sau', 'hazaar', 'do', 'teen', 'chaar', 'paanch', 'ek',
  // Devanagari Hindi
  'ने', 'को', 'का', 'की', 'के', 'से', 'में', 'है', 'हैं', 'और', 'नया', 'कस्टमर', 'ग्राहक',
  'रुपये', 'रुपए', 'पैसा', 'पैसे', 'सामान', 'उधार', 'लिया', 'लिए', 'दिया', 'दिए', 'दे', 'करो', 'बताओ',
  'कितना', 'बाकी', 'हिसाब', 'आज', 'कल', 'परसों', 'सकता', 'हूँ', 'क्या', 'देंगे', 'जमा', 'वापस', 'लौटाए', 'चुका', 'मिल', 'गए',
  // Kannada script
  'ಅವರಿಗೆ', 'ಅವರ', 'ಅವರು', 'ಗೆ', 'ನ', 'ರಲ್ಲಿ', 'ರೂಪಾಯಿ', 'ಹಣ', 'ಸಾಲ', 'ಬಾಕಿ', 'ಎಷ್ಟು', 'ಇದೆ',
  'ತೆಗೆದುಕೊಂಡರು', 'ಕೊಟ್ಟಿದ್ದೇನೆ', 'ಕೊಟ್ಟರು', 'ವಾಪಸ್', 'ಮರುಪಾವತಿ', 'ಮಾಡಿದರು', 'ಹಿಂತಿರುಗಿಸಿದರು',
  'ಇನ್ನಷ್ಟು', 'ಕೊಡಬಹುದಾ', 'ಹೊಸ', 'ಗ್ರಾಹಕ', 'ಹೌದು', 'ಇಲ್ಲ', 'ನೂರು', 'ಎರಡು', 'ಮೂರು', 'ನಾಲ್ಕು', 'ಐದು', 'ಐವತ್ತು', 'ಒಂದು', 'ಸಾವಿರ',
]);

function titleCase(s: string): string {
  return s
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function extractCandidateName(transcript: string): string | undefined {
  const cleaned = transcript.replace(/[₹।|,.!?]/g, ' ').replace(/\s+/g, ' ').trim();

  // "naya customer Suresh hai" / "ಹೊಸ ಗ್ರಾಹಕ ಸುರೇಶ್"
  const newCust = cleaned.match(
    /(?:naya customer|new customer|add customer|नया कस्टमर|नया ग्राहक|ಹೊಸ ಗ್ರಾಹಕ)\s+([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)/iu,
  );
  if (newCust?.[1]) {
    const words = newCust[1].split(/\s+/).filter((w) => !STOP_WORDS.has(w.toLowerCase()));
    if (words.length > 0) return titleCase(words.slice(0, 2).join(' '));
  }

  // "Customer Ramesh nahi Rakesh hai"
  const corrCust = cleaned.match(
    /(?:customer|ग्राहक|कस्टमर|ಗ್ರಾಹಕ)\s+[\p{L}\p{M}]+\s+(?:nahi|नहीं|ki jagah|की जगह|ಅಲ್ಲ)\s+([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)/iu,
  );
  if (corrCust?.[1]) {
    const words = corrCust[1].split(/\s+/).filter((w) => !STOP_WORDS.has(w.toLowerCase()));
    if (words.length > 0) return titleCase(words.slice(0, 2).join(' '));
  }

  // "<Name> ne/ko/ka/ki/ke/se/ಅವರಿಗೆ/ಅವರ ..."
  const beforePostposition = cleaned.match(
    /^([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)\s+(?:ne|ko|ka|ki|ke|se|gave|paid|ने|को|का|की|के|से|ಅವರಿಗೆ|ಅವರ|ಅವರು)\b/iu,
  );
  if (beforePostposition?.[1]) {
    const words = beforePostposition[1].split(/\s+/).filter((w) => !STOP_WORDS.has(w.toLowerCase()));
    if (words.length > 0) return titleCase(words.slice(0, 2).join(' '));
  }

  // Leading non-stopword alphabetic token
  const tokens = cleaned
    .split(/\s+/)
    .filter((w) => /^[\p{L}\p{M}]{2,}$/u.test(w) && !STOP_WORDS.has(w.toLowerCase()));
  if (tokens.length > 0) {
    return titleCase(tokens[0]);
  }

  return undefined;
}

/**
 * Strict customer identity matcher across Roman, Devanagari, and Kannada scripts.
 * - Only `exact`, `confirmed_alias`, and unambiguous `token` matches auto-select.
 * - Phonetic/fuzzy matches return `suggested` (never silently auto-selected).
 * - Multiple candidates return `ambiguous`.
 */
export function matchCustomerFromText(input: string, customers: Customer[]): CustomerMatchResult {
  const normInput = normalizeNameKey(input);
  if (!normInput) return { status: 'unknown' };

  const rawTokens = normInput.split(' ').filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  const romanTokens = rawTokens.map((t) => transliterateToRoman(t).toLowerCase());
  const extractedName = extractCandidateName(input);

  if (customers.length === 0) {
    return { status: 'unknown', extractedName };
  }

  // 1. Exact full-name match (script-normalized)
  const normInputRoman = transliterateToRoman(normInput).toLowerCase();
  const exactMatches = customers.filter((c) => {
    const full = transliterateToRoman(normalizeNameKey(c.name)).toLowerCase();
    return full.length > 0 && new RegExp(`(^|\\s)${escapeRegExp(full)}(\\s|$)`).test(normInputRoman);
  });
  if (exactMatches.length === 1) {
    return { status: 'matched', customer: exactMatches[0], matchType: 'exact' };
  }
  if (exactMatches.length > 1) {
    return { status: 'ambiguous', candidates: exactMatches, extractedName };
  }

  // 2. Confirmed alias match
  const aliasMatches = customers.filter((c) =>
    (c.aliases ?? []).some((alias) => {
      const aNorm = transliterateToRoman(normalizeNameKey(alias)).toLowerCase();
      return aNorm.length >= 2 && new RegExp(`(^|\\s)${escapeRegExp(aNorm)}(\\s|$)`).test(normInputRoman);
    }),
  );
  if (aliasMatches.length === 1) {
    return { status: 'matched', customer: aliasMatches[0], matchType: 'confirmed_alias' };
  }
  if (aliasMatches.length > 1) {
    return { status: 'ambiguous', candidates: aliasMatches, extractedName };
  }

  // 3. Exact single-token match (e.g. "Raju" -> "Raju Sharma", "Ramesh" -> "Ramesh Kumar")
  const tokenMatches = customers.filter((c) => {
    const cTokens = transliterateToRoman(normalizeNameKey(c.name))
      .toLowerCase()
      .split(' ')
      .filter((w) => w.length >= 3);
    return cTokens.some((ct) => romanTokens.includes(ct));
  });
  if (tokenMatches.length === 1) {
    return { status: 'matched', customer: tokenMatches[0], matchType: 'token' };
  }
  if (tokenMatches.length > 1) {
    return { status: 'ambiguous', candidates: tokenMatches, extractedName };
  }

  // 4. Phonetic / prefix / fuzzy similarity — NEVER silently auto-selected!
  const candidateTokens = extractedName
    ? transliterateToRoman(normalizeNameKey(extractedName)).toLowerCase().split(' ').filter((w) => w.length >= 2)
    : romanTokens.filter((w) => w.length >= 3);

  const scored: Array<{ customer: Customer; score: number }> = [];

  for (const c of customers) {
    const cTokens = transliterateToRoman(normalizeNameKey(c.name))
      .toLowerCase()
      .split(' ')
      .filter((w) => w.length >= 2);
    let bestScore = 0;

    for (const it of candidateTokens) {
      const itPhon = phoneticKey(it);
      for (const ct of cTokens) {
        if (it.length >= 3 && ct.startsWith(it)) {
          bestScore = Math.max(bestScore, 0.85);
        }
        const ctPhon = phoneticKey(ct);
        if (itPhon === ctPhon && itPhon.length >= 3) {
          bestScore = Math.max(bestScore, 0.92);
        }
        const sim = similarity(it, ct);
        if (sim >= 0.72) {
          bestScore = Math.max(bestScore, sim);
        }
      }
    }

    if (bestScore >= 0.72) {
      scored.push({ customer: c, score: bestScore });
    }
  }

  if (scored.length === 0) {
    return { status: 'unknown', extractedName };
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  const closeCompetitors = scored.filter((s) => top.score - s.score <= 0.14);

  if (closeCompetitors.length > 1) {
    return {
      status: 'ambiguous',
      candidates: closeCompetitors.map((s) => s.customer),
      extractedName,
    };
  }

  // Single close fuzzy/phonetic candidate -> return `suggested` so owner must confirm!
  return {
    status: 'suggested',
    customer: top.customer,
    extractedName: extractedName || top.customer.name,
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
