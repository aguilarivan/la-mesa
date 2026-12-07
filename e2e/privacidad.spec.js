import { answerRequest, expect, prepare, question, test } from './mesa.js';

async function prepareSearch(page) {
  const browser = { id: 'browser', label: 'Navegador', runsIn: 'browser', available: true };
  const server = { runsIn: 'server', available: true };
  const profile = (id, provider, sendsTo) => ({
    id, label: id, stt: browser, tts: browser,
    llm: { ...server, id: provider, label: provider, sendsTo },
    rag: { ...server, id: provider, label: provider, sendsTo },
  });
  await answerRequest(page, '/ai/status', (route) => route.fulfill({ json: {
    defaultProfile: 'nube',
    live: { available: false },
    profiles: [profile('nube', 'openai', 'OpenAI'), profile('local', 'ollama')],
  } }));
  const turns = [];
  await answerRequest(page, '/ai/turn', (route) => {
    turns.push(route.request().postDataJSON());
    return route.fulfill({ json: { question: '¿Qué sabés de la memoria de trabajo?' } });
  });
  await prepare(page);
  return turns;
}

test('elegir Nube no indexa los apuntes completos sin permiso', async ({ page }) => {
  const indexCalls = [];
  await answerRequest(page, '/rag/index', (route) => {
    indexCalls.push(route.request().postDataJSON());
    return route.fulfill({ json: { collection: 'a'.repeat(24) } });
  });
  const turns = await prepareSearch(page);
  await page.getByRole('button', { name: 'Configurar voz e IA por texto' }).click();
  await expect(page.locator('#allow-cloud-index')).toBeVisible();
  await expect(page.locator('#allow-cloud-index')).not.toBeChecked();
  await page.getByRole('dialog', { name: 'Voz e IA por texto' }).getByRole('button', { name: 'Listo' }).click();
  await page.getByRole('button', { name: 'Practicar por texto' }).click();
  await question(page);
  expect(indexCalls).toEqual([]);
  expect(turns[0]).not.toHaveProperty('collection');
});

test('cambiar a Local durante la indexación no arrastra la colección de Nube', async ({ page }) => {
  const cloud = 'a'.repeat(24), local = 'b'.repeat(24);
  let resumeCloud;
  const cloudWaiting = new Promise((resolve) => { resumeCloud = resolve; });
  const indexCalls = [];
  await answerRequest(page, '/rag/index', async (route) => {
    const payload = route.request().postDataJSON();
    indexCalls.push(payload);
    if (payload.profile === 'nube') await cloudWaiting;
    return route.fulfill({ json: { collection: payload.profile === 'nube' ? cloud : local } });
  });
  const turns = await prepareSearch(page);
  const start = page.getByRole('button', { name: 'Practicar por texto' });
  await page.getByRole('button', { name: 'Configurar voz e IA por texto' }).click();
  await page.locator('#allow-cloud-index').check();
  await page.getByRole('dialog', { name: 'Voz e IA por texto' }).getByRole('button', { name: 'Listo' }).click();
  await start.click();
  await expect.poll(() => indexCalls.length).toBe(1);
  expect(indexCalls[0]).toMatchObject({ profile: 'nube', allowExternal: true });
  await page.getByRole('button', { name: 'Configurar voz e IA por texto' }).click();
  await page.locator('#profile').selectOption('local');
  await page.getByRole('dialog', { name: 'Voz e IA por texto' }).getByRole('button', { name: 'Listo' }).click();
  resumeCloud();
  await expect(start).toBeEnabled();
  await expect(page.locator('#exam')).toBeHidden();
  await start.click();
  await question(page);
  expect(indexCalls[1]).toMatchObject({ profile: 'local', allowExternal: false });
  expect(turns).toHaveLength(1);
  expect(turns[0]).toMatchObject({ profile: 'local', collection: local });
});
