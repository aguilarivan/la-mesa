# Seguridad

## Reportes

Para avisar de una vulnerabilidad, usá **Report a vulnerability** en la pestaña [Security](https://github.com/aguilarivan/la-mesa/security). Incluí la versión o el commit, una descripción y los pasos mínimos con datos ficticios. Evitá publicar el detalle o adjuntar credenciales en un issue público.

Si una clave tuya se expone, revocala en OpenAI, generá otra y actualizá tu `.env`. Revisá también el consumo de tu cuenta.

## Uso local

El servidor escucha en `127.0.0.1` y valida el host y el origen de las solicitudes que escriben datos. Sirve una lista explícita de archivos. La clave se lee desde el entorno o desde `.env` y viaja solo a OpenAI. Los PDFs se procesan localmente con Poppler; mantené esa dependencia actualizada y usá documentos de origen confiable.

## Si querés ofrecerlo como servicio

El prototipo local no incluye cuentas ni límites por usuario. Antes de desplegarlo para terceros, usá HTTPS y autenticación, aislá el procesamiento de archivos, gestioná los secretos en el servidor y aplicá cuotas de texto y voz. Definí qué datos se envían a proveedores externos y qué se conserva antes de recibir apuntes o audio de otras personas.
