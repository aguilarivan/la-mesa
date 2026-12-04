# Features de La Mesa

Estado: ✅ hecho · 🟡 parcial · ⬜ pendiente

## Idea

Un conjunto de personajes (avatares) para estudiar. Hablás por micrófono, el audio se transcribe al español, un LLM responde como el personaje elegido y su respuesta se escucha con la voz propia de ese personaje. Cada personaje tiene su forma de enseñar, preguntar y evaluar.

---

## 1. Preparación

- ✅ Cargar apuntes: PDF (con `pdftotext`), TXT o MD, o pegar el texto
- ✅ Material de ejemplo ("Memoria y aprendizaje")
- ✅ Elegir de 1 a 3 rivales entre 9 personajes
- ✅ Elegir uno de 6 escenarios (UTN, Harvard, Colegio Arcano, Estación orbital, Aula submarina, Bodegón)
- ✅ Vista previa de la mesa 3D (Three.js) con los personajes elegidos
- ✅ Elegir el perfil de voz e IA, con el detalle de cada pieza y los datos que salen de la computadora
- ⬜ Elegir el tema o la unidad dentro de los apuntes
- ⬜ Elegir el modo de sesión: aprender, practicar o rendir (ver punto 4)
- ⬜ Configurar cuántos turnos tiene cada personaje

## 2. Personajes

- ✅ 9 personajes con nombre, tipo, personalidad, plantilla de pregunta y repregunta local
  - Dra. Vega (precisión), Prof. Molina (paciente), Lic. Rojas (casos), Lola (de cero), Dr. Salvatierra (teoría), Profe Cruz (contraejemplos), Tobi (nene de 9 años), Zeta (alien), Pipo (payaso serio)
- ✅ Voz y estilo de habla propios en modo vivo (voces de OpenAI)
- ✅ Voz propia en modo texto: cada personaje lee su reacción y su pregunta con su voz de Edge TTS, Piper u OpenAI, según el perfil. Sin voz del servidor, usa la del navegador con su velocidad y tono.
- ✅ Mapa de voces por proveedor (navegador, OpenAI, Edge y Piper) para cada personaje
  - Con Piper todos comparten la voz descargada y cambia la velocidad. La ficha admite una voz y un hablante propios (`voice.piper.voice` y `speaker`), pero ninguna los define todavía.
- 🟡 Personajes definidos en datos (`web/characters.json`): ficha, aspecto y voces. Las repreguntas locales (`localFollowUp`) y dos gestos de la mesa 3D siguen en el código.
- ⬜ Rol "docente": personajes que primero explican y después preguntan
- ⬜ Rúbrica de evaluación propia de cada personaje
- ⬜ Cambiar el tipo "Hija de puta" de la Dra. Vega por un texto apto para estudiantes (también lo usa `scene.js` para un gesto)

## 3. Entrada de voz (STT)

- ✅ Dictado con la API del navegador (Web Speech) en el perfil Demo y como respaldo. El audio va al proveedor del navegador, no al backend.
- 🟡 Modo vivo con OpenAI Realtime: el modelo escucha el audio directamente y transcribe como subproducto
- ✅ Grabar con `MediaRecorder`: **Hablar** empieza, **Terminar de hablar** envía el audio al backend. Corta solo a los 2 minutos.
- ✅ Endpoint `POST /stt` que recibe el audio y devuelve texto en español. Usa la pregunta como contexto para la transcripción.
- ✅ Proveedor **local**: faster-whisper en el servicio de Python (`WHISPER_MODEL`, `small` por defecto)
- ✅ Proveedor **nube**: API de transcripción de OpenAI (`OPENAI_STT_MODEL`, `whisper-1` por defecto)
- ✅ Mostrar la transcripción y permitir corregirla antes de enviarla
- ⬜ Terminar la grabación cuando el estudiante deja de hablar (detección de voz en el navegador)
- ⬜ Opción para enviar la respuesta sin revisar la transcripción

## 4. Diálogo con el LLM

- ✅ Turno por texto `/ai/turn` con fases apertura, repregunta y devolución, y salida JSON `{question, feedback}`
- ✅ Personalidad y estilo del personaje en el prompt
- ✅ Protección básica contra instrucciones dentro de los apuntes (prompt injection)
- ✅ Respaldo sin IA: repreguntas por reglas simples
- ✅ Proveedor de LLM **nube** (OpenAI, salida con esquema JSON) y **local** (Ollama, con `format` de esquema)
- ⬜ Fase **explicación**: el personaje enseña un fragmento de los apuntes en pocas frases
- ⬜ Fase **comprobación**: pregunta sobre lo que acaba de explicar
- ⬜ Modos de sesión:
  - **Aprender**: explicación → pregunta → corrección → siguiente fragmento
  - **Practicar**: preguntas y repreguntas con pistas
  - **Rendir**: simulación de examen sin ayudas y con evaluación final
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
- 🟡 Animar la boca del avatar con el audio del TTS: se mueve mientras suena, con una animación genérica que no sigue el volumen
- ⬜ Leer en voz alta también la devolución final

