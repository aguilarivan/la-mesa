// Materias, fecha del examen y repaso espaciado: qué toca hoy, cuándo vuelve cada tema y el historial.
import { answer, expect, memoria, prepare, question, right, seat, test } from './mesa.js';

/** «AAAA-MM-DD» de dentro de `days` días, en la fecha local del navegador. */
const dateIn = (page, days) =>
  page.evaluate((offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return date.toLocaleDateString('en-CA');
  }, days);

test('los intervalos crecen con cada acierto y la fecha del examen los acota', async ({ page }) => {
  await page.goto('/');
  const checks = await page.evaluate(async () => {
    const repaso = await import('/repaso.js');
    const start = Date.UTC(2026, 11, 1, 15);
    const at = (days) => {
      repaso.clock.now = () => start + days * 86_400_000;
    };
    const day = (days) => repaso.dayOf(start + days * 86_400_000);
    at(0);
    const first = repaso.schedule(null, 'correcta');
    const sameDay = repaso.schedule(first, 'correcta');
    at(1);
    const second = repaso.schedule(first, 'correcta');
    at(4);
    const third = repaso.schedule(second, 'correcta');
    const capped = repaso.schedule(second, 'correcta', { exam: day(7) });
    const wrong = repaso.schedule(third, 'incorrecta');
    const partial = repaso.schedule(third, 'incompleta');
    // Lo guardado antes del repaso espaciado: lo incompleto vence enseguida.
    const legacy = repaso.normalize({ verdict: 'incompleta', at: start });
    // Diez temas nuevos y el examen en seis días: dos por día, con la víspera libre.
    const pool = Array.from({ length: 10 }, (_, i) => ({ topic: 'T' + i }));
    const key = (source) => source.topic.toLowerCase();
    at(0);
    const plan = repaso.plan(pool, {}, key, { exam: day(6) });
    const progress = {
      t0: { verdict: 'incorrecta', at: start, due: day(1), interval: 1, ease: 2.1, reps: 0, lapses: 1 },
      t1: { verdict: 'correcta', at: start - 3 * 86_400_000, due: day(0), interval: 3, ease: 2.5, reps: 2, lapses: 0 },
      t2: { verdict: 'correcta', at: start, due: day(5), interval: 5, ease: 2.5, reps: 3, lapses: 0 },
    };
    const order = repaso.order(pool.slice(0, 4), progress, key).map((source) => source.topic);
    return {
      first: first.interval,
      sameDay: sameDay.due === first.due,
      second: second.interval,
      third: third.interval,
      capped: capped.due === day(6),
      wrong: [wrong.interval, wrong.reps, wrong.lapses],
      partial: [partial.interval, partial.reps],
      legacy: legacy.due === day(0),
      plan: [plan.fresh.length, plan.review.length, plan.left],
      order,
      labels: [repaso.whenLabel(day(1), day(0)), repaso.whenLabel(day(3), day(0)), repaso.examLabel(day(9), day(0))],
    };
  });
  expect(checks).toEqual({
    first: 1,
    sameDay: true,
    second: 3,
    third: 8,
    capped: true,
    wrong: [1, 0, 1],
    partial: [1, 1],
    legacy: true,
    plan: [2, 0, 6],
    // Lo que costó, lo que vence hoy, lo nuevo y lo que vence más adelante.
    order: ['T0', 'T1', 'T3', 'T2'],
    labels: ['mañana', 'en 3 días', 'Faltan 9 días'],
  });
});

test('la fecha del examen arma lo de hoy, la devolución dice cuándo vuelve cada tema y el historial anota la mesa', async ({ page }) => {
  await prepare(page, { rivals: [0] });
  await page.locator('#start').click();
  await question(page);
  await answer(page, right.trabajo);
  await answer(page, 'Su capacidad es limitada y se usa al resolver un cálculo mental.');
  await page.getByRole('button', { name: 'Ver la devolución' }).click();
  await expect(page.locator('#review')).toContainText('Cuándo vuelve cada tema');
  await expect(page.locator('.topic-chips[data-kind=when] li')).toHaveText([/^Memoria de trabajo · (mañana|en \d días)$/]);

  // De vuelta en los apuntes: el plan de hoy, sin fecha, son cuatro temas por día.
  await page.getByRole('button', { name: 'Preparar otra mesa' }).click();
  await expect(page.locator('#today-text')).toHaveText('Hoy te tocan 3 temas: 3 nuevos.');

  await page.locator('#study-open').click();
  const dialog = page.getByRole('dialog', { name: 'Tu materia' });
  await expect(dialog.locator('#study-history li')).toHaveCount(1);
  await expect(dialog.locator('#study-history li')).toContainText(/Practicar · 1 de 2 bien|Practicar · 2 de 2 bien|Practicar · 0 de 2 bien/);
  await dialog.locator('#exam-date').fill(await dateIn(page, 3));
  await dialog.locator('#exam-date').dispatchEvent('change');
  await expect(dialog.locator('#exam-countdown')).toHaveText('Faltan 3 días para el examen.');
  await expect(page.locator('#study-exam')).toHaveText('Faltan 3 días');
  await expect(dialog.locator('#study-agenda li[data-exam]')).toHaveCount(1);
  await expect(dialog.locator('#study-topics li[data-state=new]')).toHaveCount(5);

  // «Practicar lo de hoy» lleva a la mesa con esos temas elegidos.
  await dialog.getByRole('button', { name: 'Practicar lo de hoy' }).click();
  await expect(page.locator('#venue-panel')).toBeVisible();
  await expect(page.locator('#focus')).toHaveValue('__hoy');
  await expect(page.locator('#focus option:checked')).toHaveText(/^Lo que toca hoy · \d temas?$/);
  await page.locator('#start').click();
  expect(await question(page)).toContain('Memoria episódica');

  // La fecha queda guardada con la materia.
  await page.reload();
  await expect(page.locator('#study-exam')).toHaveText('Faltan 3 días');
});

