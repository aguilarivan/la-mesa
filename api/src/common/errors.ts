import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Error con un mensaje pensado para el estudiante. El filtro global lo
 * responde como `{ error }`, que es lo que lee el frontend.
 */
export class AppError extends HttpException {
  constructor(message: string, status: number) {
    super({ error: message }, status);
  }
}

export const badRequest = (message = 'Consulta inválida.') =>
  new AppError(message, HttpStatus.BAD_REQUEST);

/** El proveedor no está configurado o no responde. */
export const unavailable = (message: string) =>
  new AppError(message, HttpStatus.SERVICE_UNAVAILABLE);

/** El proveedor respondió, pero con un error o algo inválido. */
export const upstreamFailed = (message: string) =>
  new AppError(message, HttpStatus.BAD_GATEWAY);
