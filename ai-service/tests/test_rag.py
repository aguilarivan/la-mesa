import json
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from langchain_core.embeddings import Embeddings

from app import rag as rag_module
from app.config import Settings
from app.engines import EngineError
from app.main import create_app
from app.rag import CHUNK_SIZE, RagEngine, collection_id, embedding_error, make_embeddings, split

TOPICS = [
    ("Memoria de trabajo", "Mantiene información por poco tiempo y su capacidad de trabajo es limitada."),
    ("Memoria episódica", "Registra experiencias personales: la memoria episódica las sitúa en un momento y lugar."),
    ("Interferencia", "La información anterior o posterior puede dificultar la recuperación de otro recuerdo."),
]
# Párrafos largos, para que cada uno quede en su propio fragmento.
NOTES = "\n\n".join(f"{title}: " + " ".join([sentence] * 5) for title, sentence in TOPICS)

VOCABULARY = ["trabajo", "capacidad", "episódica", "experiencias", "interferencia", "recuperación"]


class KeywordEmbeddings(Embeddings):
    """Un vector por palabra clave: alcanza para que la búsqueda tenga sentido sin red."""

    def __init__(self):
        self.documents = []
        self.queries = []

    def embed_documents(self, texts):
        self.documents.append(list(texts))
        return [self._vector(text) for text in texts]

    def embed_query(self, text):
        self.queries.append(text)
        return self._vector(text)

    @staticmethod
    def _vector(text):
        lowered = text.lower()
        return [lowered.count(word) + 0.01 for word in VOCABULARY]


class FailingEmbeddings(Embeddings):
    def __init__(self, error):
        self.error = error

    def embed_documents(self, texts):
        raise self.error

    def embed_query(self, text):
        raise self.error


@pytest.fixture
def embeddings():
    return KeywordEmbeddings()


@pytest.fixture
def settings(tmp_path: Path):
    return Settings(rag_dir=tmp_path / "rag", openai_api_key="sk-test")


@pytest.fixture
def engine(settings, embeddings):
    built = []

    def factory(provider, model, current):
        built.append((provider, model))
        return embeddings

    engine = RagEngine(lambda: settings, factory)
    engine.built = built
    return engine


def test_split_cuts_long_notes_between_paragraphs():
    long_notes = "\n\n".join(f"Tema {n}: " + "una idea importante. " * 60 for n in range(4))
    chunks = split(long_notes)
    assert len(chunks) == 8
    assert all(len(chunk.page_content) <= CHUNK_SIZE for chunk in chunks)
    assert [chunk.metadata["chunk"] for chunk in chunks] == list(range(len(chunks)))
    assert chunks[0].metadata["start_index"] == 0
    assert split(NOTES)[1].page_content.startswith("Memoria episódica")


def test_index_embeds_once_and_reuses_the_collection(engine, embeddings, settings):
    first = engine.index("openai", "text-embedding-3-small", NOTES)
    assert first == {
        "collection": collection_id("openai", "text-embedding-3-small", NOTES),
        "chunks": 3,
        "cached": False,
    }
    again = engine.index("openai", "text-embedding-3-small", NOTES)
    assert again == {**first, "cached": True}
    assert len(embeddings.documents) == 1
    saved = json.loads((settings.rag_dir / f"{first['collection']}.json").read_text())
    assert saved["provider"] == "openai"
    assert saved["model"] == "text-embedding-3-small"
    assert len(saved["store"]) == 3


def test_the_collection_depends_on_the_notes_and_the_model():
    base = collection_id("ollama", "bge-m3", NOTES)
    assert collection_id("ollama", "bge-m3", NOTES + ".") != base
    assert collection_id("ollama", "nomic-embed-text", NOTES) != base
    assert collection_id("openai", "bge-m3", NOTES) != base


def test_search_returns_the_closest_fragments_first(engine, embeddings):
    collection = engine.index("ollama", "bge-m3", NOTES)["collection"]
    query = "¿Qué dificulta la recuperación en la memoria de trabajo? Interferencia"
    results = engine.search("ollama", collection, query, 2)
    assert [result["chunk"] for result in results] == [2, 0]
    assert results[0]["text"].startswith("Interferencia")
    assert results[0]["score"] > results[1]["score"]
    assert embeddings.queries == [query]


def test_a_saved_collection_survives_a_restart(engine, settings, embeddings):
    collection = engine.index("ollama", "bge-m3", NOTES)["collection"]
    restarted = RagEngine(lambda: settings, lambda provider, model, current: embeddings)
    assert restarted.search("ollama", collection, "experiencias episódica", 1)[0]["chunk"] == 1
    assert restarted.index("ollama", "bge-m3", NOTES)["cached"] is True


def test_keeps_only_the_latest_collections(engine, settings, monkeypatch):
    monkeypatch.setattr(rag_module, "MAX_SAVED", 2)
    other = settings.rag_dir / "notas.json"
    settings.rag_dir.mkdir(parents=True)
    other.write_text("{}")
    collections = []
    for number in range(3):
        collections.append(engine.index("ollama", "bge-m3", f"{NOTES} {number}")["collection"])
        # Las fechas de modificación de archivos seguidos pueden coincidir.
        saved = settings.rag_dir / f"{collections[-1]}.json"
        os.utime(saved, (number + 1, number + 1))
    names = sorted(item.name for item in settings.rag_dir.glob("*.json"))
    assert names == sorted([f"{collections[1]}.json", f"{collections[2]}.json", "notas.json"])