test('cada materia tiene sus apuntes y su progreso, y lo guardado antes pasa a una materia', async ({ page }) => {
  await page.goto('/');
  await page.evaluate((notes) => {
    localStorage.setItem('la-mesa:apuntes', JSON.stringify({ text: notes, label: 'Psicología.pdf' }));
    localStorage.setItem('la-mesa:progreso', JSON.stringify({ 'memoria episódica': { verdict: 'incompleta', at: Date.now() } }));
  }, memoria);
  await page.reload();
  await expect(page.locator('#study-name')).toHaveText('Psicología');
  await expect(page.locator('#material')).toHaveValue(memoria);
  expect(await page.evaluate(() => [localStorage.getItem('la-mesa:apuntes'), localStorage.getItem('la-mesa:progreso')])).toEqual([null, null]);
  await page.getByRole('button', { name: 'Elegir rivales' }).click();
  await seat(page, [0]);
  await expect(page.locator('#past')).toHaveText('La última vez «Memoria episódica» te salió incompleta: la mesa empieza por ahí.');

  // Una materia nueva arranca vacía y guarda sus propios apuntes.
  await page.locator('#setup-steps button').nth(0).click();
  await page.locator('#study-open').click();
  const dialog = page.getByRole('dialog', { name: 'Tu materia' });
  await dialog.getByRole('button', { name: 'Nueva materia' }).click();
  await dialog.locator('#materia-name').fill('Biología');
  await dialog.getByRole('button', { name: 'Listo' }).click();
  await expect(page.locator('#material')).toHaveValue('');
  await expect(page.locator('#study-name')).toHaveText('Biología');
  const biologia = 'Fotosíntesis: proceso por el que las plantas convierten la luz en energía química.\nMitocondria: orgánulo que produce energía para la célula.';
  await page.locator('#material').fill(biologia);
  await page.getByRole('button', { name: 'Elegir rivales' }).click();
  await expect(page.locator('#selection')).toBeVisible();

  // Volver a la otra materia trae sus apuntes; el ejemplo no pisa los de nadie.
  await page.locator('#setup-steps button').nth(0).click();
  await page.locator('#study-open').click();
  await dialog.locator('#materia').selectOption({ label: 'Psicología' });
  await dialog.getByRole('button', { name: 'Listo' }).click();
  await expect(page.locator('#material')).toHaveValue(memoria);
  await page.locator('#material').fill('');
  await page.getByRole('button', { name: 'Usar ejemplo' }).click();
  await expect(page.locator('#study-name')).toHaveText('Ejemplo · Ciclo del agua');
  await page.locator('#study-open').click();
  await expect(dialog.locator('#materia option')).toHaveText(['Psicología', 'Biología', 'Ejemplo · Ciclo del agua']);
  await dialog.locator('#materia').selectOption({ label: 'Biología' });
  await dialog.getByRole('button', { name: 'Listo' }).click();
  await expect(page.locator('#material')).toHaveValue(biologia);

  // «Borrar del navegador» se lleva todas las materias.
  await page.getByRole('button', { name: 'Privacidad y datos guardados' }).click();
  await page.getByRole('button', { name: 'Borrar del navegador' }).click();
  await page.getByRole('dialog', { name: 'Privacidad y datos guardados' }).getByRole('button', { name: 'Listo' }).click();
  await page.reload();
  await expect(page.locator('#study-name')).toHaveText('Mis apuntes');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /materias|apuntes|progreso|historial/.test(key)))).toEqual([]);
});
