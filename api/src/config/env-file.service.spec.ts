import { mkdtemp, readFile, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { failure } from '../../test/helpers.js';
import { EnvFileService, updateEnvText } from './env-file.service.js';

describe('updateEnvText', () => {
  it('reemplaza en su lugar y conserva comentarios y otras variables', () => {
    const text = [
      '# Perfil',
      'PROFILE=demo',
      '',
      '# OpenAI',
      'OPENAI_API_KEY=',
      'OLLAMA_MODEL=gemma3:4b',
      '',
    ].join('\n');
    expect(
      updateEnvText(text, {
        OPENAI_API_KEY: 'sk-nueva',
        ANTHROPIC_API_KEY: 'sk-ant-nueva',
      }),
    ).toBe(
      [
        '# Perfil',
        'PROFILE=demo',
        '',
        '# OpenAI',
        'OPENAI_API_KEY=sk-nueva',
        'OLLAMA_MODEL=gemma3:4b',
        'ANTHROPIC_API_KEY=sk-ant-nueva',
        '',
      ].join('\n'),
    );
  });

  it('borra con null, también las repetidas y las que usan export', () => {
    const text = 'export PROFILE=nube\nA=1\nPROFILE=demo\n';
    expect(updateEnvText(text, { PROFILE: null })).toBe('A=1\n');
    expect(updateEnvText(text, { PROFILE: 'claude' })).toBe(
      'PROFILE=claude\nA=1\n',
    );
  });

  it('no deja nada si el archivo queda vacío', () => {
    expect(updateEnvText('', { A: null })).toBe('');
    expect(updateEnvText('', { A: 'x' })).toBe('A=x\n');
  });
});

describe('EnvFileService', () => {
  it('crea el .env solo legible por su dueño', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'la-mesa-'));
    const file = join(dir, '.env');
    await EnvFileService.at(file).update({ ANTHROPIC_API_KEY: 'sk-ant-x' });
    expect(await readFile(file, 'utf8')).toBe('ANTHROPIC_API_KEY=sk-ant-x\n');
    if (process.platform !== 'win32') {
      expect((await stat(file)).mode & 0o777).toBe(0o600);
    }
  });

  it('protege un .env público existente y conserva dos cambios simultáneos', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'la-mesa-'));
    const file = join(dir, '.env');
    await writeFile(file, 'PROFILE=demo\n', { mode: 0o644 });
    const service = EnvFileService.at(file);
    await Promise.all([
      service.update({ OPENAI_API_KEY: 'sk-prueba' }),
      service.update({ ANTHROPIC_API_KEY: 'sk-ant-prueba' }),
    ]);
    expect(await readFile(file, 'utf8')).toBe(
      'PROFILE=demo\nOPENAI_API_KEY=sk-prueba\nANTHROPIC_API_KEY=sk-ant-prueba\n',
    );
    if (process.platform !== 'win32') {
      expect((await stat(file)).mode & 0o777).toBe(0o600);
    }
  });

  it('no escribe a través de un enlace', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'la-mesa-'));
    const target = join(dir, 'otro');
    await writeFile(target, 'A=1\n');
    await symlink(target, join(dir, '.env'));
    const { status } = await failure(
      EnvFileService.at(join(dir, '.env')).update({ A: '2' }),
    );
    expect(status).toBe(409);
    expect(await readFile(target, 'utf8')).toBe('A=1\n');
  });
});
