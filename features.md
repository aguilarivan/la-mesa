# Features de La Mesa

Estado: ✅ hecho · 🟡 parcial · ⬜ pendiente

## Idea

Un conjunto de personajes (avatares) para estudiar. Hablás por micrófono, el audio se transcribe al español, un LLM responde como el personaje elegido y su respuesta se escucha con la voz propia de ese personaje. Cada personaje tiene su forma de enseñar, preguntar y evaluar.

---

## 1. Preparación

- ✅ Cargar apuntes: PDF (con `pdftotext`), TXT o MD, o pegar el texto
- ✅ Material de ejemplo ("Ciclo del agua")
- ✅ **Ver demo**: escena guionada sobre el ciclo del agua, con voces grabadas, pausa y avance manual
- ✅ **Escuchar voz**: muestra grabada de cada personaje al elegir rivales
- ✅ Elegir de 1 a 3 rivales entre 9 personajes
- ✅ Forma de hablar propia de cada personaje (manera, muletillas, lo que evita y frases de muestra), con IA, en vivo y sin IA
- ✅ Elegir uno de 6 escenarios (UTN, Harvard, Colegio Arcano, Estación orbital, Aula submarina, Bodegón)
- ✅ Vista previa de la mesa 3D (Three.js) con los personajes elegidos
- ✅ Elegir el perfil de voz e IA, con el detalle de cada pieza y los datos que salen de la computadora
- ✅ Elegir qué practicar en **Temas**: las unidades, si los apuntes tienen títulos (`# …`, `Unidad 2…`, `Tema 3…`), o cada tema. Por defecto, todo el material.
- ✅ Recordar los últimos apuntes en el navegador para seguir la próxima vez. **Borrar** elimina lo guardado.
- ✅ Materias: cada una con sus apuntes, la fecha del examen, el progreso por tema y el historial. Se crean, se renombran y se borran en **Tu materia**. Lo guardado antes pasa a ser la primera materia, y **Usar ejemplo** no pisa los apuntes de otra.
- ✅ Fecha del examen con cuenta regresiva: acota los repasos para llegar a la víspera con todo repasado
- ✅ Elegir el modo de sesión: aprender, practicar, rendir, concurso o bolillero (ver punto 4). El navegador lo recuerda.
- ⬜ Configurar cuántos turnos tiene cada personaje

## 2. Personajes

- ✅ 9 personajes con nombre, tipo, personalidad, plantilla de pregunta y repregunta local
  - Dra. Vega (precisión y lenguaje fuerte), Prof. Molina (paciente), Lic. Rojas (casos), Lola (de cero), Dr. Salvatierra (teoría), Profe Cruz (contraejemplos), Tobi (nene de 9 años), Zeta (alien), Pipo (payaso serio)
- ✅ Voz y estilo de habla propios en modo vivo (voces de OpenAI)
- ✅ Voz propia en modo texto: cada personaje lee su reacción y su pregunta con su voz de Edge TTS, Piper u OpenAI, según el perfil. Sin voz del servidor, usa la del navegador con su velocidad y tono.
- ✅ Mapa de voces por proveedor (navegador, OpenAI, Edge y Piper) para cada personaje
  - Con Piper todos comparten la voz descargada y cambia la velocidad. La ficha admite una voz y un hablante propios (`voice.piper.voice` y `speaker`), pero ninguna los define todavía.
- 🟡 Personajes definidos en datos (`web/characters.json`): ficha, aspecto, voces, forma de enseñar, repreguntas locales y rúbrica. Dos gestos de la mesa 3D siguen en el código.
- ✅ Rol "docente": seis personajes explican un fragmento con su estilo (`teach`) y después preguntan. Lola, Tobi y Zeta no enseñan: piden que se lo expliquen.
- ✅ Cierre del oral: un insulto directo o dos trabas seguidas («no sé», pasar) cierran la mesa con una frase grabada del personaje. La primera traba da otra oportunidad.
- ✅ Rúbrica de evaluación propia de cada personaje: tres criterios (`rubric`), y la IA marca cuáles cumple cada respuesta
- ✅ Lenguaje fuerte (`strongLanguage`): la Dra. Vega insulta al estudiante en broma y seguido, con IA, en vivo y sin IA. Su tarjeta lo avisa. Nunca insulta por origen, género, orientación, religión, discapacidad o el cuerpo, y un insulto del estudiante igual cierra la mesa.

## 3. Entrada de voz (STT)

