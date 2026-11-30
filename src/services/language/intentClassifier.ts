import type {
  CreditAdvice,
  Customer,
  LanguageCode,
  PendingClarification,
  PendingTransaction,
  Transaction,
} from '../../types';
import { formatINR, toPaise } from '../../utils/money';
import { parseDueDateFromText } from '../../utils/date';
import { detectScriptHint, normalizeTranscript } from '../../utils/normalize';
import { parseMultilingualRupees } from './numberParser';
import { matchCustomerFromText } from './customerMatcher';
import { evaluateCreditAdvice } from '../creditAdvisor';
import { classifyHindiTransactionKind, HINDI_PATTERNS, HINDI_RESPONSES } from './hindiProcessor';
import { KANNADA_PATTERNS, KANNADA_RESPONSES } from './kannadaProcessor';

export type VoiceAction =
  | { type: 'CONFIRM_PENDING' }
  | { type: 'REJECT_PENDING'; spokenReply: string; toast: string }
  | { type: 'UPDATE_PENDING'; updated: PendingTransaction; spokenReply: string; toast: string }
  | { type: 'SHOW_CONFIRMATION'; pending: PendingTransaction; spokenReply: string }
  | { type: 'ASK_CLARIFICATION'; clarification: PendingClarification; spokenReply: string; toast: string }
  | { type: 'BALANCE_RESULT'; customer: Customer; spokenReply: string; toast: string }
  | { type: 'ADVISOR_RESULT'; customer: Customer; spokenReply: string; toast: string }
  | { type: 'CREATE_CUSTOMER_DIRECT'; customerName: string; spokenReply: string; toast: string }
  | { type: 'EVENING_SUMMARY'; spokenReply: string; toast: string }
  | { type: 'ADD_RESTOCK'; items: string[]; spokenReply: string; toast: string }
  | { type: 'RETRY'; spokenReply: string; toast: string };

export type VoiceContext = {
  language: LanguageCode;
  customers: Customer[];
  transactions: Transaction[];
  pending: PendingTransaction | null;
  clarification: PendingClarification | null;
  todayCreditPaise: number;
  todayPaidPaise: number;
  referenceDate?: Date;
};

const RESTOCK_ITEM_MAP: Array<[RegExp, string]> = [
  [/\b(atta|aata|flour)\b|आटा|ಹಿಟ್ಟು/i, 'Atta'],
  [/\b(cheeni|chini|sugar)\b|चीनी|ಸಕ್ಕರೆ/i, 'Cheeni'],
  [/\b(rice|chawal)\b|चावल|ಅಕ್ಕಿ/i, 'Rice'],
  [/\b(dal|daal)\b|दाल|ಬೇಳೆ/i, 'Dal'],
  [/\b(oil|tel)\b|तेल|ಎಣ್ಣೆ/i, 'Cooking oil'],
  [/\b(milk|doodh|dudh)\b|दूध|ಹಾಲು/i, 'Milk'],
  [/\b(tea|chai|chay)\b|चाय|ಚಹಾ/i, 'Tea'],
];

function getResponder(language: LanguageCode, rawText: string) {
  const script = detectScriptHint(rawText);
  if (language === 'Kannada' || script === 'kannada') return KANNADA_RESPONSES;
  return HINDI_RESPONSES;
}

function isYes(lower: string): boolean {
  return HINDI_PATTERNS.yes.test(lower) || KANNADA_PATTERNS.yes.test(lower);
}

function isNo(lower: string): boolean {
  return HINDI_PATTERNS.no.test(lower) || KANNADA_PATTERNS.no.test(lower);
}

