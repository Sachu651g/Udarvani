"""
Udarwani V3 AI Backend (FastAPI)
- /health: Reports Whisper Small (244M) + Qwen2.5-0.5B-Instruct (0.49B) readiness
- /api/speech/transcribe: Real microphone audio -> Whisper Small multilingual STT
- /api/ai/understand: Transcript -> Qwen2.5-0.5B-Instruct -> Financial Validator -> Structured JSON
"""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from llm.qwen_service import QwenContextService
from speech.tts_service import synthesize_speech_mp3
from speech.whisper_service import WhisperSpeechService
from validation.financial_validator import validate_llm_understanding

app = FastAPI(title="Udarwani V3 Multilingual AI Engine", version="3.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

whisper_service = WhisperSpeechService(model_size="small")
qwen_service = QwenContextService()


class UnderstandRequest(BaseModel):
    transcript: str
    language: str = "Hindi"
    customerNames: list[str] = Field(default_factory=list)
    productNames: list[str] = Field(default_factory=list)


class TTSRequest(BaseModel):
    text: str
    language: str = "Hindi"


@app.on_event("startup")
async def startup_warmup():
    # Pre-load Whisper Small (244M) in background so first mic recording is instant
    asyncio.create_task(asyncio.to_thread(whisper_service.ensure_loaded))


@app.get("/health")
async def health():
    llm_health = await qwen_service.check_health()
    return {
        "status": "ok",
        "service": "udarwani-v3-ai",
        "speech": whisper_service.status(),
        "llm": llm_health,
        "supportedLanguages": ["hi-IN", "kn-IN", "mr-IN", "en-IN"],
    }


@app.post("/api/speech/warmup")
async def warmup_whisper():
    loaded = whisper_service.ensure_loaded()
    return {"ok": loaded, "speech": whisper_service.status()}


@app.post("/api/speech/transcribe")
async def transcribe_audio(
    file: UploadFile = File(...),
    language: Optional[str] = Form(default=None),
    prompt: Optional[str] = Form(default=None),
):
    audio_bytes = await file.read()
    suffix = Path(file.filename or "audio.webm").suffix or ".webm"
    result = whisper_service.transcribe_bytes(
        audio_bytes=audio_bytes,
        language=language,
        suffix=suffix,
        initial_prompt=prompt,
    )
    return result


@app.post("/api/speech/tts")
async def text_to_speech(req: TTSRequest):
    audio_bytes = await synthesize_speech_mp3(req.text, req.language)
    if not audio_bytes:
        return Response(status_code=503, content="TTS synthesis unavailable")
    return Response(content=audio_bytes, media_type="audio/mpeg")


@app.post("/api/ai/understand")
async def understand_transcript(req: UnderstandRequest):
    llm_res = await qwen_service.understand(
        transcript=req.transcript,
        language_hint=req.language,
        customer_names=req.customerNames,
        product_names=req.productNames,
    )
    if not llm_res.get("ok"):
        return {
            "ok": False,
            "fallbackRequired": True,
            "error": llm_res.get("error"),
            "latencyMs": llm_res.get("latencyMs"),
            "model": llm_res.get("model"),
        }

    validated = validate_llm_understanding(req.transcript, llm_res["parsed"])
    return {
        "ok": True,
        "fallbackRequired": False,
        "result": validated,
        "latencyMs": llm_res.get("latencyMs"),
        "model": llm_res.get("model"),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