## 6. Evaluación y devolución

- ✅ Revisión al final: pregunta, respuesta, devolución y extracto de los apuntes
- 🟡 Devolución por respuesta: un comentario breve del LLM o los términos en común con los apuntes
- ✅ Transcripción de la charla en modo vivo
- ⬜ Rúbrica por respuesta: correcto, incompleto o incorrecto, más el concepto que faltó
- ⬜ Resumen final: temas dominados, temas para repasar y sugerencias
- ⬜ Exportar la sesión (Markdown o PDF)
- ⬜ Historial de sesiones y progreso por tema (requiere persistencia)

## 7. Configuración de modos

Cada pieza (STT, LLM, TTS) tiene su proveedor y hay perfiles predefinidos. El perfil por defecto se configura en `.env` y cada estudiante lo puede cambiar desde la interfaz.

| Perfil | STT | LLM | TTS | Internet | Costo |
|---|---|---|---|---|---|
| `demo` | Navegador | Reglas | Navegador | Según el navegador | Gratis |
| `local` | faster-whisper | Ollama | Piper | Solo para descargar modelos | Gratis (requiere buena CPU o GPU) |
| `local-edge` | faster-whisper | Ollama | Edge TTS | Sí (TTS) | Gratis |
| `nube` | OpenAI | OpenAI | OpenAI TTS | Sí | De pago por uso |
| `personalizado` | `STT_PROVIDER` | `LLM_PROVIDER` | `TTS_PROVIDER` | Según la combinación | Según la combinación |
| Voz en vivo | OpenAI Realtime (voz a voz) | — | — | Sí | El más caro |

- ✅ Variables `STT_PROVIDER`, `LLM_PROVIDER`, `TTS_PROVIDER` y `PROFILE`, con aviso al arrancar si hay valores mal escritos
- ✅ `/ai/status` informa qué proveedores están disponibles y, si falta algo, cómo activarlo
- ✅ Interfaz para elegir el perfil y avisar qué datos salen de la computadora
- 🟡 Modelo por proveedor: se elige en `.env` (`OPENAI_MODEL`, `OLLAMA_MODEL`, `WHISPER_MODEL`, `PIPER_VOICE`…), todavía no desde la interfaz

## 8. RAG (versión 2)

- 🟡 Hoy: búsqueda simple por palabras clave en el navegador (`relatedNotes`). En modo vivo se mandan hasta 48.000 caracteres de apuntes.
- ⬜ RAG con LangChain en el servicio de Python (`ai-service/`): carga de apuntes, división en fragmentos, embeddings y base vectorial (Chroma o pgvector)
- ⬜ Embeddings locales (sentence-transformers u Ollama) o de OpenAI, según el perfil
- ⬜ Apuntes persistentes por materia, sin tener que volver a cargarlos
- ⬜ Citar el fragmento usado en cada pregunta y devolución
- ⬜ Elegir qué fragmentos enseñar y preguntar según los temas flojos del estudiante
- ⬜ OCR para PDFs escaneados

## 9. Arquitectura y backend

- ✅ API en NestJS (`api/`) con módulos de personajes, proveedores, oral, voz, voz en vivo y PDF
- ✅ Solo en localhost, con validación de host y origen, CSP y límites de tamaño
- ✅ Interfaces de proveedor (`SttProvider`, `LlmProvider`, `TtsProvider`) con una implementación para cada opción
- ✅ Servicio en Python con FastAPI (`ai-service/`) para Whisper, Edge TTS y Piper. Ahí se va a sumar el RAG.
- ⬜ WebSocket o streaming para bajar la latencia (transcripción y audio por partes)
- ⬜ Docker Compose para levantar todo junto

## 10. Calidad y despliegue

- ✅ Tests de la API con Vitest (proveedores simulados, perfiles, flujo de turnos y endpoints) y del servicio de voz con pytest
- ⬜ Tests automáticos del recorrido en el navegador (Playwright)
- 🟡 Linter y formateador: oxlint y Prettier en la API; falta Ruff en Python
- ⬜ CI en GitHub Actions
- ⬜ Probar de punta a punta con los motores reales (Whisper, Piper, Edge TTS, Ollama y OpenAI). Los tests usan motores simulados.
- ⬜ Verificar los nombres de modelos configurados (`gpt-transcribe`, `gpt-realtime-2.1-mini`)
- ⬜ Para uso por terceros: login, cuotas por usuario, HTTPS y política de datos
