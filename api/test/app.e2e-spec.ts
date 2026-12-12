import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { FETCH } from '../src/common/fetch.js';
import { SettingsService } from '../src/config/settings.service.js';
import { fakeFetch, json, offline, type FakeFetch } from './helpers.js';

let app: INestApplication<App>;
let http: FakeFetch;

async function start(
  env: Record<string, string> = {},
  handler: (
    url: string,
    init: RequestInit,
  ) => Response | Promise<Response> = offline,
) {
  http = fakeFetch(handler);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SettingsService)
    .useValue(SettingsService.fromEnv(env))
    .overrideProvider(FETCH)
    .useValue(http)
    .compile();
  app = configureApp(
    moduleRef.createNestApplication<NestExpressApplication>({
      bodyParser: false,
      logger: false,
    }),
  );
  await app.init();
}

const api = () => request(app.getHttpServer());
const recording = Buffer.alloc(4096, 1);

const turn = (changes: Record<string, unknown> = {}) => ({
  phase: 'apertura',
  character: 0,
  notes: 'Memoria de trabajo: mantiene información por poco tiempo.',
  history: [],
  question: '',
  answer: '',
  ...changes,
});

afterEach(async () => {
  await app?.close();
});

describe('seguridad y archivos', () => {
  it('sirve la página con la política de seguridad', async () => {
    await start();
    const response = await api().get('/');
    expect(response.status).toBe(200);
    expect(response.text).toContain('La Mesa');
    expect(response.headers['content-security-policy']).toContain(
      "default-src 'self'",
    );
    expect(response.headers['x-frame-options']).toBe('DENY');
  });

  it('sirve el plantel y Three.js', async () => {
    await start();
    const characters = await api().get('/characters.json');
    expect(characters.body).toHaveLength(9);
    const three = await api().get('/three.module.js');
    expect(three.status).toBe(200);
    expect(three.headers['content-type']).toContain('javascript');
  });

  it('rechaza pedidos a otro host', async () => {
    await start();
    const response = await api().get('/').set('Host', 'evil.example');
    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: 'Accedé desde localhost.' });
  });

  it('rechaza escrituras desde otro origen', async () => {
    await start();
    const response = await api()
      .post('/ai/turn')
      .set('Origin', 'http://evil.example')
      .send(turn());
    expect(response.status).toBe(403);
  });

  it('responde los errores de Nest en castellano', async () => {
    await start();
    const response = await api().get('/no-existe');
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'No encontrado.' });
  });
});

describe('GET /ai/status', () => {
  it('sin configuración propone Demo y explica cómo activar la voz en vivo', async () => {
    await start();
    const { body } = await api().get('/ai/status').expect(200);
    expect(body.defaultProfile).toBe('demo');
    expect(body.live).toEqual({
      available: false,
      reason: expect.stringContaining('OPENAI_API_KEY'),
    });
    const local = body.profiles.find(
      (profile: { id: string }) => profile.id === 'local',
    );
    expect(local.stt).toMatchObject({
      id: 'whisper',
      available: false,
      reason: expect.stringContaining('npm run ai'),
    });
    const demo = body.profiles.find(
      (profile: { id: string }) => profile.id === 'demo',
    );
    expect(demo.rag).toEqual({
      id: 'keywords',
      label: 'Palabras clave',
      runsIn: 'browser',
      available: true,
    });
  });

  it('con el servicio local y la clave informa qué está listo', async () => {
    await start({ OPENAI_API_KEY: 'sk-test', PROFILE: 'local-edge' }, (url) =>
      url.endsWith('/health')
        ? json({
            engines: {
              whisper: { available: true },
              edge: { available: true },
              piper: { available: false, reason: 'Falta la voz.' },
              'rag-openai': { available: true },
              'rag-ollama': { available: true },
            },
          })
        : json({ models: [{ name: 'gemma3:4b' }] }),
    );
    const { body } = await api().get('/ai/status').expect(200);
    const byId = Object.fromEntries(
      body.profiles.map((profile: { id: string }) => [profile.id, profile]),
    );
    expect(body.defaultProfile).toBe('local-edge');
    expect(byId['local-edge'].tts).toMatchObject({
      id: 'edge',
      available: true,
      sendsTo: 'Microsoft (Edge TTS)',
    });
    expect(byId.local.tts).toMatchObject({
      id: 'piper',
      available: false,
      reason: 'Falta la voz.',
    });
    expect(byId.nube.llm).toMatchObject({
      id: 'openai',
      available: true,
      sendsTo: 'OpenAI',
    });
    expect(byId.nube.rag).toMatchObject({
      id: 'openai',
      label: 'Embeddings de OpenAI',
      runsIn: 'server',
      available: true,
      sendsTo: 'OpenAI',
    });
    expect(byId.local.llm).toMatchObject({ id: 'ollama', available: true });
    expect(byId.local.rag).toMatchObject({
      id: 'ollama',
      available: false,
      reason: 'Falta el modelo: ejecutá «ollama pull bge-m3».',
    });
    expect(body.live).toEqual({ available: true });
    // El servicio local y Ollama se consultan una sola vez para todos los motores.
    expect(
      http.calls.filter((call) => call.url.endsWith('/health')),
    ).toHaveLength(1);
    expect(
      http.calls.filter((call) => call.url.endsWith('/api/tags')),
    ).toHaveLength(1);
  });
});