- ✅ Dictado con la API del navegador (Web Speech) en el perfil Demo y como respaldo. El audio va al proveedor del navegador, no al backend.
- 🟡 Modo vivo con OpenAI Realtime: el modelo escucha el audio directamente y transcribe como subproducto
- ✅ Grabar con `MediaRecorder`: **Hablar** empieza y **Terminar de hablar** envía el audio al backend. Corta solo a los 2 minutos.
- ✅ Endpoint `POST /stt` que recibe el audio y devuelve texto en español. Usa la pregunta como contexto para la transcripción; en la exposición del bolillero, el título y los temas de la bolilla.
- ✅ Exposición larga: en el bolillero la grabación no se corta en las pausas y dura hasta 6 minutos; el dictado del navegador sigue de corrido. **Terminar la exposición** mientras grabás transcribe y entrega.
- ✅ Proveedor **local**: faster-whisper en el servicio de Python (`WHISPER_MODEL`, `small` por defecto)
- ✅ Proveedor **nube**: API de transcripción de OpenAI (`OPENAI_STT_MODEL`, `whisper-1` por defecto)
- ✅ Mostrar la transcripción y permitir corregirla antes de enviarla
- ✅ Terminar la grabación cuando el estudiante deja de hablar: después de hablar, dos segundos de silencio la cortan. La detección corre en el navegador (Web Audio) y su umbral sigue al ruido de fondo.
- ⬜ Opción para enviar la respuesta sin revisar la transcripción

## 4. Diálogo con el LLM

- ✅ Turno por texto `/ai/turn` con fases apertura, repregunta y devolución. La salida JSON pide solo lo que usa cada modo y fase: explicación, pregunta, pista, devolución y evaluación.
- ✅ Personalidad y estilo del personaje en el prompt
- ✅ Protección básica contra instrucciones dentro de los apuntes (prompt injection)
- ✅ Respaldo sin IA: repreguntas por reglas simples
- ✅ Proveedor de LLM **nube** (OpenAI, salida con esquema JSON) y **local** (Ollama, con `format` de esquema)
- ✅ Proveedor de LLM **Claude**, con clave de Anthropic o de Amazon Bedrock (SDK oficial, salidas estructuradas con el esquema del turno)
- ✅ **Explicación**: en Aprender, el personaje presenta un fragmento de los apuntes en tres a cinco frases. Sin IA, lee el fragmento con su introducción (`intro`).
- ✅ **Comprobación**: pregunta sobre lo que acaba de explicar y corrige la respuesta antes del fragmento siguiente
- ✅ Modos de sesión:
  - **Aprender**: explicación → pregunta → corrección → siguiente fragmento (dos fragmentos por personaje)
  - **Practicar**: preguntas y repreguntas con pistas a pedido y una devolución por respuesta
  - **Rendir**: simulación de examen sin ayudas, con la devolución y una nota orientativa al final
  - **Concurso**: preguntas de cuatro opciones con un premio que llega a $1.000.000 y $25.000 asegurados. Comodines 50/50 y Qué dice la gente, **Me planto** con confirmación, teclas A a D y suspenso antes de revelar. La mesa se turna para conducir. Con IA (`/ai/quiz`), diez preguntas que arma quien conduce, con su personalidad, cada vez más difíciles y sin repetir; mientras pensás, ya pide la siguiente. Sin IA, salen de las líneas «Tema: definición» de los apuntes (hacen falta cuatro temas así). Al final, el premio, el repaso de cada pregunta y el progreso guardado.
  - **Bolillero**: sacás una bolilla (una unidad de los apuntes, o temas agrupados si no hay títulos) de un bolillero 3D, o dos y elegís una. Preparación de 0, 1, 2 o 5 minutos con el programa de la bolilla. Exposición sin interrupciones, con reloj. Con IA, fase `exposición` en `/ai/turn`: evalúa contra la unidad entera y devuelve `covered`, un booleano por tema del programa; sin IA, cobertura por palabras clave. Quien preside repregunta sobre la exposición o un tema omitido, y cada rival pregunta por otro tema, primero lo omitido. Sin pistas, devolución al final y nota con la exposición valiendo doble.
- ✅ Pistas a pedido en Aprender y Practicar: de la IA o, sin IA, con términos del fragmento que todavía no usaste
- ✅ La voz en vivo sigue el modo elegido (Aprender, Practicar o Rendir; el concurso y el bolillero son por texto)
- ✅ En vivo, el micrófono se silencia 3 segundos cuando el profe empieza a hablar y la detección de turno espera a que termines la idea
- ✅ Mientras leés una corrección, la mesa ya pide la pregunta siguiente
- ⬜ Cantidad de turnos y flujo configurables (hoy está fijo en 2 por rival)

## 5. Salida de voz (TTS)

