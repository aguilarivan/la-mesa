# La Mesa

La Mesa es un simulador de examen oral. Elegís hasta tres rivales de un plantel de nueve, cargás tus apuntes y rendís frente a una mesa 3D. Cada personaje tiene su propia forma de preguntar, desde exigirte una definición precisa hasta pedirte que lo expliques con un ejemplo del recreo.

## Probalo en tu computadora

Necesitás Node.js 22.15 o posterior y un navegador con WebGL para ver la mesa animada. Python 3 es opcional para el asistente de configuración de voz. Para importar PDFs con texto seleccionable, instalá `pdftotext` de Poppler. También podés cargar TXT o Markdown o pegar tus apuntes.

```sh
git clone https://github.com/aguilarivan/la-mesa.git
cd la-mesa
npm ci
npm start
```

Abrí [La Mesa en localhost](http://127.0.0.1:4173), tocá **Usar ejemplo**, elegí uno a tres rivales y elegí un escenario. La mesa 3D muestra tus elecciones a medida que las hacés. **Ver demo** reproduce una escena guionada sobre el ciclo del agua con voces incluidas. **Usar ejemplo** carga los apuntes de ese mismo tema para que lo practiques. **Practicar por texto** funciona sin cuenta ni clave de API. La demo repregunta a partir de tus respuestas con reglas simples.

Un insulto dirigido al examinador o dos intentos seguidos sin respuesta pueden cerrar el oral. La primera traba da lugar a otra oportunidad. La demo por texto distingue frases explícitas como «no sé» de una respuesta que sigue desarrollando el tema.

## Voz en vivo e IA optativa

1. Creá una [clave de la API de OpenAI](https://platform.openai.com/api-keys) con acceso al modelo de voz. El uso de la API puede generar cargos en tu cuenta.
2. Ejecutá `npm run configurar-voz` en una terminal local. El asistente guarda la clave sin mostrarla. También podés copiar `.env.example` a `.env` y editarlo localmente.
3. Recargá La Mesa y tocá **Entrar con voz en vivo**. Dale permiso al micrófono. Podés interrumpir al profe y cambiar de personaje durante la charla.

El modo en vivo usa Realtime por WebRTC. La casilla **Usar OpenAI también por texto** activa preguntas y devoluciones generadas, sin entrar a una llamada. Los modelos se pueden cambiar con `OPENAI_REALTIME_MODEL` y `OPENAI_MODEL`.

## Privacidad y alcance

- La demo escrita funciona localmente. Si usás el dictado, el navegador puede enviar audio a su propio proveedor.
- La práctica escrita con IA envía extractos de los apuntes y el diálogo a OpenAI. La voz en vivo envía el audio del micrófono, material de estudio y contexto de la charla a OpenAI.
- La app no guarda apuntes, audio ni transcripciones en el servidor. La clave vive en el servidor local, fuera de Git.
- El repositorio es público y el programa está pensado para uso local. Para ofrecerlo como servicio hacen falta controles adicionales de acceso, privacidad y consumo. Consultá [Seguridad](SECURITY.md).

## Contribuir

Se reciben ideas de rivales, mejoras de accesibilidad y reportes de errores. Revisá [Cómo contribuir](CONTRIBUTING.md) antes de abrir un issue o PR.

Código y documentación bajo [licencia MIT](LICENSE). Los [créditos visuales](ASSETS.md) incluyen el origen de las ilustraciones y los prompts utilizados.
