import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

const genericMessages: Record<number, string> = {
  400: 'Consulta inválida.',
  404: 'No encontrado.',
  413: 'La consulta es demasiado larga.',
  415: 'Formato no admitido.',
};

/** Responde todos los errores como `{ error }` en castellano. */
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('La Mesa');

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) return;
    // Algunas rutas fijan otro Content-Type con @Header (texto, SDP): el error va en JSON.
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      response.status(status).json({ error: messageOf(exception, status) });
      return;
    }
    this.logger.error(
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(500).json({ error: 'Error interno.' });
  }
}

function messageOf(exception: HttpException, status: number): string {
  const body = exception.getResponse();
  // Los errores propios traen solo `error`; los de Nest traen además
  // `statusCode` y un mensaje en inglés que no le sirve al estudiante.
  if (
    typeof body === 'object' &&
    body !== null &&
    !('statusCode' in body) &&
    typeof (body as { error?: unknown }).error === 'string'
  ) {
    return (body as { error: string }).error;
  }
  return genericMessages[status] ?? 'Algo salió mal.';
}
