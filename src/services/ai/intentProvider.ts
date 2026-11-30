import type {
  Customer,
  ExtractedBillItem,
  LanguageCode,
  PendingBillDraft,
  Product,
} from '../../types';
import { matchCustomerFromText } from '../customerMatch';
import { classifyAndProcessVoice, type VoiceAction as BaseVoiceAction } from '../language/intentClassifier';
import type { VoiceContext } from '../voiceParser';
import { extractBillItemsFromText } from './entityExtractor';
import { detectLanguageFromTranscript } from './languageDetector';
import { queryLocalLLM } from './llmProvider';
import {
  buildBalanceReply,
  buildBillingDraftReply,
  buildCreditConfirmReply,
  buildNonFinancialReply,
  buildPaymentConfirmReply,
} from './responseGenerator';
import { normalizeMultilingualTranscript } from './transcriptNormalizer';
import { toPaise } from '../../utils/money';

export type AIVoiceAction =
  | BaseVoiceAction
  | {
      type: 'BILLING_DRAFT';
      draft: PendingBillDraft;
      spokenReply: string;
      toast: string;
    };

export interface AIVoiceContext extends VoiceContext {
  language: LanguageCode;
  products: Product[];
  useLocalLLM?: boolean;
  aiBackendUrl?: string;
}

const MARATHI_PAYMENT_RE = /(परत दिले|दिले|दिलं|चुका केले|जमा केले|parat dile|dile)/i;
const MARATHI_CREDIT_RE = /(उधार घेतले|उधार दिले|सामान घेतले|घेतले|उधार|udhar ghetle|ghetle)/i;
const MARATHI_BALANCE_RE = /(किती बाकी|बाकी आहे|kiti baki|baki aahe)/i;
const HINDI_EXTRA_CREDIT_RE = /(ke naam.*likh do|के नाम.*लिख दो|samaan diya|सामान दिया|udhaar diya|उधार दिया)/i;
const HINDI_EXTRA_PAYMENT_RE = /(lautaye|lautaa diye|wapas kiye|wapas kar diye|chuka diye|bhar diye|लौटाए|लौटा दिए|वापस किए|वापस कर दिए|चुका दिए|भर दिए)/i;
const KANNADA_EXTRA_CREDIT_RE = /(ಸಾಲ ಕೊಟ್ಟೆ|ಸಾಲ ತಗೊಂಡ|ಉದ್ರಿ ಕೊಟ್ಟೆ|ಉದ್ರಿ ತಗೊಂಡ)/i;
const KANNADA_EXTRA_PAYMENT_RE = /(ವಾಪಸ್ ಕೊಟ್ಟರು|ಪಾವತಿ|ಕೊಟ್ಟರು)/i;

function resolveBillingCustomer(
  transcript: string,
  items: ExtractedBillItem[],
  ctx: AIVoiceContext,
  overrideName?: string | null,
): AIVoiceAction {
  const nameSource = overrideName ? `${overrideName} ${transcript}` : transcript;
  const match = matchCustomerFromText(nameSource, ctx.customers);

  if (match.status === 'ambiguous') {
    return {
      type: 'ASK_CLARIFICATION',
      clarification: {
        type: 'ambiguous_customer',
        intent: 'credit',
        candidates: match.candidates,
        transcript,
      },
      spokenReply: `Multiple customers matched: ${match.candidates.map((c) => c.name).join(' or ')}. Please select one.`,
      toast: 'Select which customer this bill belongs to.',
    };
  }

  if (match.status === 'unknown' && match.extractedName) {
    const draft: PendingBillDraft = {
      customerName: match.extractedName,
      isNewCustomer: true,
      items,
      transcript,
    };
    return {
      type: 'BILLING_DRAFT',
      draft,
      spokenReply: buildBillingDraftReply(ctx.language, match.extractedName, items.length),
      toast: `Bill draft ready for new customer ${match.extractedName} (${items.length} items).`,
    };
  }

  if (match.status === 'matched') {
    const draft: PendingBillDraft = {
      customerName: match.customer.name,
      customerId: match.customer.id,
      isNewCustomer: false,
      items,
      transcript,
    };
    return {
      type: 'BILLING_DRAFT',
      draft,
      spokenReply: buildBillingDraftReply(ctx.language, match.customer.name, items.length),
      toast: `Bill draft ready for ${match.customer.name} (${items.length} items).`,
    };
  }

  const draft: PendingBillDraft = {
    customerName: '',
    isNewCustomer: false,
    items,
    transcript,
  };
  return {
    type: 'BILLING_DRAFT',
    draft,
    spokenReply: buildBillingDraftReply(ctx.language, 'Customer', items.length),
    toast: `Added ${items.length} items to POS Bill. Select customer to complete.`,
  };
}

