// El oral por texto en el perfil Demo: corrección, repaso, historial y unidades.
import { answer, expect, prepare, question, right, seat, test } from './mesa.js';

test('la corrección cita los apuntes y el repaso vuelve sobre lo que costó', async ({ page }) => {
  await prepare(page, { rivals: [0, 1] });
  await page.getByRole('button', { name: 'Empezar por texto' }).click();
  expect(await question(page)).toContain('Memoria de trabajo');
  await answer(page, right.trabajo);
  await answer(page, 'Su capacidad es limitada y se usa al resolver un cálculo mental.');

  // La fuente de la corrección está plegada.
  const source = page.locator('#source');
  await expect(source).toBeVisible();
  await expect(page.locator('#source-text')).toBeHidden();
  await source.getByText('Según tus apuntes').click();
  await expect(page.locator('#source-text')).toContainText('Memoria de trabajo: mantiene y manipula');

  await page.getByRole('button', { name: 'Seguir' }).click();
  expect(await question(page)).toContain('Memoria episódica');
  await expect(source).toBeHidden();
  await answer(page, 'No sé.');
  await answer(page, 'Tampoco.');
  await page.getByRole('button', { name: 'Ver la devolución' }).click();
  await expect(page.locator('#review')).toContainText('Comentario de la mesa');

  // Solo vuelve sobre la memoria episódica: un rival, con su repregunta.
  await page.getByRole('button', { name: 'Repasar lo que me costó' }).click();
  expect(await question(page)).toContain('Memoria episódica');
  await expect(page.locator('#round-label')).toHaveText('PREGUNTA 1 / 2');
});

test('recuerda los apuntes y la mesa siguiente empieza por lo que costó', async ({ page }) => {
  await prepare(page, { rivals: [0, 1] });
  await page.getByRole('button', { name: 'Empezar por texto' }).click();
  await answer(page, right.trabajo);
  await answer(page, 'Su capacidad es limitada y se usa al resolver un cálculo mental.');
  await page.getByRole('button', { name: 'Seguir' }).click();
  await answer(page, 'Registra experiencias.');
  await answer(page, 'Registra experiencias personales situadas en un momento y un lugar.');
  await page.getByRole('button', { name: 'Ver la devolución' }).click();

  await page.reload();
  await expect(page.locator('#setup-status')).toHaveText('Seguís con los apuntes de la última vez.');
  await expect(page.locator('#file-label')).toHaveText('Tus apuntes');
  await page.getByRole('button', { name: 'Elegir rivales' }).click();
  await seat(page, [2]);
  await expect(page.locator('#past')).toHaveText(
    'La última vez «Memoria episódica» te salió incompleta: la mesa empieza por ahí.',
  );
  await page.getByRole('button', { name: 'Empezar por texto' }).click();
  expect(await question(page)).toContain('Memoria episódica');

  // «Borrar» se lleva los apuntes y el progreso.
  await page.getByRole('button', { name: 'Terminar' }).click();
  await page.getByRole('button', { name: 'Preparar otra mesa' }).click();
  await page.getByRole('button', { name: 'Borrar del navegador' }).click();
  await expect(page.locator('#material')).toHaveValue('');
  await expect(page.locator('#saved')).toBeHidden();
  await page.reload();
  await expect(page.locator('#material')).toHaveValue('');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /apuntes|progreso/.test(key)))).toEqual([]);
});

const units = `# Unidad 1: Memoria
Memoria de trabajo: mantiene información durante un período breve y su capacidad es limitada.
Memoria episódica: registra experiencias personales situadas en un momento y lugar.
# Unidad 2: Estrategias de estudio
Recuperación activa: practicar traer a la mente lo estudiado sin mirar los apuntes.
Repetición espaciada: distribuir el estudio en sesiones separadas en el tiempo.`;

test('se puede practicar una sola unidad', async ({ page }) => {
  await prepare(page, { notes: units, rivals: [0, 1, 2] });
  await expect(page.locator('#focus option')).toHaveText([
    'Todo el material',
    'Unidad 1: Memoria',
    'Unidad 2: Estrategias de estudio',
  ]);
  await page.locator('#focus').selectOption('Unidad 2: Estrategias de estudio');
  await page.getByRole('button', { name: 'Empezar por texto' }).click();
  // Dos temas: preguntan dos de los tres rivales, sin repetir fragmentos.
  expect(await question(page)).toContain('Recuperación activa');
  await expect(page.locator('#round-label')).toHaveText('PREGUNTA 1 / 4');
  await answer(page, 'No sé.');
  await answer(page, 'Es repasar.');
  await page.getByRole('button', { name: 'Seguir' }).click();
  expect(await question(page)).toContain('Repetición espaciada');
});

test('el modo Rendir cierra con la nota orientativa', async ({ page }) => {
  await prepare(page, { rivals: [0], mode: 'rendir' });
  await page.getByRole('button', { name: 'Empezar por texto' }).click();
  await expect(page.locator('#hint-button')).toBeHidden();
  await answer(page, right.trabajo);
  await answer(page, 'No me acuerdo.');
  await expect(page.locator('#result-grade')).toContainText('5/10');
});

