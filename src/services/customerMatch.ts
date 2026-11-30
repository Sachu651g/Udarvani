import type { Customer } from '../types';
import { normalizeNameKey, phoneticKey } from '../utils/normalize';

export type CustomerMatchResult =
  | { status: 'matched'; customer: Customer; matchType: 'exact' | 'token' | 'fuzzy' }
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
  'ne', 'ko', 'ka', 'ki', 'ke', 'se', 'mein', 'me', 'hai', 'hain', 'ho', 'tha', 'the',
  'aur', 'ya', 'naya', 'new', 'customer', 'add', 'rupaye', 'rupees', 'rs', 'inr',
  'samaan', 'udhaar', 'udhar', 'credit', 'payment', 'paid', 'gave', 'liya', 'liye',
  'diya', 'diye', 'de', 'karo', 'batao', 'kitna', 'baaki', 'baki', 'balance', 'hisaab',
  'aaj', 'kal', 'parso', 'today', 'tomorrow', 'monday', 'tuesday', 'wednesday',
  'thursday', 'friday', 'saturday', 'sunday', 'amount', 'date', 'jagah', 'nahi', 'haan',
  'sakta', 'hoon', 'kya', 'denge', 'dunga', 'jama', 'bhare', 'received',
  'ने', 'को', 'का', 'की', 'के', 'में', 'है', 'हैं', 'और', 'नया', 'कस्टमर', 'ग्राहक',
  'रुपये', 'रुपए', 'सामान', 'उधार', 'लिया', 'लिए', 'दिया', 'दिए', 'दे', 'करो', 'बताओ',
  'कितना', 'बाकी', 'हिसाब', 'आज', 'कल', 'परसों', 'सकता', 'हूँ', 'क्या', 'देंगे', 'जमा',
  'लौटाए', 'वापस', 'चुका', 'लिख', 'नाम', 'परत', 'दिले', 'घेतले', 'कडे', 'किती', 'आहे',
  'ला', 'च्या', 'चे', 'नावावर', 'बनाओ', 'लिखो', 'बना', 'बिल', 'bill', 'banao', 'likh', 'likho',
  'naam', 'lautaye', 'wapas', 'chuka', 'please', 'add', 'account', 'to', 'for', 'from', 'took',
  'on', 'back', 'how', 'much', 'is', 'ek', 'do', 'teen', 'char', 'paanch', 'sau', 'hazaar',
  'kilo', 'kg', 'litre', 'liter', 'chawal', 'cheeni', 'tel', 'atta', 'dal', 'doodh', 'namak',
  'ರೂಪಾಯಿ', 'ಉದ್ರಿ', 'ಸಾಲ', 'ಬಾಕಿ', 'ಎಷ್ಟು', 'ಕೊಟ್ಟರು', 'ತೆಗೆದುಕೊಂಡರು', 'ವಾಪಸ್', 'ಅವರ', 'ಇದೆ', 'ಗೆ',
]);

function isPlausibleNameWord(word: string): boolean {
  const baseChars = word.replace(/[\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0C82-\u0C83\u0CBE-\u0CCD]/g, '');
  return /^[\p{L}]{2,}$/u.test(baseChars) && baseChars.length >= 2 && !STOP_WORDS.has(word.toLowerCase());
}

/**
 * Extracts a likely customer name phrase from a voice transcript when no exact
 * existing customer matched directly.
 */
export function extractCandidateName(transcript: string): string | undefined {
  const cleaned = transcript.replace(/[₹।|,.!?]/g, ' ').replace(/\s+/g, ' ').trim();

  // Pattern 1: "naya customer Suresh hai" / "new customer Suresh"
  const newCust = cleaned.match(/(?:naya customer|new customer|add customer|नया कस्टमर|नया ग्राहक)\s+([\p{L}]+(?:\s+[\p{L}]+)?)/iu);
  if (newCust?.[1]) {
    const words = newCust[1].split(/\s+/).filter(isPlausibleNameWord);
    if (words.length > 0) return titleCase(words.slice(0, 2).join(' '));
  }

  // Pattern 2: "Customer Ramesh nahi Rakesh hai" -> take the target after nahi/jagah or before ne/ko/ka
  const corrCust = cleaned.match(/(?:customer|ग्राहक|कस्टमर)\s+[\p{L}]+\s+(?:nahi|नहीं|ki jagah|की जगह)\s+([\p{L}]+(?:\s+[\p{L}]+)?)/iu);
  if (corrCust?.[1]) {
    const words = corrCust[1].split(/\s+/).filter(isPlausibleNameWord);
    if (words.length > 0) return titleCase(words.slice(0, 2).join(' '));
  }

  // Pattern 3: "<Name> ne/ko/ka/ki/ke ..."
  const beforePostposition = cleaned.match(/^([\p{L}]+(?:\s+[\p{L}]+)?)\s+(?:ne|ko|ka|ki|ke|gave|paid|ने|को|का|की|के)\b/iu);
  if (beforePostposition?.[1]) {
    const words = beforePostposition[1].split(/\s+/).filter(isPlausibleNameWord);
    if (words.length > 0) return titleCase(words.slice(0, 2).join(' '));
  }

  // Pattern 4: Fallback — first non-stopword capitalized or leading alphabetic word(s)
  const tokens = cleaned.split(/\s+/).filter(isPlausibleNameWord);
  if (tokens.length > 0) {
    return titleCase(tokens[0]);
  }

  return undefined;
}

