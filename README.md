# La Mesa

La Mesa es un simulador de examen oral para estudiantes. Elegís hasta tres rivales de un plantel de nueve, cargás tus apuntes y rendís frente a una mesa 3D. Cada personaje tiene su voz y su forma de preguntar, desde exigirte una definición precisa hasta pedirte que lo expliques con un ejemplo del recreo.

Respondés escribiendo o por micrófono. Tu voz se transcribe al español, un modelo de lenguaje repregunta como el personaje y la pregunta se escucha con su voz. Todo puede correr en tu computadora o con la API de OpenAI: ver [Perfiles de voz e IA](#perfiles-de-voz-e-ia).

## Probalo en tu computadora

Necesitás Node.js 22.15 o posterior y un navegador con WebGL para ver la mesa animada. Para importar PDFs con texto seleccionable, instalá `pdftotext` de Poppler. También podés cargar TXT o Markdown o pegar tus apuntes.

```sh
git clone https://github.com/aguilarivan/la-mesa.git
cd la-mesa
npm ci
npm run configurar-voz
npm start
```

La Mesa usa OpenAI por defecto. `npm run configurar-voz` necesita Python 3 y guarda tu [clave de la API de OpenAI](https://platform.openai.com/api-keys) en `.env` sin mostrarla. El uso de la API puede generar cargos en tu cuenta. Sin clave, La Mesa funciona igual con el dictado y la voz del navegador y repregunta con reglas simples.

Abrí [La Mesa en localhost](http://127.0.0.1:4173), tocá **Usar ejemplo**, elegí de uno a tres rivales y después un escenario. La mesa 3D muestra tus elecciones a medida que las hacés. En **Voz e IA** podés cambiar de perfil. Tocá **Practicar por texto** para empezar.

En cada turno, el personaje dice su pregunta en voz alta, junto con su reacción a tu respuesta anterior. Podés silenciarlo con **♪ Voz activada**. Para responder, escribí o tocá **Hablar** y después **Terminar de hablar**. La transcripción aparece en el cuadro para que la revises antes de tocar **Responder**.

## Perfiles de voz e IA

Cada perfil define quién escucha tu respuesta (STT), quién arma la siguiente pregunta (LLM) y quién la dice en voz alta (TTS).

| Perfil | Escucha | Pregunta | Habla | Qué necesitás |
|---|---|---|---|---|
| Nube (OpenAI), por defecto | OpenAI | OpenAI | OpenAI | Una clave de la API de OpenAI, de pago |
| Local | Whisper | Ollama | Piper | Python, el servicio de voz y Ollama |
| Local + Edge | Whisper | Ollama | Edge TTS | Lo mismo que Local, más internet para la voz |
| Demo sin IA | Dictado del navegador | Reglas simples | Voz del navegador | Nada |

El selector marca como «incompleto» un perfil al que le falta una pieza y muestra el motivo. Mientras tanto, el navegador resuelve esa pieza, o las reglas simples si falta el modelo de lenguaje. **Cómo activar cada perfil** resume estos pasos dentro de la app.

### Local

Todo corre en tu computadora. Con los modelos descargados, funciona sin internet.

1. Instalá [Python](https://www.python.org/downloads/) 3.10 o posterior y [Ollama](https://ollama.com/download).
2. Descargá el modelo de lenguaje con `ollama pull gemma3:4b`. Si tu computadora tiene poca memoria, probá uno más chico y anotalo en `OLLAMA_MODEL`.
3. Instalá el servicio de voz y descargá la voz de Piper:

   ```sh
   npm run ai:instalar
   npm run ai:voz
   ```

   `ai:instalar` crea un entorno de Python en `ai-service/.venv`, instala las dependencias y descarga el modelo de Whisper (`small`, unos cientos de MB). `ai:voz` descarga la voz `es_AR-daniela-high`. Para otra voz, pasá su nombre, como en `npm run ai:voz -- es_MX-claude-high`, y anotalo en `PIPER_VOICE`.
4. Iniciá el servicio con `npm run ai` y dejalo corriendo en otra terminal. Recargá La Mesa y elegí **Local**.

Whisper funciona mejor con una GPU, pero también corre en CPU. Si las respuestas tardan mucho, probá `WHISPER_MODEL=base`.

### Local + Edge

Igual que Local, pero la voz sale de Edge TTS, el servicio de lectura en voz alta de Microsoft Edge. Suena más natural y cada personaje tiene su propia voz, pero necesita internet. Usa `edge-tts`, un cliente no oficial, y puede dejar de funcionar si Microsoft cambia el servicio. Este perfil no usa la voz de Piper.

### Nube (OpenAI)

Es el perfil que aparece elegido al abrir. Para que aparezca otro, indicalo en `PROFILE`.

1. Creá una [clave de la API de OpenAI](https://platform.openai.com/api-keys). El uso de la API puede generar cargos en tu cuenta.
2. Ejecutá `npm run configurar-voz` en una terminal local. El asistente necesita Python 3 y guarda la clave en `.env` sin mostrarla. También podés copiar `.env.example` a `.env` y editarlo.
3. Recargá La Mesa y elegí **Nube (OpenAI)**.

La clave también habilita **Entrar con voz en vivo**, una charla con la API Realtime por WebRTC. En esa charla podés interrumpir al profe y cambiar de personaje.

### Personalizado

Desde `.env` podés combinar piezas de distintos perfiles. Por ejemplo, para transcribir con Whisper, preguntar con OpenAI y hablar con Edge TTS:

```sh
STT_PROVIDER=whisper
LLM_PROVIDER=openai
TTS_PROVIDER=edge
```

Con esas variables aparece el perfil **Personalizado**. Para que aparezca elegido al abrir, sumá `PROFILE=personalizado`. Los modelos y las demás opciones están en [`.env.example`](.env.example).

## Cómo está hecho

```text
navegador ──► API en NestJS (127.0.0.1:4173) ──┬──► OpenAI, Ollama
                                               └──► servicio de voz en Python (127.0.0.1:8001)
                                                    Whisper, Piper, Edge TTS
```

- `web/`: la interfaz, en HTML y JavaScript sin compilar, con la mesa 3D en Three.js. `web/characters.json` tiene la ficha de cada personaje, con su voz para cada proveedor.
- `api/`: la API en NestJS y TypeScript. Sirve la interfaz, elige los proveedores según el perfil y atiende `/ai/status`, `/ai/turn`, `/stt`, `/tts`, `/ai/live` y `/pdf`.
- `ai-service/`: un servicio en Python con FastAPI para Whisper (faster-whisper), Piper y Edge TTS. En la versión 2 va a sumar la búsqueda en los apuntes (RAG).
- `scripts/`: los comandos `npm run ai…` y el asistente de la clave.

El navegador solo habla con la API. La API llama al servicio de voz y a los proveedores externos. En [features.md](features.md) figura qué está hecho y qué falta.

## Privacidad y alcance

- **Demo sin IA**: la app no envía datos. El dictado y algunas voces del navegador, como las de Google en Chrome, funcionan en línea y envían el audio o el texto a su proveedor.
- **Local**: el audio, los apuntes y el diálogo no salen de tu computadora. Internet solo hace falta para descargar los modelos y la voz.
- **Local + Edge**: además, el texto de cada pregunta va a Microsoft para generar la voz.
- **Nube**: el audio de tus respuestas, extractos de los apuntes, el diálogo y el texto de las preguntas van a OpenAI. La voz en vivo envía el audio del micrófono, el material de estudio y el contexto de la charla.
- La app no guarda apuntes, audio ni transcripciones. La clave vive en tu `.env`, fuera de Git.
- El programa está pensado para uso local. Para ofrecerlo como servicio hacen falta controles adicionales de acceso, privacidad y consumo. Consultá [Seguridad](SECURITY.md).

## Desarrollo

```sh
npm run dev       # API con recarga automática
npm test          # tests de la API (Vitest)
npm run lint      # oxlint
npm run test:ai   # tests del servicio de voz (pytest), después de npm run ai:instalar
```

## Contribuir

Se reciben ideas de rivales, mejoras de accesibilidad y reportes de errores. Revisá [Cómo contribuir](CONTRIBUTING.md) antes de abrir un issue o PR.

Código y documentación bajo [licencia MIT](LICENSE). Los [créditos visuales](ASSETS.md) incluyen el origen de las ilustraciones y los prompts utilizados.
