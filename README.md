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

## Mesa de riesgo y diario de trading

Con el mismo `npm start`, abrí [la mesa de riesgo](http://127.0.0.1:4173/trading). Está pensada para operar Bitcoin y oro en 4H, 1D y 1W.

- **Mesa de riesgo.** Cargás entrada, stop, objetivo y riesgo por trade. La app calcula el tamaño, el nocional, el R:R neto, la liquidación aproximada, las comisiones y el funding del período. Después, tres personajes revisan el plan: Dra. Vega mira el riesgo, Profe Cruz arma el argumento en contra con la estructura y los niveles, y Dr. Salvatierra revisa el calendario macro y los derivados. Al final hay un veredicto: aprobado, revisar o rechazado. Las reglas de riesgo se calculan en código: si un plan supera tu límite por trade o te liquidan antes del stop, queda rechazado aunque la IA opine otra cosa.
- **Diario.** Guarda cada operación con el veredicto de la mesa y el contexto de mercado al entrar. Al cerrar, anotás el precio de salida, los errores, cómo te sentiste y qué aprendiste, por escrito o con dictado. Calcula acierto, expectativa, factor de beneficio y drawdown en R, por setup, temporalidad, activo y veredicto. También detecta patrones, como mover el stop, operar contra el semanal o entrar después de dos pérdidas. Se exporta a CSV o a un respaldo JSON.

Los datos de mercado salen de la API pública de Binance, sin clave: velas de BTC/USDT y de PAXG/USDT, un token respaldado por oro que se usa como referencia, más el funding y el open interest de los perpetuos. Si Binance no responde desde tu red, la mesa revisa igual el plan, sin contexto de mercado. El calendario trae las reuniones de la Fed de 2027. El CPI, el informe de empleo y otros datos se cargan en **Ajustes**.

Sin clave de OpenAI, todo funciona con reglas locales. Con clave, las preguntas, el veredicto y la revisión del diario se generan con el modelo de `OPENAI_MODEL`. La mesa evalúa tu proceso. No predice el precio ni es asesoramiento financiero.

Para correr las pruebas: `npm test`.

## Privacidad y alcance

- La demo escrita funciona localmente. Si usás el dictado, el navegador puede enviar audio a su propio proveedor.
- La práctica escrita con IA envía extractos de los apuntes y el diálogo a OpenAI. La voz en vivo envía el audio del micrófono, material de estudio y contexto de la charla a OpenAI.
- El examen no guarda apuntes, audio ni transcripciones en el servidor. La clave vive en el servidor local, fuera de Git.
- El diario de trading se guarda en `datos/diario.json`, fuera de Git. Podés cambiar la ruta con la variable `LA_MESA_DIARIO` y bajar un respaldo desde el diario.
- La mesa con IA envía a OpenAI el plan con sus montos, los cálculos, el contexto de mercado y tus respuestas. La revisión del diario envía tus métricas y tus últimos 40 trades cerrados, con sus notas.
- El repositorio es público y el programa está pensado para uso local. Para ofrecerlo como servicio hacen falta controles adicionales de acceso, privacidad y consumo. Consultá [Seguridad](SECURITY.md).

## Contribuir

Se reciben ideas de rivales, mejoras de accesibilidad y reportes de errores. Revisá [Cómo contribuir](CONTRIBUTING.md) antes de abrir un issue o PR.

Código y documentación bajo [licencia MIT](LICENSE). Los [créditos visuales](ASSETS.md) incluyen el origen de las ilustraciones y los prompts utilizados.
