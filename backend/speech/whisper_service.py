"""
Whisper Small (244M parameters) local speech-to-text service using faster-whisper.
- Supports Hindi (hi), Kannada (kn), Marathi (mr), English (en), and Hinglish/mixed.
- Preserves original spoken language (task="transcribe", never translates).
- Decodes audio via PyAV (compatible with PyAV 19+) into 16kHz mono float32 numpy array.
- Caches model weights locally so they are not re-downloaded on every startup.
"""
from __future__ import annotations

import os
import tempfile
import time
from pathlib import Path
from typing import Any, Optional

import numpy as np

SUPPORTED_LANG_MAP = {
    "Hindi": "hi",
    "Kannada": "kn",
    "Marathi": "mr",
    "English": "en",
    "hi-IN": "hi",
    "kn-IN": "kn",
    "mr-IN": "mr",
    "en-IN": "en",
    "hi": "hi",
    "kn": "kn",
    "mr": "mr",
    "en": "en",
}

DEFAULT_MODEL_DIR = Path(__file__).resolve().parent.parent / "models" / "whisper"


def decode_audio_16k_mono(file_path: str) -> np.ndarray:
    """Decodes any browser/audio file (webm, ogg, mp3, wav) into 16kHz mono float32 PCM."""
    import av  # type: ignore

    resampler = av.AudioResampler(format="flt", layout="mono", rate=16000)
    chunks: list[np.ndarray] = []
    with av.open(file_path) as container:
        audio_stream = next((s for s in container.streams if s.type == "audio"), None)
        if audio_stream is None:
            raise ValueError("No audio stream found in recording.")
        for frame in container.decode(audio_stream):
            for resampled in resampler.resample(frame):
                arr = resampled.to_ndarray()
                chunks.append(arr.reshape(-1))
        for resampled in resampler.resample(None):
            arr = resampled.to_ndarray()
            chunks.append(arr.reshape(-1))

    if not chunks:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(chunks).astype(np.float32)