describe('POST /ai/quiz', () => {
  const quiz = {
    profile: 'demo',
    character: 0,
    level: 1,
    topic: 'Memoria de trabajo',
    passage: 'Memoria de trabajo: mantiene información por poco tiempo.',
    notes: 'Memoria de trabajo: mantiene información por poco tiempo.',
  };

  it('en demo las preguntas las arma el navegador', async () => {
    await start();
    expect((await api().post('/ai/quiz').send(quiz)).status).toBe(409);
    expect(
      (
        await api()
          .post('/ai/quiz')
          .send({ ...quiz, level: 0 })
      ).status,
    ).toBe(400);
  });
});

describe('POST /ai/turn', () => {
  it('en demo avisa que las repreguntas son del navegador', async () => {
    await start();
    const response = await api()
      .post('/ai/turn')
      .send(turn({ profile: 'demo' }));
    expect(response.status).toBe(409);
  });

  it('en nube pregunta con OpenAI', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' }, () =>
      json({
        choices: [
          {
            message: {
              content:
                '{"question":"Definí memoria de trabajo.","feedback":""}',
            },
          },
        ],
      }),
    );
    const response = await api()
      .post('/ai/turn')
      .send(turn({ profile: 'nube' }));
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      explanation: '',
      question: 'Definí memoria de trabajo.',
      hint: '',
      feedback: '',
    });
    expect(http.calls[0].url).toBe(
      'https://api.openai.com/v1/chat/completions',
    );
  });

  it('en aprender pide la explicación del fragmento', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' }, () =>
      json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                explanation: 'Guarda datos por poco tiempo.',
                question: '¿Cuánto dura?',
                hint: 'Pensá en un cálculo mental.',
              }),
            },
          },
        ],
      }),
    );
    const response = await api()
      .post('/ai/turn')
      .send(turn({ profile: 'nube', mode: 'aprender' }));
    expect(response.body).toEqual({
      explanation: 'Guarda datos por poco tiempo.',
      question: '¿Cuánto dura?',
      hint: 'Pensá en un cálculo mental.',
      feedback: '',
    });
    const sent = JSON.parse(http.calls[0].init.body as string);
    expect(
      Object.keys(sent.response_format.json_schema.schema.properties),
    ).toEqual(['explanation', 'question', 'hint']);
  });

  it('en local pregunta con Ollama', async () => {
    await start({}, () =>
      json({
        message: {
          content: JSON.stringify({
            evaluation: {
              verdict: 'correcta',
              missing: '',
              criteria: [true, true, true],
            },
            feedback: 'Bien.',
            question: '¿Y eso por qué?',
            hint: 'Pensá en el recreo.',
          }),
        },
      }),
    );
    const response = await api()
      .post('/ai/turn')
      .send(turn({ profile: 'local', phase: 'repregunta' }));
    expect(response.body).toEqual({
      explanation: '',
      question: '¿Y eso por qué?',
      hint: 'Pensá en el recreo.',
      feedback: 'Bien.',
      evaluation: {
        verdict: 'correcta',
        missing: '',
        criteria: [true, true, true],
      },
    });
    expect(http.calls[0].url).toBe('http://127.0.0.1:11434/api/chat');
  });

  it('con apuntes indexados busca los fragmentos y los devuelve como fuentes', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' }, (url) =>
      url.endsWith('/rag/search/openai')
        ? json({
            results: [
              { text: 'Su capacidad es limitada.', chunk: 3, score: 0.82 },
              { text: 'Memoria de trabajo: dura poco.', chunk: 0, score: 0.8 },
            ],
          })
        : json({
            choices: [{ message: { content: '{"question":"¿Cuánto dura?"}' } }],
          }),
    );
    const collection = 'c0ffee'.repeat(4);
    const response = await api()
      .post('/ai/turn')
      .send(turn({ profile: 'nube', topic: 'Memoria de trabajo', collection }));
    expect(response.status).toBe(200);
    expect(response.body.sources).toEqual([
      { text: 'Su capacidad es limitada.', score: 0.82 },
      { text: 'Memoria de trabajo: dura poco.', score: 0.8 },
    ]);
    const [search, chat] = http.calls;
    expect(search.url).toBe('http://127.0.0.1:8001/rag/search/openai');
    expect(JSON.parse(search.init.body as string)).toMatchObject({
      collection,
      k: 6,
    });
    const sent = JSON.parse(chat.init.body as string);
    expect(JSON.parse(sent.messages[1].content).notes).toBe(
      'Memoria de trabajo: dura poco.\n\nSu capacidad es limitada.',
    );
  });

  it('en el bolillero evalúa la exposición y marca los temas', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' }, () =>
      json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                evaluation: {
                  verdict: 'incompleta',
                  missing: 'la capacidad',
                  criteria: [true, false, true],
                },
                feedback: 'Desarrollaste la definición.',
                covered: [true, false],
                question: '¿Y la capacidad?',
              }),
            },
          },
        ],
      }),
    );
    const response = await api()
      .post('/ai/turn')
      .send(
        turn({
          profile: 'nube',
          mode: 'bolillero',
          phase: 'exposición',
          topic: 'Bolilla 1: Memoria',
          passage: 'Memoria de trabajo: dura poco. Capacidad limitada.',
          answer: 'La memoria de trabajo dura poco. '.repeat(100),
          program: ['Memoria de trabajo', 'Capacidad'],
        }),
      );
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      question: '¿Y la capacidad?',
      hint: '',
      covered: [true, false],
      evaluation: { verdict: 'incompleta' },
    });
    const sent = JSON.parse(http.calls[0].init.body as string);
    expect(JSON.parse(sent.messages[1].content)).toMatchObject({
      phase: 'exposición',
      program: ['Memoria de trabajo', 'Capacidad'],
    });
  });

  it('rechaza datos inválidos', async () => {
    await start();
    for (const changes of [{ phase: 'cualquiera' }, { mode: 'dormir' }]) {
      const response = await api().post('/ai/turn').send(turn(changes));
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: 'Consulta inválida.' });
    }
  });

  it('rechaza un perfil que no existe', async () => {
    await start();
    const response = await api()
      .post('/ai/turn')
      .send(turn({ profile: 'marte' }));
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Ese perfil no existe.' });
  });

  it('exige JSON', async () => {
    await start();
    const response = await api()
      .post('/ai/turn')
      .set('Content-Type', 'text/plain')
      .send('hola');
    expect(response.status).toBe(415);
  });
});

