"""
Authoritative financial validation layer.
The LLM NEVER writes financial records directly; every AI output is validated,
sanitized, and cross-checked here before reaching the frontend ledger/billing engine.
"""
from __future__ import annotations

import re
from typing import Any, Optional

VALID_INTENTS = {
    "NEW_CREDIT",
    "PAYMENT",
    "BALANCE",
    "CREDIT_ADVICE",
    "BILLING",
    "CREATE_CUSTOMER",
    "SUMMARY",
    "RESTOCK",
    "NON_FINANCIAL",
}

NON_FINANCIAL_PATTERNS = [
    re.compile(r"\b(weather|mausam|hello|hi|good morning|good night|kaise ho|kya haal|namaste)\b", re.I),
    re.compile(r"(मौसम|नमस्ते|कैसे हो|चलो घर)"),
    re.compile(r"(ಹವಾಮಾನ|ನಮಸ್ಕಾರ|ಹೇಗಿದ್ದೀರಾ)"),
    re.compile(r"(हवामान|नमस्कार|कसे आहात)"),
]


def validate_indian_phone(phone: str) -> tuple[bool, str]:
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) == 10 and digits[0] in {"6", "7", "8", "9"}:
        return True, digits
    return False, digits


def validate_llm_understanding(
    transcript: str,
    llm_parsed: dict[str, Any],
) -> dict[str, Any]:
    clean_transcript = (transcript or "").strip()
    if not clean_transcript or len(clean_transcript) < 2:
        return {
            "isFinancial": False,
            "intent": "NON_FINANCIAL",
            "confidence": 0.0,
            "needsClarification": True,
            "clarificationReason": "Empty or noisy transcript.",
        }

    # Explicit non-financial guard
    for pat in NON_FINANCIAL_PATTERNS:
        if pat.search(clean_transcript) and not re.search(r"\d", clean_transcript):
            return {
                "isFinancial": False,
                "intent": "NON_FINANCIAL",
                "detectedLanguage": llm_parsed.get("detectedLanguage", "English"),
                "customerName": None,
                "amountRupees": None,
                "paymentAmountRupees": None,
                "items": [],
                "relativeDateText": None,
                "confidence": 0.9,
                "needsClarification": False,
                "clarificationReason": None,
            }

    intent = str(llm_parsed.get("intent", "NON_FINANCIAL")).upper()
    if intent not in VALID_INTENTS:
        intent = "NON_FINANCIAL"

    is_financial = bool(llm_parsed.get("isFinancial", intent != "NON_FINANCIAL"))
    if intent == "NON_FINANCIAL":
        is_financial = False

    customer_name: Optional[str] = llm_parsed.get("customerName")
    if isinstance(customer_name, str):
        customer_name = re.sub(r"\s+", " ", customer_name).strip()
        if not customer_name or customer_name.lower() in {"null", "none", "unknown", "customer"}:
            customer_name = None
    else:
        customer_name = None

    amount_rupees = _safe_positive_float(llm_parsed.get("amountRupees"))
    payment_rupees = _safe_positive_float(llm_parsed.get("paymentAmountRupees"))

    # Cap unrealistic hallucinated amounts (> ₹10,00,000 in a kirana transaction)
    if amount_rupees is not None and amount_rupees > 1_000_000:
        amount_rupees = None
    if payment_rupees is not None and payment_rupees > 1_000_000:
        payment_rupees = None

    raw_items = llm_parsed.get("items") or []
    clean_items: list[dict[str, Any]] = []
    if isinstance(raw_items, list):
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            name = str(item.get("name") or "").strip()
            qty = _safe_positive_float(item.get("quantity"))
            unit = str(item.get("unit") or "pcs").strip().lower()
            if name and qty is not None and qty <= 1000:
                clean_items.append({"name": name, "quantity": qty, "unit": unit})

    confidence = float(llm_parsed.get("confidence", 0.5) or 0.5)
    confidence = max(0.0, min(1.0, confidence))

    needs_clarification = False
    clarification_reason = None

    if intent in {"NEW_CREDIT", "PAYMENT"} and amount_rupees is None:
        needs_clarification = True
        clarification_reason = "missing_amount"
    elif intent in {"NEW_CREDIT", "PAYMENT", "BALANCE", "CREDIT_ADVICE", "BILLING"} and not customer_name:
        needs_clarification = True
        clarification_reason = "missing_customer"
    elif intent == "BILLING" and len(clean_items) == 0:
        needs_clarification = True
        clarification_reason = "missing_items"

    return {
        "isFinancial": is_financial,
        "intent": intent,
        "detectedLanguage": llm_parsed.get("detectedLanguage", "Hindi"),
        "customerName": customer_name,
        "amountRupees": amount_rupees,
        "paymentAmountRupees": payment_rupees,
        "items": clean_items,
        "relativeDateText": llm_parsed.get("relativeDateText"),
        "confidence": round(confidence, 3),
        "needsClarification": needs_clarification,
        "clarificationReason": clarification_reason,
    }


def _safe_positive_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        num = float(val)
        if num > 0 and num < 1e9:
            return round(num, 3)
    except (TypeError, ValueError):
        pass
    return None
