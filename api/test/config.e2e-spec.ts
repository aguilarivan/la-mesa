import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { FETCH } from '../src/common/fetch.js';
import { EnvFileService } from '../src/config/env-file.service.js';
import { SettingsService } from '../src/config/settings.service.js';
import { fakeFetch, json, type FakeFetch } from './helpers.js';

let app: INestApplication<App>;
let file: string;
let http: FakeFetch;

async function start(contents = '') {
  file = join(await mkdtemp(join(tmpdir(), 'la-mesa-')), '.env');
  await writeFile(file, contents);
  http = fakeFetch(() =>
    json({
      content: [
        { type: 'text', text: '{"question":"¿Qué es?","hint":"Pensá."}' },
      ],
      stop_reason: 'end_turn',
    }),
  );
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SettingsService)
    .useValue(SettingsService.fromFile(file))
    .overrideProvider(EnvFileService)
    .useValue(EnvFileService.at(file))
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

afterEach(async () => {
  await app?.close();
});

describe('/config', () => {
  it('informa qué claves hay sin mostrarlas', async () => {
    await start('ANTHROPIC_API_KEY=sk-ant-secreta123456\n');
    const response = await api().get('/config').expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.keys).toEqual({
      openai: { configured: false, fromSystem: false },
      anthropic: { configured: true, fromSystem: false },
      bedrock: { configured: false, fromSystem: false },
    });
    expect(response.body.options.llm).toContain('bedrock');
    expect(JSON.stringify(response.body)).not.toContain('secreta');
  });

  it('guarda la clave en el .env y el perfil queda listo sin reiniciar', async () => {
    await start('# Mis ajustes\nOLLAMA_MODEL=gemma3:4b\n');
    let status = await api().get('/ai/status');
    const claude = (body: { profiles: { id: string }[] }) =>
      body.profiles.find((profile) => profile.id === 'claude') as {
        llm: { available: boolean };
      };
    expect(claude(status.body).llm.available).toBe(false);

    const saved = await api()
      .post('/config')
      .send({
        keys: { anthropic: 'sk-ant-nueva1234567890' },
        profile: 'claude',
      })
      .expect(200);
    expect(saved.body.keys.anthropic.configured).toBe(true);
    expect(saved.body.profile).toBe('claude');
    expect(await readFile(file, 'utf8')).toBe(
      '# Mis ajustes\nOLLAMA_MODEL=gemma3:4b\nANTHROPIC_API_KEY=sk-ant-nueva1234567890\nPROFILE=claude\n',
    );

    status = await api().get('/ai/status');
    expect(status.body.defaultProfile).toBe('claude');
    expect(claude(status.body).llm.available).toBe(true);

    const turn = await api()
      .post('/ai/turn')
      .send({
        profile: 'claude',
        phase: 'apertura',
        character: 0,
        notes: 'Memoria de trabajo: mantiene información por poco tiempo.',
        history: [],
        question: '',
        answer: '',
      })
      .expect(200);
    expect(turn.body.question).toBe('¿Qué es?');
    expect(http.calls.map((call) => call.url)).toContain(
      'https://api.anthropic.com/v1/messages',
    );
  });

  it('guarda la clave y la región de Bedrock, y borra una clave con null', async () => {
    await start('OPENAI_API_KEY=sk-vieja123456789\n');
    await api()
      .post('/config')
      .send({
        keys: { bedrock: 'ABSKQmVkcm9ja0FQSUtleS1leGFtcGxl', openai: null },
        bedrockRegion: 'sa-east-1',
      })
      .expect(200);
    expect(await readFile(file, 'utf8')).toBe(
      'AWS_BEARER_TOKEN_BEDROCK=ABSKQmVkcm9ja0FQSUtleS1leGFtcGxl\nBEDROCK_REGION=sa-east-1\n',
    );
  });

  it('arma el perfil personalizado y lo puede quitar', async () => {
    await start();
    const saved = await api()
      .post('/config')
      .send({
        custom: {
          stt: 'whisper',
          llm: 'anthropic',
          tts: 'edge',
          rag: 'keywords',
        },
        profile: 'personalizado',
      })
      .expect(200);
    expect(saved.body.custom).toMatchObject({ llm: 'anthropic', tts: 'edge' });
    expect(await readFile(file, 'utf8')).toContain('LLM_PROVIDER=anthropic');

    await api()
      .post('/config')
      .send({ custom: null, profile: null })
      .expect(200);
    expect(await readFile(file, 'utf8')).toBe('');
  });

  it('rechaza claves mal escritas, valores con saltos de línea y perfiles que no existen', async () => {
    await start('A=1\n');
    const wrong = await api()
      .post('/config')
      .send({ keys: { anthropic: 'sk-otra' } })
      .expect(400);
    expect(wrong.body.error).toContain('sk-ant-');
    await api()
      .post('/config')
      .send({ keys: { openai: 'sk-abcdefghijklmn\nPROFILE=nube' } })
      .expect(400);
    await api().post('/config').send({ profile: 'personalizado' }).expect(400);
    await api().post('/config').send({ otra: 'cosa' }).expect(400);
    expect(await readFile(file, 'utf8')).toBe('A=1\n');
  });

  it('solo acepta cambios desde la propia página', async () => {
    await start();
    await api()
      .post('/config')
      .set('Origin', 'http://evil.example')
      .send({ keys: { anthropic: 'sk-ant-nueva1234567890' } })
      .expect(403);
    await api()
      .post('/config')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ profile: 'claude' })
      .expect(403);
    expect(await readFile(file, 'utf8')).toBe('');
  });
});
