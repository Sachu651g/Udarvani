"""
Qwen2.5-0.5B-Instruct (0.49B parameters) local context-understanding service via Ollama.
- Extracts structured JSON for Indian kirana intents across Hindi, Kannada, Marathi, English, Hinglish.
- Never writes to database directly; output is always passed through financial_validator.py.
"""
from __future__ import annotations

import json
import os
import re
import time
from typing import Any, Optional

import httpx

OLLAMA_BASE_URL = os.environ.get("UDARWANI_OLLAMA_URL", "http://127.0.0.1:11434")
DEFAULT_LLM_MODEL = os.environ.get("UDARWANI_LLM_MODEL", "qwen2.5:1.5b")

SYSTEM_PROMPT = """You are Udarwani AI, a strict JSON extractor for an Indian Kirana shop's udhaar (credit) and POS billing system.
Supported languages: Hindi, Kannada, Marathi, English, Hinglish.
Analyze the shopkeeper's spoken transcript and return ONLY a single valid JSON object with these exact keys:
{
  "isFinancial": boolean,
  "intent": "NEW_CREDIT" | "PAYMENT" | "BALANCE" | "CREDIT_ADVICE" | "BILLING" | "CREATE_CUSTOMER" | "SUMMARY" | "RESTOCK" | "NON_FINANCIAL",
  "detectedLanguage": "Hindi" | "Kannada" | "Marathi" | "English" | "Hinglish",
  "customerName": string or null,
  "amountRupees": number or null,
  "paymentAmountRupees": number or null,
  "items": [{"name": string, "quantity": number, "unit": string}],
  "relativeDateText": string or null,
  "confidence": number
}

Strict Intent Rules:
- NEW_CREDIT: customer took goods on credit / shopkeeper wrote udhaar (udhaar liya, samaan diya, likh do, ಉದ್ರಿ, ಸಾಲ, उधार घेतले, credit). items MUST be [] unless physical grocery items with quantities are explicitly spoken.
- PAYMENT: customer paid back / returned money (lautaye, wapas kiye, chuka diye, de diye, jama, ಕೊಟ್ಟರು, ವಾಪಸ್, परत दिले, paid, received). Do NOT classify repayments as NEW_CREDIT.
- BALANCE: asking how much is due (kitna baaki, balance, ಎಷ್ಟು ಬಾಕಿ, किती बाकी).
- CREDIT_ADVICE: asking whether to give more credit (aur udhaar de sakta hoon).
- BILLING: ONLY when physical grocery items with quantities/units are explicitly spoken (e.g. 2 kg rice, 1 litre oil). Otherwise items MUST be [].
- NON_FINANCIAL: casual chatter, weather, greetings. Set isFinancial=false.
- Never invent amounts, prices, or items not explicitly present in the transcript.
- Output ONLY raw JSON."""


class QwenContextService:
    def __init__(
        self,
        model_name: str = DEFAULT_LLM_MODEL,
        ollama_url: str = OLLAMA_BASE_URL,
        timeout_sec: float = 25.0,
    ) -> None:
        self.model_name = model_name
        self.parameter_count = "1.54B" if "1.5b" in model_name else "0.49B"
        self.ollama_url = ollama_url.rstrip("/")
        self.timeout_sec = timeout_sec

    async def check_health(self) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                resp = await client.get(f"{self.ollama_url}/api/tags")
                if resp.status_code != 200:
                    return {
                        "available": False,
                        "model": self.model_name,
                        "parameters": self.parameter_count,
                        "error": f"Ollama HTTP {resp.status_code}",
                    }
                models = [m.get("name", "") for m in resp.json().get("models", [])]
                has_model = any(
                    m == self.model_name or m.startswith(self.model_name.split(":")[0])
                    for m in models
                )
                return {
                    "available": has_model,
                    "model": self.model_name,
                    "parameters": self.parameter_count,
                    "installedModels": models,
                    "error": None if has_model else f"Model {self.model_name} not pulled in Ollama",
                }
        except Exception as exc:
            return {
                "available": False,
                "model": self.model_name,
                "parameters": self.parameter_count,
                "error": str(exc),
            }

    async def understand(
        self,
        transcript: str,
        language_hint: str = "Hindi",
        customer_names: Optional[list[str]] = None,
        product_names: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        t0 = time.perf_counter()
        context_parts = [f"Selected UI language: {language_hint}"]
        if customer_names:
            context_parts.append(f"Known customers: {', '.join(customer_names[:30])}")
        if product_names:
            context_parts.append(f"Known products: {', '.join(product_names[:30])}")
        context_parts.append(f"Transcript: \"{transcript}\"")

        payload = {
            "model": self.model_name,
            "stream": False,
            "format": "json",
            "keep_alive": "30m",
            "options": {"temperature": 0.0, "num_predict": 220, "num_gpu": 0, "num_ctx": 1024},
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": "\n".join(context_parts)},
            ],
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout_sec) as client:
                resp = await client.post(f"{self.ollama_url}/api/chat", json=payload)
                resp.raise_for_status()
                raw_content = resp.json().get("message", {}).get("content", "").strip()
                parsed = self._parse_json_safe(raw_content)
                latency_ms = round((time.perf_counter() - t0) * 1000, 1)
                if parsed is None:
                    return {
                        "ok": False,
                        "error": "LLM returned non-JSON output",
                        "raw": raw_content,
                        "latencyMs": latency_ms,
                        "model": f"{self.model_name} ({self.parameter_count})",
                    }
                return {
                    "ok": True,
                    "parsed": parsed,
                    "latencyMs": latency_ms,
                    "model": f"{self.model_name} ({self.parameter_count})",
                }
        except Exception as exc:
            return {
                "ok": False,
                "error": f"{type(exc).__name__}: {exc}",
                "latencyMs": round((time.perf_counter() - t0) * 1000, 1),
                "model": f"{self.model_name} ({self.parameter_count})",
            }

    @staticmethod
    def _parse_json_safe(text: str) -> Optional[dict[str, Any]]:
        if not text:
            return None
        try:
            obj = json.loads(text)
            return obj if isinstance(obj, dict) else None
        except json.JSONDecodeError:
            match = re.search(r"\{.*\}", text, re.DOTALL)
            if match:
                try:
                    obj = json.loads(match.group(0))
                    return obj if isinstance(obj, dict) else None
                except json.JSONDecodeError:
                    return None
            return None
