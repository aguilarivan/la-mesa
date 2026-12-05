"""Servicio local de voz de La Mesa.

Lo llama la API de NestJS, nunca el navegador:

- POST /stt: audio del micrófono → texto, con Whisper local.
- POST /tts: texto → audio, con Edge TTS (MP3) o Piper (WAV).
- GET /health: qué motores están listos y qué falta instalar.

La v2 sumará acá el RAG con LangChain.
"""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .config import Settings, load_settings
from .engines import EdgeEngine, EngineError, PiperEngine, WhisperEngine

MAX_AUDIO_BYTES = 10_000_000


class SpeechRequest(BaseModel):
    engine: Literal["edge", "piper"]
    text: str = Field(min_length=1, max_length=2400)
    voice: str | None = Field(default=None, max_length=80, pattern=r"^[A-Za-z0-9_.\-]+$")
    rate: str = Field(default="+0%", pattern=r"^[+-]\d{1,3}%$")
    pitch: str = Field(default="+0Hz", pattern=r"^[+-]\d{1,3}Hz$")
    length_scale: float = Field(default=1.0, gt=0.3, lt=3.0)
    speaker: int | None = Field(default=None, ge=0, le=1000)


def create_app(
    settings: Settings | None = None,
    whisper: WhisperEngine | None = None,
    edge: EdgeEngine | None = None,
    piper: PiperEngine | None = None,
) -> FastAPI:
    settings = settings or load_settings()
    whisper = whisper or WhisperEngine(settings)
    edge = edge or EdgeEngine()
    piper = piper or PiperEngine(settings)

    app = FastAPI(title="La Mesa · servicio de voz", docs_url=None, redoc_url=None)
    # Solo atiende pedidos dirigidos a esta computadora (evita DNS rebinding).
    # Sin CORS: el navegador no puede llamarlo desde otra página.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])

    @app.exception_handler(EngineError)
    async def engine_error(_request: Request, error: EngineError) -> JSONResponse:
        return JSONResponse({"detail": error.message}, status_code=error.status)

    @app.get("/health")
    def health() -> dict:
        return {"engines": {"whisper": whisper.status(), "edge": edge.status(), "piper": piper.status()}}

    @app.post("/stt")
    async def stt(
        request: Request,
        language: Annotated[str, Query(pattern=r"^[a-z]{2}$")] = "es",
        prompt: Annotated[str | None, Query(max_length=300)] = None,
    ) -> dict:
        if not request.headers.get("content-type", "").startswith("audio/"):
            raise HTTPException(415, "Mandá el audio grabado con el micrófono.")
        if int(request.headers.get("content-length") or 0) > MAX_AUDIO_BYTES:
            raise HTTPException(413, "La grabación supera los 10 MB.")
        audio = await request.body()
        if len(audio) > MAX_AUDIO_BYTES:
            raise HTTPException(413, "La grabación supera los 10 MB.")
        if not audio:
            raise HTTPException(400, "No llegó audio.")
        text = await run_in_threadpool(whisper.transcribe, audio, language, prompt)
        return {"text": text}

    @app.post("/tts")
    async def tts(speech: SpeechRequest) -> Response:
        if speech.engine == "edge":
            voice = speech.voice or "es-AR-ElenaNeural"
            audio = await edge.synthesize(speech.text, voice, speech.rate, speech.pitch)
            return Response(audio, media_type="audio/mpeg")
        audio = await run_in_threadpool(
            piper.synthesize, speech.text, speech.voice, speech.length_scale, speech.speaker
        )
        return Response(audio, media_type="audio/wav")

    return app


app = create_app()