/**
 * Deterministic multilingual processor (covers Hindi, Kannada, Marathi, English, Hinglish + Billing items).
 */
export function processVoiceDeterministic(
  rawTranscript: string,
  ctx: AIVoiceContext,
): AIVoiceAction {
  const normalized = normalizeMultilingualTranscript(rawTranscript);
  if (!normalized) {
    return {
      type: 'RETRY',
      spokenReply: buildNonFinancialReply(ctx.language),
      toast: 'Could not hear anything. Please try again.',
    };
  }

  // 1. If we already have pending or clarification, let existing state machine handle Yes/No/Selection
  if (ctx.pending || ctx.clarification) {
    return classifyAndProcessVoice(normalized, ctx);
  }

  // 2. Check for multi-item BILLING command (e.g. "Ramesh ne do kilo chawal, ek kilo cheeni aur ek litre tel liya" or "Ram took 5k aata")
  const billItems = extractBillItemsFromText(rawTranscript);
  const hasExplicitRupeeWords = /\b(rupaye|rupees|rs|inr|udhaar|udhar|credit|paid|payment)\b|रुपये|रुपए|उधार|ರೂಪಾಯಿ/i.test(normalized);
  if (
    billItems.length >= 2 ||
    (billItems.length === 1 &&
      (/\b(\d+\s*k|kilo|kg|litre|liter|gram|pack|dozen)\b|किलो|लीटर|ಕೆಜಿ/i.test(normalized) ||
        !hasExplicitRupeeWords))
  ) {
    return resolveBillingCustomer(normalized, billItems, ctx);
  }

  // 3. Marathi, Kannada & extended Hindi phrasing normalization before delegating to base classifier
  let adapted = normalized;
  if (MARATHI_PAYMENT_RE.test(adapted) || KANNADA_EXTRA_PAYMENT_RE.test(adapted)) {
    adapted = `${adapted} paid`;
  } else if (MARATHI_CREDIT_RE.test(adapted) || KANNADA_EXTRA_CREDIT_RE.test(adapted)) {
    adapted = `${adapted} udhaar liya`;
  } else if (MARATHI_BALANCE_RE.test(adapted)) {
    adapted = `${adapted} kitna baaki`;
  } else if (HINDI_EXTRA_PAYMENT_RE.test(adapted)) {
    adapted = `${adapted} paid`;
  } else if (HINDI_EXTRA_CREDIT_RE.test(adapted)) {
    adapted = `${adapted} udhaar liya`;
  }

  const baseResult = classifyAndProcessVoice(adapted, ctx);

  // Localize spoken replies in the selected UI language
  if (baseResult.type === 'SHOW_CONFIRMATION') {
    const reply =
      baseResult.pending.kind === 'credit'
        ? buildCreditConfirmReply(ctx.language, baseResult.pending.customerName, baseResult.pending.amountPaise)
        : buildPaymentConfirmReply(ctx.language, baseResult.pending.customerName, baseResult.pending.amountPaise);
    return { ...baseResult, spokenReply: reply };
  }
  if (baseResult.type === 'BALANCE_RESULT') {
    return {
      ...baseResult,
      spokenReply: buildBalanceReply(ctx.language, baseResult.customer.name, baseResult.customer.balancePaise),
    };
  }
  if (baseResult.type === 'RETRY') {
    return {
      ...baseResult,
      spokenReply: buildNonFinancialReply(ctx.language),
    };
  }

  return baseResult;
}

/**
 * Full AI voice pipeline:
 * 1. Language detection
 * 2. Local Qwen2.5-0.5B-Instruct (when enabled & backend online)
 * 3. Authoritative deterministic fallback & financial validation
 */
