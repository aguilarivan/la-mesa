"""Motores de voz. Cada uno se importa recién cuando hace falta, así el
servicio arranca aunque falte alguno y /health explica qué instalar."""

from __future__ import annotations

import importlib.util
import io
import logging
import threading
import wave
from pathlib import Path
from typing import Any

from .config import Settings

logger = logging.getLogger("la-mesa")
INSTALL_HINT = "Ejecutá «npm run ai:instalar»."


class EngineError(Exception):
    """Error con un mensaje para el estudiante y el código HTTP que corresponde."""

    def __init__(self, message: str, status: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status = status


def installed(module: str) -> bool:
    return importlib.util.find_spec(module) is not None


class WhisperEngine:
    """Voz a texto local con faster-whisper. El modelo se descarga la primera vez."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._model: Any = None
        self._lock = threading.Lock()

    def status(self) -> dict[str, Any]:
        if not installed("faster_whisper"):
            return {"available": False, "reason": f"Falta faster-whisper. {INSTALL_HINT}"}
        return {"available": True, "detail": f"modelo {self.settings.whisper_model}"}

    def transcribe(self, audio: bytes, language: str, prompt: str | None) -> str:
        if not installed("faster_whisper"):
            raise EngineError(f"Falta faster-whisper. {INSTALL_HINT}", 503)
        # Un modelo atiende de a una transcripción: así no se reparte la CPU.
        with self._lock:
            model = self._load()
            try:
                segments, _info = model.transcribe(
                    io.BytesIO(audio),
                    language=language,
                    initial_prompt=prompt or None,
                    vad_filter=True,
                    beam_size=5,
                )
                return " ".join(segment.text.strip() for segment in segments).strip()
            except Exception as error:
                logger.exception("Whisper no pudo transcribir")
                raise EngineError("No pude entender el audio. Probá grabar de nuevo.", 422) from error

    def _load(self) -> Any:
        if self._model is None:
            from faster_whisper import WhisperModel

            try:
                self._model = WhisperModel(
                    self.settings.whisper_model,
                    device=self.settings.whisper_device,
                    compute_type=self.settings.whisper_compute_type,
                )
            except Exception as error:
                logger.exception("No se pudo cargar Whisper")
                raise EngineError(
                    f"No se pudo cargar el modelo «{self.settings.whisper_model}» de Whisper. "
                    "La primera vez hace falta internet para descargarlo.",
                    503,
                ) from error
        return self._model


class EdgeEngine:
    """Texto a voz con Edge TTS: gratis y de buena calidad, pero el texto viaja a Microsoft."""

    def status(self) -> dict[str, Any]:
        if not installed("edge_tts"):
            return {"available": False, "reason": f"Falta edge-tts. {INSTALL_HINT}"}
        return {"available": True, "detail": "necesita internet"}

    async def synthesize(self, text: str, voice: str, rate: str, pitch: str) -> bytes:
        if not installed("edge_tts"):
            raise EngineError(f"Falta edge-tts. {INSTALL_HINT}", 503)
        import edge_tts

        audio = bytearray()
        try:
            communicate = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
            async for chunk in communicate.stream():
                if chunk["type"] == "audio":
                    audio.extend(chunk["data"])
        except Exception as error:
            logger.exception("Edge TTS falló")
            raise EngineError("No se pudo usar Edge TTS. Revisá tu conexión a internet.") from error
        if not audio:
            raise EngineError("Edge TTS no devolvió audio.")
        return bytes(audio)


class PiperEngine:
    """Texto a voz local con Piper. Las voces (.onnx) van en ai-service/voices/."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._voices: dict[Path, Any] = {}
        self._lock = threading.Lock()

    def default_voice(self) -> Path:
        configured = self.settings.piper_voice
        if configured.endswith(".onnx"):
            return Path(configured)
        return self.settings.voices_dir / f"{configured}.onnx"

    def voice_path(self, name: str | None) -> Path:
        """La voz del personaje si está descargada; si no, la voz por defecto."""
        if name:
            candidate = (self.settings.voices_dir / f"{name}.onnx").resolve()
            if candidate.parent == self.settings.voices_dir.resolve() and candidate.exists():
                return candidate
        return self.default_voice()

    def status(self) -> dict[str, Any]:
        if not installed("piper_tts"):
            return {"available": False, "reason": f"Falta piper-tts. {INSTALL_HINT}"}
        voice = self.default_voice()
        if not voice.exists():
            return {
                "available": False,
                "reason": f"Falta la voz {voice.stem} de Piper. Descargala con «npm run ai:voz».",
            }
        return {"available": True, "detail": voice.stem}

    def synthesize(self, text: str, voice: str | None, length_scale: float, speaker: int | None) -> bytes:
        status = self.status()
        if not status["available"]:
            raise EngineError(status["reason"], 503)
        from piper_tts import SynthesisConfig

        path = self.voice_path(voice)
        with self._lock:
            model = self._voices.get(path)
            if model is None:
                model = self._load(path)
            # Solo las voces con varios hablantes aceptan speaker_id.
            speaker_id = speaker if model.config.num_speakers > 1 else None
            buffer = io.BytesIO()
            try:
                with wave.open(buffer, "wb") as wav:
                    model.synthesize_wav(
                        text,
                        wav,
                        syn_config=SynthesisConfig(length_scale=length_scale, speaker_id=speaker_id),
                    )
            except Exception as error:
                logger.exception("Piper falló")
                raise EngineError("Piper no pudo generar el audio.") from error
        return buffer.getvalue()

    def _load(self, path: Path) -> Any:
        from piper_tts import PiperVoice

        try:
            model = PiperVoice.load(path)
        except Exception as error:
            logger.exception("No se pudo cargar la voz de Piper")
            raise EngineError(f"No se pudo cargar la voz {path.name} de Piper.", 503) from error
        self._voices[path] = model
        return model