test('dos trabas seguidas cierran la mesa y la primera da otra oportunidad', async ({ page }) => {
  await prepare(page, { rivals: [0] });
  await page.getByRole('button', { name: 'Empezar por texto' }).click();
  await question(page);
  await answer(page, 'No sé.');
  expect(await question(page)).toBeTruthy();
  await expect(page.locator('#reaction')).toContainText('Tomate un momento');
  await page.getByRole('button', { name: 'Pasar' }).click();

  await expect(page.locator('#failure')).toBeVisible();
  await expect(page.locator('#failure-speaker')).toHaveText('Dra. Vega');
  await page.getByRole('button', { name: 'Ver resultado' }).click();
  await expect(page.locator('#verdict')).toBeVisible();
  await expect(page.locator('#failure-reason')).toHaveText('Quedaste sin responder dos veces seguidas.');
  await page.getByRole('button', { name: 'Ver devolución' }).click();
  await expect(page.locator('#title')).toContainText('Desaprobado');
  await expect(page.locator('#review')).toContainText('Comentario de la mesa');

  // Desde la devolución se vuelve a preparar la mesa.
  await page.getByRole('button', { name: 'Preparar otra mesa' }).click();
  await expect(page.locator('#setup')).toBeVisible();
});

test('un insulto directo cierra la mesa', async ({ page }) => {
  await prepare(page, { rivals: [1] });
  await page.getByRole('button', { name: 'Empezar por texto' }).click();
  await question(page);
  await answer(page, 'Sos un idiota.');
  await page.getByRole('button', { name: 'Ver resultado' }).click();
  await expect(page.locator('#failure-reason')).toHaveText('El oral se cerró por un insulto directo.');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  expect(await question(page)).toContain('Memoria de trabajo');
});

test('la demo recorre el ciclo del agua y deja practicar el mismo tema', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Ver demo' }).click();
  await expect(page.locator('#demo')).toBeVisible();
  await expect(page.locator('#demo-speaker')).toHaveText('Dra. Vega');
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.locator('#demo-speaker')).toHaveText('Estudiante');
  for (let i = 2; i <= 10; i++) await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.locator('#demo-speaker')).toHaveText('Terminó la demo');
  await page.getByRole('button', { name: 'Practicar con este tema' }).click();
  await expect(page.locator('#selection')).toBeVisible();
  await expect(page.locator('#file-label')).toHaveText('Ejemplo · Ciclo del agua');
  // La mesa vuelve a los rivales de antes de la demo.
  await expect(page.locator('#roster button[aria-pressed=true]')).toHaveCount(0);
});

test('los pasos de la preparación muestran lo elegido y dejan ir y volver', async ({ page }) => {
  await page.goto('/');
  const steps = page.locator('#setup-steps button');
  await expect(steps.nth(1)).toBeDisabled();
  await expect(steps.nth(1)).toHaveAttribute('title', 'Primero cargá tus apuntes');
  await page.getByRole('button', { name: 'Elegir rivales' }).click();
  await expect(page.locator('#setup-status')).toHaveAttribute('data-tone', 'error');
  await page.getByRole('button', { name: 'Probar con un ejemplo' }).click();
  // La tarjeta confirma el material y cuántos temas encontró; el ejemplo ya no hace falta ofrecerlo.
  await expect(page.locator('#upload')).toHaveClass(/loaded/);
  await expect(page.locator('#setup-status')).toHaveAttribute('data-tone', 'ok');
  await expect(page.locator('#sample-line')).toBeHidden();
  await expect(page.locator('#file-hint')).toContainText('temas · tocá para cambiar el archivo');
  await expect(steps.nth(1)).toBeEnabled();
  await expect(steps.nth(2)).toBeDisabled();
  await page.getByRole('button', { name: 'Elegir rivales' }).click();
  await expect(steps.nth(0)).toHaveClass(/done/);
  await expect(steps.nth(0)).toContainText('Ejemplo · Ciclo del agua');
  const count = page.locator('#selection-count');
  await expect(count).toHaveText('Elegí al menos 1 rival');
  for (const i of [0, 1, 2, 3]) await page.locator('#roster button').nth(i).click();
  await expect(count).toHaveText('Mesa llena: sacá a uno para sumar otro');
  await expect(page.locator('#roster button[aria-pressed=true]')).toHaveCount(3);
  await expect(page.locator('#roster button').nth(0)).toContainText('En la mesa');
  await page.locator('#roster button').nth(2).click();
  await expect(count).toHaveText('2 de 3');
  await page.getByRole('button', { name: 'Elegir modo y sala' }).click();
  await expect(steps.nth(1)).toContainText('2 en la mesa');
  // Volver a los apuntes no cierra el camino: el paso 3 sigue a un toque.
  await steps.nth(0).click();
  await expect(page.locator('#setup')).toBeVisible();
  await expect(steps.nth(2)).toBeEnabled();
  await steps.nth(2).click();
  await expect(page.locator('#venue-panel')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Empezar por texto' })).toBeInViewport();
  // Escribir otros apuntes vuelve la tarjeta a su estado inicial.
  await steps.nth(0).click();
  await page.locator('#material').fill('Otro tema: con su explicación y algunas palabras clave.');
  await expect(page.locator('#upload')).not.toHaveClass(/loaded/);
  await expect(page.locator('#file-label')).toHaveText('Seleccionar archivo');
});
