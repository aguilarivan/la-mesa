# Cómo contribuir

Para proponer una función o avisar de un error, abrí un issue con el comportamiento esperado y cómo reproducirlo usando **Probar con un ejemplo**. Dejá los apuntes privados, las claves y las transcripciones personales fuera de issues y PRs. Si encontraste un problema de seguridad, usá el canal privado de [Seguridad](SECURITY.md).

Para contribuir código, hacé un fork, instalá con `npm ci` y probá con `npm start`. Antes de abrir el PR, corré `npm test` y `npm run lint`. Si cambiás `web/`, corré también `npm run test:web`; la primera vez, instalá el navegador con `npx playwright install chromium`. Si cambiás `ai-service/`, instalalo con `npm run ai:instalar` y corré `npm run test:ai`. En el PR, describí qué cambió y cómo lo verificaste.

Para sumar un rival, agregá su ficha en `web/characters.json`: nombre, tipo, descripción, pregunta inicial (`ask`), aspecto y una voz para cada proveedor (navegador, OpenAI, Edge TTS y Piper). Indicá si enseña (`teaches`), cómo presenta un fragmento con IA (`teach`) y sin IA (`intro`), su repregunta para la demo sin IA (`followUp`, y `followUpTerm` si nombra un término de los apuntes), su forma de hablar (`speech`: cómo habla, de dos a seis muletillas, lo que nunca diría y hasta tres frases de muestra) y tres criterios de evaluación (`rubric`). Si insulta en broma, marcalo con `strongLanguage`: su tarjeta lo avisa. `look.style` agrega detalles al modelo 3D: `glasses`, `beard`, `kid`, `alien` o `clown`; cualquier otro valor usa el modelo base. En el PR, mostrá cómo enseña, pregunta y repregunta en la demo y con IA.

Podés probar el recorrido por texto sin credenciales. Si cambiás la voz, indicá con qué perfil la probaste y si usaste los motores reales o simulados.