describe('POST /rag/index', () => {
  const notes = 'Memoria de trabajo: mantiene información por poco tiempo.';

  it('indexa los apuntes en el servicio local con el modelo del perfil', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' }, () =>
      json({ collection: 'ab'.repeat(12), chunks: 1, cached: false }),
    );
    const response = await api()
      .post('/rag/index')
      .send({ profile: 'nube', text: notes, allowExternal: true });
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      collection: 'ab'.repeat(12),
      chunks: 1,
      cached: false,
    });
    expect(http.calls[0].url).toBe('http://127.0.0.1:8001/rag/index');
    expect(JSON.parse(http.calls[0].init.body as string)).toEqual({
      provider: 'openai',
      model: 'text-embedding-3-small',
      text: notes,
    });
  });

  it('pide permiso antes de indexar con OpenAI', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' });
    await api()
      .post('/rag/index')
      .send({ profile: 'nube', text: notes })
      .expect(400);
    expect(http.calls).toHaveLength(0);
  });

  it('borra los índices en el servicio local desde el mismo origen', async () => {
    await start({}, () => new Response(null, { status: 204 }));
    await api()
      .delete('/rag/index')
      .set('Origin', 'http://evil.example')
      .expect(403);
    expect(http.calls).toHaveLength(0);
    await api().delete('/rag/index').expect(204);
    expect(http.calls[0]).toMatchObject({
      url: 'http://127.0.0.1:8001/rag/index',
      init: { method: 'DELETE' },
    });
  });

  it('usa el modelo de embeddings de Ollama en los perfiles locales', async () => {
    await start({ OLLAMA_EMBED_MODEL: 'nomic-embed-text' }, () =>
      json({ collection: 'cd'.repeat(12), chunks: 1, cached: true }),
    );
    await api().post('/rag/index').send({ profile: 'local', text: notes });
    expect(JSON.parse(http.calls[0].init.body as string)).toMatchObject({
      provider: 'ollama',
      model: 'nomic-embed-text',
    });
  });

  it('acepta apuntes largos', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' }, () =>
      json({ collection: 'ef'.repeat(12), chunks: 300, cached: false }),
    );
    const response = await api()
      .post('/rag/index')
      .send({
        profile: 'nube',
        text: 'Memoria episódica. '.repeat(10_000),
        allowExternal: true,
      });
    expect(response.status).toBe(200);
  });

  it('en demo avisa que los apuntes se eligen en el navegador', async () => {
    await start();
    const response = await api()
      .post('/rag/index')
      .send({ profile: 'demo', text: notes });
    expect(response.status).toBe(409);
  });

  it('rechaza apuntes vacíos', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' });
    const response = await api()
      .post('/rag/index')
      .send({ profile: 'nube', text: '   ' });
    expect(response.status).toBe(400);
  });

  it('explica cómo iniciar el servicio local si no responde', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' });
    const response = await api()
      .post('/rag/index')
      .send({ profile: 'nube', text: notes, allowExternal: true });
    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      error:
        'El servicio local no responde en http://127.0.0.1:8001. Inicialo con «npm run ai».',
    });
  });
});

