# La Mesa

La Mesa es un simulador de examen oral para estudiantes. Elegís hasta tres rivales de un plantel de nueve, cargás tus apuntes y estudiás frente a una mesa 3D. Cada personaje tiene su voz y su forma de enseñar, preguntar y evaluar, desde exigirte una definición precisa hasta pedirte que lo expliques con un ejemplo del recreo.

Podés aprender, practicar o rendir: ver [Modos](#modos). Respondés escribiendo o por micrófono. Tu voz se transcribe al español, un modelo de lenguaje responde como el personaje, apoyado en los fragmentos de tus apuntes que mejor se relacionan con la pregunta, y su respuesta se escucha con su voz. Todo puede correr en tu computadora o con la API de OpenAI: ver [Perfiles de voz e IA](#perfiles-de-voz-e-ia).

## Oral con voz en vivo

**Gemini Live** es la opción más simple si no tenés saldo en la API de OpenAI. La Mesa transmite el micrófono continuamente, el profe responde con su propia voz y podés interrumpirlo. La sesión puede preguntar y repreguntar sobre tus apuntes, cambiar de profe y darte una devolución oral.

1. Creá una clave en [Google AI Studio](https://aistudio.google.com/api-keys) en un proyecto con nivel gratuito. [Gemini 4 Live tiene cuota gratuita](https://aistudio.google.com/docs/pricing#gemini-4-live), sujeta a los [límites de tu proyecto](https://aistudio.google.com/docs/rate-limits).
2. En La Mesa, pegá tu resumen o tocá **Usar ejemplo**. Abrí **Oral rápido**, pegá la clave en **Clave de Gemini** y tocá **Conectar Gemini**. La app conserva la clave en memoria hasta que cierres el servidor local. Para guardarla entre reinicios, podés usar `npm run configurar-voz -- gemini`.
3. Tocá **Iniciar llamada** y autorizá el micrófono. **Oral rápido** te sienta frente a Vega, Molina y Tobi. Si querés armar tu mesa, elegí de uno a tres profes y el escenario, y tocá **Voz en vivo**. Los audífonos ayudan a evitar que el micrófono vuelva a captar al profe.
4. Contestá cuando quieras o interrumpí hablando. Tocá el nombre de otro profe para pasarle la palabra con el contexto de la charla. Usá **Pedir devolución** al terminar y luego **Terminar** para leer o descargar la transcripción. Si la conexión se corta, **Reconectar** retoma el contexto reciente, incluyendo la intervención parcial del profe.

Gemini recibe el material seleccionado y el audio. Google puede usar los datos del nivel gratuito para mejorar sus productos. Probalo con el ejemplo o con un resumen sin datos personales. Cada conexión de Gemini dura hasta ocho minutos y se puede reconectar conservando el contexto reciente. [Condiciones de Gemini](https://aistudio.google.com/docs/terms).

Si tenés saldo en [OpenAI API Platform](https://platform.openai.com/settings/organization/billing/overview), podés elegir **OpenAI Realtime** con `npm run configurar-voz`. El saldo de uso de Codex con sesión de ChatGPT se administra por separado del saldo de API. [Créditos de API de OpenAI](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions).

## Probalo en tu computadora

Necesitás Node.js 22.15 o posterior y un navegador con WebGL para ver la mesa animada. Para importar PDFs con texto seleccionable, instalá `pdftotext` de Poppler. También podés cargar TXT o Markdown o pegar tus apuntes.

```sh
git clone https://github.com/aguilarivan/la-mesa.git
cd la-mesa
npm ci
npm start
```

`npm start` inicia La Mesa y, si instalaste el [servicio local](#local), también lo inicia. La Mesa arranca en **Demo sin IA**. Podés activar **Voz en vivo** con Gemini o con OpenAI. Para activar también **Nube (OpenAI)** en el examen por texto, ejecutá `npm run configurar-voz`. `npm run configurar-voz` necesita Python 3 y guarda tu [clave de la API de OpenAI](https://platform.openai.com/api-keys) en `.env` sin mostrarla. El uso de la API puede generar cargos en tu cuenta. Sin clave, La Mesa funciona igual con el dictado y la voz del navegador y repregunta con reglas simples.

Abrí [La Mesa en localhost](http://127.0.0.1:4173), tocá **Usar ejemplo**, elegí de uno a tres rivales y después un escenario y un modo. La mesa 3D muestra tus elecciones a medida que las hacés. En **Voz e IA** podés cambiar de perfil. Tocá **Practicar por texto** para empezar.

**Ver demo**, en el paso de los apuntes, reproduce una escena guionada sobre el ciclo del agua con voces incluidas. **Usar ejemplo** carga los apuntes de ese mismo tema para que lo practiques. Al elegir rivales, **Escuchar voz** reproduce una muestra de cada personaje.

Un insulto dirigido al examinador llena la barra de tensión y cierra el oral de inmediato. Las trabas y las respuestas inseguras también suben la tensión, especialmente con Vega. En el oral por texto, la evaluación de cada respuesta también mueve la barra. Dos intentos seguidos sin respuesta cierran el oral. La primera traba da lugar a otra oportunidad. La mesa distingue frases explícitas como «no sé» de una respuesta que sigue desarrollando el tema.

En cada turno, el personaje dice en voz alta su explicación, su reacción a tu respuesta anterior y su pregunta. La voz arranca con la primera frase mientras se genera el resto. Podés silenciarlo con **♪ Voz activada** y volver a escucharlo con **♪ Escuchar de nuevo**. Para responder, escribí o tocá **Hablar**: la grabación termina sola cuando hacés una pausa, o cuando tocás **Terminar de hablar**. La transcripción aparece en el cuadro para que la revises antes de tocar **Responder**. Cada corrección trae, plegado, **Según tus apuntes**: el fragmento del que sale.

## Modos

| Modo | Qué hace el personaje | Ayudas | Devolución |
|---|---|---|---|
| Aprender | Explica un fragmento de tus apuntes y pregunta sobre él. Lola, Tobi y Zeta no enseñan: te piden que se lo expliques | Pista a pedido | Corrige cada respuesta con la idea correcta |
| Practicar | Pregunta y repregunta sobre lo que dijiste | Pista a pedido | Una observación y un veredicto en cada respuesta |
| Rendir | Pregunta y repregunta sin ayudar | Ninguna | Al final, con una nota orientativa del 1 al 10 |

Cada personaje evalúa con su propia rúbrica de tres criterios, que está en `web/characters.json`. Con IA, cada respuesta recibe un veredicto (correcta, incompleta o incorrecta), el concepto que faltó y los criterios que cumple. Sin IA, La Mesa compara tus palabras con las del fragmento y lo aclara en la devolución. Al terminar, la mesa comenta tu desempeño, resume qué dominaste y qué conviene repasar, y sugiere cómo estudiarlo. Quien preside la mesa lee ese comentario en voz alta.

La nota de Rendir promedia los veredictos: correcta vale 1, incompleta ½, e incorrecta o sin respuesta 0. Es una referencia, no una calificación. La voz en vivo también sigue el modo elegido.

## Tu progreso

La Mesa recuerda en este navegador tus apuntes y cómo te fue en cada tema, sin cuentas ni registro. La próxima mesa empieza por lo que te costó y te avisa, por ejemplo, «La última vez «Condensación» te salió incompleta». Después pasa por los temas que todavía no te preguntaron y deja para el final los que ya sabías. Al terminar, **Repasar lo que me costó** arma una mesa nueva solo con los temas incompletos o incorrectos.

Para practicar una parte, elegila en **Temas**, junto al modo. Si tus apuntes tienen títulos como `# La memoria`, `Unidad 2: La memoria` o `Tema 3`, aparecen las unidades. Si no, aparece cada tema. Por defecto entra todo el material. **Borrar del navegador**, en el paso de los apuntes, elimina los apuntes y el progreso guardados en ese navegador.

## Perfiles de voz e IA

Cada perfil define quién escucha tu respuesta (STT), quién arma la siguiente pregunta (LLM), quién la dice en voz alta (TTS) y quién busca en tus apuntes (RAG).

| Perfil | Escucha | Pregunta | Habla | Busca en tus apuntes | Qué necesitás |
|---|---|---|---|---|---|
| Nube (OpenAI) | OpenAI | OpenAI | OpenAI | Embeddings de OpenAI | Una clave de la API de OpenAI, de pago. Para la búsqueda, también el servicio local |
| Local | Whisper | Ollama | Piper | Embeddings de Ollama | Python, el servicio local y Ollama |
| Local + Edge | Whisper | Ollama | Edge TTS | Embeddings de Ollama | Lo mismo que Local, más internet para la voz |
| Demo sin IA, por defecto | Dictado del navegador | Reglas simples | Voz del navegador | Palabras clave | Nada |

El selector marca como «incompleto» un perfil al que le falta una pieza para escuchar, preguntar o hablar, y muestra el motivo. Mientras tanto, el navegador resuelve esa pieza, o las reglas simples si falta el modelo de lenguaje. Si falta la búsqueda, la mesa elige los fragmentos de tus apuntes por palabras clave. **Cómo activar cada perfil** resume estos pasos dentro de la app.

### Local

Si ya tenías instalado el servicio de una versión anterior, volvé a correr `npm run ai:instalar` para actualizar sus dependencias y reinicialo.

Todo corre en tu computadora. Con los modelos descargados, funciona sin internet.

1. Instalá [Python](https://www.python.org/downloads/) 3.10 o posterior y [Ollama](https://ollama.com/download).
2. Descargá el modelo de lenguaje con `ollama pull gemma3:4b` y el de embeddings, para buscar en tus apuntes, con `ollama pull bge-m3`. Si tu computadora tiene poca memoria, probá modelos más chicos y anotalos en `OLLAMA_MODEL` y `OLLAMA_EMBED_MODEL`.
3. Instalá el servicio local y descargá la voz de Piper:

   ```sh
   npm run ai:instalar
   npm run ai:voz
   ```

   `ai:instalar` crea un entorno de Python en `ai-service/.venv`, instala las dependencias, entre ellas LangChain, y descarga el modelo de Whisper (`small`, unos cientos de MB). `ai:voz` descarga la voz `es_AR-daniela-high`. Para otra voz, pasá su nombre, como en `npm run ai:voz -- es_MX-claude-high`, y anotalo en `PIPER_VOICE`.
4. Reiniciá La Mesa con `npm start`, que ahora inicia también el servicio, y elegí **Local**. Para iniciar el servicio aparte, usá `npm run ai`.

Whisper funciona mejor con una GPU, pero también corre en CPU. Si las respuestas tardan mucho, probá `WHISPER_MODEL=base`.

### Local + Edge

Igual que Local, pero la voz sale de Edge TTS, el servicio de lectura en voz alta de Microsoft Edge. Suena más natural y cada personaje tiene su propia voz, pero necesita internet. Usa `edge-tts`, un cliente no oficial, y puede dejar de funcionar si Microsoft cambia el servicio. Este perfil no usa la voz de Piper.

### Nube (OpenAI)

La primera vez se abre en **Demo sin IA**. Podés elegir **Nube (OpenAI)** en la mesa o cambiar el valor inicial con `PROFILE`.

1. Creá una [clave de la API de OpenAI](https://platform.openai.com/api-keys). El uso de la API puede generar cargos en tu cuenta.
2. Ejecutá `npm run configurar-voz` en una terminal local. El asistente necesita Python 3 y guarda la clave en `.env` sin mostrarla. También podés copiar `.env.example` a `.env` y editarlo.
3. Recargá La Mesa y elegí **Nube (OpenAI)**.
4. Opcional: para que la mesa busque en tus apuntes con embeddings de OpenAI, instalá el servicio local con `npm run ai:instalar` y reiniciá La Mesa con `npm start`, que lo inicia. La instalación también trae Whisper y Piper, aunque este perfil no los use. En la mesa, marcá **Enviar todos mis apuntes a OpenAI para mejorar la búsqueda** antes de empezar. Si dejás la casilla sin marcar o falta el servicio, la mesa elige los fragmentos por palabras clave.

La clave también habilita **Entrar con voz en vivo**, una charla con la API Realtime por WebRTC. En esa charla podés interrumpir al profe y cambiar de personaje.

### Personalizado

Desde `.env` podés combinar piezas de distintos perfiles. Por ejemplo, para transcribir con Whisper, preguntar con OpenAI y hablar con Edge TTS:

```sh
STT_PROVIDER=whisper
LLM_PROVIDER=openai
TTS_PROVIDER=edge
RAG_PROVIDER=openai
```

`RAG_PROVIDER` acepta `keywords` (palabras clave en el navegador), `ollama` u `openai`. Con esas variables aparece el perfil **Personalizado**. Para que aparezca elegido al abrir, sumá `PROFILE=personalizado`. Los modelos y las demás opciones están en [`.env.example`](.env.example).

### Búsqueda en tus apuntes (RAG)

Al iniciar un oral por texto con la búsqueda habilitada, el servicio local parte tus apuntes en fragmentos de hasta 800 caracteres con LangChain, calcula un embedding de cada uno con el proveedor del perfil y los guarda en memoria. En cada turno, la API busca los seis fragmentos más parecidos al tema, la pregunta y tu respuesta, y se los pasa al modelo como contexto. La corrección de cada respuesta y la revisión final muestran otros fragmentos que consultó la mesa.

Los mismos apuntes no se procesan dos veces: el índice de los últimos diez se guarda en `ai-service/data/rag/`, o en la carpeta de `RAG_DIR`. Si el servicio local no responde, la mesa elige los fragmentos por palabras clave en el navegador.

## Cómo está hecho

```text
navegador ──► API en NestJS (127.0.0.1:4173) ──┬──► OpenAI, Ollama
                                               └──► servicio local en Python (127.0.0.1:8001)
                                                    Whisper, Piper, Edge TTS y RAG con LangChain
```

- `web/`: la interfaz, en HTML y JavaScript sin compilar, con la mesa 3D en Three.js. `web/characters.json` tiene la ficha de cada personaje: cómo pregunta, enseña y evalúa, y su voz para cada proveedor.
- `api/`: la API en NestJS y TypeScript. Sirve la interfaz, elige los proveedores según el perfil y atiende `/ai/status`, `/ai/turn`, `/ai/summary`, `/rag/index`, `/stt`, `/tts`, `/ai/live`, `/ai/live/gemini` y `/pdf`.
- `ai-service/`: un servicio en Python con FastAPI para Whisper (faster-whisper), Piper, Edge TTS y la búsqueda en los apuntes con LangChain.
- `scripts/`: el arranque de `npm start`, los comandos `npm run ai…` y el asistente de la clave.
- `e2e/`: los recorridos en el navegador, con Playwright.

El navegador solo habla con la API. La API llama al servicio local y a los proveedores externos. En [features.md](features.md) figura qué está hecho y qué falta.

## Privacidad y alcance

- **Demo sin IA**: la app no envía datos. El dictado y algunas voces del navegador, como las de Google en Chrome, funcionan en línea y envían el audio o el texto a su proveedor.
- **Local**: el audio, los apuntes y el diálogo no salen de tu computadora. Internet solo hace falta para descargar los modelos y la voz.
- **Local + Edge**: además, el texto de cada pregunta va a Microsoft para generar la voz.
- **Nube**: el audio de tus respuestas, extractos de los apuntes, el diálogo y el texto de las preguntas van a OpenAI. Si autorizás la búsqueda con OpenAI antes de empezar, también van tus apuntes completos en fragmentos para calcular los embeddings. La voz en vivo envía el audio del micrófono, el material de estudio y el contexto de la charla.
- La app no guarda audio ni transcripciones. Para no procesar dos veces los mismos apuntes, el servicio local guarda el texto y los embeddings de los últimos diez en `ai-service/data/rag/`, fuera de Git. **Borrar todos los índices locales** vacía ese caché en memoria y en disco para toda la instalación. **Borrar del navegador** elimina los apuntes y el progreso de ese navegador, que también recuerda tu perfil y modo. La clave vive en tu `.env`, fuera de Git. Si cambiás o quitás la clave de ese archivo, la API relee el valor y el cambio también se aplica a la búsqueda. Si definiste la clave como variable de entorno al arrancar, esa variable tiene prioridad.
- El programa está pensado para uso local. Para ofrecerlo como servicio hacen falta controles adicionales de acceso, privacidad y consumo. Consultá [Seguridad](SECURITY.md).

## Desarrollo

```sh
npm run dev       # API con recarga automática
npm test          # tests de la API (Vitest)
npm run test:web  # recorridos en el navegador (Playwright)
npm run lint      # oxlint
npm run test:ai   # tests del servicio local (pytest), después de npm run ai:instalar
```

La primera vez, `npm run test:web` necesita el navegador de Playwright: `npx playwright install chromium`. Los recorridos usan el perfil Demo y responden la voz y la IA desde el test, así que no necesitan claves ni internet.

## Contribuir

Se reciben ideas de rivales, mejoras de accesibilidad y reportes de errores. Revisá [Cómo contribuir](CONTRIBUTING.md) antes de abrir un issue o PR.

Código y documentación bajo [licencia MIT](LICENSE). Los [créditos visuales](ASSETS.md) incluyen el origen de las ilustraciones y los prompts utilizados.
