// El modo Bolillero: sacás una bolilla, te preparás, la exponés y la mesa repregunta.
import { answer, answerRequest, expect, prepare, question, test } from './mesa.js';

// Con movimiento reducido, la bolilla sale sin la animación del bolillero 3D.
test.use({ reducedMotion: 'reduce' });

const units = `# Unidad 1: Memoria
Memoria de trabajo: mantiene y manipula información durante un período breve. Su capacidad es limitada.
Memoria episódica: registra experiencias personales situadas en un momento y lugar.
# Unidad 2: Estrategias de estudio
Recuperación activa: practicar traer a la mente lo estudiado sin mirar los apuntes. Ayuda a detectar lagunas.
Repetición espaciada: distribuir el estudio en sesiones separadas en el tiempo para reforzar el recuerdo.
# Unidad 3: Olvido
Interferencia: la información anterior o posterior puede dificultar la recuperación de otro recuerdo.
Curva del olvido: el recuerdo se debilita rápido al principio y después más despacio.`;

const exposition = 'La memoria de trabajo mantiene y manipula información durante un período breve, y su capacidad es limitada: por eso cuesta un cálculo mental largo. La usamos para sostener datos mientras razonamos.';

/** Fija el azar: sale siempre la primera bolilla que queda en el bolillero. */
const fixRandom = (page) =>
  page.evaluate(async () => {
    (await import('/bolillero.js')).random.next = () => 0;
  });

test('sin IA: girás, te preparás, exponés y la mesa repregunta por lo que no dijiste', async ({ page }) => {
  await prepare(page, { notes: units, rivals: [0, 1], mode: 'bolillero' });
  await expect(page.locator('#live-availability')).toHaveText('El bolillero se rinde por texto o con el micrófono: la voz en vivo no aplica.');
  await expect(page.locator('#focus-field')).toBeHidden();
  await fixRandom(page);
  await page.getByRole('button', { name: 'Ir al bolillero' }).click();

  await expect(page.locator('#bolillero-title')).toHaveText('Girá el bolillero');
  await expect(page.locator('#bolillero-list li')).toHaveText(['1Memoria', '2Estrategias de estudio', '3Olvido']);
  await page.locator('#bolillero-prep-time').selectOption('60');
  await page.getByRole('button', { name: 'Girar el bolillero' }).click();

  // Sale la bolilla 1 y arranca la preparación, con el programa de la bolilla.
  await expect(page.locator('#bolillero-title')).toHaveText('Te tocó la bolilla 1');
  await expect(page.locator('#bolillero-drawn')).toContainText('Memoria');
  await expect(page.locator('#prep-clock')).toHaveText(/^(1:00|0:5\d)$/);
  await expect(page.locator('#bolillero-topics li')).toHaveText(['Memoria de trabajo', 'Memoria episódica']);
  await page.getByRole('button', { name: 'Empezar a exponer' }).click();

  // La presidencia da la palabra: la exposición no tiene pistas y lleva su reloj.
  expect(await question(page)).toBe('Bolilla 1: Memoria. Tenés la palabra. Definí, ordená y no te vayas por las ramas.');
  await expect(page.locator('#speaker')).toHaveText('Dra. Vega · Preside la mesa');
  await expect(page.locator('#answer-label')).toHaveText('Tu exposición');
  await expect(page.locator('#exposition-clock')).toContainText('apuntá a 2 a 4 minutos');
  await expect(page.locator('#hint-button')).toBeHidden();
  await page.locator('#answer').fill(exposition);
  await page.getByRole('button', { name: 'Terminar la exposición' }).click();

  // No nombró la memoria episódica: la presidencia empieza por ahí.
  expect(await question(page)).toBe('No dijiste una palabra de «Memoria episódica». Definilo con precisión.');
  await expect(page.locator('#speaker')).toHaveText('Dra. Vega · Repregunta');
  await expect(page.locator('#assessment')).toBeHidden();
  await answer(page, 'Registra experiencias personales situadas en un momento y lugar, como el primer día de clases.');

  // Después pregunta otro rival, sobre el resto de la bolilla.
  expect(await question(page)).toContain('«Memoria de trabajo»');
  await expect(page.locator('#speaker')).toContainText('Prof. Molina');
  await answer(page, 'Mantiene y manipula información durante un período breve, con capacidad limitada.');
  await answer(page, 'Sirve para sostener datos mientras hacés un cálculo mental.');

  // La devolución: nota con la exposición valiendo doble, los temas de la bolilla y cuándo vuelve cada uno.
  await expect(page.locator('#result-eyebrow')).toHaveText('DEVOLUCIÓN DEL BOLILLERO');
  await expect(page.locator('#result-grade')).toContainText('/10');
  await expect(page.locator('#result-summary')).toContainText('Bolilla 1: Memoria.');
  const card = page.locator('.review-item').first();
  await expect(card).toContainText('Dra. Vega · Exposición');
  await expect(card).toContainText('Desarrollaste 1 de 2 temas de la bolilla.');
  await expect(card.locator('.review-coverage li')).toHaveText(['Memoria de trabajo', 'Memoria episódica']);
  await expect(card.locator('.review-coverage li[data-met=true]')).toHaveText(['Memoria de trabajo']);
  await expect(page.locator('#review')).toContainText('Cuándo vuelve cada tema');

  // El historial de la materia anota la bolilla y la nota.
  await page.getByRole('button', { name: 'Preparar otra mesa' }).click();
  await page.locator('#study-open').click();
  await expect(page.locator('#study-history li').first()).toContainText(/Bolillero · Bolilla 1: Memoria · nota \d+/);
});

