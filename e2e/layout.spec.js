import { expect, prepare, test } from './mesa.js';

test.use({ viewport: { width: 360, height: 640 } });

test('la preparación entra en un teléfono sin desplazar el panel', async ({ page }) => {
  await prepare(page, { rivals: [0, 1, 2] });
  const panel = page.locator('#venue-panel');
  await expect(panel.getByRole('button', { name: 'Voz en vivo' })).toBeInViewport({ ratio: 1 });
  await expect(panel.getByRole('button', { name: 'Configurar voz e IA por texto' })).toBeInViewport({ ratio: 1 });
  expect(await panel.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('acepta un apunte arrastrado y ofrece activar voz con un tema corto', async ({ page }) => {
  await page.goto('/');
  const dataTransfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['Fotosíntesis y luz.'], 'tema.txt', { type: 'text/plain' }));
    return transfer;
  });
  await page.locator('#upload').dispatchEvent('drop', { dataTransfer });
  await expect(page.locator('#material')).toHaveValue('Fotosíntesis y luz.');
  await expect(page.locator('#material-count')).toHaveText('3 palabras');
  await page.getByRole('button', { name: 'Oral rápido' }).click();
  await expect(page.getByRole('dialog', { name: 'Voz en vivo' })).toBeVisible();
});
