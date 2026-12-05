"""Configuración del servicio: variables de entorno y el .env de la raíz del repo."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

SERVICE_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = SERVICE_DIR.parent


def read_dotenv(path: Path) -> dict[str, str]:
    """Lee KEY=VALUE de un .env. Alcanza para este proyecto y evita otra dependencia."""
    values: dict[str, str] = {}
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return values
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.removeprefix("export ").split("=", 1)
        values[key.strip()] = value.strip().strip("\"'")
    return values


@dataclass(frozen=True)
class Settings:
    whisper_model: str = "small"
    whisper_device: str = "auto"
    whisper_compute_type: str = "int8"
    piper_voice: str = "es_AR-daniela-high"
    voices_dir: Path = SERVICE_DIR / "voices"
    # Búsqueda en los apuntes (RAG). La clave queda fuera de repr para no aparecer en un log.
    openai_api_key: str | None = field(default=None, repr=False)
    openai_base_url: str = "https://api.openai.com/v1"
    ollama_url: str = "http://127.0.0.1:11434"
    rag_dir: Path = SERVICE_DIR / "data" / "rag"


def load_settings(env: Mapping[str, str] | None = None) -> Settings:
    if env is None:
        env = {**read_dotenv(ROOT_DIR / ".env"), **os.environ}
    defaults = Settings()

    def get(name: str, default: str) -> str:
        return (env.get(name) or "").strip() or default

    def path(name: str, default: Path) -> Path:
        # Una ruta relativa se toma desde la raíz del repo, donde está el .env,
        # igual que en «npm run ai:voz».
        value = Path(get(name, str(default)))
        return value if value.is_absolute() else ROOT_DIR / value

    return Settings(
        whisper_model=get("WHISPER_MODEL", defaults.whisper_model),
        whisper_device=get("WHISPER_DEVICE", defaults.whisper_device),
        whisper_compute_type=get("WHISPER_COMPUTE_TYPE", defaults.whisper_compute_type),
        piper_voice=get("PIPER_VOICE", defaults.piper_voice),
        voices_dir=path("PIPER_VOICES_DIR", defaults.voices_dir),
        openai_api_key=get("OPENAI_API_KEY", "") or None,
        openai_base_url=get("OPENAI_BASE_URL", defaults.openai_base_url).rstrip("/"),
        ollama_url=get("OLLAMA_URL", defaults.ollama_url).rstrip("/"),
        rag_dir=path("RAG_DIR", defaults.rag_dir),
    )