- ✅ Voz del navegador (`speechSynthesis`) en modo texto
- ✅ Voz de OpenAI Realtime en modo vivo
- ✅ Endpoint `POST /tts` (texto + personaje → audio)
- ✅ Proveedor **Edge TTS** (`edge-tts`): voces de Argentina y Uruguay con velocidad y tono por personaje. Necesita internet (servicio de Microsoft), no es una API oficial y puede dejar de funcionar.
- ✅ Proveedor **OpenAI TTS** (`OPENAI_TTS_MODEL`, `gpt-4o-mini-tts` por defecto): de pago, con indicaciones de estilo por personaje
- ✅ Proveedor **local** Piper: sin internet, de calidad menor
- ✅ La voz del navegador queda de respaldo si falla el proveedor elegido
- ✅ Volver a escuchar la pregunta sin generar el audio otra vez
- ✅ La voz empieza con la primera frase: el texto se lee por partes y cada una se pide mientras suena la anterior
- 🟡 Animar la boca del avatar con el audio del TTS: se mueve mientras suena, con una animación genérica que no sigue el volumen
- ✅ Leer en voz alta la devolución final, con la nota en Rendir: la lee quien preside la mesa

## 6. Evaluación y devolución

- ✅ Revisión al final: explicación, pregunta, respuesta (y si usaste la pista), evaluación, extracto y fragmentos que consultó la mesa. En el bolillero, la exposición con su duración y los temas de la bolilla que desarrollaste.
- ✅ Devolución final en un solo documento con scroll: resumen, temas, sugerencias y cada respuesta con su evaluación
- ✅ Devolución por respuesta: un comentario del personaje o, sin IA, la comparación con los apuntes. En Rendir llega al final.
- ✅ Transcripción de la charla en modo vivo
- ✅ Veredicto por respuesta: correcta, incompleta o incorrecta, el concepto que faltó y los criterios de la rúbrica que cumple. Sin IA, por coincidencia con las palabras del fragmento, y lo aclara.
- ✅ Resumen final (`/ai/summary`): comentario de la mesa, temas dominados, temas para repasar y sugerencias. Sin IA, un resumen por reglas.
- ✅ Nota orientativa en Rendir y en el bolillero, calculada con los veredictos (en el bolillero, la exposición vale doble)
- ⬜ Exportar la sesión (Markdown o PDF)
- ✅ **Repasar lo que me costó**: una mesa nueva solo con los temas incompletos o incorrectos
- ✅ Progreso por tema, guardado en el navegador por materia: la mesa siguiente empieza por lo que te costó y avisa «La última vez…»
- ✅ Repetición espaciada (`web/repaso.js`): cada tema vuelve a 1, 3, 7… días si sale bien, al día siguiente si sale incompleto o mal, y nunca después de la víspera del examen. La devolución dice cuándo vuelve cada tema.
- ✅ **Lo que toca hoy**: lo que vence más una cuota de temas nuevos repartida hasta el examen. Se elige en **Temas** o con **Practicar lo de hoy**.
- ✅ Historial de sesiones por materia (las últimas 60), con modo, aciertos, nota, premio o bolilla, y los próximos días con cuántos temas vuelven cada uno

## 7. Configuración de modos

Cada pieza (STT, LLM, TTS y RAG) tiene su proveedor y hay perfiles predefinidos. El perfil por defecto es `demo`; se cambia con `PROFILE` en `.env` y cada estudiante lo puede cambiar desde la interfaz.

| Perfil | STT | LLM | TTS | RAG | Internet | Costo |
|---|---|---|---|---|---|---|
| `nube` | OpenAI | OpenAI | OpenAI TTS | Embeddings de OpenAI | Sí | De pago por uso |
| `local` | faster-whisper | Ollama | Piper | Embeddings de Ollama | Solo para descargar modelos | Gratis (requiere buena CPU o GPU) |
| `local-edge` | faster-whisper | Ollama | Edge TTS | Embeddings de Ollama | Sí (TTS) | Gratis |
| `claude` | Navegador | Claude (Anthropic) | Navegador | Palabras clave | Sí | De pago por uso |
| `bedrock` | Navegador | Claude en Amazon Bedrock | Navegador | Palabras clave | Sí | De pago por uso (AWS) |
| `demo` (por defecto) | Navegador | Reglas | Navegador | Palabras clave | Según el navegador | Gratis |
| `personalizado` | `STT_PROVIDER` | `LLM_PROVIDER` | `TTS_PROVIDER` | `RAG_PROVIDER` | Según la combinación | Según la combinación |
| Voz en vivo | OpenAI Realtime (voz a voz) | — | — | — | Sí | El más caro |

