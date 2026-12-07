// Inicia La Mesa en un paso (npm start): la API y, si está instalado, el
// servicio local de voz y búsqueda en los apuntes (ai-service/).
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const windows = process.platform === 'win32';
const python = join(root, 'ai-service', '.venv', windows ? 'Scripts/python.exe' : 'bin/python');

// Los servicios leen el .env por su cuenta para poder aplicar cambios en caliente.
const envFile = join(root, '.env');
const settings = { ...(existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {}), ...process.env };

/** ¿Ya hay algo escuchando en ese puerto? */
function listening(host, port) {
  return new Promise((done) => {
    const socket = connect({ host, port: Number(port) });
    const answer = (value) => {
      socket.destroy();
      done(value);
    };
    socket.setTimeout(500);
    socket.once('connect', () => answer(true));
    socket.once('error', () => answer(false));
    socket.once('timeout', () => answer(false));
  });
}

/** El servicio local se inicia acá solo si está instalado y apunta a esta computadora. */
async function serviceToStart() {
  if (!existsSync(python)) {
    console.log('Sin el servicio local. Para la voz local y la búsqueda en tus apuntes: «npm run ai:instalar».');
    return false;
  }
  let url;
  try {
    url = new URL(settings.AI_SERVICE_URL || 'http://127.0.0.1:8001');
  } catch {
    console.warn('AI_SERVICE_URL no es una URL válida: el servicio local no se inicia.');
    return false;
  }
  if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return false;
  if (await listening(url.hostname, url.port || '8001')) {
    console.log(`El servicio local ya está corriendo en ${url.origin}.`);
    return false;
  }
  return true;
}

/**
 * Cada pieza va en su propio grupo de procesos: así se corta entera (npm, nest
 * y la API; o el script y uvicorn) y no quedan procesos sueltos. En Windows,
 * Ctrl+C ya llega a todos los procesos de la consola.
 */
function launch(command, args, options = {}) {
  return spawn(command, args, { cwd: root, stdio: 'inherit', detached: !windows, ...options });
}

function stop(child, signal) {
  if (!child) return;
  try {
    if (windows) child.kill(signal);
    else process.kill(-child.pid, signal);
  } catch {
    // Ya había terminado.
  }
}

// Con «npm start», npm_execpath es el npm que lo ejecutó.
const npm = process.env.npm_execpath;
const api = npm
  ? launch(process.execPath, [npm, 'run', 'start', '--workspace', 'api'])
  : launch('npm', ['run', 'start', '--workspace', 'api'], { shell: windows });
let service = null;
let stopping = false;

// Si la API ya terminó (por ejemplo, el puerto estaba ocupado), no queda un servicio suelto.
if ((await serviceToStart()) && !stopping) {
  service = launch(process.execPath, [join(root, 'scripts', 'ai-service.mjs'), 'iniciar']);
  service.on('exit', (code) => {
    if (!stopping && code) {
      console.warn('\nEl servicio local se detuvo. La Mesa sigue: lo que falte lo resuelve el navegador.');
    }
  });
}

api.on('exit', (code) => {
  const requested = stopping;
  stopping = true;
  stop(service, 'SIGINT');
  stop(api, 'SIGINT');
  // Si la cortaste vos, no es un error.
  process.exitCode = requested ? 0 : (code ?? 1);
});

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    stopping = true;
    stop(api, signal);
    stop(service, signal);
  });
}