describe('POST /ai/summary', () => {
  it('devuelve el comentario final y las sugerencias', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' }, () =>
      json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                comment: 'Definiste bien la memoria de trabajo.',
                suggestions: ['Repasá la interferencia.'],
              }),
            },
          },
        ],
      }),
    );
    const response = await api()
      .post('/ai/summary')
      .send({
        profile: 'nube',
        mode: 'rendir',
        items: [
          {
            character: 0,
            topic: 'Memoria de trabajo',
            question: '¿Qué es?',
            answer: 'Guarda datos un rato.',
            verdict: 'correcta',
            missing: '',
          },
        ],
      });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      comment: 'Definiste bien la memoria de trabajo.',
      suggestions: ['Repasá la interferencia.'],
    });
  });

  it('pide al menos una respuesta', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' });
    const response = await api()
      .post('/ai/summary')
      .send({ profile: 'nube', items: [] });
    expect(response.status).toBe(400);
  });
});

describe('POST /stt', () => {
  it('transcribe con Whisper local a través del servicio en Python', async () => {
    await start({}, () => json({ text: 'La memoria de trabajo es limitada.' }));
    const response = await api()
      .post('/stt?profile=local&prompt=Definí%20memoria')
      .set('Content-Type', 'audio/webm;codecs=opus')
      .send(recording);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      text: 'La memoria de trabajo es limitada.',
    });
    const [{ url, init }] = http.calls;
    expect(url).toBe(
      'http://127.0.0.1:8001/stt?language=es&prompt=Defin%C3%AD+memoria',
    );
    expect(init.headers).toEqual({ 'Content-Type': 'audio/webm;codecs=opus' });
    expect((init.body as Uint8Array).length).toBe(recording.length);
  });

  it('transcribe con OpenAI en el perfil nube', async () => {
    await start({ OPENAI_API_KEY: 'sk-test' }, () => json({ text: 'Hola' }));
    const response = await api()
      .post('/stt?profile=nube')
      .set('Content-Type', 'audio/ogg')
      .send(recording);
    expect(response.body).toEqual({ text: 'Hola' });
    expect(http.calls[0].url).toBe(
      'https://api.openai.com/v1/audio/transcriptions',
    );
  });

  it('explica cómo iniciar el servicio local si está apagado', async () => {
    await start();
    const response = await api()
      .post('/stt?profile=local')
      .set('Content-Type', 'audio/webm')
      .send(recording);
    expect(response.status).toBe(503);
    expect(response.body.error).toContain('npm run ai');
  });

  it('rechaza una grabación vacía o que no es audio', async () => {
    await start({ PROFILE: 'local' });
    expect(
      (
        await api()
          .post('/stt')
          .set('Content-Type', 'audio/webm')
          .send(Buffer.alloc(10))
      ).status,
    ).toBe(400);
    expect(
      (await api().post('/stt').set('Content-Type', 'text/plain').send('hola'))
        .status,
    ).toBe(415);
  });
});

