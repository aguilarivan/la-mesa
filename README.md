# La Mesa

La Mesa es un simulador de examen oral para estudiantes. Elegís hasta tres rivales de un plantel de nueve, cargás tus apuntes y estudiás frente a una mesa 3D. Cada personaje tiene su voz y su forma de enseñar, preguntar y evaluar, desde exigirte una definición precisa hasta pedirte que lo expliques con un ejemplo del recreo.

Podés aprender, practicar, rendir o jugar un concurso: ver [Modos](#modos). Respondés escribiendo o por micrófono. Tu voz se transcribe al español, un modelo de lenguaje responde como el personaje, apoyado en los fragmentos de tus apuntes que mejor se relacionan con la pregunta, y su respuesta se escucha con su voz. Todo puede correr en tu computadora o con la API de OpenAI: ver [Perfiles de voz e IA](#perfiles-de-voz-e-ia).

## Probalo en tu computadora

Necesitás Node.js 22.15 o posterior y un navegador con WebGL para ver la mesa animada. Para importar PDFs con texto seleccionable, instalá `pdftotext` de Poppler. También podés cargar TXT o Markdown o pegar tus apuntes.

```sh
git clone https://github.com/aguilarivan/la-mesa.git
cd la-mesa
npm ci
npm start
```

`npm start` inicia La Mesa y, si instalaste el [servicio local](#local), también lo inicia. La Mesa arranca en **Demo sin IA**. Para usar IA, tocá **⚙** (Configuración), arriba a la derecha: ahí elegís el modo (sin IA, local, OpenAI, Claude, Amazon Bedrock o personalizado) y pegás la clave que corresponda. La clave se guarda en `.env` y no se vuelve a mostrar. El uso de estas APIs puede generar cargos en tu cuenta. Sin clave, La Mesa funciona igual con el dictado y la voz del navegador y repregunta con reglas simples.

Abrí [La Mesa en localhost](http://127.0.0.1:4173), tocá **Probar con un ejemplo**, elegí de uno a tres rivales y después el modo y la sala. La mesa 3D muestra tus elecciones a medida que las hacés. En **Voz e IA** podés cambiar de perfil para este navegador. Tocá **Empezar por texto** o **Empezar en vivo**. Arriba, cada paso hecho muestra un ✓ y lo que elegiste, y podés volver a él con un toque.

**Ver demo**, en el paso de los apuntes, reproduce una escena guionada sobre el ciclo del agua con voces incluidas. **Probar con un ejemplo** carga los apuntes de ese mismo tema para que lo practiques. Al elegir rivales, **Escuchar voz** reproduce una muestra de cada personaje.

Un insulto dirigido al examinador o dos intentos seguidos sin respuesta cierran el oral. La primera traba da lugar a otra oportunidad. La mesa distingue frases explícitas como «no sé» de una respuesta que sigue desarrollando el tema.

En cada turno, el personaje dice en voz alta su explicación, su reacción a tu respuesta anterior y su pregunta. La voz arranca con la primera frase mientras se genera el resto. Podés silenciarlo con **♪ Voz activada** y volver a escucharlo con **♪ Escuchar de nuevo**. Para responder, escribí o tocá **Hablar**: la grabación termina sola cuando hacés una pausa, o cuando tocás **Terminar de hablar**. La transcripción aparece en el cuadro para que la revises antes de tocar **Responder**. Cada corrección trae, plegado, **Según tus apuntes**: el fragmento del que sale.

## Modos

| Modo | Qué hace el personaje | Ayudas | Devolución |
|---|---|---|---|
| Aprender | Explica un fragmento de tus apuntes y pregunta sobre él. Lola, Tobi y Zeta no enseñan: te piden que se lo expliques | Pista a pedido | Corrige cada respuesta con la idea correcta |
| Practicar | Pregunta y repregunta sobre lo que dijiste | Pista a pedido | Una observación y un veredicto en cada respuesta |
| Rendir | Pregunta y repregunta sin ayudar | Ninguna | Al final, con una nota orientativa del 1 al 10 |
| Concurso | Conduce un juego de preguntas de cuatro opciones. Si hay varios rivales, se turnan | 50/50 y Qué dice la gente, una vez cada uno | El premio y el repaso de cada pregunta |

Cada personaje evalúa con su propia rúbrica de tres criterios, que está en `web/characters.json`. Ahí también está su forma de hablar (`speech`): cómo habla, sus muletillas, lo que nunca diría y frases de muestra. Con IA, el modelo y la voz en vivo imitan ese tono; sin IA, las repreguntas abren con una de sus muletillas. La Dra. Vega insulta en broma todo el tiempo (`strongLanguage`), y su tarjeta lo avisa con **Lenguaje fuerte**. Nunca insulta por origen, género, orientación, religión, discapacidad o el cuerpo. Con IA, cada respuesta recibe un veredicto (correcta, incompleta o incorrecta), el concepto que faltó y los criterios que cumple. Sin IA, La Mesa compara tus palabras con las del fragmento y lo aclara en la devolución. Al terminar, la mesa comenta tu desempeño, resume qué dominaste y qué conviene repasar, y sugiere cómo estudiarlo. Quien preside la mesa lee ese comentario en voz alta. La devolución se lee de corrido: primero el resumen y después cada respuesta con su evaluación y la cita de los apuntes.

La nota de Rendir promedia los veredictos: correcta vale 1, incompleta ½, e incorrecta o sin respuesta 0. Es una referencia, no una calificación. La voz en vivo también sigue el modo elegido.

En el Concurso, cada acierto sube el premio por una escalera que termina en $1.000.000. Acertar la pregunta de $25.000 asegura ese premio: si después te equivocás, te lo llevás igual; si te equivocás antes, te vas sin nada. **Me planto** te retira con lo ganado y pide un segundo toque para confirmar. Elegís tocando una opción o con las teclas A, B, C y D, y antes de revelar hay un momento de suspenso. Con IA, son diez preguntas: quien conduce arma cada una con su personalidad, a partir de un fragmento de tus apuntes, y la dificultad sube con el premio. Sin IA, las preguntas salen de las líneas «Tema: definición» de tus apuntes, que necesitan al menos cuatro temas escritos así. Con cuatro temas son ocho preguntas, y la escalera arranca más arriba. El concurso se juega por texto: no usa la voz en vivo.

## Tu progreso

La Mesa recuerda en este navegador tus apuntes y cómo te fue en cada tema, sin cuentas ni registro. La próxima mesa empieza por lo que te costó y te avisa, por ejemplo, «La última vez «Condensación» te salió incompleta». Después pasa por los temas que todavía no te preguntaron y deja para el final los que ya sabías. Al terminar, **Repasar lo que me costó** arma una mesa nueva solo con los temas incompletos o incorrectos. En el Concurso, arma otro concurso que empieza por los temas que erraste.

Para practicar una parte, elegila en **Temas**, junto al modo. Si tus apuntes tienen títulos como `# La memoria`, `Unidad 2: La memoria` o `Tema 3`, aparecen las unidades. Si no, aparece cada tema. Por defecto entra todo el material. **Borrar del navegador**, en el paso de los apuntes, elimina los apuntes y el progreso guardados en ese navegador.

## Perfiles de voz e IA

Cada perfil define quién escucha tu respuesta (STT), quién arma la siguiente pregunta (LLM), quién la dice en voz alta (TTS) y quién busca en tus apuntes (RAG).

| Perfil | Escucha | Pregunta | Habla | Busca en tus apuntes | Qué necesitás |
|---|---|---|---|---|---|
| Nube (OpenAI) | OpenAI | OpenAI | OpenAI | Embeddings de OpenAI | Una clave de la API de OpenAI, de pago. Para la búsqueda, también el servicio local |
| Local | Whisper | Ollama | Piper | Embeddings de Ollama | Python, el servicio local y Ollama |
| Local + Edge | Whisper | Ollama | Edge TTS | Embeddings de Ollama | Lo mismo que Local, más internet para la voz |
| Nube (Claude) | Dictado del navegador | Claude (Anthropic) | Voz del navegador | Palabras clave | Una clave de la API de Anthropic, de pago |
| Amazon Bedrock (Claude) | Dictado del navegador | Claude en Bedrock | Voz del navegador | Palabras clave | Una clave de la API de Amazon Bedrock y la región |
| Demo sin IA, por defecto | Dictado del navegador | Reglas simples | Voz del navegador | Palabras clave | Nada |

**⚙ Configuración** muestra qué le falta a cada perfil, guarda las claves y el modo elegido en `.env` y arma el perfil personalizado. Los cambios se usan enseguida, sin reiniciar. Claude no transcribe, no habla ni calcula embeddings: en sus perfiles, el navegador escucha y lee las preguntas, y la mesa busca en tus apuntes por palabras clave. Con **Personalizado** podés combinar Claude con Whisper, Piper o Edge TTS.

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
2. En **⚙ Configuración**, elegí **Nube (OpenAI)**, pegá la clave y tocá **Guardar**. También podés ejecutar `npm run configurar-voz` en una terminal (necesita Python 3) o copiar `.env.example` a `.env` y editarlo.
4. Opcional: para que la mesa busque en tus apuntes con embeddings de OpenAI, instalá el servicio local con `npm run ai:instalar` y reiniciá La Mesa con `npm start`, que lo inicia. La instalación también trae Whisper y Piper, aunque este perfil no los use. En la mesa, marcá **Enviar todos mis apuntes a OpenAI para mejorar la búsqueda** antes de empezar. Si dejás la casilla sin marcar o falta el servicio, la mesa elige los fragmentos por palabras clave.

La clave también habilita **Entrar con voz en vivo**, una charla con la API Realtime por WebRTC. En esa charla podés interrumpir al profe y cambiar de personaje. Durante los primeros 3 segundos de cada respuesta el micrófono queda en silencio, así un ruido mínimo no lo corta; después podés interrumpirlo hablando. La voz en vivo solo existe con OpenAI: Claude y Bedrock no tienen voz en tiempo real.

### Nube (Claude)

Claude arma las preguntas y evalúa tus respuestas contra los apuntes y la rúbrica de cada personaje, con salida JSON estructurada.

1. Creá una clave en la [Claude Console](https://platform.claude.com/settings/keys). El uso de la API puede generar cargos en tu cuenta.
2. En **⚙ Configuración**, elegí **Nube (Claude)**, pegá la clave y tocá **Guardar**.

Usa `claude-opus-5-5` con esfuerzo bajo, para que cada turno sea ágil. Podés cambiarlos con `ANTHROPIC_MODEL` y `CLAUDE_EFFORT` (`low`, `medium`, `high`, `xhigh` o `max`). Si Claude se niega a responder un turno, la API de Anthropic lo reintenta con otro modelo (`fallbacks: "default"`).

### Amazon Bedrock (Claude)

Claude dentro de tu cuenta de AWS, por el endpoint `bedrock-mantle`. Sirve para preguntar y evaluar; no tiene voz en vivo.

1. Generá una [clave de la API de Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys.html) con permiso para usar Claude en la región que elijas.
2. En **⚙ Configuración**, elegí **Amazon Bedrock (Claude)**, pegá la clave, escribí la región (por ejemplo, `us-east-1`) y tocá **Guardar**.

El modelo por defecto es `anthropic.claude-opus-5-5`; se cambia con `BEDROCK_MODEL`. Las claves de corto plazo vencen a las 12 horas: si Bedrock rechaza la clave, generá otra y volvé a cargarla.

### Personalizado

En **⚙ Configuración**, elegí **Personalizado** y un proveedor para cada pieza. También se puede hacer desde `.env`. Por ejemplo, para transcribir con Whisper, preguntar con OpenAI y hablar con Edge TTS:

```sh
STT_PROVIDER=whisper
LLM_PROVIDER=openai
TTS_PROVIDER=edge
RAG_PROVIDER=openai
```

`LLM_PROVIDER` acepta `rules`, `ollama`, `openai`, `anthropic` o `bedrock`. `RAG_PROVIDER` acepta `keywords` (palabras clave en el navegador), `ollama` u `openai`. Con esas variables aparece el perfil **Personalizado**. Para que aparezca elegido al abrir, sumá `PROFILE=personalizado`. Los modelos y las demás opciones están en [`.env.example`](.env.example).

### Búsqueda en tus apuntes (RAG)

Al iniciar un oral por texto con la búsqueda habilitada, el servicio local parte tus apuntes en fragmentos de hasta 800 caracteres con LangChain, calcula un embedding de cada uno con el proveedor del perfil y los guarda en memoria. En cada turno, la API busca los seis fragmentos más parecidos al tema, la pregunta y tu respuesta, y se los pasa al modelo como contexto. La corrección de cada respuesta y la revisión final muestran otros fragmentos que consultó la mesa.

Los mismos apuntes no se procesan dos veces: el índice de los últimos diez se guarda en `ai-service/data/rag/`, o en la carpeta de `RAG_DIR`. Si el servicio local no responde, la mesa elige los fragmentos por palabras clave en el navegador.

## Cómo está hecho

```text
navegador ──► API en NestJS (127.0.0.1:4173) ──┬──► OpenAI, Claude (Anthropic o Bedrock), Ollama
                                               └──► servicio local en Python (127.0.0.1:8001)
                                                    Whisper, Piper, Edge TTS y RAG con LangChain
```

- `web/`: la interfaz, en HTML y JavaScript sin compilar, con la mesa 3D en Three.js. `web/characters.json` tiene la ficha de cada personaje: cómo pregunta, enseña, evalúa y habla, y su voz para cada proveedor.
- `api/`: la API en NestJS y TypeScript. Sirve la interfaz, elige los proveedores según el perfil y atiende `/ai/status`, `/ai/turn`, `/ai/summary`, `/ai/quiz`, `/rag/index`, `/stt`, `/tts`, `/ai/live`, `/pdf` y `/config`.
- `ai-service/`: un servicio en Python con FastAPI para Whisper (faster-whisper), Piper, Edge TTS y la búsqueda en los apuntes con LangChain.
- `scripts/`: el arranque de `npm start`, los comandos `npm run ai…` y el asistente de la clave.
- `e2e/`: los recorridos en el navegador, con Playwright.

El navegador solo habla con la API. La API llama al servicio local y a los proveedores externos. En [features.md](features.md) figura qué está hecho y qué falta.

## Privacidad y alcance

- **Demo sin IA**: la app no envía datos. El dictado y algunas voces del navegador, como las de Google en Chrome, funcionan en línea y envían el audio o el texto a su proveedor.
- **Local**: el audio, los apuntes y el diálogo no salen de tu computadora. Internet solo hace falta para descargar los modelos y la voz.
- **Local + Edge**: además, el texto de cada pregunta va a Microsoft para generar la voz.
- **Nube (Claude)** y **Amazon Bedrock**: extractos de los apuntes, el diálogo y tus respuestas van a Anthropic o a Amazon Bedrock para armar las preguntas y evaluarte. El audio queda en el navegador.
- **Nube (OpenAI)**: el audio de tus respuestas, extractos de los apuntes, el diálogo y el texto de las preguntas van a OpenAI. Si autorizás la búsqueda con OpenAI antes de empezar, también van tus apuntes completos en fragmentos para calcular los embeddings. La voz en vivo envía el audio del micrófono, el material de estudio y el contexto de la charla.
- La app no guarda audio ni transcripciones. Para no procesar dos veces los mismos apuntes, el servicio local guarda el texto y los embeddings de los últimos diez en `ai-service/data/rag/`, fuera de Git. **Borrar todos los índices locales**, en el último paso de **⚙ Configuración**, vacía ese caché en memoria y en disco para toda la instalación. **Borrar del navegador** elimina los apuntes y el progreso de ese navegador, que también recuerda tu perfil y modo. Las claves viven en tu `.env`, fuera de Git. **⚙ Configuración** las escribe ahí y nunca las devuelve: solo informa si hay una guardada. Si cambiás o quitás una clave, la API relee el valor y el cambio también se aplica a la búsqueda. Si definiste una clave como variable de entorno al arrancar, esa variable tiene prioridad y Configuración lo avisa. Solo se puede cambiar la configuración desde la propia página en `localhost`.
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
