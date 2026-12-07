from getpass import getpass
from pathlib import Path
import os
import re
import sys
from tempfile import NamedTemporaryFile


def main():
    if not sys.stdin.isatty():
        sys.exit("Ejecutá npm run configurar-voz en una terminal local.")
    providers = {
        "openai": ("OpenAI", "OPENAI_API_KEY", "https://platform.openai.com/api-keys", r"sk-[a-zA-Z0-9_-]{12,}"),
        "gemini": ("Gemini", "GEMINI_API_KEY", "https://aistudio.google.com/api-keys", r"[a-zA-Z0-9_-]{20,200}"),
    }
    provider = sys.argv[1] if len(sys.argv) > 1 else "openai"
    if len(sys.argv) > 2 or provider not in providers:
        sys.exit("Usá npm run configurar-voz -- gemini o npm run configurar-voz -- openai.")
    name, variable, url, pattern = providers[provider]
    config = Path(__file__).resolve().parents[1] / ".env"
    if config.is_symlink():
        sys.exit("El archivo .env es un enlace. Configurá la clave en su destino manualmente.")
    print(f"Creá una clave en {url}")
    try:
        key = getpass(f"Pegá tu clave de {name} (no se muestra): ").strip()
    except (EOFError, KeyboardInterrupt):
        sys.exit("\nConfiguración cancelada.")
    if not re.fullmatch(pattern, key):
        sys.exit("La clave no parece válida. No guardé cambios.")

    contents = config.read_text() if config.exists() else ""
    lines = [line for line in contents.splitlines() if not re.match(rf"^\s*(?:export\s+)?{variable}\s*=", line)]
    with NamedTemporaryFile(mode="w", dir=config.parent, prefix=".env.", delete=False) as staged:
        temporary = Path(staged.name)
        try:
            staged.write("\n".join([*lines, f"{variable}={key}"]) + "\n")
            staged.close()
            os.replace(temporary, config)
        finally:
            temporary.unlink(missing_ok=True)
    print("Clave guardada. En Voz en vivo, tocá «Volver a comprobar» o recargá La Mesa.")


if __name__ == "__main__":
    main()
