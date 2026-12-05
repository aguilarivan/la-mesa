// El oral por texto en el perfil Demo: corrección, repaso, historial y unidades.
import { answer, expect, prepare, question, right, seat, test } from './mesa.js';

test('la corrección cita los apuntes y el repaso vuelve sobre lo que costó', async ({ page }) => {
  await prepare(page, { rivals: [0, 1] });
  await page.getByRole('button', { name: 'Practicar por texto' }).click();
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
  await page.getByRole('button', { name: 'Practicar por texto' }).click();
  await answer(page, right.trabajo);
  await answer(page, 'Su capacidad es limitada y se usa al resolver un cálculo mental.');
  await page.getByRole('button', { name: 'Seguir' }).click();
  await answer(page, 'Registra experiencias.');
  await answer(page, 'Registra experiencias personales situadas en un momento y un lugar.');
  await page.getByRole('button', { name: 'Ver la devolución' }).click();

  await page.reload();
  await expect(page.locator('#setup-status')).toHaveText('Seguís con los apuntes de la última vez.');
  await expect(page.locator('#file-label')).toHaveText('Ejemplo · Memoria y aprendizaje');
  await page.getByRole('button', { name: 'Elegir rivales' }).click();
  await seat(page, [2]);
  await expect(page.locator('#past')).toHaveText(
    'La última vez «Memoria episódica» te salió incompleta: la mesa empieza por ahí.',
  );
  await page.getByRole('button', { name: 'Practicar por texto' }).click();
  expect(await question(page)).toContain('Memoria episódica');

  // «Borrar» se lleva los apuntes y el progreso.
  await page.getByRole('button', { name: 'Terminar' }).click();
  await page.getByRole('button', { name: 'Preparar otra mesa' }).click();
  await page.getByRole('button', { name: 'Borrar' }).click();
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
  await page.getByRole('button', { name: 'Practicar por texto' }).click();
  // Dos temas: preguntan dos de los tres rivales, sin repetir fragmentos.
  expect(await question(page)).toContain('Recuperación activa');
  await expect(page.locator('#round-label')).toHaveText('PREGUNTA 1 / 4');
  await answer(page, 'No sé.');
  await answer(page, 'No sé.');
  await page.getByRole('button', { name: 'Seguir' }).click();
  expect(await question(page)).toContain('Repetición espaciada');
});

test('el modo Rendir cierra con la nota orientativa', async ({ page }) => {
  await prepare(page, { rivals: [0], mode: 'rendir' });
  await page.getByRole('button', { name: 'Practicar por texto' }).click();
  await expect(page.locator('#hint-button')).toBeHidden();
  await answer(page, right.trabajo);
  await answer(page, 'No me acuerdo.');
  await expect(page.locator('#result-grade')).toContainText('5/10');
});