describe('POST /tts', () => {
  it('habla con Edge usando la voz del personaje', async () => {
    const mp3 = Buffer.from([0xff, 0xf3, 1, 2]);
    await start(
      {},
      () =>
        new Response(new Uint8Array(mp3), {
          headers: { 'Content-Type': 'audio/mpeg' },
        }),
    );
    const response = await api()
      .post('/tts')
      .send({ profile: 'local-edge', character: 1, text: 'Tomate tu tiempo.' });
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('audio/mpeg');
    expect(Buffer.compare(response.body as Buffer, mp3)).toBe(0);
    expect(JSON.parse(http.calls[0].init.body as string)).toEqual({
      engine: 'edge',
      text: 'Tomate tu tiempo.',
      voice: 'es-AR-TomasNeural',
      rate: '-14%',
      pitch: '-4Hz',
    });
  });

  it('habla con Piper ajustando la velocidad del personaje', async () => {
    await start(
      {},
      () =>
        new Response(new Uint8Array([1]), {
          headers: { 'Content-Type': 'audio/wav' },
        }),
    );
    const response = await api()
      .post('/tts')
      .send({ profile: 'local', character: 7, text: 'Pregunta terrestre.' });
    expect(response.headers['content-type']).toBe('audio/wav');
    expect(JSON.parse(http.calls[0].init.body as string)).toMatchObject({
      engine: 'piper',
      length_scale: 1.2,
    });
  });

  it('pasa el mensaje de error del servicio local', async () => {
    await start({}, () =>
      json({ detail: 'Piper no tiene una voz configurada.' }, 503),
    );
    const response = await api()
      .post('/tts')
      .send({ profile: 'local', character: 0, text: 'Hola.' });
    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      error: 'Piper no tiene una voz configurada.',
    });
  });

  it('en demo deja la voz al navegador', async () => {
    await start();
    expect(
      (
        await api()
          .post('/tts')
          .send({ profile: 'demo', character: 0, text: 'Hola.' })
      ).status,
    ).toBe(409);
  });
});

