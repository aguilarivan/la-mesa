// Prepara, inicia y prueba el servicio local de voz (ai-service/, en Python).
//   npm run ai:instalar   crea ai-service/.venv e instala las dependencias
//   npm run ai:voz        descarga la voz de Piper (PIPER_VOICE o es_AR-daniela-high)
//   npm run ai            inicia el servicio en 127.0.0.1:8001
//   npm run test:ai       corre los tests del servicio
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const service = join(root, 'ai-service');
const windows = process.platform === 'win32';
const python = join(service, '.venv', windows ? 'Scripts/python.exe' : 'bin/python');

// Los servicios leen el .env por su cuenta para poder aplicar cambios en caliente.
const envFile = join(root, '.env');
const settings = { ...(existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {}), ...process.env };

function fail(message) {
  console.error(message);
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: service, stdio: 'inherit' });
  if (result.error) fail(`No pude ejecutar ${command}: ${result.error.message}`);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function systemPython() {
  for (const command of windows ? ['py', 'python'] : ['python3', 'python']) {
    const check = spawnSync(command, ['-c', 'import sys; sys.exit(sys.version_info < (3, 10))']);
    if (check.status === 0) return command;
  }
  fail('Necesitás Python 3.10 o posterior: https://www.python.org/downloads/');
}

function requireVenv() {
  if (!existsSync(python)) fail('Primero ejecutá «npm run ai:instalar».');
}

// Muestra solo el motivo si falla, sin la traza de Python.
const downloadWhisper = [
  'import sys',
  'from faster_whisper import download_model',
  'try:',
  '    download_model(sys.argv[1])',
  'except Exception as error:',
  '    sys.exit(f"{type(error).__name__}: {error}")',
].join('\n');

function port() {
  try {
    return new URL(settings.AI_SERVICE_URL || 'http://127.0.0.1:8001').port || '8001';
  } catch {
    fail('AI_SERVICE_URL no es una URL válida.');
  }
}

const commands = {
  instalar() {
    if (!existsSync(python)) run(systemPython(), ['-m', 'venv', '.venv']);
    run(python, ['-m', 'pip', 'install', '--upgrade', 'pip']);
    run(python, ['-m', 'pip', 'install', '-r', 'requirements.txt', '-r', 'requirements-dev.txt']);
    // Descarga Whisper ahora para que la primera respuesta no espere la descarga.
    const model = settings.WHISPER_MODEL || 'small';
    console.log(`\nDescargando el modelo «${model}» de Whisper…`);
    const download = spawnSync(python, ['-c', downloadWhisper, model], { cwd: service, stdio: 'inherit' });
    if (download.status !== 0) {
      console.warn('No se pudo descargar el modelo de Whisper. Se va a descargar en la primera transcripción.');
    }
    console.log('\nListo. Descargá una voz de Piper con «npm run ai:voz» e iniciá el servicio con «npm run ai».');
  },
  voz() {
    requireVenv();
    const voice = process.argv[3] || settings.PIPER_VOICE || 'es_AR-daniela-high';
    // Igual que el servicio: una ruta relativa se toma desde la raíz del repo.
    const voices = resolve(root, settings.PIPER_VOICES_DIR || 'ai-service/voices');
    run(python, ['-m', 'piper_tts.download_voices', voice, '--data-dir', voices]);
  },
  test() {
    requireVenv();
    run(python, ['-m', 'pytest', '-q']);
  },
  iniciar() {
    requireVenv();
    const args = ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', port()];
    const child = spawn(python, args, { cwd: service, stdio: 'inherit' });
    child.on('exit', (code) => process.exit(code ?? 0));
  },
};

const command = commands[process.argv[2]];
if (!command) fail('Uso: node scripts/ai-service.mjs instalar | voz [nombre] | iniciar | test');
command();
