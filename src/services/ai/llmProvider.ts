import type { ExtractedBillItem, LanguageCode } from '../../types';

export type LLMUnderstandResult = {
  isFinancial: boolean;
  intent:
    | 'NEW_CREDIT'
    | 'PAYMENT'
    | 'BALANCE'
    | 'CREDIT_ADVICE'
    | 'BILLING'
    | 'CREATE_CUSTOMER'
    | 'SUMMARY'
    | 'RESTOCK'
    | 'NON_FINANCIAL';
  detectedLanguage: string;
  customerName: string | null;
  amountRupees: number | null;
  paymentAmountRupees: number | null;
  items: ExtractedBillItem[];
  relativeDateText: string | null;
  confidence: number;
  needsClarification: boolean;
  clarificationReason: string | null;
};

export type LLMResponse =
  | { ok: true; result: LLMUnderstandResult; model: string; latencyMs: number }
  | { ok: false; fallbackRequired: true; error: string };

export async function queryLocalLLM(params: {
  backendUrl: string;
  transcript: string;
  language: LanguageCode;
  customerNames: string[];
  productNames: string[];
  timeoutMs?: number;
}): Promise<LLMResponse> {
  const cleanUrl = params.backendUrl.replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 15000);

  try {
    const resp = await fetch(`${cleanUrl}/api/ai/understand`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        transcript: params.transcript,
        language: params.language,
        customerNames: params.customerNames,
        productNames: params.productNames,
      }),
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return { ok: false, fallbackRequired: true, error: `HTTP ${resp.status}` };
    }
    const json = await resp.json();
    if (!json.ok || json.fallbackRequired || !json.result) {
      return {
        ok: false,
        fallbackRequired: true,
        error: json.error || 'LLM fallback triggered',
      };
    }
    return {
      ok: true,
      result: json.result as LLMUnderstandResult,
      model: String(json.model || 'qwen2.5:0.5b (0.49B)'),
      latencyMs: Number(json.latencyMs || 0),
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      fallbackRequired: true,
      error: err instanceof Error ? err.message : 'LLM unreachable',
    };
  }
}
