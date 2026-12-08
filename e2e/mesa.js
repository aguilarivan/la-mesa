// Pasos comunes de los recorridos.
import { test as base, expect } from '@playwright/test';

export { expect };

/** Falla el test si la página tira un error. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await use(page);
    expect(errors).toEqual([]);
  },
});

/** Responde un pedido a la API desde el test. */
export const answerRequest = (page, path, handler) => page.route((url) => url.pathname === path, handler);

/** Apuntes de prueba. El ejemplo de la app, el ciclo del agua, lo usa la demo. */
export const memoria = `Memoria de trabajo: mantiene y manipula información durante un período breve. Su capacidad es limitada. Se usa al resolver un cálculo mental.
Memoria episódica: registra experiencias personales situadas en un momento y lugar. Por ejemplo, recordar el primer día de clases.
Recuperación activa: practicar traer a la mente lo que estudiaste sin mirar los apuntes. Ayuda a detectar lagunas y fortalece el recuerdo.
Repetición espaciada: distribuir el estudio en sesiones separadas en el tiempo. Permite reforzar el recuerdo cuando empieza a debilitarse.
Interferencia: la información anterior o posterior puede dificultar la recuperación de otro recuerdo.
Codificación: transforma la información percibida en una representación que puede almacenarse. Relacionarla con conocimientos previos facilita que quede registrada.`;

/** Carga los apuntes, sienta a los rivales y elige el modo. */
export async function prepare(page, { notes = memoria, rivals = [0], mode = 'practicar' } = {}) {
  await page.goto('/');
  await page.locator('#material').fill(notes);
  await page.getByRole('button', { name: 'Elegir rivales' }).click();
  await seat(page, rivals, mode);
}

/** Desde el paso de rivales: los sienta, pasa a modo y sala y elige el modo. */
export async function seat(page, rivals, mode = 'practicar') {
  for (const i of rivals) await page.locator('#roster button').nth(i).click();
  await page.getByRole('button', { name: 'Elegir modo y sala' }).click();
  // El radio está oculto detrás de su etiqueta.
  await page.locator(`input[name=mode][value=${mode}]`).check({ force: true });
}

export async function answer(page, text) {
  await page.locator('#answer').fill(text);
  await page.getByRole('button', { name: 'Responder' }).click();
}

/** La pregunta en pantalla, cuando ya está lista para responder. */
export async function question(page) {
  await expect(page.locator('#answer')).toBeVisible();
  await expect(page.locator('#exam')).toHaveAttribute('aria-busy', 'false');
  return page.locator('#question').textContent();
}

export const right = {
  trabajo: 'Mantiene y manipula información durante un período breve, con capacidad limitada, como en un cálculo mental.',
};

/**
 * Un perfil con la voz en el servidor, sin llamar a ningún proveedor: /stt y
 * /tts se responden desde el test. Devuelve los textos que se pidieron leer.
 */
export async function fakeServerVoice(page, { llm = false, transcript = '' } = {}) {
  const spoken = [];
  const browser = (id, label) => ({ id, label, runsIn: 'browser', available: true });
  const server = (id, label) => ({ id, label, runsIn: 'server', available: true });
  await answerRequest(page, '/ai/status', (route) =>
    route.fulfill({
      json: {
        defaultProfile: 'prueba',
        live: { available: false, reason: 'Sin clave.' },
        profiles: [
          {
            id: 'prueba',
            label: 'Prueba',
            stt: server('whisper', 'Whisper local'),
            llm: llm ? server('openai', 'OpenAI') : browser('rules', 'Repreguntas por reglas'),
            tts: server('piper', 'Piper (local)'),
            rag: browser('keywords', 'Palabras clave'),
          },
        ],
      },
    }),
  );
  await answerRequest(page, '/tts', (route) => {
    spoken.push(route.request().postDataJSON().text);
    route.fulfill({ body: silence(0.2), contentType: 'audio/wav' });
  });
  await answerRequest(page, '/stt', (route) => route.fulfill({ json: { text: transcript } }));
  return spoken;
}

/** WAV de 16 kHz y 16 bits: silencio, o algo parecido a la voz con `voice`. */
export function silence(seconds, voice = 0) {
  const rate = 16_000;
  const count = Math.round(rate * seconds);
  const wav = Buffer.alloc(44 + count * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + count * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) {
    const t = i / rate;
    // Una nota con armónicos que sube y baja como las sílabas.
    const syllables = t < voice ? 0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t) : 0;
    const tone = Math.sin(2 * Math.PI * 180 * t) + Math.sin(2 * Math.PI * 360 * t) / 2 + Math.sin(2 * Math.PI * 540 * t) / 4;
    wav.writeInt16LE(Math.round(syllables * tone * 0.4 * 32767 / 1.75), 44 + i * 2);
  }
  return wav;
}