class WhisperSpeechService:
    def __init__(self, model_size: str = "small", model_dir: Optional[Path] = None) -> None:
        self.model_size = model_size
        self.parameter_count = "244M"
        self.model_dir = model_dir or DEFAULT_MODEL_DIR
        self.model_dir.mkdir(parents=True, exist_ok=True)
        self._model: Any = None
        self._device: str = "cpu"
        self._compute_type: str = "int8"
        self._load_error: Optional[str] = None

    def _detect_device(self) -> tuple[str, str]:
        try:
            import ctranslate2  # type: ignore

            if ctranslate2.get_cuda_device_count() > 0:
                return "cuda", "float16"
        except Exception:
            pass
        return "cpu", "int8"

    def _load_cpu_fallback(self) -> bool:
        try:
            from faster_whisper import WhisperModel  # type: ignore

            self._device, self._compute_type = "cpu", "int8"
            self._model = WhisperModel(
                self.model_size,
                device="cpu",
                compute_type="int8",
                download_root=str(self.model_dir),
            )
            self._load_error = None
            return True
        except Exception as exc:
            self._load_error = str(exc)
            return False

    def ensure_loaded(self) -> bool:
        if self._model is not None:
            return True
        try:
            from faster_whisper import WhisperModel  # type: ignore

            self._device, self._compute_type = self._detect_device()
            self._model = WhisperModel(
                self.model_size,
                device=self._device,
                compute_type=self._compute_type,
                download_root=str(self.model_dir),
            )
            self._load_error = None
            return True
        except Exception as exc:
            if self._device == "cuda":
                return self._load_cpu_fallback()
            self._load_error = str(exc)
            return False

    def status(self) -> dict[str, Any]:
        return {
            "model": f"openai/whisper-{self.model_size}",
            "backend": "faster-whisper",
            "parameters": self.parameter_count,
            "loaded": self._model is not None,
            "device": self._device,
            "computeType": self._compute_type,
            "cacheDir": str(self.model_dir),
            "error": self._load_error,
        }

    def transcribe_bytes(
        self,
        audio_bytes: bytes,
        language: Optional[str] = None,
        suffix: str = ".webm",
        initial_prompt: Optional[str] = None,
    ) -> dict[str, Any]:
        if not audio_bytes or len(audio_bytes) < 256:
            return {
                "ok": False,
                "error": "Audio buffer is empty or too short.",
                "transcript": "",
                "language": language or "unknown",
                "confidence": 0.0,
            }

        if not self.ensure_loaded():
            return {
                "ok": False,
                "error": f"Whisper model unavailable: {self._load_error}",
                "transcript": "",
                "language": language or "unknown",
                "confidence": 0.0,
            }

        lang_code = SUPPORTED_LANG_MAP.get(language or "", None)
        lang_prompts = {
            "hi": "रमेश, राजू, सुरेश, प्रिया, लक्ष्मी, उधार, रुपये, चावल, चीनी, तेल, आटा, दाल, दूध, नमक, लौटाए, वापस किए, बाकी है, किलो, लीटर।",
            "kn": "ರಮೇಶ್, ರಾಜು, ಸುರೇಶ್, ಲಕ್ಷ್ಮಿ, ಉದ್ರಿ, ಸಾಲ, ರೂಪಾಯಿ, ಅಕ್ಕಿ, ಸಕ್ಕರೆ, ಎಣ್ಣೆ, ಬೇಳೆ, ಹಾಲು, ಬಾಕಿ, ಎಷ್ಟು, ಕೊಟ್ಟರು, ಕಿಲೋ, ಲೀಟರ್.",
            "mr": "रमेश, राजू, सुरेश, प्रिया, उधार, रुपये, तांदूळ, साखर, तेल, पीठ, डाळ, दूध, मीठ, परत दिले, बाकी आहे, किलो, लिटर.",
            "en": "Ramesh, Raju, Suresh, Priya, Lakshmi, credit, payment, balance, rupees, rice, sugar, oil, flour, dal, milk, kg, litre.",
        }
        domain_prompt = initial_prompt or lang_prompts.get(lang_code or "hi", lang_prompts["hi"])

        t0 = time.perf_counter()
        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(audio_bytes)
                tmp_path = tmp.name

            audio_pcm = decode_audio_16k_mono(tmp_path)
            if audio_pcm.size < 1600:
                return {
                    "ok": False,
                    "error": "Audio recording was too short or silent.",
                    "transcript": "",
                    "language": lang_code or "unknown",
                    "confidence": 0.0,
                }

            try:
                segments, info = self._model.transcribe(
                    audio_pcm,
                    language=lang_code,
                    task="transcribe",
                    beam_size=5,
                    vad_filter=False,
                    initial_prompt=domain_prompt,
                )
                seg_list = list(segments)
            except Exception as cuda_exc:
                # If CUDA runtime DLLs (cublas/cudnn) are missing on Windows, auto-switch to CPU int8
                if self._device == "cuda" and self._load_cpu_fallback():
                    segments, info = self._model.transcribe(
                        audio_pcm,
                        language=lang_code,
                        task="transcribe",
                        beam_size=5,
                        vad_filter=False,
                        initial_prompt=domain_prompt,
                    )
                    seg_list = list(segments)
                else:
                    raise cuda_exc

            transcript = " ".join(seg.text.strip() for seg in seg_list if seg.text.strip()).strip()

            if seg_list:
                avg_logprob = sum(getattr(s, "avg_logprob", -0.5) for s in seg_list) / len(seg_list)
                no_speech = sum(getattr(s, "no_speech_prob", 0.0) for s in seg_list) / len(seg_list)
                confidence = max(0.0, min(1.0, (1.0 + avg_logprob / 2.0) * (1.0 - no_speech * 0.5)))
            else:
                confidence = 0.0

            latency_ms = round((time.perf_counter() - t0) * 1000, 1)
            return {
                "ok": True,
                "transcript": transcript,
                "language": getattr(info, "language", lang_code or "unknown"),
                "languageProbability": round(float(getattr(info, "language_probability", 0.0)), 3),
                "confidence": round(confidence, 3),
                "durationSec": round(float(getattr(info, "duration", 0.0)), 2),
                "latencyMs": latency_ms,
                "model": f"whisper-{self.model_size} ({self.parameter_count})",
                "device": self._device,
            }
        except Exception as exc:
            return {
                "ok": False,
                "error": str(exc),
                "transcript": "",
                "language": lang_code or "unknown",
                "confidence": 0.0,
            }
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
