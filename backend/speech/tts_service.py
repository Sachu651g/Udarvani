"""
Neural Indian Text-to-Speech service using Microsoft Edge TTS (edge-tts).
Provides natural voices for Hindi, Kannada, Marathi, and English (India)
so all 4 languages speak reliably even when OS speech packs are missing.
"""
from __future__ import annotations

import io
from typing import Optional

VOICE_MAP = {
    "Hindi": "hi-IN-SwaraNeural",
    "Kannada": "kn-IN-SapnaNeural",
    "Marathi": "mr-IN-AarohiNeural",
    "English": "en-IN-NeerjaNeural",
    "hi-IN": "hi-IN-SwaraNeural",
    "kn-IN": "kn-IN-SapnaNeural",
    "mr-IN": "mr-IN-AarohiNeural",
    "en-IN": "en-IN-NeerjaNeural",
}


async def synthesize_speech_mp3(text: str, language: str = "Hindi") -> Optional[bytes]:
    clean = (text or "").strip()
    if not clean:
        return None
    try:
        import edge_tts  # type: ignore

        voice = VOICE_MAP.get(language, "hi-IN-SwaraNeural")
        communicate = edge_tts.Communicate(clean, voice)
        buf = io.BytesIO()
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                buf.write(chunk["data"])
        data = buf.getvalue()
        return data if len(data) > 0 else None
    except Exception:
        return None
