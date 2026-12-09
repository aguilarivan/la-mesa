"""Servicio local de La Mesa: voz y búsqueda en los apuntes.

Lo llama la API de NestJS, nunca el navegador:

- POST /stt: audio del micrófono → texto, con Whisper local.
- POST /tts: texto → audio, con Edge TTS (MP3) o Piper (WAV).
- POST /rag/index: apuntes → colección de fragmentos con embeddings (LangChain).
- DELETE /rag/index: borra los índices locales de los apuntes.
- POST /rag/search/{provider}: los fragmentos de una colección más parecidos a un texto.
- GET /health: qué motores están listos y qué falta instalar.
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
from .rag import RagEngine

MAX_AUDIO_BYTES = 10_000_000
# La API acepta hasta 200.000 caracteres de apuntes.
MAX_NOTES = 250_000


class SpeechRequest(BaseModel):
    engine: Literal["edge", "piper"]
    text: str = Field(min_length=1, max_length=2400)
    voice: str | None = Field(default=None, max_length=80, pattern=r"^[A-Za-z0-9_.\-]+$")
    rate: str = Field(default="+0%", pattern=r"^[+-]\d{1,3}%$")
    pitch: str = Field(default="+0Hz", pattern=r"^[+-]\d{1,3}Hz$")
    length_scale: float = Field(default=1.0, gt=0.3, lt=3.0)
    speaker: int | None = Field(default=None, ge=0, le=1000)


class IndexRequest(BaseModel):
    provider: Literal["openai", "ollama"]
    model: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9][A-Za-z0-9_.:/\-]*$")
    text: str = Field(min_length=1, max_length=MAX_NOTES)


class SearchRequest(BaseModel):
    collection: str = Field(pattern=r"^[0-9a-f]{24}$")
    query: str = Field(min_length=1, max_length=4000)
    k: int = Field(default=6, ge=1, le=12)


def create_app(
    settings: Settings | None = None,
    whisper: WhisperEngine | None = None,
    edge: EdgeEngine | None = None,
    piper: PiperEngine | None = None,
    rag: RagEngine | None = None,
) -> FastAPI:
    # El RAG relee la configuración en cada pedido, salvo que se la fije (tests).
    source = load_settings if settings is None else (lambda: settings)
    settings = settings or load_settings()
    whisper = whisper or WhisperEngine(settings)
    edge = edge or EdgeEngine()
    piper = piper or PiperEngine(settings)
    rag = rag or RagEngine(source)

    app = FastAPI(title="La Mesa · servicio local", docs_url=None, redoc_url=None)
    # Solo atiende pedidos dirigidos a esta computadora (evita DNS rebinding).
    # Sin CORS: el navegador no puede llamarlo desde otra página.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])

    @app.exception_handler(EngineError)
    async def engine_error(_request: Request, error: EngineError) -> JSONResponse:
        return JSONResponse({"detail": error.message}, status_code=error.status)

    @app.get("/health")
    def health() -> dict:
        search = rag.status()
        return {
            "engines": {
                "whisper": whisper.status(),
                "edge": edge.status(),
                "piper": piper.status(),
                "rag-openai": search["openai"],
                "rag-ollama": search["ollama"],
            }
        }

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

    @app.post("/rag/index")
    async def rag_index(body: IndexRequest) -> dict:
        return await run_in_threadpool(rag.index, body.provider, body.model, body.text)

    @app.delete("/rag/index", status_code=204)
    async def rag_clear() -> Response:
        await run_in_threadpool(rag.clear)
        return Response(status_code=204)

    @app.post("/rag/search/{provider}")
    async def rag_search(provider: Literal["openai", "ollama"], body: SearchRequest) -> dict:
        results = await run_in_threadpool(rag.search, provider, body.collection, body.query, body.k)
        return {"results": results}

    return app


app = create_app()
