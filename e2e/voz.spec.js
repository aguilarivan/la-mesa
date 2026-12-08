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
  await page.getByRole('button', { name: 'Practicar por texto' }).click();
  await question(page);
  await page.getByRole('button', { name: 'Hablar' }).click();
  await expect(page.locator('#mic')).toHaveText('Terminar de hablar');
  // Nadie toca «Terminar de hablar»: la pausa corta la grabación.
  await expect(page.locator('#answer')).toHaveValue('Mantiene información por un período breve.', { timeout: 15_000 });
  await expect(page.locator('#mic')).toHaveText('Hablar');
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
  await page.getByRole('button', { name: 'Practicar por texto' }).click();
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
  await page.getByRole('button', { name: 'Practicar por texto' }).click();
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
  await page.getByRole('button', { name: 'Practicar por texto' }).click();
  await question(page);
  await page.getByRole('button', { name: 'Hablar' }).click();
  await expect.poll(() => page.evaluate(() => typeof window.allowMicrophone)).toBe('function');
  await page.getByRole('button', { name: 'Terminar' }).click();

  await page.evaluate(() => window.allowMicrophone());
  await expect.poll(() => page.evaluate(() => window.delayedStream?.getAudioTracks()[0].readyState)).toBe('ended');
  await expect(page.locator('#results')).toBeVisible();
  expect(uploads).toEqual([]);
});

test('en vivo, el micrófono no corta al profe durante los primeros segundos', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  const mic = (step) => page.evaluate(async (step) => {
    const { LiveCall } = await import('/live-call.js');
    if (!window.call) {
      window.call = new LiveCall(new Audio(), { onState: (text) => { window.state = text; } });
      window.call.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    if (step === 'habla') window.call.holdMic(() => window.call.onState('Podés interrumpir.'));
    if (step === 'termina') window.call.releaseMic();
    if (step === 'silencia') window.call.setMicMuted(true);
    return window.call.stream.getAudioTracks()[0].enabled;
  }, step);

  expect(await mic()).toBe(true);
  expect(await mic('habla')).toBe(false);
  await page.clock.runFor(2900);
  expect(await mic('nada')).toBe(false);
  await page.clock.runFor(200);
  expect(await mic('nada')).toBe(true);
  expect(await page.evaluate(() => window.state)).toBe('Podés interrumpir.');

  // Si el audio termina antes, se puede contestar enseguida.
  expect(await mic('habla')).toBe(false);
  expect(await mic('termina')).toBe(true);
  // Lo que el estudiante silenció sigue en silencio al terminar la pausa.
  expect(await mic('silencia')).toBe(false);
  expect(await mic('habla')).toBe(false);
  await page.clock.runFor(3100);
  expect(await mic('nada')).toBe(false);
});