test('sacás dos bolillas, elegís una y sin preparación exponés enseguida', async ({ page }) => {
  await prepare(page, { notes: units, rivals: [6], mode: 'bolillero' });
  await fixRandom(page);
  await page.getByRole('button', { name: 'Ir al bolillero' }).click();
  await page.getByLabel('Sacar dos y elegir una').check();
  await page.locator('#bolillero-prep-time').selectOption('0');
  await page.getByRole('button', { name: 'Girar el bolillero' }).click();
  await expect(page.locator('#bolillero-title')).toHaveText('Salieron la 1 y la 2');
  await page.getByRole('button', { name: 'Exponer la bolilla 2: Estrategias de estudio' }).click();
  expect(await question(page)).toBe('¡Salió la 2! Estrategias de estudio. Contame todo, pero que se entienda, eh.');

  // La opción queda recordada para la próxima vez.
  await page.reload();
  await page.getByRole('button', { name: 'Elegir rivales' }).click();
  await page.locator('#roster button').nth(6).click();
  await page.locator('#to-venue').click();
  await page.getByRole('button', { name: 'Ir al bolillero' }).click();
  await expect(page.getByLabel('Sacar dos y elegir una')).toBeChecked();
  await expect(page.locator('#bolillero-prep-time')).toHaveValue('0');
});

test('pasar la exposición cuenta como traba y la segunda cierra la mesa', async ({ page }) => {
  await prepare(page, { notes: units, rivals: [0], mode: 'bolillero' });
  await page.getByRole('button', { name: 'Ir al bolillero' }).click();
  await page.locator('#bolillero-prep-time').selectOption('0');
  await page.getByRole('button', { name: 'Girar el bolillero' }).click();
  await question(page);
  await page.getByRole('button', { name: 'Pasar' }).click();
  await expect(page.locator('#reaction')).toContainText('Tomate un momento');
  await page.getByRole('button', { name: 'Pasar' }).click();
  await expect(page.locator('#failure')).toBeVisible();
});

