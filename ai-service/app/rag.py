"""Búsqueda en los apuntes (RAG) con LangChain.

1. Los apuntes se parten en fragmentos con RecursiveCharacterTextSplitter.
2. Cada fragmento se convierte en un vector (embedding) con OpenAI u Ollama.
3. Los vectores quedan en un InMemoryVectorStore de LangChain.
4. En cada turno del oral, la API de NestJS busca los fragmentos más parecidos
   al tema, la pregunta y la respuesta, y se los pasa al modelo como contexto.

Una colección se identifica por un hash de los apuntes y del modelo de
embeddings: los mismos apuntes no se procesan dos veces. Se guarda en RAG_DIR
(por defecto ai-service/data/rag/) para no repetir el trabajo después de un
reinicio, y quedan solo las últimas MAX_SAVED.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import threading
from collections import OrderedDict
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal

from .config import Settings
from .engines import INSTALL_HINT, EngineError, installed

if TYPE_CHECKING:
    from langchain_core.documents import Document
    from langchain_core.embeddings import Embeddings
    from langchain_core.vectorstores import InMemoryVectorStore

# Aunque el entorno active las trazas de LangSmith, los apuntes no salen por ahí.
os.environ["LANGSMITH_TRACING"] = "false"
os.environ["LANGCHAIN_TRACING_V2"] = "false"

logger = logging.getLogger("la-mesa")

Provider = Literal["openai", "ollama"]
EmbeddingsFactory = Callable[[Provider, str, Settings], "Embeddings"]

CHUNK_SIZE = 800
CHUNK_OVERLAP = 120
# Fragmentos por pedido de embeddings: Ollama en CPU tarda con lotes grandes.
BATCH = 64
# Colecciones guardadas en disco y en memoria.
MAX_SAVED = 10
IN_MEMORY = 4
FORMAT = 1
PACKAGES = {"openai": "langchain_openai", "ollama": "langchain_ollama"}
CORE = ("langchain_core", "langchain_text_splitters", "numpy")


def collection_id(provider: str, model: str, text: str) -> str:
    return hashlib.sha256(f"{provider}\n{model}\n{text}".encode()).hexdigest()[:24]


def split(text: str) -> list[Document]:
    """Fragmentos de hasta CHUNK_SIZE caracteres que cortan, si pueden, entre párrafos o frases."""
    from langchain_text_splitters import RecursiveCharacterTextSplitter

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=CHUNK_SIZE,
        chunk_overlap=CHUNK_OVERLAP,
        separators=["\n\n", "\n", ". ", " ", ""],
        keep_separator="end",
        add_start_index=True,
    )
    chunks = [chunk for chunk in splitter.create_documents([text]) if chunk.page_content.strip()]
    for number, chunk in enumerate(chunks):
        chunk.metadata["chunk"] = number
    return chunks


def make_embeddings(provider: Provider, model: str, settings: Settings) -> Embeddings:
    """Los embeddings de LangChain para el proveedor del perfil."""
    if provider == "openai":
        if not settings.openai_api_key:
            raise EngineError("Falta OPENAI_API_KEY. Ejecutá «npm run configurar-voz».", 503)
        from langchain_openai import OpenAIEmbeddings

        # Los fragmentos son cortos: no hace falta contarlos con tiktoken,
        # que además descarga sus tablas la primera vez.
        return OpenAIEmbeddings(
            model=model,
            api_key=settings.openai_api_key,
            base_url=settings.openai_base_url,
            check_embedding_ctx_length=False,
            max_retries=2,
            timeout=60,
        )
    from langchain_ollama import OllamaEmbeddings

    return OllamaEmbeddings(model=model, base_url=settings.ollama_url, client_kwargs={"timeout": 300})


def embedding_error(provider: Provider, model: str, settings: Settings, error: Exception) -> EngineError:
    """Traduce la falla del proveedor a un mensaje para el estudiante."""
    if isinstance(error, EngineError):
        return error
    # Solo el tipo: el mensaje puede traer parte de la clave.
    logger.warning("Los embeddings con %s fallaron (%s)", provider, type(error).__name__)
    name = type(error).__name__
    if provider == "ollama":
        if "not found" in str(error).lower():
            return EngineError(f"Falta el modelo {model} en Ollama: ejecutá «ollama pull {model}».", 503)
        if isinstance(error, ConnectionError) or name in {"ConnectError", "ConnectTimeout"}:
            return EngineError(f"Ollama no responde en {settings.ollama_url}.", 503)
        return EngineError("Ollama no pudo procesar los apuntes.")
    if getattr(error, "status_code", None) == 401:
        return EngineError("OpenAI rechazó la clave. Revisala con «npm run configurar-voz».")
    if name in {"APIConnectionError", "APITimeoutError"}:
        return EngineError("No se pudo conectar con OpenAI.")
    return EngineError("OpenAI no pudo procesar los apuntes.")


def compact(store: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Redondea los vectores: el archivo ocupa menos y el orden de la búsqueda no cambia."""
    for item in store.values():
        item["vector"] = [round(value, 6) for value in item["vector"]]
    return store


