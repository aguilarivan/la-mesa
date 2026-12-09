import { answerRequest, expect, prepare, question, test } from './mesa.js';

// /config y /ai/status se responden desde el test: el .env real no se toca.
const browser = (id, label) => ({ id, label, runsIn: 'browser', available: true });
const claude = (available) => ({
  id: 'claude',
  label: 'Nube (Claude)',
  stt: browser('browser', 'Dictado del navegador'),
  tts: browser('browser', 'Voz del navegador'),
  rag: browser('keywords', 'Palabras clave'),
  llm: {
    id: 'anthropic', label: 'Claude (Anthropic)', runsIn: 'server', sendsTo: 'Anthropic', available,
    ...(available ? {} : { reason: 'Falta la clave de Anthropic. Cargala en Configuración (⚙).' }),
  },
});
const demo = {
  id: 'demo', label: 'Demo sin IA',
  stt: browser('browser', 'Dictado del navegador'), llm: browser('rules', 'Repreguntas por reglas'),
  tts: browser('browser', 'Voz del navegador'), rag: browser('keywords', 'Palabras clave'),
};
const config = (anthropic) => ({
  keys: {
    openai: { configured: false, fromSystem: false },
    anthropic: { configured: anthropic, fromSystem: false },
    bedrock: { configured: false, fromSystem: false },
  },
  bedrockRegion: 'us-east-1',
  profile: anthropic ? 'claude' : null,
  custom: null,
  options: {
    stt: ['browser', 'whisper', 'openai'],
    llm: ['rules', 'ollama', 'openai', 'anthropic', 'bedrock'],
    tts: ['browser', 'piper', 'edge', 'openai'],
    rag: ['keywords', 'ollama', 'openai'],
  },
});

test('se carga la clave de Claude desde el engranaje y la mesa pregunta con Claude', async ({ page }) => {
  let saved = false;
  const posted = [];
  await answerRequest(page, '/ai/status', (route) => route.fulfill({ json: {
    defaultProfile: saved ? 'claude' : 'demo',
    live: { available: false, reason: 'Falta OPENAI_API_KEY.' },
    profiles: [demo, claude(saved)],
  } }));
  await answerRequest(page, '/config', (route) => {
    if (route.request().method() === 'POST') {
      posted.push(route.request().postDataJSON());
      saved = true;
    }
    return route.fulfill({ json: config(saved) });
  });
  const turns = [];
  await answerRequest(page, '/ai/turn', (route) => {
    turns.push(route.request().postDataJSON());
    return route.fulfill({ json: { question: '¿Qué hace la memoria de trabajo?', hint: '' } });
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Configuración' }).click();
  const dialog = page.getByRole('dialog', { name: 'Configuración' });
  // Paso 1: el modo, con lo que le falta.
  await expect(dialog.getByRole('radio', { name: 'Nube (Claude)' })).toHaveAccessibleDescription(/Falta la clave/);
  await dialog.getByRole('radio', { name: 'Nube (Claude)' }).check();
  await dialog.getByRole('button', { name: 'Siguiente' }).click();
  // Paso 2: solo la clave que pide ese modo, y el formato se revisa antes de seguir.
  await expect(dialog.getByLabel('Clave de OpenAI')).toBeHidden();
  await dialog.getByLabel('Clave de Anthropic').fill('sk-otra');
  await dialog.getByRole('button', { name: 'Siguiente' }).click();
  await expect(dialog.getByRole('status')).toHaveText('La clave de Anthropic empieza con «sk-ant-».');
  await dialog.getByLabel('Clave de Anthropic').fill('sk-ant-prueba1234567890');
  await dialog.getByRole('button', { name: 'Siguiente' }).click();
  // Paso 3: el resumen antes de guardar.
  await expect(dialog.locator('#settings-summary')).toContainText('Claude (Anthropic)');
  await expect(dialog.getByText(/conectá Gemini desde el oral/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();
  expect(posted).toEqual([{ profile: 'claude', keys: { anthropic: 'sk-ant-prueba1234567890' } }]);

  await prepare(page);
  await page.locator('#text-settings').click();
  await expect(page.locator('#profile')).toHaveValue('claude');
  await expect(page.locator('#profile-privacy')).toContainText('Anthropic recibe fragmentos');
  await page.getByRole('dialog', { name: 'Voz e IA por texto' }).getByRole('button', { name: 'Listo' }).click();
  await expect(page.locator('#start-live')).toBeEnabled();
  await page.locator('#start').click();
  expect(await question(page)).toBe('¿Qué hace la memoria de trabajo?');
  expect(turns[0].profile).toBe('claude');
});

test('el perfil personalizado se arma eligiendo cada pieza', async ({ page }) => {
  const posted = [];
  await answerRequest(page, '/config', (route) => {
    if (route.request().method() === 'POST') posted.push(route.request().postDataJSON());
    return route.fulfill({ json: config(true) });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Configuración' }).click();
  const dialog = page.getByRole('dialog', { name: 'Configuración' });
  await dialog.getByRole('radio', { name: 'Personalizado' }).check();
  await dialog.getByRole('button', { name: 'Siguiente' }).click();
  await dialog.getByRole('combobox', { name: 'Pregunta y evalúa' }).selectOption('anthropic');
  await dialog.getByRole('combobox', { name: 'Habla' }).selectOption('edge');
  await dialog.getByRole('button', { name: 'Borrar' }).click();
  await expect(dialog.getByText('Se borra al guardar')).toBeVisible();
  await dialog.getByRole('button', { name: 'Siguiente' }).click();
  await expect(dialog.locator('#settings-summary')).toContainText('Falta la clave de Anthropic');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();
  expect(posted).toEqual([{
    profile: 'personalizado',
    keys: { anthropic: null },
    custom: { stt: 'browser', llm: 'anthropic', tts: 'edge', rag: 'keywords' },
  }]);
});