export async function processVoiceWithAI(
  rawTranscript: string,
  ctx: AIVoiceContext,
): Promise<{
  action: AIVoiceAction;
  detectedLanguage: string;
  usedLLM: boolean;
  modelName: string;
}> {
  const detected = detectLanguageFromTranscript(rawTranscript, ctx.language);

  // Fast path for active confirmation/clarification or offline mode
  if (ctx.pending || ctx.clarification || !ctx.useLocalLLM || !ctx.aiBackendUrl) {
    return {
      action: processVoiceDeterministic(rawTranscript, ctx),
      detectedLanguage: detected.language,
      usedLLM: false,
      modelName: 'Deterministic Multilingual Engine',
    };
  }

  const llmResp = await queryLocalLLM({
    backendUrl: ctx.aiBackendUrl,
    transcript: rawTranscript,
    language: ctx.language,
    customerNames: ctx.customers.map((c) => c.name),
    productNames: ctx.products.filter((p) => p.active).map((p) => p.name),
  });

  if (!llmResp.ok) {
    return {
      action: processVoiceDeterministic(rawTranscript, ctx),
      detectedLanguage: detected.language,
      usedLLM: false,
      modelName: 'Deterministic Fallback',
    };
  }

  const parsed = llmResp.result;
  if (!parsed.isFinancial || parsed.intent === 'NON_FINANCIAL') {
    return {
      action: {
        type: 'RETRY',
        spokenReply: buildNonFinancialReply(ctx.language),
        toast: 'Ignored non-financial speech.',
      },
      detectedLanguage: parsed.detectedLanguage || detected.language,
      usedLLM: true,
      modelName: llmResp.model,
    };
  }

  // If LLM detected BILLING with items, route to strict billing draft resolver
  if (parsed.intent === 'BILLING' && parsed.items.length > 0) {
    return {
      action: resolveBillingCustomer(rawTranscript, parsed.items, ctx, parsed.customerName),
      detectedLanguage: parsed.detectedLanguage || detected.language,
      usedLLM: true,
      modelName: llmResp.model,
    };
  }

  // For NEW_CREDIT / PAYMENT / BALANCE / ADVISOR, cross-verify with deterministic engine
  // so strict customer identity, ambiguity, and integer paise rules are never bypassed.
  const detAction = processVoiceDeterministic(rawTranscript, ctx);
  if (detAction.type !== 'RETRY') {
    return {
      action: detAction,
      detectedLanguage: parsed.detectedLanguage || detected.language,
      usedLLM: true,
      modelName: llmResp.model,
    };
  }

  // If deterministic parser missed a natural phrasing that Qwen understood cleanly:
  if (
    (parsed.intent === 'NEW_CREDIT' || parsed.intent === 'PAYMENT') &&
    parsed.customerName &&
    parsed.amountRupees &&
    parsed.amountRupees > 0
  ) {
    const match = matchCustomerFromText(parsed.customerName, ctx.customers);
    const kind = parsed.intent === 'PAYMENT' ? 'payment' : 'credit';
    const amountPaise = toPaise(parsed.amountRupees);

    if (match.status === 'matched') {
      const reply =
        kind === 'credit'
          ? buildCreditConfirmReply(ctx.language, match.customer.name, amountPaise)
          : buildPaymentConfirmReply(ctx.language, match.customer.name, amountPaise);
      return {
        action: {
          type: 'SHOW_CONFIRMATION',
          pending: {
            kind,
            customerName: match.customer.name,
            customerId: match.customer.id,
            isNewCustomer: false,
            amountPaise,
            note: kind === 'credit' ? 'Udhaar via Voice AI' : 'Payment via Voice AI',
            transcript: rawTranscript,
            idempotencyKey: `${match.customer.id}:${kind}:${amountPaise}:${Date.now()}`,
          },
          spokenReply: reply,
        },
        detectedLanguage: parsed.detectedLanguage || detected.language,
        usedLLM: true,
        modelName: llmResp.model,
      };
    }

    if (match.status === 'unknown' && match.extractedName) {
      return {
        action: {
          type: 'ASK_CLARIFICATION',
          clarification: {
            type: 'confirm_new_customer',
            intent: kind,
            customerName: match.extractedName,
            amountPaise,
            transcript: rawTranscript,
          },
          spokenReply: `${match.extractedName} is not in your customer list. Create new customer?`,
          toast: `New customer "${match.extractedName}" detected. Confirm to create.`,
        },
        detectedLanguage: parsed.detectedLanguage || detected.language,
        usedLLM: true,
        modelName: llmResp.model,
      };
    }
  }

  return {
    action: detAction,
    detectedLanguage: parsed.detectedLanguage || detected.language,
    usedLLM: true,
    modelName: llmResp.model,
  };
}