export function classifyAndProcessVoice(rawTranscript: string, ctx: VoiceContext): VoiceAction {
  const normalized = normalizeTranscript(rawTranscript);
  const lower = normalized.toLowerCase();
  const R = getResponder(ctx.language, rawTranscript);

  if (!normalized) {
    return {
      type: 'RETRY',
      spokenReply: R.retry,
      toast: R.retry,
    };
  }

  // 1. Clarification follow-up
  if (ctx.clarification) {
    const clar = handleClarification(normalized, rawTranscript, ctx, R);
    if (clar) return clar;
  }

  // 2. Pending confirmation follow-up (Confirm / Correction / Reject)
  if (ctx.pending) {
    if (isYes(lower)) {
      return { type: 'CONFIRM_PENDING' };
    }

    const corr = tryParseCorrection(normalized, rawTranscript, ctx.pending, ctx.customers, ctx.referenceDate, R);
    if (corr) return corr;

    if (isNo(lower)) {
      return {
        type: 'REJECT_PENDING',
        spokenReply: R.cancelled,
        toast: R.cancelled,
      };
    }
  }

  // 3. Evening summary
  if (HINDI_PATTERNS.summary.test(lower) || KANNADA_PATTERNS.summary.test(lower)) {
    const cRupees = Math.round(ctx.todayCreditPaise / 100);
    const pRupees = Math.round(ctx.todayPaidPaise / 100);
    return {
      type: 'EVENING_SUMMARY',
      spokenReply: R.eveningSummary(cRupees, pRupees),
      toast: `${formatINR(ctx.todayCreditPaise)} / ${formatINR(ctx.todayPaidPaise)}`,
    };
  }

  // 4. Restock
  const matchedItems = RESTOCK_ITEM_MAP.filter(([re]) => re.test(lower)).map(([, label]) => label);
  if (
    matchedItems.length > 0 &&
    (HINDI_PATTERNS.restockVerb.test(lower) || KANNADA_PATTERNS.restockVerb.test(lower))
  ) {
    return {
      type: 'ADD_RESTOCK',
      items: matchedItems,
      spokenReply: R.restockAdded,
      toast: matchedItems.join(', '),
    };
  }

  // 5. Create Customer
  if (HINDI_PATTERNS.createCustomer.test(lower) || KANNADA_PATTERNS.createCustomer.test(lower)) {
    const match = matchCustomerFromText(normalized, ctx.customers);
    if (match.status === 'matched') {
      const bal = Math.round(match.customer.balancePaise / 100);
      return {
        type: 'BALANCE_RESULT',
        customer: match.customer,
        spokenReply: R.balanceResult(match.customer.name, bal),
        toast: `${match.customer.name}: ${formatINR(match.customer.balancePaise)}`,
      };
    }
    const name = match.extractedName;
    if (!name) {
      return { type: 'RETRY', spokenReply: R.customerNotFound(), toast: R.customerNotFound() };
    }
    return {
      type: 'ASK_CLARIFICATION',
      clarification: {
        type: 'confirm_new_customer',
        intent: 'create_customer',
        customerName: name,
        transcript: rawTranscript,
      },
      spokenReply: R.askNewCustomer(name),
      toast: name,
    };
  }

  // 6. Credit Advisor
  if (HINDI_PATTERNS.advisor.test(lower) || KANNADA_PATTERNS.advisor.test(lower)) {
    const match = matchCustomerFromText(normalized, ctx.customers);

    if (match.status === 'ambiguous') {
      return buildAmbiguous('advisor', match.candidates, rawTranscript, R);
    }
    if (match.status === 'suggested') {
      return {
        type: 'ASK_CLARIFICATION',
        clarification: {
          type: 'suggested_customer',
          intent: 'advisor',
          candidate: match.customer,
          extractedName: match.extractedName,
          transcript: rawTranscript,
        },
        spokenReply:
          ctx.language === 'Kannada'
            ? `${match.customer.name} ಅವರೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`
            : HINDI_RESPONSES.suggestedCustomer(match.customer.name),
        toast: `Did you mean ${match.customer.name}?`,
      };
    }
    if (match.status === 'unknown') {
      return {
        type: 'RETRY',
        spokenReply: R.customerNotFound(match.extractedName),
        toast: R.customerNotFound(match.extractedName),
      };
    }
    const advice: CreditAdvice = evaluateCreditAdvice(match.customer, ctx.transactions);
    return {
      type: 'ADVISOR_RESULT',
      customer: match.customer,
      spokenReply: R.advisorResult(match.customer.name, advice),
      toast: `${match.customer.name}: ${advice.label}`,
    };
  }

  // 7. Balance Enquiry (no amount required)
  const amountRupees = parseMultilingualRupees(normalized);
  if (
    (HINDI_PATTERNS.balance.test(lower) || KANNADA_PATTERNS.balance.test(lower)) &&
    !amountRupees
  ) {
    const match = matchCustomerFromText(normalized, ctx.customers);
    if (match.status === 'ambiguous') {
      return buildAmbiguous('balance', match.candidates, rawTranscript, R);
    }
    if (match.status === 'suggested') {
      return {
        type: 'ASK_CLARIFICATION',
        clarification: {
          type: 'suggested_customer',
          intent: 'balance',
          candidate: match.customer,
          extractedName: match.extractedName,
          transcript: rawTranscript,
        },
        spokenReply:
          ctx.language === 'Kannada'
            ? `${match.customer.name} ಅವರೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`
            : HINDI_RESPONSES.suggestedCustomer(match.customer.name),
        toast: `Did you mean ${match.customer.name}?`,
      };
    }
    if (match.status === 'unknown') {
      return {
        type: 'RETRY',
        spokenReply: R.customerNotFound(match.extractedName),
        toast: R.customerNotFound(match.extractedName),
      };
    }
    const balRupees = Math.round(match.customer.balancePaise / 100);
    return {
      type: 'BALANCE_RESULT',
      customer: match.customer,
      spokenReply: R.balanceResult(match.customer.name, balRupees),
      toast: `${match.customer.name}: ${formatINR(match.customer.balancePaise)}`,
    };
  }

  // 8. Payment vs New Credit (sentence-level grammatical classification)
  const hindiKind = classifyHindiTransactionKind(lower);
  const isKannadaPayment = KANNADA_PATTERNS.payment.test(lower);
  const isKannadaCredit = KANNADA_PATTERNS.credit.test(lower);
  const hasFinancialIntent = hindiKind !== null || isKannadaPayment || isKannadaCredit || amountRupees !== null;

  if (hasFinancialIntent) {
    const intent: 'credit' | 'payment' =
      isKannadaPayment || hindiKind === 'payment' ? 'payment' : 'credit';
    const promisedDate =
      intent === 'credit' ? parseDueDateFromText(normalized, ctx.referenceDate) : undefined;
    const match = matchCustomerFromText(normalized, ctx.customers);

    if (match.status === 'ambiguous') {
      return buildAmbiguous(
        intent,
        match.candidates,
        rawTranscript,
        R,
        amountRupees ? toPaise(amountRupees) : undefined,
        promisedDate,
      );
    }

    if (match.status === 'suggested') {
      return {
        type: 'ASK_CLARIFICATION',
        clarification: {
          type: 'suggested_customer',
          intent,
          candidate: match.customer,
          extractedName: match.extractedName,
          amountPaise: amountRupees ? toPaise(amountRupees) : undefined,
          promisedDate,
          transcript: rawTranscript,
        },
        spokenReply:
          ctx.language === 'Kannada'
            ? `${match.customer.name} ಅವರೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`
            : HINDI_RESPONSES.suggestedCustomer(match.customer.name),
        toast: `Did you mean ${match.customer.name}?`,
      };
    }

    if (match.status === 'unknown') {
      if (!match.extractedName) {
        return { type: 'RETRY', spokenReply: R.customerNotFound(), toast: R.retry };
      }
      return {
        type: 'ASK_CLARIFICATION',
        clarification: {
          type: 'confirm_new_customer',
          intent,
          customerName: match.extractedName,
          amountPaise: amountRupees ? toPaise(amountRupees) : undefined,
          promisedDate,
          transcript: rawTranscript,
        },
        spokenReply: R.askNewCustomer(match.extractedName),
        toast: match.extractedName,
      };
    }

    if (!amountRupees) {
      return {
        type: 'ASK_CLARIFICATION',
        clarification: {
          type: 'missing_amount',
          intent,
          customerName: match.customer.name,
          customerId: match.customer.id,
          isNewCustomer: false,
          promisedDate,
          transcript: rawTranscript,
        },
        spokenReply: R.missingAmount,
        toast: `${match.customer.name}: ${R.missingAmount}`,
      };
    }

    const amountPaise = toPaise(amountRupees);
    const pending: PendingTransaction = {
      kind: intent,
      customerName: match.customer.name,
      customerId: match.customer.id,
      isNewCustomer: false,
      amountPaise,
      promisedDate,
      note: intent === 'payment' ? 'Payment received' : 'Voice udhaar entry',
      transcript: rawTranscript,
      idempotencyKey: `${match.customer.id}-${intent}-${amountPaise}-${Date.now()}`,
    };

    const spokenReply =
      intent === 'payment'
        ? R.confirmPayment(pending.customerName, amountRupees)
        : R.confirmCredit(pending.customerName, amountRupees);

    return {
      type: 'SHOW_CONFIRMATION',
      pending,
      spokenReply,
    };
  }

  return {
    type: 'RETRY',
    spokenReply: R.retry,
    toast: R.retry,
  };
}

