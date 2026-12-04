from getpass import getpass
from pathlib import Path
import os
import re
import sys
from tempfile import NamedTemporaryFile


def main():
    if not sys.stdin.isatty():
        sys.exit("Ejecutá npm run configurar-voz en una terminal local.")
    config = Path(__file__).resolve().parents[1] / ".env"
    if config.is_symlink():
        sys.exit("El archivo .env es un enlace. Configurá la clave en su destino manualmente.")
    print("Creá una clave en https://platform.openai.com/api-keys")
    try:
        key = getpass("Pegá tu clave de OpenAI (no se muestra): ").strip()
    except (EOFError, KeyboardInterrupt):
        sys.exit("\nConfiguración cancelada.")
    if not re.fullmatch(r"sk-[a-zA-Z0-9_-]{12,}", key):
        sys.exit("La clave no parece válida. No guardé cambios.")

    contents = config.read_text() if config.exists() else ""
    lines = [line for line in contents.splitlines() if not re.match(r"^\s*(?:export\s+)?OPENAI_API_KEY\s*=", line)]
    with NamedTemporaryFile(mode="w", dir=config.parent, prefix=".env.", delete=False) as staged:
        temporary = Path(staged.name)
        try:
            staged.write("\n".join([*lines, f"OPENAI_API_KEY={key}"]) + "\n")
            staged.close()
            os.replace(temporary, config)
        finally:
            temporary.unlink(missing_ok=True)
    print("Clave guardada. Recargá La Mesa para habilitar la voz en vivo.")


if __name__ == "__main__":
    main()
