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
- ⬜ Elegir el tema o la unidad dentro de los apuntes
- ⬜ Elegir el modo de sesión: aprender, practicar o rendir (ver punto 4)
- ⬜ Configurar cuántos turnos tiene cada personaje

## 2. Personajes

- ✅ 9 personajes con nombre, tipo, personalidad, plantilla de pregunta y repregunta local
  - Dra. Vega (precisión), Prof. Molina (paciente), Lic. Rojas (casos), Lola (de cero), Dr. Salvatierra (teoría), Profe Cruz (contraejemplos), Tobi (nene de 9 años), Zeta (alien), Pipo (payaso serio)
- ✅ Voz y estilo de habla propios en modo vivo (voces de OpenAI)
- 🟡 Voz propia en modo texto: velocidad y tono del navegador. Depende de las voces instaladas y suelen sonar parecido.
- ⬜ Mapa de voces por proveedor (OpenAI, Edge, Piper) para cada personaje
- ⬜ Rol "docente": personajes que primero explican y después preguntan
- ⬜ Rúbrica de evaluación propia de cada personaje
- ⬜ Cambiar el tipo "Hija de puta" de la Dra. Vega por un texto apto para estudiantes
- ⬜ Definir los personajes en datos (JSON o YAML) en lugar de código, para sumar nuevos sin programar

## 3. Entrada de voz (STT)

- 🟡 Dictado con la API del navegador (Web Speech). El audio va al proveedor del navegador, no al backend.
- 🟡 Modo vivo con OpenAI Realtime: el modelo escucha el audio directamente y transcribe como subproducto
- ⬜ Grabar con `MediaRecorder` (apretar para hablar o detección de voz) y enviar el audio al backend
- ⬜ Endpoint `POST /stt` que recibe el audio y devuelve texto en español
- ⬜ Proveedor **local**: faster-whisper o whisper.cpp
- ⬜ Proveedor **nube**: API de transcripción de OpenAI (Whisper o su sucesor)
- ⬜ Mostrar la transcripción y permitir corregirla antes de enviarla

## 4. Diálogo con el LLM

- ✅ Turno por texto `/ai/turn` con fases apertura, repregunta y devolución, y salida JSON `{question, feedback}`
- ✅ Personalidad y estilo del personaje en el prompt
- ✅ Protección básica contra instrucciones dentro de los apuntes (prompt injection)
- ✅ Respaldo sin IA: repreguntas por reglas simples
- ⬜ Fase **explicación**: el personaje enseña un fragmento de los apuntes en pocas frases
- ⬜ Fase **comprobación**: pregunta sobre lo que acaba de explicar
- ⬜ Modos de sesión:
  - **Aprender**: explicación → pregunta → corrección → siguiente fragmento
  - **Practicar**: preguntas y repreguntas con pistas
  - **Rendir**: simulación de examen sin ayudas y con evaluación final
- ⬜ Proveedor de LLM **nube** (OpenAI) y **local** (Ollama u otro servidor compatible con la API de OpenAI)
- ⬜ Cantidad de turnos y flujo configurables (hoy está fijo en 2 por rival)

## 5. Salida de voz (TTS)

- ✅ Voz del navegador (`speechSynthesis`) en modo texto
- ✅ Voz de OpenAI Realtime en modo vivo
- ⬜ Endpoint `POST /tts` (texto + personaje → audio)
- ⬜ Proveedor **Edge TTS** (`edge-tts`): gratis y de buena calidad, pero necesita internet (servicio de Microsoft), no es una API oficial y puede dejar de funcionar
- ⬜ Proveedor **OpenAI TTS**: de pago y estable, con indicaciones de estilo por personaje
- ⬜ Proveedor **local** (Piper u otro): sin internet, de calidad menor
- ⬜ Mantener la voz del navegador como respaldo si falla el proveedor elegido
- ⬜ Animar la boca del avatar con el audio del TTS (hoy solo funciona en modo vivo)

## 6. Evaluación y devolución

- ✅ Revisión al final: pregunta, respuesta, devolución y extracto de los apuntes
- 🟡 Devolución por respuesta: un comentario breve del LLM o los términos en común con los apuntes
- ✅ Transcripción de la charla en modo vivo
- ⬜ Rúbrica por respuesta: correcto, incompleto o incorrecto, más el concepto que faltó
- ⬜ Resumen final: temas dominados, temas para repasar y sugerencias
- ⬜ Exportar la sesión (Markdown o PDF)
- ⬜ Historial de sesiones y progreso por tema (requiere persistencia)

## 7. Configuración de modos

Cada pieza (STT, LLM, TTS) tiene su proveedor y hay perfiles predefinidos. Se configura desde `.env` y se puede cambiar desde la interfaz.

| Perfil | STT | LLM | TTS | Internet | Costo |
|---|---|---|---|---|---|
| `local` | faster-whisper o whisper.cpp | Ollama | Piper o navegador | No | Gratis (requiere buena CPU o GPU) |
| `local-edge` | faster-whisper o whisper.cpp | Ollama u OpenAI | Edge TTS | Sí (TTS) | Gratis o bajo |
| `nube` | OpenAI | OpenAI | OpenAI TTS | Sí | De pago por uso |
| `nube-vivo` (actual) | OpenAI Realtime (voz a voz) | — | — | Sí | El más caro |

- ⬜ Variables `STT_PROVIDER`, `LLM_PROVIDER`, `TTS_PROVIDER` y `PROFILE`
- ⬜ `/ai/status` informa qué proveedores están disponibles
- ⬜ Interfaz para elegir el perfil y avisar qué datos salen de la computadora
- ⬜ Selector de modelo por proveedor

## 8. RAG (versión 2)

- 🟡 Hoy: búsqueda simple por palabras clave en el navegador (`relatedNotes`). En modo vivo se mandan hasta 48.000 caracteres de apuntes.
- ⬜ Servicio en Python con LangChain: carga de apuntes, división en fragmentos, embeddings y base vectorial (Chroma o pgvector)
- ⬜ Embeddings locales (sentence-transformers u Ollama) o de OpenAI, según el perfil
- ⬜ Apuntes persistentes por materia, sin tener que volver a cargarlos
- ⬜ Citar el fragmento usado en cada pregunta y devolución
- ⬜ Elegir qué fragmentos enseñar y preguntar según los temas flojos del estudiante
- ⬜ OCR para PDFs escaneados

## 9. Arquitectura y backend

- ✅ Servidor en Node puro, solo en localhost, con validación de host y origen, CSP y límites de tamaño
- ⬜ Migrar la API a NestJS (módulos: sesiones, personajes, stt, llm, tts, apuntes)
- ⬜ Interfaces de proveedor (`SttProvider`, `LlmProvider`, `TtsProvider`) con una implementación para cada opción
- ⬜ Servicio en Python (FastAPI) para Whisper local y RAG
- ⬜ WebSocket o streaming para bajar la latencia (transcripción y audio por partes)
- ⬜ Docker Compose para levantar todo junto

## 10. Calidad y despliegue

- ⬜ Tests (proveedores simulados, flujo de turnos, endpoints)
- ⬜ Linter y formateador
- ⬜ CI en GitHub Actions
- ⬜ Verificar los nombres de modelos configurados (`gpt-transcribe`, `gpt-realtime-2.1-mini`)
- ⬜ Para uso por terceros: login, cuotas por usuario, HTTPS y política de datos
