"""
Independent language benchmark for Qwen2.5-0.5B-Instruct across Hindi, Kannada, Marathi, and English.
Run: python backend/benchmark_languages.py
"""
from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from llm.qwen_service import QwenContextService
from validation.financial_validator import validate_llm_understanding

TEST_CASES = [
    # Hindi
    {"lang": "Hindi", "text": "Ramesh ne 400 ka udhaar liya", "expected_intent": "NEW_CREDIT", "expected_amount": 400},
    {"lang": "Hindi", "text": "Ramesh ne 400 rupaye lautaye", "expected_intent": "PAYMENT", "expected_amount": 400},
    {"lang": "Hindi", "text": "Ramesh ka kitna baaki hai?", "expected_intent": "BALANCE", "expected_amount": None},
    {"lang": "Hindi", "text": "Ramesh ne do kilo chawal aur ek kilo cheeni li hai", "expected_intent": "BILLING", "expected_amount": None},
    # Kannada
    {"lang": "Kannada", "text": "ರಮೇಶ್ 400 ರೂಪಾಯಿ ಉದ್ರಿ ತಗೊಂಡ", "expected_intent": "NEW_CREDIT", "expected_amount": 400},
    {"lang": "Kannada", "text": "ರಮೇಶ್ 400 ರೂಪಾಯಿ ಕೊಟ್ಟರು", "expected_intent": "PAYMENT", "expected_amount": 400},
    {"lang": "Kannada", "text": "ರಮೇಶ್ ಎಷ್ಟು ಬಾಕಿ ಇದೆ?", "expected_intent": "BALANCE", "expected_amount": None},
    # Marathi
    {"lang": "Marathi", "text": "रमेश ने 400 रुपये उधार घेतले", "expected_intent": "NEW_CREDIT", "expected_amount": 400},
    {"lang": "Marathi", "text": "रमेश ने 400 रुपये परत दिले", "expected_intent": "PAYMENT", "expected_amount": 400},
    {"lang": "Marathi", "text": "रमेश कडे किती बाकी आहे?", "expected_intent": "BALANCE", "expected_amount": None},
    # English
    {"lang": "English", "text": "Ramesh took 400 rupees on credit", "expected_intent": "NEW_CREDIT", "expected_amount": 400},
    {"lang": "English", "text": "Ramesh paid 400 rupees back", "expected_intent": "PAYMENT", "expected_amount": 400},
    {"lang": "English", "text": "How much is Ramesh balance?", "expected_intent": "BALANCE", "expected_amount": None},
]


async def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    svc = QwenContextService(timeout_sec=30.0)
    health = await svc.check_health()
    print("LLM Health:", json.dumps(health, indent=2))
    if not health.get("available"):
        print("Ollama model not ready. Exiting.")
        return

    by_lang: dict[str, dict[str, int]] = {}
    for case in TEST_CASES:
        lang = case["lang"]
        by_lang.setdefault(lang, {"total": 0, "passed": 0})
        by_lang[lang]["total"] += 1
        res = await svc.understand(case["text"], language_hint=lang, customer_names=["Ramesh Kumar", "Suresh Patil"])
        if res.get("ok"):
            val = validate_llm_understanding(case["text"], res["parsed"])
            intent_ok = val["intent"] == case["expected_intent"]
            amount_ok = (case["expected_amount"] is None) or (val["amountRupees"] == case["expected_amount"])
            ok = intent_ok and amount_ok
            if ok:
                by_lang[lang]["passed"] += 1
            print(f"[{lang}] {'PASS' if ok else 'FAIL'} | {case['text']} -> intent={val['intent']} amt={val['amountRupees']} items={val['items']} ({res['latencyMs']}ms)")
        else:
            print(f"[{lang}] ERROR | {case['text']} -> {res.get('error')}")

    print("\nSummary by language:")
    for lang, stats in by_lang.items():
        pct = round(100 * stats["passed"] / stats["total"], 1)
        print(f"  {lang}: {stats['passed']}/{stats['total']} ({pct}%)")


if __name__ == "__main__":
    asyncio.run(main())