- ✅ Variables `STT_PROVIDER`, `LLM_PROVIDER`, `TTS_PROVIDER`, `RAG_PROVIDER` y `PROFILE`, con aviso al arrancar si hay valores mal escritos
- ✅ **⚙ Configuración** en la interfaz: modo de IA, perfil personalizado y claves de OpenAI, Anthropic y Amazon Bedrock. Se guardan en `.env` (`/config`) y se usan sin reiniciar; las claves nunca vuelven al navegador.
- ⬜ Probar la clave al guardarla (hoy solo se valida el formato; un error aparece en el primer turno)
- ✅ `/ai/status` informa qué proveedores están disponibles y, si falta algo, cómo activarlo
- ✅ Interfaz para elegir el perfil y avisar qué datos salen de la computadora
- 🟡 Modelo por proveedor: se elige en `.env` (`OPENAI_MODEL`, `OLLAMA_MODEL`, `OPENAI_EMBED_MODEL`, `OLLAMA_EMBED_MODEL`, `WHISPER_MODEL`, `PIPER_VOICE`…), todavía no desde la interfaz

## 8. Búsqueda en los apuntes (RAG)

- ✅ RAG con LangChain en el servicio de Python (`ai-service/`): división en fragmentos (`RecursiveCharacterTextSplitter`), embeddings e `InMemoryVectorStore`, con `/rag/index` y `/rag/search`
- ✅ Embeddings de Ollama (`bge-m3`) o de OpenAI (`text-embedding-3-small`), según el perfil
- ✅ En cada turno, los seis fragmentos más parecidos al tema, la pregunta y la respuesta van al modelo como contexto
- ✅ Respaldo: si el servicio local no responde, el navegador elige los fragmentos por palabras clave (`relatedNotes`)
- ✅ Apuntes persistentes: el navegador guarda los apuntes de cada materia y el índice de los últimos diez se guarda en `ai-service/data/rag/`
- ✅ Citar los fragmentos: la corrección muestra **Según tus apuntes**, plegado, y la revisión, los que consultó la mesa en cada respuesta
- ⬜ Base vectorial persistente (Chroma o pgvector) para apuntes muy largos
- ⬜ Usar la búsqueda en la voz en vivo, que hoy recibe hasta 48.000 caracteres de apuntes
- ✅ Elegir qué fragmentos enseñar y preguntar según el progreso: primero lo que te costó, después lo que no te preguntaron y al final lo que ya sabías, desde lo más viejo. Cada fragmento sale una sola vez por mesa.
- ⬜ OCR para PDFs escaneados

## 9. Arquitectura y backend

- ✅ API en NestJS (`api/`) con módulos de personajes, proveedores, oral, RAG, voz, voz en vivo y PDF
- ✅ Solo en localhost, con validación de host y origen, CSP y límites de tamaño
- ✅ Interfaces de proveedor (`SttProvider`, `LlmProvider`, `TtsProvider`, `RagProvider`) con una implementación para cada opción
- ✅ Servicio en Python con FastAPI (`ai-service/`) para Whisper, Edge TTS, Piper y el RAG con LangChain
- 🟡 Bajar la latencia: la voz se genera por partes y la pregunta siguiente se pide de antemano. Falta el streaming del modelo y de la transcripción.
- ✅ `npm start` inicia la API y, si está instalado, el servicio local, y los detiene juntos
- ⬜ Docker Compose para levantar todo junto

## 10. Calidad y despliegue

- ✅ Tests de la API con Vitest (proveedores simulados, perfiles, modos, flujo de turnos y endpoints) y del servicio local con pytest (motores y embeddings simulados, LangChain real)
- ✅ Recorridos en el navegador con Playwright (`npm run test:web`): corrección con la fuente, repaso, progreso, apuntes guardados, unidades, nota de Rendir, corte por silencio con un micrófono simulado, voz por partes, devolución leída, pregunta pedida de antemano, el concurso (comodines, teclado, plantarse, lo asegurado y preguntas con IA, con su respaldo sin IA), el bolillero (sorteo, dos bolillas, preparación, exposición con y sin IA, grabación larga y pantalla de teléfono) y el repaso (intervalos, fecha del examen, lo de hoy, historial, materias y la migración de lo guardado)
- 🟡 Linter y formateador: oxlint y Prettier en la API; falta Ruff en Python
- ⬜ CI en GitHub Actions
- ⬜ Probar de punta a punta con los motores reales (Whisper, Piper, Edge TTS, Ollama y OpenAI). Los tests usan motores simulados; el RAG se probó con LangChain contra un servidor compatible con OpenAI simulado.
- ⬜ Verificar los nombres de modelos configurados (`gpt-transcribe`, `gpt-realtime-2.1-mini`)

## Fuera de alcance

- Cuentas, registro y login: La Mesa es para uso local, en la computadora de cada estudiante.