describe('POST /ai/live', () => {
  const offer = {
    sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n',
    character: 3,
    notes: 'Apuntes.',
    history: [],
  };

  it('sin clave responde 503', async () => {
    await start();
    expect((await api().post('/ai/live').send(offer)).status).toBe(503);
  });

  it('reenvía la oferta con la voz del personaje y devuelve el SDP', async () => {
    await start(
      { OPENAI_API_KEY: 'sk-test' },
      () => new Response('v=0\r\nrespuesta\r\n'),
    );
    const response = await api().post('/ai/live').send(offer);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/sdp');
    expect(response.text).toBe('v=0\r\nrespuesta\r\n');
    const form = http.calls[0].init.body as FormData;
    const session = JSON.parse(form.get('session') as string);
    expect(session.audio.output.voice).toBe('shimmer');
    expect(session.audio.input.turn_detection).toMatchObject({
      type: 'semantic_vad',
      eagerness: 'low',
    });
    expect(session.instructions).toContain('Sos Lola');
    expect(session.instructions).toContain(
      'Tu forma de hablar: Curiosa y espontánea',
    );
    expect(session.instructions).toContain('Pará, pará.');
    expect(session.instructions).toContain(
      'Imitá el tono sin repetir esas frases',
    );
    expect(session.instructions).toContain('Modo practicar');
  });

  it('conduce la llamada según el modo y el personaje', async () => {
    await start(
      { OPENAI_API_KEY: 'sk-test' },
      () => new Response('v=0\r\nrespuesta\r\n'),
    );
    const instructions = async (changes: Record<string, unknown>) => {
      await api()
        .post('/ai/live')
        .send({ ...offer, ...changes });
      const form = http.calls.at(-1)!.init.body as FormData;
      return JSON.parse(form.get('session') as string).instructions as string;
    };
    const molina = await instructions({ mode: 'aprender', character: 1 });
    expect(molina).toContain('das una clase breve');
    expect(molina).toContain('paso a paso');
    expect(await instructions({ mode: 'aprender' })).toContain(
      'el estudiante aprende explicándote',
    );
    expect(await instructions({ mode: 'rendir' })).toContain('no des pistas');
    const vega = await instructions({ character: 0 });
    expect(vega).toContain('Tu forma de hablar');
    expect(vega).toContain('no insultes al estudiante');
    expect(molina).toContain('no insultes al estudiante');
    const invalid = await api()
      .post('/ai/live')
      .send({ ...offer, mode: 'dormir' });
    expect(invalid.status).toBe(400);
  });
});

describe('POST /pdf', () => {
  it('rechaza un archivo que no es PDF', async () => {
    await start();
    const response = await api()
      .post('/pdf')
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('hola'));
    expect(response.status).toBe(422);
    expect(response.body).toEqual({
      error: 'El archivo no parece ser un PDF.',
    });
  });

  it('exige el tipo application/pdf', async () => {
    await start();
    expect(
      (await api().post('/pdf').set('Content-Type', 'text/plain').send('hola'))
        .status,
    ).toBe(415);
  });
});

