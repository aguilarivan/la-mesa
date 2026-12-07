from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import ROOT_DIR, Settings, load_settings, read_dotenv
from app.engines import EngineError, PiperEngine
from app.main import create_app


class FakeWhisper:
    def __init__(self, text="la memoria de trabajo es limitada", error=None):
        self.text = text
        self.error = error
        self.calls = []

    def status(self):
        return {"available": True, "detail": "modelo small"}

    def transcribe(self, audio, language, prompt):
        self.calls.append((audio, language, prompt))
        if self.error:
            raise self.error
        return self.text


class FakeEdge:
    def __init__(self):
        self.calls = []

    def status(self):
        return {"available": True, "detail": "necesita internet"}

    async def synthesize(self, text, voice, rate, pitch):
        self.calls.append((text, voice, rate, pitch))
        return b"ID3-mp3"


class FakePiper:
    def __init__(self):
        self.calls = []

    def status(self):
        return {"available": False, "reason": "Falta la voz es_AR-daniela-high de Piper."}

    def synthesize(self, text, voice, length_scale, speaker):
        self.calls.append((text, voice, length_scale, speaker))
        return b"RIFF-wav"


@pytest.fixture
def engines():
    return {"whisper": FakeWhisper(), "edge": FakeEdge(), "piper": FakePiper()}


@pytest.fixture
def client(engines):
    app = create_app(Settings(), **engines)
    return TestClient(app, base_url="http://127.0.0.1:8001")


def test_health_reports_each_engine(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {
        "engines": {
            "whisper": {"available": True, "detail": "modelo small"},
            "edge": {"available": True, "detail": "necesita internet"},
            "piper": {"available": False, "reason": "Falta la voz es_AR-daniela-high de Piper."},
            "rag-openai": {"available": True},
            "rag-ollama": {"available": True},
        }
    }


def test_rejects_other_hosts(engines):
    other = TestClient(create_app(Settings(), **engines), base_url="http://evil.example")
    assert other.get("/health").status_code == 400


def test_stt_transcribes_spanish_audio_with_prompt(client, engines):
    response = client.post(
        "/stt?language=es&prompt=Memoria%20de%20trabajo",
        content=b"audio-webm",
        headers={"Content-Type": "audio/webm;codecs=opus"},
    )
    assert response.status_code == 200
    assert response.json() == {"text": "la memoria de trabajo es limitada"}
    assert engines["whisper"].calls == [(b"audio-webm", "es", "Memoria de trabajo")]


def test_stt_rejects_non_audio_and_empty_bodies(client):
    assert client.post("/stt", content=b"hola", headers={"Content-Type": "text/plain"}).status_code == 415
    assert client.post("/stt", content=b"", headers={"Content-Type": "audio/webm"}).status_code == 400


def test_stt_rejects_unknown_language_codes(client):
    response = client.post("/stt?language=espanol", content=b"a", headers={"Content-Type": "audio/webm"})
    assert response.status_code == 422


def test_engine_errors_keep_their_message_and_status(engines):
    engines["whisper"] = FakeWhisper(error=EngineError("No pude entender el audio.", 422))
    client = TestClient(create_app(Settings(), **engines), base_url="http://127.0.0.1:8001")
    response = client.post("/stt", content=b"a", headers={"Content-Type": "audio/ogg"})
    assert response.status_code == 422
    assert response.json() == {"detail": "No pude entender el audio."}


def test_tts_with_edge_uses_the_character_voice(client, engines):
    response = client.post(
        "/tts",
        json={"engine": "edge", "text": "Tomate tu tiempo.", "voice": "es-AR-TomasNeural", "rate": "-14%", "pitch": "-4Hz"},
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/mpeg"
    assert response.content == b"ID3-mp3"
    assert engines["edge"].calls == [("Tomate tu tiempo.", "es-AR-TomasNeural", "-14%", "-4Hz")]


def test_tts_with_piper_returns_wav(client, engines):
    response = client.post("/tts", json={"engine": "piper", "text": "Hola.", "length_scale": 1.2})
    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/wav"
    assert engines["piper"].calls == [("Hola.", None, 1.2, None)]


@pytest.mark.parametrize(
    "body",
    [
        {"engine": "edge", "text": "Hola.", "rate": "rápido"},
        {"engine": "edge", "text": "Hola.", "pitch": "+10"},
        {"engine": "piper", "text": "Hola.", "voice": "../../etc/passwd"},
        {"engine": "piper", "text": ""},
        {"engine": "otro", "text": "Hola."},
    ],
)
def test_tts_validates_parameters(client, body):
    assert client.post("/tts", json=body).status_code == 422


def test_settings_read_env_and_dotenv(tmp_path: Path):
    dotenv = tmp_path / ".env"
    dotenv.write_text("# comentario\nWHISPER_MODEL=medium\nexport PIPER_VOICE='es_MX-claude-high' # comentario\n")
    assert read_dotenv(dotenv) == {"WHISPER_MODEL": "medium", "PIPER_VOICE": "es_MX-claude-high"}
    settings = load_settings({"WHISPER_MODEL": "base", "PIPER_VOICES_DIR": str(tmp_path)})
    assert settings.whisper_model == "base"
    assert settings.piper_voice == "es_AR-daniela-high"
    assert settings.voices_dir == tmp_path


def test_relative_voices_dir_starts_at_the_repo_root():
    assert load_settings({"PIPER_VOICES_DIR": "voces"}).voices_dir == ROOT_DIR / "voces"


def test_piper_uses_the_character_voice_only_if_downloaded(tmp_path: Path):
    (tmp_path / "es_MX-claude-high.onnx").write_bytes(b"")
    piper = PiperEngine(Settings(voices_dir=tmp_path))
    assert piper.voice_path("es_MX-claude-high") == (tmp_path / "es_MX-claude-high.onnx").resolve()
    assert piper.voice_path("es_ES-davefx-medium") == tmp_path / "es_AR-daniela-high.onnx"
    assert piper.voice_path("..") == tmp_path / "es_AR-daniela-high.onnx"


def test_piper_explains_how_to_download_the_missing_voice(tmp_path: Path, monkeypatch):
    monkeypatch.setattr("app.engines.installed", lambda module: True)
    status = PiperEngine(Settings(voices_dir=tmp_path)).status()
    assert status == {
        "available": False,
        "reason": "Falta la voz es_AR-daniela-high de Piper. Descargala con «npm run ai:voz».",
    }
