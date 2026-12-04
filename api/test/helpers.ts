import { HttpException } from '@nestjs/common';
import type { Fetch } from '../src/common/fetch.js';

export interface FetchCall {
  url: string;
  init: RequestInit;
}

export type FakeFetch = Fetch & { calls: FetchCall[] };

/** `fetch` falso: registra cada llamada y responde con `handler`. */
export function fakeFetch(
  handler: (url: string, init: RequestInit) => Response | Promise<Response>,
): FakeFetch {
  const calls: FetchCall[] = [];
  const fake = (async (
    input: string | URL | Request,
    init: RequestInit = {},
  ) => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push({ url, init });
    return handler(url, init);
  }) as FakeFetch;
  fake.calls = calls;
  return fake;
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export const offline = () => {
  throw new TypeError('fetch failed');
};

/** Espera que la promesa falle con un error HTTP y devuelve su estado y cuerpo. */
export async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpException) {
      return { status: error.getStatus(), body: error.getResponse() };
    }
    throw error;
  }
  throw new Error('Se esperaba un error.');
}
