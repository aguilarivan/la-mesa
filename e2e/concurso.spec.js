// El modo Concurso: cuatro opciones, premio que crece, 50/50, qué dice la gente y plantarse.
import { answerRequest, expect, fakeServerVoice, prepare, test } from './mesa.js';

/** Fija el azar del concurso: con el azar en cero, la opción correcta queda siempre en la D. */
const fixRandom = (page) =>
  page.evaluate(async () => {
    (await import('/quiz.js')).random.next = () => 0;
  });
const option = (page, letter) => page.locator('#quiz-options button').nth('ABCD'.indexOf(letter));

test('sin IA: comodines, teclado y plantarse con lo ganado', async ({ page }) => {
  await prepare(page, { rivals: [0, 6], mode: 'concurso' });
  await expect(page.locator('#live-availability')).toHaveText('El concurso se juega tocando las opciones: la voz en vivo no aplica.');
  await fixRandom(page);
  await page.getByRole('button', { name: 'Empezar el concurso' }).click();
  await expect(page.locator('#quiz-host')).toHaveText('Dra. Vega · Pregunta 1 de 10');
  await expect(page.locator('#quiz-amount')).toHaveText('$1.000');
  await expect(page.locator('#quiz-question')).toHaveText('¿A qué tema corresponde esta definición?');
  await expect(page.locator('#quiz-quote')).toContainText('mantiene y manipula información');
  await expect(option(page, 'D')).toContainText('Memoria de trabajo');

  const people = page.getByRole('button', { name: 'Qué dice la gente' });
  await people.click();
  await expect(option(page, 'D')).toContainText('100%');
  await expect(people).toBeDisabled();
  const fifty = page.getByRole('button', { name: '50/50' });
  await fifty.click();
  await expect(page.locator('#quiz-options button[data-state=removed]')).toHaveCount(2);
  await expect(option(page, 'D')).toBeEnabled();
  await expect(fifty).toBeDisabled();

  // Primero queda marcada y, después del suspenso, se revela.
  await option(page, 'D').click();
  await expect(option(page, 'D')).toHaveAttribute('data-state', 'locked');
  await expect(option(page, 'D')).toHaveAttribute('data-state', 'correct');
  await expect(page.locator('#quiz-status')).toHaveText('Ganaste $1.000.');
  await page.getByRole('button', { name: 'Siguiente pregunta' }).click();

  // Cada pregunta la conduce otro de la mesa. Los comodines eran uno por concurso.
  await expect(page.locator('#quiz-host')).toHaveText('Tobi · Pregunta 2 de 10');
  await expect(option(page, 'D')).toBeEnabled();
  await expect(fifty).toBeDisabled();
  await page.keyboard.press('d');
  await expect(option(page, 'D')).toHaveAttribute('data-state', 'correct');
  await page.getByRole('button', { name: 'Siguiente pregunta' }).click();

  // Plantarse pide un segundo toque.
  const stop = page.locator('#quiz-stop');
  await expect(stop).toHaveText('Me planto con $2.000');
  await stop.click();
  await expect(stop).toHaveText('¿Seguro? Tocá de nuevo y te llevás $2.000');
  await stop.click();
  await expect(page.locator('#result-title')).toHaveText('Te plantaste');
  await expect(page.locator('#result-grade')).toContainText('$2.000');
  await expect(page.locator('#result-summary')).toContainText('Acertaste 2 de 2 preguntas.');
  await expect(page.locator('.review-item')).toHaveCount(2);
  await expect(page.locator('#review-weak')).toBeHidden();
});

test('al errar después de la quinta, te llevás lo asegurado y el repaso empieza por ahí', async ({ page }) => {
  await prepare(page, { rivals: [1], mode: 'concurso' });
  await fixRandom(page);
  await page.getByRole('button', { name: 'Empezar el concurso' }).click();
  for (let i = 1; i <= 5; i++) {
    await expect(page.locator('#quiz-host')).toHaveText(`Prof. Molina · Pregunta ${i} de 10`);
    await option(page, 'D').click();
    await expect(option(page, 'D')).toHaveAttribute('data-state', 'correct');
    await page.getByRole('button', { name: 'Siguiente pregunta' }).click();
  }
  await expect(page.locator('#quiz-safe')).toHaveText('Asegurado: $25.000');
  await expect(page.locator('#quiz-quote')).toContainText('transforma la información percibida');
  await option(page, 'A').click();
  await expect(option(page, 'A')).toHaveAttribute('data-state', 'wrong');
  await expect(option(page, 'D')).toHaveAttribute('data-state', 'correct');
  await expect(page.locator('#quiz-line')).toContainText('La correcta era la D: «Codificación»');
  await page.getByRole('button', { name: 'Ver el resultado' }).click();
  await expect(page.locator('#result-title')).toHaveText('Te llevás lo asegurado');
  await expect(page.locator('#result-grade')).toContainText('$25.000');
  await expect(page.locator('.review-summary')).toContainText('Repasá la definición de «Codificación».');

  // El tema que costó queda en el historial: el próximo concurso arranca por ahí.
  await page.getByRole('button', { name: 'Repasar lo que me costó' }).click();
  await expect(page.locator('#quiz-host')).toHaveText('Prof. Molina · Pregunta 1 de 10');
  await expect(page.locator('#quiz-quote')).toContainText('transforma la información percibida');
});