def test_search_explains_unknown_collections(engine):
    with pytest.raises(EngineError) as error:
        engine.search("ollama", "0" * 24, "memoria", 3)
    assert error.value.status == 404


def test_rejects_notes_without_text(engine):
    with pytest.raises(EngineError) as error:
        engine.index("ollama", "bge-m3", "   \n\n  ")
    assert error.value.status == 422


def test_openai_needs_a_key(tmp_path: Path):
    with pytest.raises(EngineError) as error:
        make_embeddings("openai", "text-embedding-3-small", Settings(rag_dir=tmp_path))
    assert error.value.status == 503
    assert "OPENAI_API_KEY" in error.value.message


def test_builds_langchain_embeddings_for_each_provider():
    settings = Settings(openai_api_key="sk-test", openai_base_url="https://example.test/v1", ollama_url="http://127.0.0.1:9999")
    openai = make_embeddings("openai", "text-embedding-3-small", settings)
    assert openai.model == "text-embedding-3-small"
    assert openai.openai_api_base == "https://example.test/v1"
    assert openai.check_embedding_ctx_length is False
    ollama = make_embeddings("ollama", "bge-m3", settings)
    assert ollama.model == "bge-m3"
    assert ollama.base_url == "http://127.0.0.1:9999"


def test_reuses_the_embeddings_client(engine, embeddings):
    collection = engine.index("ollama", "bge-m3", NOTES)["collection"]
    engine.search("ollama", collection, "trabajo", 1)
    engine.search("ollama", collection, "capacidad", 1)
    assert engine.built == [("ollama", "bge-m3")]


class NotFound(Exception):
    pass


@pytest.mark.parametrize(
    ("provider", "error", "status", "message"),
    [
        ("ollama", NotFound('model "bge-m3" not found, try pulling it first'), 503, "ollama pull bge-m3"),
        ("ollama", ConnectionError("Failed to connect to Ollama."), 503, "Ollama no responde en http://127.0.0.1:11434."),
        ("ollama", ValueError("otra cosa"), 502, "Ollama no pudo procesar los apuntes."),
        ("openai", type("APIConnectionError", (Exception,), {})(), 502, "No se pudo conectar con OpenAI."),
    ],
)
def test_explains_embedding_failures(provider, error, status, message):
    result = embedding_error(provider, "bge-m3", Settings(), error)
    assert result.status == status
    assert message in result.message


def test_explains_a_rejected_openai_key():
    error = type("AuthenticationError", (Exception,), {"status_code": 401})()
    assert "rechazó la clave" in embedding_error("openai", "m", Settings(), error).message


def test_failures_while_indexing_keep_nothing(settings):
    failing = RagEngine(lambda: settings, lambda *_: FailingEmbeddings(ConnectionError("sin red")))
    with pytest.raises(EngineError) as error:
        failing.index("ollama", "bge-m3", NOTES)
    assert error.value.status == 503
    assert not settings.rag_dir.exists()


@pytest.fixture
def client(settings, engine):
    return TestClient(create_app(settings, rag=engine), base_url="http://127.0.0.1:8001")


def test_api_indexes_and_searches(client):
    response = client.post("/rag/index", json={"provider": "ollama", "model": "bge-m3", "text": NOTES})
    assert response.status_code == 200
    collection = response.json()["collection"]
    response = client.post("/rag/search/ollama", json={"collection": collection, "query": "capacidad de trabajo", "k": 1})
    assert response.status_code == 200
    assert response.json()["results"][0]["chunk"] == 0


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/rag/index", {"provider": "anthropic", "model": "x", "text": "Hola."}),
        ("/rag/index", {"provider": "ollama", "model": "bge m3", "text": "Hola."}),
        ("/rag/index", {"provider": "ollama", "model": "../bge", "text": "Hola."}),
        ("/rag/index", {"provider": "ollama", "model": "bge-m3", "text": ""}),
        ("/rag/search/ollama", {"collection": "../../etc/passwd", "query": "hola"}),
        ("/rag/search/ollama", {"collection": "0" * 24, "query": "hola", "k": 50}),
    ],
)
def test_api_validates_rag_requests(client, path, body):
    assert client.post(path, json=body).status_code == 422


def test_search_rejects_a_collection_from_another_provider(client, embeddings):
    indexed = client.post("/rag/index", json={"provider": "openai", "model": "embed", "text": "Memoria de trabajo."})
    assert indexed.status_code == 200
    before = len(embeddings.queries)
    response = client.post("/rag/search/ollama", json={"collection": indexed.json()["collection"], "query": "hola"})
    assert response.status_code == 404
    assert len(embeddings.queries) == before


def test_clear_removes_disk_and_memory_and_preserves_unrelated_files(client, settings):
    indexed = client.post("/rag/index", json={"provider": "ollama", "model": "embed", "text": "Memoria de trabajo."})
    assert indexed.status_code == 200
    collection = indexed.json()["collection"]
    unrelated = settings.rag_dir / "otro.json"
    unrelated.write_text("{}", encoding="utf-8")

    assert client.delete("/rag/index").status_code == 204
    assert client.delete("/rag/index").status_code == 204
    assert list(settings.rag_dir.iterdir()) == [unrelated]
    response = client.post("/rag/search/ollama", json={"collection": collection, "query": "hola"})
    assert response.status_code == 404


def test_api_reports_unknown_collections(client):
    response = client.post("/rag/search/ollama", json={"collection": "a" * 24, "query": "hola"})
    assert response.status_code == 404
    assert response.json() == {"detail": "No encontré esos apuntes. Volvé a cargarlos para buscar en ellos."}