function titleCase(s: string): string {
  return s
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/**
 * Identifies a customer from an utterance or explicit name string.
 * Enforces ambiguity detection instead of silently guessing between close matches.
 */
export function matchCustomerFromText(input: string, customers: Customer[]): CustomerMatchResult {
  const normInput = normalizeNameKey(input);
  if (!normInput) return { status: 'unknown' };

  const inputTokens = normInput.split(' ').filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  const extractedName = extractCandidateName(input);

  if (customers.length === 0) {
    return { status: 'unknown', extractedName };
  }

  // 1. Exact full-name match inside the input
  const exactMatches = customers.filter((c) => {
    const full = normalizeNameKey(c.name);
    return full.length > 0 && new RegExp(`(^|\\s)${escapeRegExp(full)}(\\s|$)`).test(normInput);
  });
  if (exactMatches.length === 1) {
    return { status: 'matched', customer: exactMatches[0], matchType: 'exact' };
  }
  if (exactMatches.length > 1) {
    return { status: 'ambiguous', candidates: exactMatches, extractedName };
  }

  // 2. Exact token match (e.g. "Ramesh" matches "Ramesh Kumar", "Rakesh" matches "Rakesh Patil")
  const tokenMatches = customers.filter((c) => {
    const cTokens = normalizeNameKey(c.name).split(' ').filter((w) => w.length >= 3);
    return cTokens.some((ct) => inputTokens.includes(ct));
  });
  if (tokenMatches.length === 1) {
    return { status: 'matched', customer: tokenMatches[0], matchType: 'token' };
  }
  if (tokenMatches.length > 1) {
    return { status: 'ambiguous', candidates: tokenMatches, extractedName };
  }

  // 3. Prefix / Phonetic / Fuzzy match against candidate tokens (strictly guarded)
  const candidateTokens = extractedName
    ? normalizeNameKey(extractedName).split(' ').filter((w) => w.length >= 2)
    : inputTokens.filter((w) => w.length >= 3);

  const scored: Array<{ customer: Customer; score: number }> = [];

  for (const c of customers) {
    const cTokens = normalizeNameKey(c.name).split(' ').filter((w) => w.length >= 2);
    let bestScore = 0;

    for (const it of candidateTokens) {
      const itPhon = phoneticKey(it);
      for (const ct of cTokens) {
        // Prefix match (e.g. "Ram" -> Ramesh, Rakesh, Ramya)
        if (it.length >= 3 && ct.startsWith(it)) {
          bestScore = Math.max(bestScore, 0.85);
        }
        // Phonetic match
        const ctPhon = phoneticKey(ct);
        if (itPhon === ctPhon && itPhon.length >= 3) {
          bestScore = Math.max(bestScore, 0.9);
        }
        // Fuzzy Levenshtein similarity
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

  // If multiple customers are close in score (e.g. Ram -> Ramesh, Rakesh, Ramya), ask!
  if (closeCompetitors.length > 1) {
    return {
      status: 'ambiguous',
      candidates: closeCompetitors.map((s) => s.customer),
      extractedName,
    };
  }

  // Single strong phonetic/fuzzy match
  if (top.score >= 0.82) {
    return { status: 'matched', customer: top.customer, matchType: 'fuzzy' };
  }

  return {
    status: 'ambiguous',
    candidates: scored.slice(0, 3).map((s) => s.customer),
    extractedName,
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