test('sin IA, el concurso necesita cuatro temas definidos', async ({ page }) => {
  const notes = 'Memoria de trabajo: dura poco tiempo.\nInterferencia: dificulta recordar algo.\nCodificación: transforma la información.';
  await prepare(page, { notes, rivals: [1], mode: 'concurso' });
  await page.getByRole('button', { name: 'Empezar el concurso' }).click();
  await expect(page.locator('#venue-status')).toHaveText(
    'Para jugar sin IA, tus apuntes necesitan al menos cuatro temas escritos como «Tema: definición».',
  );
  await expect(page.locator('#quiz')).toBeHidden();
});

test('con IA, quien conduce arma la pregunta; si la IA falla, siguen los apuntes', async ({ page }) => {
  const spoken = await fakeServerVoice(page, { llm: true });
  const requests = [];
  await answerRequest(page, '/ai/quiz', (route) => {
    requests.push(route.request().postDataJSON());
    if (requests.length > 1) return route.fulfill({ status: 502, json: { error: 'La IA no respondió.' } });
    return route.fulfill({
      json: {
        intro: 'A ver, hijo de puta, arrancamos.',
        question: '¿Cuánto dura la memoria de trabajo?',
        answer: 'Un período breve',
        wrong: ['Toda la vida', 'Un año', 'Hasta que dormís'],
        reactionRight: 'Correcto, hijo de puta.',
        reactionWrong: 'No, hijo de puta.',
        explanation: 'Mantiene la información durante un período breve.',
      },
    });
  });
  await prepare(page, { rivals: [0], mode: 'concurso' });
  await fixRandom(page);
  await page.getByRole('button', { name: 'Empezar el concurso' }).click();
  await expect(page.locator('#quiz-question')).toHaveText('¿Cuánto dura la memoria de trabajo?');
  await expect(page.locator('#quiz-line')).toHaveText('A ver, hijo de puta, arrancamos.');
  await expect(option(page, 'D')).toContainText('Un período breve');
  expect(requests[0]).toMatchObject({ character: 0, level: 1, topic: 'Memoria de trabajo', previous: [] });
  await expect.poll(() => spoken.join(' ')).toContain('Pregunta 1, por 1.000 pesos.');
  // Mientras pensás, ya pidió la siguiente, más difícil y sin repetir.
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1]).toMatchObject({ level: 2, previous: ['¿Cuánto dura la memoria de trabajo?'] });

  await option(page, 'D').click();
  await expect(page.locator('#quiz-line')).toHaveText('Correcto, hijo de puta.');
  await page.locator('#quiz-source').getByText('Según tus apuntes').click();
  await expect(page.locator('#quiz-source-text')).toContainText('Mantiene la información durante un período breve.');
  await page.getByRole('button', { name: 'Siguiente pregunta' }).click();
  await expect(page.locator('#quiz-status')).toHaveText('Se cortó la IA: seguimos con preguntas armadas desde tus apuntes.');
  await expect(page.locator('#quiz-question')).toHaveText('¿A qué tema corresponde esta definición?');
});

test('el 50/50 nunca saca la correcta, la gente suma 100 y la escalera asegura la quinta', async ({ page }) => {
  await page.goto('/');
  const checks = await page.evaluate(async () => {
    const quiz = await import('/quiz.js');
    const lifelines = Array.from({ length: 300 }, (_, i) => {
      const correct = i % 4;
      const removed = quiz.fiftyFifty(correct);
      const alive = [0, 1, 2, 3].filter((index) => !removed.includes(index));
      const votes = Object.values(quiz.audience(correct, alive, 1 + (i % 10)));
      return removed.length === 2 && !removed.includes(correct) && votes.length === 2 && votes.reduce((a, b) => a + b) === 100;
    });
    const ladder = quiz.ladder(10);
    return {
      lifelines: lifelines.every(Boolean),
      safe: ladder.safe,
      planted: quiz.winnings(ladder, 3),
      failedBeforeSafe: quiz.winnings(ladder, 4, { failed: true }),
      failedAfterSafe: quiz.winnings(ladder, 7, { failed: true }),
      won: quiz.winnings(ladder, 10),
    };
  });
  expect(checks).toEqual({
    lifelines: true,
    safe: 4,
    planted: 5000,
    failedBeforeSafe: 0,
    failedAfterSafe: 25000,
    won: 1000000,
  });
});