describe('POST /ai/live/gemini', () => {
  const context = {
    character: 0,
    notes: 'La evaporación convierte agua líquida en vapor.',
    history: [{ speaker: 'Vos', text: 'La evaporación pasa por el calor.' }],
  };

  it('sin clave indica cómo configurar la voz y no llama a Google', async () => {
    await start();
    await api().post('/ai/live/gemini').send(context).expect(503);
    expect(http.calls).toHaveLength(0);
  });

  it('emite un token de un uso y prepara al profe con los apuntes y el historial', async () => {
    const key = 'clave-ficticia';
    await start({ GEMINI_API_KEY: key }, () =>
      json({ name: 'auth_tokens/sesion' }),
    );
    const response = await api()
      .post('/ai/live/gemini')
      .send(context)
      .expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toMatchObject({
      token: 'auth_tokens/sesion',
      setup: {
        model: 'models/gemini-4-live',
        generationConfig: {
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
    });
    const instructions = response.body.setup.systemInstruction.parts[0].text;
    expect(instructions).toContain('Dra. Vega');
    expect(instructions).toContain(context.notes);
    expect(instructions).toContain(context.history[0].text);
    expect(response.text).not.toContain(key);
    expect(http.calls[0]).toMatchObject({
      url: 'https://generativelanguage.googleapis.com/v1beta/auth_tokens',
      init: { headers: { 'x-goog-api-key': key } },
    });
    const tokenRequest = JSON.parse(http.calls[0].init.body as string);
    expect(tokenRequest).toMatchObject({
      uses: 1,
      fieldMask: 'model',
      bidiGenerateContentSetup: { model: 'models/gemini-4-live' },
    });
    expect(Date.parse(tokenRequest.newSessionExpireTime)).toBeLessThan(
      Date.parse(tokenRequest.expireTime),
    );
    expect(http.calls[0].init.body).not.toContain(context.notes);
  });

  it('no ofrece el bolillero por voz en vivo', async () => {
    await start({ GEMINI_API_KEY: 'clave-ficticia' }, () =>
      json({ name: 'auth_tokens/sesion' }),
    );
    await api()
      .post('/ai/live/gemini')
      .send({ ...context, mode: 'bolillero' })
      .expect(400);
    expect(http.calls).toHaveLength(0);
  });

  it('explica que el proyecto agotó la cuota', async () => {
    await start({ GEMINI_API_KEY: 'clave-ficticia' }, () => json({}, 429));
    const response = await api()
      .post('/ai/live/gemini')
      .send(context)
      .expect(503);
    expect(response.body.error).toContain('cuota');
  });
});

describe('POST /ai/live/gemini/connect', () => {
  const key = 'clave-ficticia-de-gemini-123';

  it('verifica la clave y la mantiene disponible para el proceso local', async () => {
    await start({}, () => json({ name: 'auth_tokens/sesion' }));
    const connect = await api()
      .post('/ai/live/gemini/connect')
      .send({ key })
      .expect(204);
    expect(connect.headers['cache-control']).toBe('no-store');
    expect(connect.text).toBe('');
    expect(http.calls[0].init.headers).toMatchObject({ 'x-goog-api-key': key });
    await api()
      .post('/ai/live/gemini')
      .send({
        character: 0,
        notes: 'La evaporación convierte agua en vapor.',
        history: [],
      })
      .expect(200);
    expect(http.calls[1].init.headers).toMatchObject({ 'x-goog-api-key': key });
    const status = await api().get('/ai/status').expect(200);
    expect(status.body.geminiLive.available).toBe(true);
    expect(status.text).not.toContain(key);
  });

  it('acepta una clave copiada como variable y explica el texto mal pegado', async () => {
    await start({}, () => json({ name: 'auth_tokens/sesion' }));
    const bad = await api()
      .post('/ai/live/gemini/connect')
      .send({ key: 'Nombre de mi clave' })
      .expect(400);
    expect(bad.body.error).toContain('botón Copiar');
    expect(bad.text).not.toContain('Nombre de mi clave');
    expect(http.calls).toHaveLength(0);
    await api()
      .post('/ai/live/gemini/connect')
      .send({ key: `export GEMINI_API_KEY="${key}"` })
      .expect(204);
    expect(http.calls[0].init.headers).toMatchObject({ 'x-goog-api-key': key });
    const opaque = 'ficticia.formato+/ampliado==';
    await api()
      .post('/ai/live/gemini/connect')
      .send({ key: '\u200B`' + opaque + '`\u2060' })
      .expect(204);
    expect(http.calls[1].init.headers).toMatchObject({
      'x-goog-api-key': opaque,
    });
  });

  it('no conserva la clave rechazada ni acepta pedidos de otro sitio', async () => {
    await start({}, () => json({}, 403));
    await api()
      .post('/ai/live/gemini/connect')
      .set('Origin', 'https://evil.example')
      .send({ key })
      .expect(403);
    expect(http.calls).toHaveLength(0);
    await api().post('/ai/live/gemini/connect').send({ key }).expect(502);
    const status = await api().get('/ai/status').expect(200);
    expect(status.body.geminiLive.available).toBe(false);
    expect(status.text).not.toContain(key);
  });
});