function handleClarification(
  normalized: string,
  rawTranscript: string,
  ctx: VoiceContext,
  R: typeof HINDI_RESPONSES,
): VoiceAction | null {
  const clar = ctx.clarification;
  if (!clar) return null;
  const lower = normalized.toLowerCase();

  if (isNo(lower)) {
    return { type: 'REJECT_PENDING', spokenReply: R.cancelled, toast: R.cancelled };
  }

  if (clar.type === 'suggested_customer') {
    if (isYes(lower)) {
      const chosen = clar.candidate;
      if (clar.intent === 'balance') {
        const bal = Math.round(chosen.balancePaise / 100);
        return {
          type: 'BALANCE_RESULT',
          customer: chosen,
          spokenReply: R.balanceResult(chosen.name, bal),
          toast: `${chosen.name}: ${formatINR(chosen.balancePaise)}`,
        };
      }
      if (clar.intent === 'advisor') {
        const advice = evaluateCreditAdvice(chosen, ctx.transactions);
        return {
          type: 'ADVISOR_RESULT',
          customer: chosen,
          spokenReply: R.advisorResult(chosen.name, advice),
          toast: `${chosen.name}: ${advice.label}`,
        };
      }
      if (!clar.amountPaise) {
        return {
          type: 'ASK_CLARIFICATION',
          clarification: {
            type: 'missing_amount',
            intent: clar.intent,
            customerName: chosen.name,
            customerId: chosen.id,
            isNewCustomer: false,
            promisedDate: clar.promisedDate,
            transcript: clar.transcript,
          },
          spokenReply: R.missingAmount,
          toast: R.missingAmount,
        };
      }
      const rupees = Math.round(clar.amountPaise / 100);
      const pending: PendingTransaction = {
        kind: clar.intent,
        customerName: chosen.name,
        customerId: chosen.id,
        isNewCustomer: false,
        amountPaise: clar.amountPaise,
        promisedDate: clar.promisedDate,
        note: clar.intent === 'payment' ? 'Payment received' : 'Voice udhaar entry',
        transcript: clar.transcript,
        idempotencyKey: `${chosen.id}-${clar.intent}-${clar.amountPaise}-${Date.now()}`,
      };
      return {
        type: 'SHOW_CONFIRMATION',
        pending,
        spokenReply:
          clar.intent === 'payment'
            ? R.confirmPayment(chosen.name, rupees)
            : R.confirmCredit(chosen.name, rupees),
      };
    }
    if (isNo(lower)) {
      if (clar.intent === 'balance' || clar.intent === 'advisor') {
        return { type: 'REJECT_PENDING', spokenReply: R.cancelled, toast: R.cancelled };
      }
      return {
        type: 'ASK_CLARIFICATION',
        clarification: {
          type: 'confirm_new_customer',
          intent: clar.intent,
          customerName: clar.extractedName,
          amountPaise: clar.amountPaise,
          promisedDate: clar.promisedDate,
          transcript: clar.transcript,
        },
        spokenReply: R.askNewCustomer(clar.extractedName),
        toast: clar.extractedName,
      };
    }
    return null;
  }

  if (clar.type === 'ambiguous_customer') {
    const match = matchCustomerFromText(normalized, clar.candidates);
    if (match.status === 'matched') {
      const chosen = match.customer;
      if (clar.intent === 'balance') {
        const bal = Math.round(chosen.balancePaise / 100);
        return {
          type: 'BALANCE_RESULT',
          customer: chosen,
          spokenReply: R.balanceResult(chosen.name, bal),
          toast: `${chosen.name}: ${formatINR(chosen.balancePaise)}`,
        };
      }
      if (clar.intent === 'advisor') {
        const advice = evaluateCreditAdvice(chosen, ctx.transactions);
        return {
          type: 'ADVISOR_RESULT',
          customer: chosen,
          spokenReply: R.advisorResult(chosen.name, advice),
          toast: `${chosen.name}: ${advice.label}`,
        };
      }
      if (!clar.amountPaise) {
        return {
          type: 'ASK_CLARIFICATION',
          clarification: {
            type: 'missing_amount',
            intent: clar.intent,
            customerName: chosen.name,
            customerId: chosen.id,
            isNewCustomer: false,
            promisedDate: clar.promisedDate,
            transcript: clar.transcript,
          },
          spokenReply: R.missingAmount,
          toast: R.missingAmount,
        };
      }
      const rupees = Math.round(clar.amountPaise / 100);
      const pending: PendingTransaction = {
        kind: clar.intent,
        customerName: chosen.name,
        customerId: chosen.id,
        isNewCustomer: false,
        amountPaise: clar.amountPaise,
        promisedDate: clar.promisedDate,
        note: clar.intent === 'payment' ? 'Payment received' : 'Voice udhaar entry',
        transcript: clar.transcript,
        idempotencyKey: `${chosen.id}-${clar.intent}-${clar.amountPaise}-${Date.now()}`,
      };
      return {
        type: 'SHOW_CONFIRMATION',
        pending,
        spokenReply:
          clar.intent === 'payment'
            ? R.confirmPayment(chosen.name, rupees)
            : R.confirmCredit(chosen.name, rupees),
      };
    }
    return null;
  }

  if (clar.type === 'missing_amount') {
    const rupees = parseMultilingualRupees(normalized);
    if (rupees) {
      const amountPaise = toPaise(rupees);
      const pending: PendingTransaction = {
        kind: clar.intent,
        customerName: clar.customerName,
        customerId: clar.customerId,
        isNewCustomer: clar.isNewCustomer,
        amountPaise,
        promisedDate: clar.promisedDate,
        note: clar.intent === 'payment' ? 'Payment received' : 'Voice udhaar entry',
        transcript: `${clar.transcript} (${rawTranscript})`,
        idempotencyKey: `${clar.customerName}-${clar.intent}-${amountPaise}-${Date.now()}`,
      };
      return {
        type: 'SHOW_CONFIRMATION',
        pending,
        spokenReply:
          clar.intent === 'payment'
            ? R.confirmPayment(clar.customerName, rupees)
            : R.confirmCredit(clar.customerName, rupees),
      };
    }
    return null;
  }

  if (clar.type === 'confirm_new_customer') {
    if (isYes(lower)) {
      if (clar.intent === 'create_customer') {
        return {
          type: 'CREATE_CUSTOMER_DIRECT',
          customerName: clar.customerName,
          spokenReply: R.customerAdded(clar.customerName),
          toast: R.customerAdded(clar.customerName),
        };
      }
      if (!clar.amountPaise) {
        return {
          type: 'ASK_CLARIFICATION',
          clarification: {
            type: 'missing_amount',
            intent: clar.intent,
            customerName: clar.customerName,
            isNewCustomer: true,
            promisedDate: clar.promisedDate,
            transcript: clar.transcript,
          },
          spokenReply: R.missingAmount,
          toast: R.missingAmount,
        };
      }
      const rupees = Math.round(clar.amountPaise / 100);
      const pending: PendingTransaction = {
        kind: clar.intent,
        customerName: clar.customerName,
        isNewCustomer: true,
        amountPaise: clar.amountPaise,
        promisedDate: clar.promisedDate,
        note: clar.intent === 'payment' ? 'Payment received' : 'Voice udhaar entry',
        transcript: clar.transcript,
        idempotencyKey: `new-${clar.customerName}-${clar.intent}-${clar.amountPaise}-${Date.now()}`,
      };
      return {
        type: 'SHOW_CONFIRMATION',
        pending,
        spokenReply:
          clar.intent === 'payment'
            ? R.confirmPayment(clar.customerName, rupees)
            : R.confirmCredit(clar.customerName, rupees),
      };
    }
    return null;
  }

  return null;
}

