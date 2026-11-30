import type { CreditAdvice } from '../../types';

export const HINDI_PATTERNS = {
  yes: /^(haan|ha|han|yes|yep|yeah|sahi|sahi hai|theek|theek hai|ok|okay|save|save karo|kar do|ठीक|हाँ|हां|सही)\b/i,
  no: /^(nahi|nahin|no|nope|cancel|mat karo|band karo|नहीं|मत करो|कैंसल)\b/i,
  balance: /(kitna|kitta|kitni|balance|baaki|baki|paisa baaki|udhaar hai|udhar hai|hisaab batao|batao|कितना|बाकी|उधार है|हिसाब|पैसे बाकी)/i,
  advisor: /(aur udhaar|aur udhar|credit de|udhaar du|udhar du|udhaar de sakta|udhar de sakta|limit|advisor|उधार दे सकता|क्रेडिट)/i,
  createCustomer: /^(naya customer|new customer|add customer|customer add|नया कस्टमर|नया ग्राहक)\b/i,
  // Explicit credit structure: "<Name> ko ... samaan/udhaar diya" OR "<Name> ne ... udhaar/samaan liya"
  creditSentence:
    /(udhaar liya|udhar liya|samaan liya|saman liya|udhaar diya|udhar diya|samaan diya|saman diya|ka udhaar|ka samaan|ka saman|उधार लिया|सामान लिया|उधार दिया|सामान दिया|\bko\b.*\b(samaan|saman|udhaar|udhar)\b.*\b(diya|diye)\b)/i,
  // Explicit payment structure: lautaya, wapas, lauta, chuka, jama, mil gaye, payment, or "<Name> ne ... diye/de diye" without samaan/udhaar
  paymentSentence:
    /(lautaya|lautaye|lautai|lauta diye|lauta diya|wapas kiye|wapas kiya|wapas diye|wapas diya|chuka diye|chuka diya|jama kiye|jama kiya|mil gaye|mil gaya|payment kiya|payment|paid|received|bhare|bhara|लौटाया|लौटाए|लौटा दिए|वापस किए|वापस किया|चुका दिए|जमा किए|मिल गए|पेमेंट)/i,
  genericNeDiya: /\bne\b.*\b(diye|diya|de diye|de diya|दिए|दिया|दे दिए)\b/i,
  summary: /(aaj ka hisaab|aaj ka hisab|today summary|evening summary|aaj ki bikri|आज का हिसाब)/i,
  restockVerb: /(khatam|khatm|finish|finished|low|need|lana hai|mangwana|खत्म|चाहिए|लाना है)/i,
};

export function classifyHindiTransactionKind(lower: string): 'credit' | 'payment' | null {
  // 1. Explicit credit context ("ko ... samaan diya", "ne ... udhaar liya", etc.) wins over generic "diya"
  if (HINDI_PATTERNS.creditSentence.test(lower)) return 'credit';
  // 2. Explicit repayment verbs ("lautaya", "wapas kiye", "chuka diye", "jama kiye", "mil gaye", "payment kiya")
  if (HINDI_PATTERNS.paymentSentence.test(lower)) return 'payment';
  // 3. "<Name> ne <amount> rupaye diye / de diye" (subject used 'ne' + gave money, no samaan/udhaar)
  if (HINDI_PATTERNS.genericNeDiya.test(lower)) return 'payment';
  // 4. Fallback credit verb ("liya" / "liye")
  if (/\b(liya|liye|लिया|लिए)\b/i.test(lower)) return 'credit';
  return null;
}

export const HINDI_RESPONSES = {
  prompt: 'बोलिए, मैं आपका हिसाब लिख लूँगा।',
  retry: 'थोड़ा दोबारा बोलें? मैं साफ़ नहीं सुन पाया।',
  missingAmount: 'कितने रुपये का?',
  confirmCredit: (name: string, rupees: number) =>
    `${name} के खाते में ${rupees} रुपये का उधार लिखूँ? सही है?`,
  confirmPayment: (name: string, rupees: number) =>
    `${name} ने ${rupees} रुपये वापस किए। सही है?`,
  balanceResult: (name: string, rupees: number) =>
    `${name} का ${rupees} रुपये बाकी है।`,
  advisorResult: (name: string, advice: CreditAdvice) => {
    const limitRupees = Math.round(advice.suggestedExtraLimitPaise / 100);
    const decisionHi =
      advice.decision === 'YES'
        ? 'हाँ, कम जोखिम है'
        : advice.decision === 'CAUTION'
          ? 'सावधानी से दें'
          : advice.decision === 'NO'
            ? 'अभी और उधार न दें'
            : 'अभी पर्याप्त इतिहास नहीं है';
    return `${name}: ${decisionHi}।${limitRupees > 0 ? ` सुझाई गई सीमा ${limitRupees} रुपये।` : ''}`;
  },
  savedSuccess: 'हाँ, हिसाब सेव हो गया।',
  cancelled: 'ठीक है, एंट्री रद्द कर दी।',
  ambiguousCustomer: (shortNames: string[]) =>
    `${shortNames.slice(0, -1).join(', ')} या ${shortNames[shortNames.length - 1]}? कौन?`,
  suggestedCustomer: (candidateName: string) =>
    `क्या आपका मतलब ${candidateName} है? हाँ या नहीं बोलें।`,
  askNewCustomer: (name: string) =>
    `${name} नया ग्राहक लगता है। क्या इन्हें जोड़ें? हाँ या नहीं बोलें।`,
  customerAdded: (name: string) => `${name} को ग्राहक सूची में जोड़ दिया गया है।`,
  customerNotFound: (name?: string) =>
    name ? `${name} नाम का कोई ग्राहक नहीं मिला।` : 'कृपया ग्राहक का नाम फिर से बोलें।',
  eveningSummary: (creditRupees: number, paidRupees: number) =>
    `आज ${creditRupees} रुपये का उधार और ${paidRupees} रुपये की वसूली हुई।`,
  restockAdded: 'सामान रेस्टॉक सूची में जोड़ दिया गया है।',
};
