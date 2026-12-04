# Seguridad

## Reportes

Para avisar de una vulnerabilidad, usá **Report a vulnerability** en la pestaña [Security](https://github.com/aguilarivan/la-mesa/security). Incluí la versión o el commit, una descripción y los pasos mínimos con datos ficticios. Evitá publicar el detalle o adjuntar credenciales en un issue público.

Si una clave tuya se expone, revocala en OpenAI, generá otra y actualizá tu `.env`. Revisá también el consumo de tu cuenta.

## Uso local

La API escucha en `127.0.0.1`, acepta solo los hosts `127.0.0.1` y `localhost` y rechaza las solicitudes de escritura que llegan desde otro origen. Sirve los archivos de `web/` y Three.js con una política de seguridad de contenido (CSP) estricta, y limita el tamaño de cada pedido. La clave se lee desde el entorno o desde `.env` y viaja solo a OpenAI, o al servidor que indique `OPENAI_BASE_URL`.

El servicio de voz en Python también escucha solo en `127.0.0.1`, acepta solo esos hosts y no habilita CORS. El navegador no se comunica con él: todo pasa por la API. No expongas ninguno de los dos puertos a la red.

Los PDFs se procesan localmente con Poppler. Mantené esa dependencia actualizada y usá documentos de origen confiable. Los modelos de Whisper y las voces de Piper se descargan de Hugging Face, y los modelos de Ollama, de su registro.

## Si querés ofrecerlo como servicio

El prototipo local no incluye cuentas ni límites por usuario, y el servicio de voz no tiene autenticación. Antes de desplegarlo para terceros, usá HTTPS y autenticación, aislá el procesamiento de archivos y de audio, gestioná los secretos en el servidor y aplicá cuotas de texto y voz. Definí qué datos se envían a proveedores externos y qué se conserva antes de recibir apuntes o audio de otras personas.
