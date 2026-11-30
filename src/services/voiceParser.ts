import type {
  Customer,
  PendingClarification,
  PendingTransaction,
} from '../types';
import { formatINR, toPaise } from '../utils/money';
import { parseDueDateFromText } from '../utils/date';
import { detectScriptHint, normalizeTranscript, type ScriptHint } from '../utils/normalize';
import { parseRupeesFromText } from '../utils/numbers';
import { matchCustomerFromText } from './customerMatch';
import { evaluateCreditAdvice } from './creditAdvisor';
import type { Transaction } from '../types';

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
  customers: Customer[];
  transactions: Transaction[];
  pending: PendingTransaction | null;
  clarification: PendingClarification | null;
  todayCreditPaise: number;
  todayPaidPaise: number;
  referenceDate?: Date;
};

const YES_RE = /^(haan|ha|han|yes|yep|yeah|sahi|sahi hai|theek|theek hai|ok|okay|save|save karo|kar do|ठीक|हाँ|हां|सही)\b/i;
const NO_RE = /^(nahi|nahin|no|nope|cancel|mat karo|band karo|नहीं|मत करो|कैंसल)\b/i;

const BALANCE_RE = /(kitna|kitta|kitni|balance|baaki|baki|udhaar hai|udhar hai|hisaab batao|batao|कितना|बाकी|उधार है|हिसाब|ಎಷ್ಟು ಬಾಕಿ|किती बाकी)/i;
const ADVISOR_RE = /(aur udhaar|aur udhar|credit de|udhaar du|udhar du|udhaar de sakta|udhar de sakta|limit|advisor|उधार दे सकता|क्रेडिट)/i;
const CREATE_CUSTOMER_RE = /^(naya customer|new customer|add customer|customer add|नया कस्टमर|नया ग्राहक)\b/i;
const PAYMENT_RE = /(paid|gave|payment|received|jama|bhare|bhara|de diya|de diye|diya|diye|दे दिया|दिए|दिया|जमा|भरे|पेमेंट|ಕೊಟ್ಟರು|दिले)/i;
const CREDIT_RE = /(samaan liya|saman liya|udhaar liya|udhar liya|liya|liye|udhaar|udhar|khata|सामान लिया|उधार|लिया|लिए|ಕೊಂಡರು|घेतले)/i;
const SUMMARY_RE = /(aaj ka hisaab|aaj ka hisab|today summary|evening summary|aaj ki bikri|आज का हिसाब)/i;
const RESTOCK_VERB_RE = /(khatam|khatm|finish|finished|low|need|lana hai|mangwana|खत्म|चाहिए|लाना है)/i;

const RESTOCK_ITEM_MAP: Array<[RegExp, string]> = [
  [/\b(atta|aata|flour)\b|आटा/i, 'Atta'],
  [/\b(cheeni|chini|sugar)\b|चीनी/i, 'Cheeni'],
  [/\b(rice|chawal)\b|चावल/i, 'Rice'],
  [/\b(dal|daal)\b|दाल/i, 'Dal'],
  [/\b(oil|tel)\b|तेल/i, 'Cooking oil'],
  [/\b(milk|doodh|dudh)\b|दूध/i, 'Milk'],
  [/\b(tea|chai|chay)\b|चाय/i, 'Tea'],
  [/\b(salt|namak)\b|नमक/i, 'Salt'],
];

