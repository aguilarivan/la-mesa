# Seguridad

## Reportes

Para avisar de una vulnerabilidad, usá **Report a vulnerability** en la pestaña [Security](https://github.com/aguilarivan/la-mesa/security). Incluí la versión o el commit, una descripción y los pasos mínimos con datos ficticios. Evitá publicar el detalle o adjuntar credenciales en un issue público.

Si una clave tuya se expone, revocala en OpenAI, en la Claude Console o en AWS, según corresponda, generá otra y cargala de nuevo en **⚙ Configuración** o en tu `.env`. Revisá también el consumo de tu cuenta.

## Uso local

La API escucha en `127.0.0.1`, acepta solo los hosts `127.0.0.1` y `localhost` y rechaza las solicitudes de escritura que llegan desde otro origen. Sirve los archivos de `web/` y Three.js con una política de seguridad de contenido (CSP) estricta, y limita el tamaño de cada pedido. Las claves se leen desde el entorno o desde `.env`. Cada una viaja solo a su proveedor: OpenAI (o `OPENAI_BASE_URL`), Anthropic (o `ANTHROPIC_BASE_URL`) y el endpoint `bedrock-mantle` de la región de AWS elegida.

**⚙ Configuración** escribe las claves en `.env` con `POST /config`. Esa ruta acepta solo JSON desde la propia página, valida el formato de cada clave, no escribe a través de un enlace simbólico y crea el archivo legible solo por su dueño. `GET /config` informa si hay una clave guardada, nunca su valor. Como cualquiera que abra La Mesa en esa computadora puede cambiar las claves, no la dejes abierta en una computadora compartida.

El servicio local en Python también escucha solo en `127.0.0.1`, acepta solo esos hosts y no habilita CORS. El navegador no se comunica con él: todo pasa por la API. No expongas ninguno de los dos puertos a la red. Para calcular embeddings, el servicio lee la clave del mismo `.env` y la usa solo con OpenAI o con el servidor de `OPENAI_BASE_URL`. Si falla, el registro anota el tipo de error, no su mensaje.

La búsqueda en los apuntes guarda el texto y los embeddings de los últimos diez apuntes en `ai-service/data/rag/`, o en la carpeta de `RAG_DIR`, que Git ignora. Borrala si compartís la computadora, y no apuntes `RAG_DIR` a una carpeta sincronizada o compartida. LangChain no envía trazas a LangSmith aunque el entorno lo pida.

El navegador guarda en su almacenamiento local (`localStorage`) tus materias: los apuntes, la fecha del examen, cómo te fue en cada tema y el historial de mesas, para seguir donde dejaste. Eso no sale de tu computadora. Si la compartís, tocá **Borrar del navegador** en **Privacidad y datos guardados**.

Los PDFs se procesan localmente con Poppler. Mantené esa dependencia actualizada y usá documentos de origen confiable. Los modelos de Whisper y las voces de Piper se descargan de Hugging Face, y los modelos de Ollama, de su registro.

## Si querés ofrecerlo como servicio

El prototipo local no incluye cuentas ni límites por usuario, y el servicio local no tiene autenticación. Antes de desplegarlo para terceros, usá HTTPS y autenticación, aislá el procesamiento de archivos y de audio, gestioná los secretos en el servidor y aplicá cuotas de texto y voz. Definí qué datos se envían a proveedores externos y qué se conserva antes de recibir apuntes o audio de otras personas.
