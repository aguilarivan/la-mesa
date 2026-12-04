"""Configuración del servicio: variables de entorno y el .env de la raíz del repo."""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass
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


def load_settings(env: Mapping[str, str] | None = None) -> Settings:
    if env is None:
        env = {**read_dotenv(ROOT_DIR / ".env"), **os.environ}
    defaults = Settings()

    def get(name: str, default: str) -> str:
        return (env.get(name) or "").strip() or default

    voices_dir = Path(get("PIPER_VOICES_DIR", str(defaults.voices_dir)))
    return Settings(
        whisper_model=get("WHISPER_MODEL", defaults.whisper_model),
        whisper_device=get("WHISPER_DEVICE", defaults.whisper_device),
        whisper_compute_type=get("WHISPER_COMPUTE_TYPE", defaults.whisper_compute_type),
        piper_voice=get("PIPER_VOICE", defaults.piper_voice),
        # Una ruta relativa se toma desde la raíz del repo, donde está el .env,
        # igual que en «npm run ai:voz».
        voices_dir=voices_dir if voices_dir.is_absolute() else ROOT_DIR / voices_dir,
    )