test('con IA, la exposición se evalúa con el programa de la bolilla', async ({ page }) => {
  const browser = { id: 'browser', label: 'Navegador', runsIn: 'browser', available: true };
  await answerRequest(page, '/ai/status', (route) => route.fulfill({ json: {
    defaultProfile: 'nube',
    live: { available: false },
    profiles: [{ id: 'nube', label: 'Nube', stt: browser, tts: browser, rag: browser,
      llm: { id: 'openai', label: 'OpenAI', runsIn: 'server', available: true, sendsTo: 'OpenAI' } }],
  } }));
  const turns = [];
  await answerRequest(page, '/ai/turn', (route) => {
    const body = route.request().postDataJSON();
    turns.push(body);
    const evaluation = { verdict: 'incompleta', missing: 'la memoria episódica', criteria: [true, false, true] };
    if (body.phase === 'exposición') {
      return route.fulfill({ json: { explanation: '', hint: '', evaluation, feedback: 'Ordenada, pero incompleta.',
        covered: [true, false], question: '¿Qué registra la memoria episódica?' } });
    }
    if (body.phase === 'apertura') return route.fulfill({ json: { explanation: '', hint: '', feedback: '', question: '¿Para qué sirve la recuperación activa?' } });
    return route.fulfill({ json: { explanation: '', hint: '', evaluation, feedback: 'Anotado.', question: body.phase === 'devolución' ? '' : '¿Y un ejemplo?' } });
  });
  const summaries = [];
  await answerRequest(page, '/ai/summary', (route) => {
    summaries.push(route.request().postDataJSON());
    return route.fulfill({ json: { comment: 'Expusiste con orden y te faltó la memoria episódica.', suggestions: [] } });
  });
  await prepare(page, { notes: units, rivals: [0, 2], mode: 'bolillero' });
  await fixRandom(page);
  await page.getByRole('button', { name: 'Ir al bolillero' }).click();
  await page.locator('#bolillero-prep-time').selectOption('0');
  await page.getByRole('button', { name: 'Girar el bolillero' }).click();
  await question(page);
  await page.locator('#answer').fill(exposition);
  await page.getByRole('button', { name: 'Terminar la exposición' }).click();

  expect(await question(page)).toBe('¿Qué registra la memoria episódica?');
  expect(turns[0]).toMatchObject({
    mode: 'bolillero',
    phase: 'exposición',
    topic: 'Bolilla 1: Memoria',
    program: ['Memoria de trabajo', 'Memoria episódica'],
    answer: exposition,
  });
  expect(turns[0].passage).toContain('Memoria de trabajo: mantiene');
  expect(turns[0].passage).toContain('Memoria episódica: registra');
  await answer(page, 'Experiencias personales en un momento y lugar.');
  expect(await question(page)).toBe('¿Para qué sirve la recuperación activa?');
  expect(turns.at(-1)).toMatchObject({ mode: 'bolillero', phase: 'apertura', topic: 'Memoria episódica' });
  await answer(page, 'Para detectar lagunas.');
  await answer(page, 'Por ejemplo, contarlo sin mirar.');

  await expect(page.locator('#review')).toContainText('Expusiste con orden y te faltó la memoria episódica.');
  await expect(page.locator('.review-coverage li[data-met=true]')).toHaveText(['Memoria de trabajo']);
  expect(summaries[0].mode).toBe('bolillero');
  expect(summaries[0].items[0]).toMatchObject({ topic: 'Bolilla 1: Memoria', answer: exposition, verdict: 'incompleta' });
});

test('las bolillas salen de las unidades o de los temas agrupados', async ({ page }) => {
  await page.goto('/');
  const checks = await page.evaluate(async () => {
    const bolillero = await import('/bolillero.js');
    const source = (topic, section = '', keys = ['mantiene', 'informacion', 'breve']) => ({ topic, quote: topic + ': algo.', section, keys });
    const loose = Array.from({ length: 6 }, (_, i) => source('Tema ' + (i + 1)));
    const many = Array.from({ length: 13 }, (_, i) => source('Tema ' + (i + 1)));
    const units = [source('A', 'Unidad 1: La memoria'), source('B', 'Unidad 1: La memoria'), source('C', 'Tema IV - El olvido')];
    const covered = bolillero.coverage([source('Memoria de trabajo'), source('Olvido', '', ['debilita', 'rapido', 'despacio'])],
      'La memoria de trabajo mantiene la información.');
    const drawn = Array.from({ length: 50 }, () => bolillero.draw(5, 2));
    return {
      units: bolillero.program(units).map((b) => [b.number, b.title, b.sources.length]),
      loose: bolillero.program(loose).map((b) => b.title),
      many: bolillero.program(many).map((b) => b.sources.length),
      covered: covered.map((c) => c.covered),
      brief: bolillero.expositionVerdict([{ covered: true }], 'La memoria mantiene datos.'),
      draws: drawn.every(([a, b]) => a !== b && a >= 1 && a <= 5 && b >= 1 && b <= 5),
      unit: bolillero.unitSource(bolillero.program(units)[0]).topic,
    };
  });
  expect(checks).toEqual({
    units: [[1, 'La memoria', 2], [2, 'El olvido', 1]],
    loose: ['Tema 1 y Tema 2', 'Tema 3 y Tema 4', 'Tema 5 y Tema 6'],
    many: [2, 2, 2, 2, 2, 3],
    covered: [true, false],
    brief: 'incompleta',
    draws: true,
    unit: 'Bolilla 1: La memoria',
  });
});

test.describe('en un teléfono', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test('el bolillero y la exposición entran en la pantalla', async ({ page }) => {
    await prepare(page, { notes: units, rivals: [0, 1, 2], mode: 'bolillero' });
    await page.getByRole('button', { name: 'Ir al bolillero' }).click();
    await expect(page.getByRole('button', { name: 'Girar el bolillero' })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Girar el bolillero' }).click();
    await expect(page.getByRole('button', { name: 'Empezar a exponer' })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Empezar a exponer' }).click();
    await question(page);
    await expect(page.getByRole('button', { name: 'Terminar la exposición' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
});