export function processVoiceTranscript(rawTranscript: string, ctx: VoiceContext): VoiceAction {
  const normalized = normalizeTranscript(rawTranscript);
  const scriptHint: ScriptHint = detectScriptHint(rawTranscript);
  const lower = normalized.toLowerCase();

  if (!normalized) {
    return {
      type: 'RETRY',
      spokenReply: 'Thoda dobara bolein?',
      toast: 'Could not hear anything. Please try again.',
    };
  }

  // 1. Handle active clarification first
  if (ctx.clarification) {
    const clarResult = handleClarificationReply(normalized, rawTranscript, ctx);
    if (clarResult) return clarResult;
  }

  // 2. Handle active pending transaction (Confirm / Reject / Correction)
  if (ctx.pending) {
    if (YES_RE.test(lower)) {
      return { type: 'CONFIRM_PENDING' };
    }

    const corr = tryParseCorrection(normalized, rawTranscript, ctx.pending, ctx.customers, ctx.referenceDate);
    if (corr) return corr;

    if (NO_RE.test(lower)) {
      return {
        type: 'REJECT_PENDING',
        spokenReply: 'Theek hai, entry cancel kar di.',
        toast: 'Entry cancelled. No changes saved.',
      };
    }
  }

  // 3. Evening summary intent
  if (SUMMARY_RE.test(lower)) {
    const cRupees = Math.round(ctx.todayCreditPaise / 100);
    const pRupees = Math.round(ctx.todayPaidPaise / 100);
    return {
      type: 'EVENING_SUMMARY',
      spokenReply: `Aaj ${cRupees} rupaye ka udhaar aur ${pRupees} rupaye payment mila.`,
      toast: `Today: ${formatINR(ctx.todayCreditPaise)} credit, ${formatINR(ctx.todayPaidPaise)} collected`,
    };
  }

  // 4. Restock intent
  const matchedItems = RESTOCK_ITEM_MAP.filter(([re]) => re.test(lower)).map(([, label]) => label);
  if (matchedItems.length > 0 && RESTOCK_VERB_RE.test(lower)) {
    return {
      type: 'ADD_RESTOCK',
      items: matchedItems,
      spokenReply: 'Shopping list mein add kar diya.',
      toast: `Added to restock list: ${matchedItems.join(', ')}`,
    };
  }

  // 5. Create Customer intent ("Naya customer Suresh hai")
  if (CREATE_CUSTOMER_RE.test(lower)) {
    const match = matchCustomerFromText(normalized, ctx.customers);
    if (match.status === 'matched') {
      return {
        type: 'BALANCE_RESULT',
        customer: match.customer,
        spokenReply: `${match.customer.name} pehle se list mein hain. Unka baaki ${Math.round(match.customer.balancePaise / 100)} rupaye hai.`,
        toast: `${match.customer.name} already exists (${formatINR(match.customer.balancePaise)})`,
      };
    }
    const name = match.extractedName;
    if (!name) {
      return {
        type: 'RETRY',
        spokenReply: 'Customer ka naam kya hai?',
        toast: 'Please say the new customer name.',
      };
    }
    return {
      type: 'ASK_CLARIFICATION',
      clarification: {
        type: 'confirm_new_customer',
        intent: 'create_customer',
        customerName: name,
        transcript: rawTranscript,
      },
      spokenReply: `Kya ${name} ko naye customer ke roop mein add karein? Haan ya Nahi bolein.`,
      toast: `Confirm new customer: ${name}`,
    };
  }

  // 6. Credit Advisor intent ("Ramesh ko aur udhaar de sakta hoon?")
  if (ADVISOR_RE.test(lower)) {
    const match = matchCustomerFromText(normalized, ctx.customers);
    if (match.status === 'ambiguous') {
      return buildAmbiguousAction('advisor', match.candidates, rawTranscript);
    }
    if (match.status === 'unknown') {
      return {
        type: 'RETRY',
        spokenReply: match.extractedName
          ? `${match.extractedName} abhi customer list mein nahi hain.`
          : 'Kis customer ke baare mein pooch rahe hain?',
        toast: 'Customer not found for credit advice.',
      };
    }
    const advice = evaluateCreditAdvice(match.customer, ctx.transactions);
    const limitRupees = Math.round(advice.suggestedExtraLimitPaise / 100);
    return {
      type: 'ADVISOR_RESULT',
      customer: match.customer,
      spokenReply: `${match.customer.name}: ${advice.label}. ${advice.reason}${limitRupees > 0 ? ` Suggested limit ${limitRupees} rupaye.` : ''}`,
      toast: `${match.customer.name}: ${advice.label}`,
    };
  }

  // 7. Balance Enquiry intent ("Ramesh ka kitna udhaar hai?" / "Ramesh ka balance batao")
  // Note: Do NOT require an amount for balance enquiry!
  const amountRupees = parseRupeesFromText(normalized);
  if (BALANCE_RE.test(lower) && !amountRupees) {
    const match = matchCustomerFromText(normalized, ctx.customers);
    if (match.status === 'ambiguous') {
      return buildAmbiguousAction('balance', match.candidates, rawTranscript);
    }
    if (match.status === 'unknown') {
      return {
        type: 'RETRY',
        spokenReply: match.extractedName
          ? `${match.extractedName} naam ka koi customer nahi mila.`
          : 'Kis customer ka baaki dekhna hai?',
        toast: match.extractedName
          ? `Customer "${match.extractedName}" not found.`
          : 'Please mention the customer name.',
      };
    }
    const balRupees = Math.round(match.customer.balancePaise / 100);
    return {
      type: 'BALANCE_RESULT',
      customer: match.customer,
      spokenReply: `${match.customer.name} ka baaki ${balRupees} rupaye hai.`,
      toast: `${match.customer.name}: ${formatINR(match.customer.balancePaise)} outstanding`,
    };
  }

  // 8. Financial transaction intents: PAYMENT vs NEW_CREDIT
  const isPayment = PAYMENT_RE.test(lower);
  const isCredit = CREDIT_RE.test(lower);

  if (isPayment || isCredit || amountRupees !== null) {
    const intent: 'credit' | 'payment' = isPayment ? 'payment' : 'credit';
    const promisedDate = intent === 'credit' ? parseDueDateFromText(normalized, ctx.referenceDate) : undefined;
    const match = matchCustomerFromText(normalized, ctx.customers);

    if (match.status === 'ambiguous') {
      return buildAmbiguousAction(
        intent,
        match.candidates,
        rawTranscript,
        amountRupees ? toPaise(amountRupees) : undefined,
        promisedDate,
      );
    }

    if (match.status === 'unknown') {
      if (!match.extractedName) {
        return {
          type: 'RETRY',
          spokenReply: 'Thoda dobara bolein? Customer ka naam samajh nahi aaya.',
          toast: 'Could not identify the customer name. Please try again.',
        };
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
        spokenReply: `${match.extractedName} naya customer lagta hai. Kya naya customer banayein?`,
        toast: `Unknown customer "${match.extractedName}". Confirm to add as new customer?`,
      };
    }

    // Matched existing customer, check if amount is missing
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
        spokenReply: 'Kitne ka?',
        toast: `Amount missing for ${match.customer.name}. Say or enter the amount.`,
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

    return {
      type: 'SHOW_CONFIRMATION',
      pending,
      spokenReply: buildConfirmationPrompt(pending, scriptHint),
    };
  }

  return {
    type: 'RETRY',
    spokenReply: 'Thoda dobara bolein?',
    toast: 'Could not understand the command. Try: "Ramesh ne 250 ka samaan liya".',
  };
}

