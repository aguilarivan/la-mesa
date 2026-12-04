import {
  fakeFetch,
  failure,
  json,
  type FakeFetch,
} from '../../test/helpers.js';
import { CharactersService } from '../characters/characters.service.js';
import { SettingsService } from '../config/settings.service.js';
import { OpenAiClient } from './openai.client.js';
import {
  OpenAiLlmProvider,
  OpenAiSttProvider,
  OpenAiTtsProvider,
} from './openai.providers.js';

const vega = new CharactersService().find(0)!;

function build(env: Record<string, string>, http: FakeFetch) {
  const settings = SettingsService.fromEnv(env);
  const client = new OpenAiClient(settings, http);
  return {
    stt: new OpenAiSttProvider(client, settings),
    llm: new OpenAiLlmProvider(client, settings),
    tts: new OpenAiTtsProvider(client, settings),
  };
}

const request = {
  system: 'sistema',
  user: 'usuario',
  schemaName: 'oral_turn',
  schema: { type: 'object' },
  maxTokens: 10,
};

describe('proveedores de OpenAI', () => {
  it('el LLM pide JSON estructurado y manda el prompt como developer', async () => {
    const http = fakeFetch(() =>
      json({
        choices: [
          { message: { content: '{"question":"¿Qué?","feedback":""}' } },
        ],
      }),
    );
    const { llm } = build(
      { OPENAI_API_KEY: 'sk-test', OPENAI_MODEL: 'modelo-chat' },
      http,
    );

    await expect(llm.generateJson(request)).resolves.toEqual({
      question: '¿Qué?',
      feedback: '',
    });
    const [{ url, init }] = http.calls;
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer sk-test' });
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('modelo-chat');
    expect(body.messages[0]).toEqual({ role: 'developer', content: 'sistema' });
    expect(body.response_format.json_schema).toMatchObject({
      name: 'oral_turn',
      strict: true,
    });
  });

  it('el STT manda el audio como archivo, en español y con contexto', async () => {
    const http = fakeFetch(() => json({ text: ' La memoria de trabajo. ' }));
    const { stt } = build({ OPENAI_API_KEY: 'sk-test' }, http);

    const text = await stt.transcribe({
      audio: Buffer.from('audio'),
      mimeType: 'audio/webm;codecs=opus',
      prompt: 'Memoria de trabajo',
    });
    expect(text).toBe('La memoria de trabajo.');
    const form = http.calls[0].init.body as FormData;
    expect(http.calls[0].url).toBe(
      'https://api.openai.com/v1/audio/transcriptions',
    );
    expect(form.get('model')).toBe('whisper-1');
    expect(form.get('language')).toBe('es');
    expect(form.get('prompt')).toBe('Memoria de trabajo');
    expect((form.get('file') as File).name).toBe('respuesta.webm');
  });

  it('el TTS usa la voz y el estilo del personaje', async () => {
    const http = fakeFetch(() => new Response(new Uint8Array([1, 2, 3])));
    const { tts } = build({ OPENAI_API_KEY: 'sk-test' }, http);

    const speech = await tts.synthesize('Definí memoria.', vega);
    expect(speech).toEqual({
      audio: Buffer.from([1, 2, 3]),
      mimeType: 'audio/mpeg',
    });
    const body = JSON.parse(http.calls[0].init.body as string);
    expect(body).toMatchObject({
      model: 'gpt-4o-mini-tts',
      voice: 'marin',
      input: 'Definí memoria.',
    });
    expect(body.instructions).toContain(vega.voice.openai.style);
  });

  it('no manda indicaciones de estilo a los modelos tts-1', async () => {
    const http = fakeFetch(() => new Response(new Uint8Array([1])));
    const { tts } = build(
      { OPENAI_API_KEY: 'sk-test', OPENAI_TTS_MODEL: 'tts-1' },
      http,
    );

    await tts.synthesize('Hola.', vega);
    expect(JSON.parse(http.calls[0].init.body as string)).not.toHaveProperty(
      'instructions',
    );
  });

  it('sin clave responde 503 y no llama a la red', async () => {
    const http = fakeFetch(() => json({}));
    const { llm } = build({}, http);

    expect(await failure(llm.generateJson(request))).toEqual({
      status: 503,
      body: { error: expect.stringContaining('OPENAI_API_KEY') },
    });
    expect(http.calls).toHaveLength(0);
  });

  it('un error de OpenAI se informa como 502', async () => {
    const { stt } = build(
      { OPENAI_API_KEY: 'sk-test' },
      fakeFetch(() => json({}, 401)),
    );
    const result = await failure(
      stt.transcribe({ audio: Buffer.from('a'), mimeType: 'audio/webm' }),
    );
    expect(result).toEqual({
      status: 502,
      body: { error: 'OpenAI respondió con un error (401).' },
    });
  });
});
