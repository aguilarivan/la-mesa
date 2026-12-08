import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { RequestHandler } from 'express';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { badRequest } from './common/errors.js';
import { HttpErrorFilter } from './common/http-error.filter.js';
import { webDir } from './common/paths.js';
import { binaryBody, jsonBody, localOnly } from './common/security.js';

/**
 * Middlewares, archivos estáticos, validación y errores. Se aplica igual en
 * main.ts y en los tests e2e. La app se crea con `bodyParser: false` para
 * que cada ruta tenga su propio límite de tamaño.
 */
export function configureApp(
  app: NestExpressApplication,
): NestExpressApplication {
  app.disable('x-powered-by');
  app.use(localOnly);
  app.use('/ai', jsonBody('180kb'));
  // Hasta 200.000 caracteres de apuntes para indexar.
  app.use('/rag', jsonBody('1mb'));
  app.use('/tts', jsonBody('16kb'));
  app.use('/config', jsonBody('16kb'));
  app.use(
    '/stt',
    binaryBody({
      types: ['audio/*'],
      limit: '10mb',
      wrongType: 'Mandá el audio grabado con el micrófono.',
      tooLarge:
        'La grabación supera los 10 MB. Probá con una respuesta más corta.',
    }),
  );
  app.use(
    '/pdf',
    binaryBody({
      types: ['application/pdf'],
      limit: '10mb',
      wrongType: 'Elegí un archivo PDF.',
      tooLarge: 'El archivo supera los 10 MB.',
    }),
  );
  app.use(threeFiles());
  app.useStaticAssets(webDir, { index: 'index.html', dotfiles: 'ignore' });
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({ exceptionFactory: () => badRequest() }),
  );
  app.useGlobalFilters(new HttpErrorFilter());
  return app;
}

/** El frontend importa Three.js desde la raíz del sitio. */
function threeFiles(): RequestHandler {
  const build = dirname(createRequire(import.meta.url).resolve('three'));
  const files = new Map([
    ['/three.module.js', join(build, 'three.module.js')],
    ['/three.core.js', join(build, 'three.core.js')],
  ]);
  return (req, res, next) => {
    const file = req.method === 'GET' ? files.get(req.path) : undefined;
    if (file) res.type('text/javascript').sendFile(file);
    else next();
  };
}
