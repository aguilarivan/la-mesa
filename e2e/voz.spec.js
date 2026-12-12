// La voz que procesa el servidor, con /stt, /tts y la IA respondidos desde el test.
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { answer, answerRequest, expect, fakeServerVoice, prepare, question, silence, test } from './mesa.js';

// El micrófono de prueba repite un segundo de «voz» y dos y medio de silencio.
// Suena desde que abre el navegador, así que el ciclo se repite.
const microphone = join(tmpdir(), `la-mesa-voz-${process.pid}.wav`);
writeFileSync(microphone, silence(3.5, 1));
test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${microphone}`,
    ],
  },
});

test('la grabación termina sola cuando dejás de hablar', async ({ page }) => {
  await fakeServerVoice(page, { transcript: 'Mantiene información por un período breve.' });
  await prepare(page);
  await page.locator('#start').click();
  await question(page);
  await page.getByRole('button', { name: 'Hablar' }).click();
  await expect(page.locator('#mic')).toHaveText('Terminar de hablar');
  // Nadie toca «Terminar de hablar»: la pausa corta la grabación.
  await expect(page.locator('#answer')).toHaveValue('Mantiene información por un período breve.', { timeout: 15_000 });
  await expect(page.locator('#mic')).toHaveText('Hablar');
});

test('en la exposición del bolillero, las pausas no cortan la grabación y terminar la entrega', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await fakeServerVoice(page, { transcript: 'La memoria de trabajo mantiene información por un período breve.' });
  await prepare(page, { mode: 'bolillero' });
  await page.getByRole('button', { name: 'Ir al bolillero' }).click();
  await page.locator('#bolillero-prep-time').selectOption('0');
  await page.getByRole('button', { name: 'Girar el bolillero' }).click();
  await question(page);
  await page.getByRole('button', { name: 'Hablar' }).click();
  await expect(page.locator('#mic')).toHaveText('Terminar de hablar');
  // El micrófono de prueba ya hizo más de una pausa larga y la grabación sigue.
  await page.waitForTimeout(4500);
  await expect(page.locator('#mic')).toHaveText('Terminar de hablar');
  await page.getByRole('button', { name: 'Terminar la exposición' }).click();
  // Se transcribe y se entrega sin otro toque: la presidencia ya repregunta.
  await expect(page.locator('#speaker')).toHaveText('Dra. Vega · Repregunta', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Terminar' }).click();
  await expect(page.locator('.review-item').first()).toContainText('La memoria de trabajo mantiene información por un período breve.');
});

test('la voz empieza por la primera frase y la mesa lee su devolución', async ({ page }) => {
  const spoken = await fakeServerVoice(page);
  // Cuántos audios terminaron de sonar: «ended» no burbujea, pero pasa por la captura.
  await page.addInitScript(() => {
    window.ended = 0;
    document.addEventListener('ended', () => window.ended++, true);
  });
  const ended = () => page.evaluate(() => window.ended);
  await prepare(page, { rivals: [1], mode: 'aprender' });
  await page.locator('#start').click();
  const asked = await question(page);
  const explanation = await page.locator('#explanation').textContent();
  await expect.poll(() => spoken.join(' ')).toBe(`${explanation} ${asked}`);
  expect(spoken.length).toBeGreaterThan(1);
  expect(spoken[0].length).toBeLessThanOrEqual(160);

  // «Escuchar de nuevo» repite el audio guardado sin volver a generarlo.
  const requested = spoken.length;
  await expect.poll(ended).toBe(requested);
  await page.getByRole('button', { name: '♪ Escuchar de nuevo' }).click();
  await expect.poll(ended).toBe(2 * requested);
  expect(spoken).toHaveLength(requested);

  await page.getByRole('button', { name: 'Terminar' }).click();
  await expect(page.locator('#cast .active')).toContainText('Prof. Molina');
  await expect.poll(() => spoken.at(-1)).toBe('No llegaste a responder. Probá de nuevo, aunque sea con lo que recuerdes.');
});

test('mientras leés la corrección, la mesa prepara la pregunta siguiente', async ({ page }) => {
  const spoken = await fakeServerVoice(page, { llm: true });
  const phases = [];
  const evaluation = { verdict: 'incompleta', missing: 'la capacidad limitada', criteria: [true, false, true] };
  await answerRequest(page, '/ai/turn', (route) => {
    const { phase, topic } = route.request().postDataJSON();
    phases.push(phase);
    const replies = {
      apertura: { question: `¿Qué sabés de «${topic}»?`, hint: 'Pensá en cuánto dura.', sources: [] },
      repregunta: { question: '¿Y cuánto dura?', hint: '', feedback: 'Vas bien.', evaluation, sources: [] },
      devolución: {
        feedback: 'Te faltó la capacidad limitada.',
        evaluation,
        sources: [{ text: 'Codificación: transforma la información percibida en una representación.', chunk: 5, score: 0.8 }],
      },
    };
    return route.fulfill({ json: replies[phase] });
  });
  await answerRequest(page, '/ai/summary', (route) =>
    route.fulfill({ json: { comment: 'Repasá la capacidad de la memoria de trabajo.', suggestions: ['Explicala en voz alta.'] } }),
  );
  await prepare(page, { rivals: [0, 1] });
  await page.locator('#start').click();
  await expect(page.locator('#question')).toHaveText('¿Qué sabés de «Memoria de trabajo»?');
  await answer(page, 'Mantiene información.');
  await expect(page.locator('#question')).toHaveText('¿Y cuánto dura?');
  await answer(page, 'Poco tiempo.');
  await expect(page.locator('#next')).toBeVisible();
  await expect.poll(() => phases).toEqual(['apertura', 'repregunta', 'devolución', 'apertura']);

  // La corrección muestra también lo que encontró la búsqueda en los apuntes.
  await page.locator('#source').getByText('Según tus apuntes').click();
  await expect(page.locator('#source-text')).toContainText('Codificación: transforma');

  await page.getByRole('button', { name: 'Seguir' }).click();
  await expect(page.locator('#question')).toHaveText('¿Qué sabés de «Memoria episódica»?');
  expect(phases).toHaveLength(4);

  // La devolución de la IA se lee cuando llega.
  await page.getByRole('button', { name: 'Terminar' }).click();
  await expect.poll(() => spoken.at(-1)).toBe('Repasá la capacidad de la memoria de trabajo. Explicala en voz alta.');
});

test('terminar mientras Chrome pide permiso descarta el micrófono', async ({ page }) => {
  await fakeServerVoice(page);
  const uploads = [];
  await answerRequest(page, '/stt', (route) => {
    uploads.push(route.request().method());
    return route.fulfill({ json: { text: 'Grabación inesperada' } });
  });
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    const getUserMedia = media.getUserMedia.bind(media);
    media.getUserMedia = async (constraints) => {
      await new Promise((resolve) => { window.allowMicrophone = resolve; });
      window.delayedStream = await getUserMedia(constraints);
      return window.delayedStream;
    };
  });
  await prepare(page);
  await page.locator('#start').click();
  await question(page);
  await page.getByRole('button', { name: 'Hablar' }).click();
  await expect.poll(() => page.evaluate(() => typeof window.allowMicrophone)).toBe('function');
  await page.getByRole('button', { name: 'Terminar' }).click();

  await page.evaluate(() => window.allowMicrophone());
  await expect.poll(() => page.evaluate(() => window.delayedStream?.getAudioTracks()[0].readyState)).toBe('ended');
  await expect(page.locator('#results')).toBeVisible();
  expect(uploads).toEqual([]);
});

test('en vivo, silenciar el micrófono y reactivarlo cambia la pista de audio', async ({ page }) => {
  await page.goto('/');
  const mic = muted => page.evaluate(async muted => {
    const { LiveCall } = await import('/live-call.js');
    if (!window.call) {
      window.call = new LiveCall(new Audio(), { onState: () => {} });
      window.call.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    window.call.setMicMuted(muted);
    return window.call.stream.getAudioTracks()[0].enabled;
  }, muted);

  expect(await mic(false)).toBe(true);
  expect(await mic(true)).toBe(false);
  expect(await mic(false)).toBe(true);
});