class RagEngine:
    """Indexa apuntes y busca fragmentos. Se puede usar desde varios hilos."""

    def __init__(self, settings: Callable[[], Settings], embeddings: EmbeddingsFactory = make_embeddings) -> None:
        # La configuración se lee en cada pedido: una clave nueva en el .env
        # sirve sin reiniciar el servicio.
        self._settings = settings
        self._make_embeddings = embeddings
        self._embeddings: dict[tuple[str, ...], Embeddings] = {}
        self._recent: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self._lock = threading.RLock()
        self._indexing = threading.Lock()

    def status(self) -> dict[str, dict[str, Any]]:
        core = all(installed(module) for module in CORE)
        return {
            provider: {"available": True}
            if core and installed(module)
            else {"available": False, "reason": f"Falta LangChain. {INSTALL_HINT}"}
            for provider, module in PACKAGES.items()
        }

    def index(self, provider: Provider, model: str, text: str) -> dict[str, Any]:
        self._require(provider)
        collection = collection_id(provider, model, text)
        # De a una indexación por vez: un pedido repetido usa la del primero.
        with self._indexing:
            saved = self._find(collection)
            if saved is not None:
                return {"collection": collection, "chunks": len(saved["store"]), "cached": True}
            chunks = split(text)
            if not chunks:
                raise EngineError("Los apuntes no tienen texto para buscar.", 422)
            settings = self._settings()
            store = self._vector_store(provider, model, settings)
            try:
                for start in range(0, len(chunks), BATCH):
                    batch = chunks[start : start + BATCH]
                    store.add_documents(batch, ids=[str(chunk.metadata["chunk"]) for chunk in batch])
            except Exception as error:
                raise embedding_error(provider, model, settings, error) from error
            data = {"format": FORMAT, "provider": provider, "model": model, "store": compact(store.store)}
            self._remember(collection, data)
            self._save(settings.rag_dir, collection, data)
        return {"collection": collection, "chunks": len(chunks), "cached": False}

    def clear(self) -> None:
        with self._indexing, self._lock:
            self._recent.clear()
            folder = self._settings().rag_dir
            try:
                for path in folder.iterdir():
                    if re.fullmatch(r"[0-9a-f]{24}\.(json|tmp)", path.name):
                        path.unlink(missing_ok=True)
            except FileNotFoundError:
                return
            except OSError as error:
                raise EngineError("No se pudieron borrar todos los índices locales.", 500) from error

    def search(self, provider: Provider, collection: str, query: str, k: int) -> list[dict[str, Any]]:
        data = self._find(collection)
        if data is None or data["provider"] != provider:
            raise EngineError("No encontré esos apuntes. Volvé a cargarlos para buscar en ellos.", 404)
        model = data["model"]
        self._require(provider)
        settings = self._settings()
        store = self._vector_store(provider, model, settings)
        store.store = data["store"]
        try:
            results = store.similarity_search_with_score(query, k=k)
        except Exception as error:
            raise embedding_error(provider, model, settings, error) from error
        return [
            {"text": doc.page_content, "chunk": doc.metadata.get("chunk"), "score": round(float(score), 4)}
            for doc, score in results
        ]

    def _require(self, provider: Provider) -> None:
        status = self.status()[provider]
        if not status["available"]:
            raise EngineError(status["reason"], 503)

    def _vector_store(self, provider: Provider, model: str, settings: Settings) -> InMemoryVectorStore:
        from langchain_core.vectorstores import InMemoryVectorStore

        # Se reutilizan para no abrir una conexión nueva en cada búsqueda.
        url = settings.openai_base_url if provider == "openai" else settings.ollama_url
        key = (provider, model, url, settings.openai_api_key or "")
        with self._lock:
            embeddings = self._embeddings.get(key)
        if embeddings is None:
            embeddings = self._make_embeddings(provider, model, settings)
            with self._lock:
                if len(self._embeddings) >= 8:
                    self._embeddings.clear()
                self._embeddings[key] = embeddings
        return InMemoryVectorStore(embeddings)

    def _find(self, collection: str) -> dict[str, Any] | None:
        with self._lock:
            data = self._recent.get(collection)
            if data is not None:
                self._recent.move_to_end(collection)
                return data
            path = self._settings().rag_dir / f"{collection}.json"
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                # Así no queda entre las más viejas, que se borran primero.
                path.touch()
            except FileNotFoundError:
                return None
            except (OSError, ValueError):
                logger.warning("No se pudo leer el índice %s", path.name)
                return None
            valid = (
                isinstance(data, dict)
                and data.get("format") == FORMAT
                and data.get("provider") in PACKAGES
                and isinstance(data.get("model"), str)
                and isinstance(data.get("store"), dict)
            )
            if not valid:
                return None
            self._remember(collection, data)
            return data

    def _remember(self, collection: str, data: dict[str, Any]) -> None:
        with self._lock:
            self._recent[collection] = data
            self._recent.move_to_end(collection)
            while len(self._recent) > IN_MEMORY:
                self._recent.popitem(last=False)

    @staticmethod
    def _save(folder: Path, collection: str, data: dict[str, Any]) -> None:
        """Guarda la colección y borra las más viejas. Si no puede, sigue en memoria."""
        try:
            folder.mkdir(parents=True, exist_ok=True)
            temporary = folder / f"{collection}.tmp"
            temporary.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            temporary.replace(folder / f"{collection}.json")
            # Solo los archivos de colecciones, por si RAG_DIR apunta a una carpeta con otras cosas.
            saved = sorted(
                (item for item in folder.glob("*.json") if re.fullmatch(r"[0-9a-f]{24}\.json", item.name)),
                key=lambda item: item.stat().st_mtime,
                reverse=True,
            )
            for old in saved[MAX_SAVED:]:
                old.unlink(missing_ok=True)
        except OSError:
            logger.warning("No se pudo guardar el índice de los apuntes en %s", folder)