function tryParseCorrection(
  normalized: string,
  rawTranscript: string,
  pending: PendingTransaction,
  customers: Customer[],
  referenceDate: Date | undefined,
  R: typeof HINDI_RESPONSES,
): VoiceAction | null {
  const lower = normalized.toLowerCase();
  const isCue = /(amount|rakam|date|dinank|tarikh|jagah|customer|nahi|badlo|change|karo|करो|बदलो|जगह|रकम|तारीख|ಬದಲಿಸಿ|ಮೊತ್ತ|ದಿನಾಂಕ)/i.test(lower);

  // If this looks like a brand-new full transaction ("Raju ne 1000 ka samaan liya"), do NOT treat it as a correction!
  const looksLikeNewTransaction =
    /\b(ne|ko|se|ने|को|से)\b/i.test(lower) &&
    /(samaan|saman|udhaar|udhar|payment|lautaya|lautaye|wapas|chuka|jama|mil gaye|liya|liye|सामान|उधार|लौटा|वापस)/i.test(lower) &&
    !/(karo|badlo|change|jagah|nahi|करो|बदलो|जगह)/i.test(lower);
  if (looksLikeNewTransaction) return null;

  if (/customer|ग्राहक|कस्टमर|ಗ್ರಾಹಕ|nahi\s+[\p{L}]+\s+hai/iu.test(lower)) {
    const match = matchCustomerFromText(normalized, customers);
    if (match.status === 'matched') {
      const updated: PendingTransaction = {
        ...pending,
        customerName: match.customer.name,
        customerId: match.customer.id,
        isNewCustomer: false,
      };
      const rupees = Math.round(updated.amountPaise / 100);
      return {
        type: 'UPDATE_PENDING',
        updated,
        spokenReply:
          updated.kind === 'payment'
            ? R.confirmPayment(updated.customerName, rupees)
            : R.confirmCredit(updated.customerName, rupees),
        toast: match.customer.name,
      };
    }
  }

  const newRupees = parseMultilingualRupees(normalized);
  if (newRupees && (isCue || /^\d+$/.test(lower))) {
    const updated: PendingTransaction = {
      ...pending,
      amountPaise: toPaise(newRupees),
      transcript: `${pending.transcript} | ${rawTranscript}`,
    };
    return {
      type: 'UPDATE_PENDING',
      updated,
      spokenReply:
        updated.kind === 'payment'
          ? R.confirmPayment(updated.customerName, newRupees)
          : R.confirmCredit(updated.customerName, newRupees),
      toast: formatINR(updated.amountPaise),
    };
  }

  const newDate = parseDueDateFromText(normalized, referenceDate);
  if (newDate) {
    const updated: PendingTransaction = {
      ...pending,
      promisedDate: newDate,
      transcript: `${pending.transcript} | ${rawTranscript}`,
    };
    const rupees = Math.round(updated.amountPaise / 100);
    return {
      type: 'UPDATE_PENDING',
      updated,
      spokenReply:
        updated.kind === 'payment'
          ? R.confirmPayment(updated.customerName, rupees)
          : R.confirmCredit(updated.customerName, rupees),
      toast: newDate,
    };
  }

  return null;
}

function buildAmbiguous(
  intent: 'credit' | 'payment' | 'balance' | 'advisor',
  candidates: Customer[],
  transcript: string,
  R: typeof HINDI_RESPONSES,
  amountPaise?: number,
  promisedDate?: string,
): VoiceAction {
  const shortNames = candidates.map((c) => c.name.split(' ')[0]);
  const question = R.ambiguousCustomer(shortNames);
  return {
    type: 'ASK_CLARIFICATION',
    clarification: {
      type: 'ambiguous_customer',
      intent,
      candidates,
      amountPaise,
      promisedDate,
      transcript,
    },
    spokenReply: question,
    toast: question,
  };
}
