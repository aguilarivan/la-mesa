import {
  fakeFetch,
  failure,
  json,
  type FakeFetch,
} from '../../test/helpers.js';
import { SettingsService } from '../config/settings.service.js';
import {
  AnthropicLlmProvider,
  BedrockLlmProvider,
} from './claude.providers.js';

function build(env: Record<string, string>, http: FakeFetch) {
  const settings = SettingsService.fromEnv(env);
  return {
    claude: new AnthropicLlmProvider(settings, http),
    bedrock: new BedrockLlmProvider(settings, http),
  };
}

const request = {
  system: 'sistema',
  user: 'usuario',
  schemaName: 'oral_turn',
  schema: {
    type: 'object',
    properties: { question: { type: 'string' } },
    required: ['question'],
    additionalProperties: false,
  },
  maxTokens: 500,
};

const message = (text: string, stop_reason = 'end_turn') =>
  json({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [
      { type: 'thinking', thinking: '', signature: 'firma' },
      { type: 'text', text },
    ],
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5 },
  });

const headerOf = (init: RequestInit, name: string) =>
  new Headers(init.headers).get(name);

describe('Claude con clave de Anthropic', () => {
  it('pide JSON estructurado con el esquema del turno', async () => {
    const http = fakeFetch(() => message('{"question":"¿Qué es la memoria?"}'));
    const { claude } = build({ ANTHROPIC_API_KEY: 'sk-ant-test' }, http);

    await expect(claude.generateJson(request)).resolves.toEqual({
      question: '¿Qué es la memoria?',
    });
    const [{ url, init }] = http.calls;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(headerOf(init, 'authorization')).toBe('Bearer sk-ant-test');
    expect(headerOf(init, 'anthropic-beta')).toContain(
      'server-side-fallback-2026-07-01',
    );
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      model: 'claude-opus-5-5',
      system: 'sistema',
      messages: [{ role: 'user', content: 'usuario' }],
      fallbacks: 'default',
      output_config: {
        effort: 'low',
        format: { type: 'json_schema', schema: request.schema },
      },
    });
    // Los modelos actuales piensan antes de contestar: necesitan margen.
    expect(body.max_tokens).toBeGreaterThan(request.maxTokens);
  });

  it('respeta el modelo y el esfuerzo del .env', async () => {
    const http = fakeFetch(() => message('{"question":"¿Y?"}'));
    const { claude } = build(
      {
        ANTHROPIC_API_KEY: 'sk-ant-test',
        ANTHROPIC_MODEL: 'claude-sonnet-5-5',
        CLAUDE_EFFORT: 'medium',
      },
      http,
    );
    await claude.generateJson(request);
    const body = JSON.parse(http.calls[0].init.body as string);
    expect(body.model).toBe('claude-sonnet-5-5');
    expect(body.output_config.effort).toBe('medium');
  });

  it('sin clave no está disponible y no llama a la red', async () => {
    const http = fakeFetch(() => message('{}'));
    const { claude } = build({}, http);
    await expect(claude.status()).resolves.toMatchObject({ available: false });
    expect((await failure(claude.generateJson(request))).status).toBe(503);
    expect(http.calls).toHaveLength(0);
  });

  it('explica una clave rechazada', async () => {
    const http = fakeFetch(() =>
      json(
        {
          type: 'error',
          error: { type: 'authentication_error', message: 'invalid x-api-key' },
        },
        401,
      ),
    );
    const { claude } = build({ ANTHROPIC_API_KEY: 'sk-ant-mala' }, http);
    const { status, body } = await failure(claude.generateJson(request));
    expect(status).toBe(502);
    expect(body).toEqual({
      error: 'Claude rechazó la clave. Revisala en Configuración (⚙).',
    });
  });

  it('avisa si Claude se niega o devuelve algo que no es JSON', async () => {
    const refusal = fakeFetch(() => message('', 'refusal'));
    const { claude } = build({ ANTHROPIC_API_KEY: 'sk-ant-test' }, refusal);
    expect((await failure(claude.generateJson(request))).body).toEqual({
      error: 'Claude no quiso responder este turno.',
    });

    const broken = fakeFetch(() => message('no es JSON'));
    const other = build({ ANTHROPIC_API_KEY: 'sk-ant-test' }, broken).claude;
    expect((await failure(other.generateJson(request))).status).toBe(502);
  });
});

describe('Claude en Amazon Bedrock', () => {
  it('usa el endpoint de la región con la clave de Bedrock', async () => {
    const http = fakeFetch(() => message('{"question":"¿Cómo?"}'));
    const { bedrock } = build(
      {
        AWS_BEARER_TOKEN_BEDROCK: 'token-bedrock',
        BEDROCK_REGION: 'sa-east-1',
      },
      http,
    );

    await expect(bedrock.generateJson(request)).resolves.toEqual({
      question: '¿Cómo?',
    });
    const [{ url, init }] = http.calls;
    expect(url).toBe(
      'https://bedrock-mantle.sa-east-1.api.aws/anthropic/v1/messages',
    );
    // Fuera de api.anthropic.com, el SDK manda la clave como Bearer.
    expect(headerOf(init, 'authorization')).toBe('Bearer token-bedrock');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('anthropic.claude-opus-5-5');
    // Bedrock no acepta el reintento en otro modelo del lado del servidor.
    expect(body.fallbacks).toBeUndefined();
  });

  it('ignora una región mal escrita', async () => {
    const http = fakeFetch(() => message('{"question":"¿Cómo?"}'));
    const { bedrock } = build(
      { AWS_BEARER_TOKEN_BEDROCK: 't', AWS_REGION: 'evil.example/x' },
      http,
    );
    await bedrock.generateJson(request);
    expect(http.calls[0].url).toContain('bedrock-mantle.us-east-1.api.aws');
  });

  it('sin clave no está disponible', async () => {
    const { bedrock } = build(
      {},
      fakeFetch(() => message('{}')),
    );
    await expect(bedrock.status()).resolves.toMatchObject({
      available: false,
    });
  });
});