function handleClarificationReply(
  normalized: string,
  rawTranscript: string,
  ctx: VoiceContext,
): VoiceAction | null {
  const clar = ctx.clarification;
  if (!clar) return null;
  const lower = normalized.toLowerCase();

  if (NO_RE.test(lower)) {
    return {
      type: 'REJECT_PENDING',
      spokenReply: 'Theek hai, cancel kar diya.',
      toast: 'Cancelled.',
    };
  }

  if (clar.type === 'ambiguous_customer') {
    const match = matchCustomerFromText(normalized, clar.candidates);
    if (match.status === 'matched') {
      const chosen = match.customer;
      if (clar.intent === 'balance') {
        const balRupees = Math.round(chosen.balancePaise / 100);
        return {
          type: 'BALANCE_RESULT',
          customer: chosen,
          spokenReply: `${chosen.name} ka baaki ${balRupees} rupaye hai.`,
          toast: `${chosen.name}: ${formatINR(chosen.balancePaise)} outstanding`,
        };
      }
      if (clar.intent === 'advisor') {
        const advice = evaluateCreditAdvice(chosen, ctx.transactions);
        return {
          type: 'ADVISOR_RESULT',
          customer: chosen,
          spokenReply: `${chosen.name}: ${advice.label}. ${advice.reason}`,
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
          spokenReply: 'Kitne ka?',
          toast: `Enter amount for ${chosen.name}`,
        };
      }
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
        spokenReply: buildConfirmationPrompt(pending, 'roman'),
      };
    }
    return null;
  }

  if (clar.type === 'missing_amount') {
    const rupees = parseRupeesFromText(normalized);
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
        spokenReply: buildConfirmationPrompt(pending, 'roman'),
      };
    }
    return null;
  }

  if (clar.type === 'confirm_new_customer') {
    if (YES_RE.test(lower)) {
      if (clar.intent === 'create_customer') {
        return {
          type: 'CREATE_CUSTOMER_DIRECT',
          customerName: clar.customerName,
          spokenReply: `${clar.customerName} customer list mein add ho gaye.`,
          toast: `Customer "${clar.customerName}" added.`,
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
          spokenReply: 'Kitne ka?',
          toast: `Amount missing for ${clar.customerName}.`,
        };
      }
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
        spokenReply: buildConfirmationPrompt(pending, 'roman'),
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
  referenceDate?: Date,
): VoiceAction | null {
  const lower = normalized.toLowerCase();
  const isCorrectionCue = /(amount|rakam|rupaye|rupees|date|dinank|tarikh|jagah|customer|nahi|badlo|change|karo|करो|बदलो|जगह|रकम|तारीख)/i.test(lower);

  // Customer correction: "Customer Ramesh nahi Rakesh hai"
  if (/customer|ग्राहक|कस्टमर|nahi\s+[\p{L}]+\s+hai/iu.test(lower)) {
    const match = matchCustomerFromText(normalized, customers);
    if (match.status === 'matched') {
      const updated: PendingTransaction = {
        ...pending,
        customerName: match.customer.name,
        customerId: match.customer.id,
        isNewCustomer: false,
      };
      return {
        type: 'UPDATE_PENDING',
        updated,
        spokenReply: `Customer ${match.customer.name}. Sahi hai?`,
        toast: `Updated customer to ${match.customer.name}`,
      };
    }
    if (match.status === 'unknown' && match.extractedName) {
      const updated: PendingTransaction = {
        ...pending,
        customerName: match.extractedName,
        customerId: undefined,
        isNewCustomer: true,
      };
      return {
        type: 'UPDATE_PENDING',
        updated,
        spokenReply: `Customer ${match.extractedName}. Sahi hai?`,
        toast: `Updated customer to ${match.extractedName}`,
      };
    }
  }

  // Amount correction: "Amount 350 karo"
  const newRupees = parseRupeesFromText(normalized);
  if (newRupees && (isCorrectionCue || /^\d+$/.test(lower))) {
    const updated: PendingTransaction = {
      ...pending,
      amountPaise: toPaise(newRupees),
      transcript: `${pending.transcript} | ${rawTranscript}`,
    };
    return {
      type: 'UPDATE_PENDING',
      updated,
      spokenReply: `Amount ${newRupees} rupaye. Sahi hai?`,
      toast: `Updated amount to ${formatINR(updated.amountPaise)}`,
    };
  }

  // Date correction: "Date Friday ki jagah Monday karo"
  const newDate = parseDueDateFromText(normalized, referenceDate);
  if (newDate) {
    const updated: PendingTransaction = {
      ...pending,
      promisedDate: newDate,
      transcript: `${pending.transcript} | ${rawTranscript}`,
    };
    return {
      type: 'UPDATE_PENDING',
      updated,
      spokenReply: `Date update ho gayi. Sahi hai?`,
      toast: `Updated promised date to ${newDate}`,
    };
  }

  return null;
}

function buildAmbiguousAction(
  intent: 'credit' | 'payment' | 'balance' | 'advisor',
  candidates: Customer[],
  transcript: string,
  amountPaise?: number,
  promisedDate?: string,
): VoiceAction {
  const shortNames = candidates.map((c) => c.name.split(' ')[0]);
  const question =
    shortNames.length >= 2
      ? `${shortNames.slice(0, -1).join(', ')} ya ${shortNames[shortNames.length - 1]}? Kaun?`
      : 'Kaunse customer?';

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

function buildConfirmationPrompt(p: PendingTransaction, _script: ScriptHint): string {
  const rupees = Math.round(p.amountPaise / 100);
  const kindLabel = p.kind === 'payment' ? 'payment' : 'udhaar';
  return `${p.customerName}, ${rupees} rupaye ${kindLabel}. Sahi hai?`;
}
