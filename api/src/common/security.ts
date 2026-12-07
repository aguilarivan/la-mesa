import { json, raw } from 'express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
  'Content-Security-Policy':
    "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; connect-src 'self' wss://generativelanguage.googleapis.com; media-src 'self' blob:",
};

export function sendError(res: Response, status: number, error: string) {
  res.status(status).set('Cache-Control', 'no-store').json({ error });
}

/**
 * La Mesa es una app local: solo atiende pedidos a 127.0.0.1 o localhost
 * (evita DNS rebinding) y solo acepta escrituras desde su propia página.
 */
export function localOnly(req: Request, res: Response, next: NextFunction) {
  res.set(securityHeaders);
  const port = req.socket.localPort;
  const host = req.headers.host ?? '';
  const allowed = ['127.0.0.1', 'localhost'].flatMap((name) =>
    port === 80 ? [name, `${name}:80`] : [`${name}:${port}`],
  );
  if (!allowed.includes(host)) {
    return sendError(res, 403, 'Accedé desde localhost.');
  }
  const site = req.headers['sec-fetch-site'];
  const origin = req.headers.origin;
  const writes = req.method !== 'GET' && req.method !== 'HEAD';
  if (
    writes &&
    (site === 'cross-site' ||
      site === 'same-site' ||
      (origin && origin !== `http://${host}`))
  ) {
    return sendError(res, 403, 'Origen no permitido.');
  }
  next();
}

const statusOf = (error: unknown) => (error as { status?: number }).status;

/** JSON con límite de tamaño y errores en castellano. */
export function jsonBody(limit: string): RequestHandler {
  const parse = json({ limit, type: 'application/json' });
  return (req, res, next) => {
    if (req.method !== 'POST') return next();
    if (!req.is('application/json')) {
      return sendError(res, 415, 'Consulta inválida.');
    }
    parse(req, res, (error?: unknown) => {
      if (!error) return next();
      if (statusOf(error) === 413) {
        return sendError(res, 413, 'La consulta es demasiado larga.');
      }
      sendError(res, 400, 'Consulta inválida.');
    });
  };
}

/** Cuerpo binario (audio o PDF) que llega como Buffer a los controladores. */
export function binaryBody(options: {
  types: string[];
  limit: string;
  wrongType: string;
  tooLarge: string;
}): RequestHandler {
  const parse = raw({ limit: options.limit, type: options.types });
  return (req, res, next) => {
    if (req.method !== 'POST') return next();
    if (!req.is(options.types)) return sendError(res, 415, options.wrongType);
    parse(req, res, (error?: unknown) => {
      if (!error) return next();
      if (statusOf(error) === 413) return sendError(res, 413, options.tooLarge);
      sendError(res, 400, 'No pude leer el archivo.');
    });
  };
}
