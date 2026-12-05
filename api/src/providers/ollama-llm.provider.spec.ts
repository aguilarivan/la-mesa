import { fakeFetch, json, offline } from '../../test/helpers.js';
import type { Fetch } from '../common/fetch.js';
import { SettingsService } from '../config/settings.service.js';
import { OllamaLlmProvider } from './ollama-llm.provider.js';
import { OllamaModels } from './ollama.models.js';

const settings = SettingsService.fromEnv({ OLLAMA_MODEL: 'gemma3:4b' });
const ollama = (http: Fetch) =>
  new OllamaLlmProvider(settings, http, new OllamaModels(settings, http));

describe('Ollama', () => {
  it('está disponible si el modelo está descargado', async () => {
    const http = fakeFetch(() =>
      json({ models: [{ name: 'gemma3:4b', model: 'gemma3:4b' }] }),
    );
    await expect(ollama(http).status()).resolves.toEqual({ available: true });
    expect(http.calls[0].url).toBe('http://127.0.0.1:11434/api/tags');
  });

  it('indica cómo descargar el modelo si falta', async () => {
    const http = fakeFetch(() => json({ models: [{ name: 'llama3.2:3b' }] }));
    await expect(ollama(http).status()).resolves.toEqual({
      available: false,
      reason: 'Falta el modelo: ejecutá «ollama pull gemma3:4b».',
    });
  });

  it('avisa si Ollama no responde', async () => {
    const status = await ollama(fakeFetch(offline)).status();
    expect(status).toEqual({
      available: false,
      reason: 'Ollama no responde en http://127.0.0.1:11434.',
    });
  });

  it('pide JSON con el esquema en `format` y sin streaming', async () => {
    const http = fakeFetch(() =>
      json({
        message: { content: '{"question":"¿Por qué?","feedback":"Bien."}' },
      }),
    );
    const result = await ollama(http).generateJson({
      system: 'sistema',
      user: 'usuario',
      schemaName: 'oral_turn',
      schema: { type: 'object' },
      maxTokens: 450,
    });
    expect(result).toEqual({ question: '¿Por qué?', feedback: 'Bien.' });
    const body = JSON.parse(http.calls[0].init.body as string);
    expect(body).toMatchObject({
      model: 'gemma3:4b',
      stream: false,
      format: { type: 'object' },
      options: { num_predict: 450 },
    });
    expect(body.messages).toEqual([
      { role: 'system', content: 'sistema' },
      { role: 'user', content: 'usuario' },
    ]);
  });
});
