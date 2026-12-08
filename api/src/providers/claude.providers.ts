import Anthropic from '@anthropic-ai/sdk';
import { Inject, Injectable } from '@nestjs/common';
import { unavailable, upstreamFailed } from '../common/errors.js';
import { FETCH, type Fetch } from '../common/fetch.js';
import {
  SettingsService,
  type ClaudeEffort,
} from '../config/settings.service.js';
import type {
  JsonRequest,
  LlmProvider,
  ProviderStatus,
} from './provider.types.js';

/**
 * Margen para el razonamiento de Claude: los modelos actuales piensan antes de
 * contestar y esos tokens cuentan en `max_tokens`. El tope no se cobra si no
 * se usa.
 */
const maxTokens = 16_000;

interface ClaudeCall {
  client: Anthropic;
  model: string;
  effort: ClaudeEffort;
  /** Solo la API de Anthropic reintenta en otro modelo si Claude se niega. */
  fallbacks: boolean;
  /** Para los mensajes de error: «Claude» o «Amazon Bedrock». */
  name: string;
}

/** Pide a Claude un JSON que cumpla el esquema (salidas estructuradas). */
async function claudeJson(
  { client, model, effort, fallbacks, name }: ClaudeCall,
  request: JsonRequest,
): Promise<unknown> {
  const params = {
    model,
    max_tokens: maxTokens,
    system: request.system,
    messages: [{ role: 'user' as const, content: request.user }],
    output_config: {
      effort,
      format: { type: 'json_schema' as const, schema: request.schema },
    },
  };
  let message: Anthropic.Message | Anthropic.Beta.BetaMessage;
  try {
    message = fallbacks
      ? await client.beta.messages.create({
          ...params,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        })
      : await client.messages.create(params);
  } catch (error) {
    throw describeError(error, name);
  }
  if (message.stop_reason === 'refusal') {
    throw upstreamFailed(`${name} no quiso responder este turno.`);
  }
  if (message.stop_reason === 'max_tokens') {
    throw upstreamFailed(`${name} no terminó la respuesta.`);
  }
  const text = message.content.find((block) => block.type === 'text');
  if (!text || text.type !== 'text') {
    throw upstreamFailed(`${name} no devolvió una respuesta.`);
  }
  try {
    return JSON.parse(text.text);
  } catch {
    throw upstreamFailed(`${name} devolvió una respuesta inválida.`);
  }
}

function describeError(error: unknown, name: string) {
  if (error instanceof Anthropic.AuthenticationError) {
    return upstreamFailed(
      `${name} rechazó la clave. Revisala en Configuración (⚙).`,
    );
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return upstreamFailed(`La clave no tiene permiso para usar ${name}.`);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return upstreamFailed(
      `${name} está recibiendo demasiados pedidos. Probá en un rato.`,
    );
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return upstreamFailed(`No se pudo conectar con ${name}.`);
  }
  if (error instanceof Anthropic.APIError) {
    return upstreamFailed(
      `${name} respondió con un error (${error.status ?? 'sin estado'}).`,
    );
  }
  return error;
}

/** Cliente del SDK con el `fetch` inyectado: en los tests no sale nada a la red. */
function client(http: Fetch, apiKey: string, baseURL: string) {
  return new Anthropic({
    apiKey,
    // Que no se cuele un token del entorno en lugar de la clave elegida.
    authToken: null,
    baseURL,
    fetch: http,
    timeout: 60_000,
    maxRetries: 1,
  });
}

/** Claude con una clave de la API de Anthropic. */
@Injectable()
export class AnthropicLlmProvider implements LlmProvider {
  readonly id = 'anthropic' as const;
  readonly label = 'Claude (Anthropic)';
  readonly sendsTo = 'Anthropic';

  constructor(
    private readonly settings: SettingsService,
    @Inject(FETCH) private readonly http: Fetch,
  ) {}

  status(): Promise<ProviderStatus> {
    return Promise.resolve(
      this.settings.current().anthropic.key
        ? { available: true }
        : {
            available: false,
            reason:
              'Falta la clave de Anthropic. Cargala en Configuración (⚙).',
          },
    );
  }

  async generateJson(request: JsonRequest): Promise<unknown> {
    const { key, baseUrl, model, effort } = this.settings.current().anthropic;
    if (!key) throw unavailable('Falta la clave de Anthropic.');
    return claudeJson(
      {
        client: client(this.http, key, baseUrl),
        model,
        effort,
        fallbacks: true,
        name: 'Claude',
      },
      request,
    );
  }
}

/**
 * Claude en Amazon Bedrock (endpoint bedrock-mantle) con una clave de la API
 * de Bedrock. Ese endpoint acepta la clave como la API de Anthropic.
 */
@Injectable()
export class BedrockLlmProvider implements LlmProvider {
  readonly id = 'bedrock' as const;
  readonly label = 'Claude en Amazon Bedrock';
  readonly sendsTo = 'Amazon Bedrock';

  constructor(
    private readonly settings: SettingsService,
    @Inject(FETCH) private readonly http: Fetch,
  ) {}

  status(): Promise<ProviderStatus> {
    return Promise.resolve(
      this.settings.current().bedrock.token
        ? { available: true }
        : {
            available: false,
            reason:
              'Falta la clave de Amazon Bedrock. Cargala en Configuración (⚙).',
          },
    );
  }

  async generateJson(request: JsonRequest): Promise<unknown> {
    const { token, region, model } = this.settings.current().bedrock;
    if (!token) throw unavailable('Falta la clave de Amazon Bedrock.');
    return claudeJson(
      {
        client: client(
          this.http,
          token,
          `https://bedrock-mantle.${region}.api.aws/anthropic`,
        ),
        model,
        effort: this.settings.current().anthropic.effort,
        fallbacks: false,
        name: 'Amazon Bedrock',
      },
      request,
    );
  }
}
