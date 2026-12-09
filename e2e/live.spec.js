import { answerRequest, expect, prepare, test } from './mesa.js';

test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream'] },
});

test('activa Gemini desde Oral rápido sin guardar la clave en el navegador', async ({ page }) => {
  let active = false;
  let checked = 0;
  await answerRequest(page, '/ai/status', (route) => route.fulfill({ json: {
    defaultProfile: 'demo', profiles: [], geminiLive: { available: active }
  } }));
  await answerRequest(page, '/ai/live/gemini/connect', (route) => {
    checked++;
    expect(route.request().postDataJSON()).toEqual({ key: 'clave-ficticia-de-gemini-123' });
    active = checked > 1;
    return active ? route.fulfill({ status: 204 }) :
      route.fulfill({ status: 502, json: { error: 'Gemini rechazó el acceso.' } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Usar ejemplo' }).click();
  await page.getByRole('button', { name: 'Oral rápido' }).click();
  const dialog = page.getByRole('dialog', { name: 'Voz en vivo' });
  await expect(dialog).toContainText('Dra. Vega · Prof. Molina · Tobi');
  await expect(dialog.getByRole('link', { name: 'Google AI Studio' })).toHaveAttribute('href', 'https://aistudio.google.com/api-keys');
  const input = dialog.getByLabel('Clave de Gemini');
  const connect = dialog.getByRole('button', { name: 'Conectar Gemini' });
  const start = dialog.getByRole('button', { name: 'Iniciar llamada' });
  await expect(start).toBeHidden();
  await input.fill('clave-ficticia-de-gemini-123');
  await connect.click();
  await expect(dialog.getByRole('status')).toContainText('Gemini rechazó el acceso');
  await expect(input).toHaveValue('');
  await input.fill('clave-ficticia-de-gemini-123');
  await connect.click();
  await expect(start).toBeVisible();
  await expect(dialog).toContainText('Google recibe el material');
  await expect(input).toHaveValue('');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('clave-ficticia');
});

test('envía audio en vivo y conserva el contexto entre profes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  const sessions = [], calls = [];
  let socket, handshakes = 0;
  await answerRequest(page,'/ai/status',route=>route.fulfill({json:{defaultProfile:'demo',profiles:[],geminiLive:{available:true}}}));
  await answerRequest(page,'/ai/live/gemini',route=>{
    sessions.push(route.request().postDataJSON());
    return route.fulfill({json:{token:'auth_tokens/ficticio',setup:{model:'models/gemini-4-live'}}});
  });
  await page.routeWebSocket(url=>url.hostname === 'generativelanguage.googleapis.com',route=>{
    socket = route;
    route.onMessage(raw=>{
      const event = JSON.parse(raw);
      calls.push(event);
      if (event.setup) {
        handshakes++;
        route.send(JSON.stringify({setupComplete:{}}));
      }
    });
  });

  const send = serverContent=>socket.send(JSON.stringify({serverContent}));
  await prepare(page,{rivals:[0,1]});
  await page.getByRole('button',{name:'Voz en vivo',exact:true}).click();
  await expect(page.locator('#live-disclosure')).toContainText('Google recibe');
  expect(sessions).toHaveLength(0);
  await page.getByRole('button',{name:'Iniciar llamada'}).click();
  await expect(page.locator('#live-speaker')).toHaveText('Dra. Vega');
  await expect.poll(()=>calls.some(message=>message.realtimeInput?.audio?.data)).toBe(true);
  const packet = calls.find(message=>message.realtimeInput?.audio).realtimeInput.audio;
  expect(packet.mimeType).toBe('audio/pcm;rate=16000');
  expect(Buffer.from(packet.data,'base64').length).toBe(2560);
  expect(sessions[0]).toMatchObject({character:0,notes:expect.stringContaining('Memoria de trabajo')});

  const audio = Buffer.alloc(24_000 * 2).toString('base64');
  send({modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:audio}}]},
    outputTranscription:{text:'¿Qué es la memoria de trabajo?'}});
  await expect(page.locator('#live-status')).toContainText('Podés interrumpir');
  await expect(page.locator('#live-caption')).toContainText('memoria de trabajo');
  send({interrupted:true});
  await expect(page.locator('#live-status')).toHaveText('Te está escuchando…');
  send({inputTranscription:{text:'Sirve para retener información mientras calculo.'}});
  await expect(page.getByRole('button',{name:'Pedir devolución'})).toBeDisabled();
  send({outputTranscription:{text:'¿Y qué pasa si hacés dos cálculos a la vez?'},generationComplete:true,turnComplete:true});
  await expect(page.locator('#live-caption')).toContainText('dos cálculos');
  await expect(page.locator('#live-answer-preview')).toContainText('Sirve para retener información mientras calculo.');
  await expect(page.getByRole('button',{name:'Silenciar micrófono'})).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button',{name:'Pedir devolución'})).toBeEnabled();

  send({outputTranscription:{text:'Te iba a preguntar algo más.'}});
  await expect(page.locator('#live-caption')).toContainText('Te iba a preguntar');
  await socket.close({ code: 1011 });
  await page.getByRole('button',{name:'Reconectar',exact:true}).click();
  await expect.poll(()=>sessions.length).toBe(2);
  expect(sessions[1]).toMatchObject({
    character:0,
    history:expect.arrayContaining([{speaker:'Vos',text:'Sirve para retener información mientras calculo.'}]),
  });

  await expect.poll(()=>handshakes).toBe(2);
  await page.getByRole('button',{name:'Prof. Molina',exact:true}).click();
  await expect.poll(()=>sessions.length).toBe(3);
  expect(sessions[2]).toMatchObject({
    character:1,
    history:expect.arrayContaining([{speaker:'Vos',text:'Sirve para retener información mientras calculo.'}]),
  });
  await expect.poll(()=>handshakes).toBe(3);
  send({outputTranscription:{text:'Dame un ejemplo distinto.'},generationComplete:true,turnComplete:true});
  const feedback = page.getByRole('button',{name:'Pedir devolución'});
  await feedback.click();
  await expect.poll(()=>calls.some(message=>message.realtimeInput?.text?.includes('un acierto'))).toBe(true);
  await expect(feedback).toBeDisabled();
  send({outputTranscription:{text:'Buen ejemplo. Repasá la capacidad limitada.'},generationComplete:true,turnComplete:true});
  await expect(page.locator('#live-caption')).toContainText('Repasá la capacidad limitada.');
  await page.getByRole('button',{name:'Terminar',exact:true}).click();
  await expect(page.locator('#result-title')).toHaveText('Terminó la charla');
  const transcript = page.getByRole('region',{name:'Transcripción del oral'});
  await expect(page.getByRole('button',{name:'Descargar transcripción'})).toBeInViewport({ ratio: 1 });
  await expect(transcript).toContainText('Sirve para retener información mientras calculo.');
  await expect(transcript).toContainText('Dame un ejemplo distinto.');
  await expect(transcript.locator('[data-feedback=true]')).toContainText('Prof. Molina · Devolución');
  await expect(transcript).toContainText('Dra. Vega · intervención parcial');
  const downloadReady = page.waitForEvent('download');
  await page.getByRole('button',{name:'Descargar transcripción'}).click();
  expect((await downloadReady).suggestedFilename()).toBe('la-mesa-transcripcion.txt');
});

test('puede elegir otro micrófono cuando el navegador no abre el predeterminado', async ({ page }) => {
  await answerRequest(page,'/ai/status',route=>route.fulfill({json:{defaultProfile:'demo',profiles:[],geminiLive:{available:true}}}));
  await answerRequest(page,'/ai/live/gemini',route=>route.fulfill({json:{token:'auth_tokens/ficticio',setup:{model:'models/gemini-4-live'}}}));
  await page.routeWebSocket(url=>url.hostname === 'generativelanguage.googleapis.com',route=>{
    route.onMessage(raw=>{
      if (JSON.parse(raw).setup) route.send(JSON.stringify({setupComplete:{}}));
    });
  });

  await page.addInitScript(()=>{
    const devices = navigator.mediaDevices;
    const original = devices.getUserMedia.bind(devices);
    window.captureAttempts = [];
    devices.enumerateDevices = async()=>[{kind:'audioinput',deviceId:'otro',label:'Micrófono de prueba'}];
    devices.getUserMedia = constraints=>{
      window.captureAttempts.push(constraints.audio);
      if (constraints.audio.deviceId?.exact === 'otro') return original({audio:true});
      return Promise.reject(new DOMException('Could not start audio source','NotReadableError'));
    };
  });

  await prepare(page);
  await page.getByRole('button',{name:'Voz en vivo',exact:true}).click();
  await page.getByRole('button',{name:'Iniciar llamada'}).click();
  await expect(page.locator('#live-status')).toContainText('no pudo abrirlo');
  expect(await page.evaluate(()=>window.captureAttempts)).toEqual([
    {echoCancellation:true,noiseSuppression:true,autoGainControl:true},true,
  ]);
  await page.getByLabel('Entrada de micrófono').selectOption({label:'Micrófono de prueba'});
  await page.getByRole('button',{name:'Reconectar',exact:true}).click();
  await expect(page.locator('#live-status')).toContainText('primera pregunta');
  expect((await page.evaluate(()=>window.captureAttempts)).at(-1)).toMatchObject({deviceId:{exact:'otro'}});
});

test('muestra la señal del micrófono y baja las barras al silenciarlo', async ({ page }) => {
  await answerRequest(page,'/ai/status',route=>route.fulfill({json:{defaultProfile:'demo',profiles:[],geminiLive:{available:true}}}));
  await answerRequest(page,'/ai/live/gemini',route=>route.fulfill({json:{token:'auth_tokens/ficticio',setup:{model:'models/gemini-4-live'}}}));
  await page.routeWebSocket(url=>url.hostname === 'generativelanguage.googleapis.com',route=>{
    route.onMessage(raw=>{
      if (JSON.parse(raw).setup) route.send(JSON.stringify({setupComplete:{}}));
    });
  });
  await page.addInitScript(()=>{
    navigator.mediaDevices.getUserMedia = async()=>{
      const context = new AudioContext();
      const input = context.createOscillator();
      const volume = context.createGain();
      const output = context.createMediaStreamDestination();
      volume.gain.value = 0;
      input.connect(volume).connect(output);
      input.start();
      await context.resume();
      window.speakIntoTestMic = ()=>volume.gain.setValueAtTime(.08,context.currentTime);
      return output.stream;
    };
  });

  await prepare(page);
  await page.getByRole('button',{name:'Voz en vivo',exact:true}).click();
  await page.getByRole('button',{name:'Iniciar llamada'}).click();
  const meter = page.locator('#mic-meter');
  await expect(meter).toContainText('Micrófono listo');
  await expect(meter.locator('.lit')).toHaveCount(0);
  await page.evaluate(()=>window.speakIntoTestMic());
  await expect(meter).toContainText('Micrófono con señal');
  await expect(meter.locator('.lit').first()).toBeVisible();
  await page.getByRole('button',{name:'Silenciar micrófono'}).click();
  await expect(meter).toContainText('Micrófono silenciado');
  await expect(meter.locator('.lit')).toHaveCount(0);
  await page.getByRole('button',{name:'Terminar',exact:true}).click();
  await expect(meter).toBeHidden();
});


test('Vega marca un «creo» y una falta de respeto cierra la voz al instante', async ({ page }) => {
  await answerRequest(page, '/ai/status', route => route.fulfill({ json: { defaultProfile: 'demo', profiles: [], geminiLive: { available: true } } }));
  await answerRequest(page, '/ai/live/gemini', route => route.fulfill({ json: { token: 'auth_tokens/ficticio', setup: { model: 'models/gemini-4-live' } } }));
  let session;
  const opening = [];
  let instructions = '';
  const rebukes = [];
  page.on('request', request => {
    if (request.url().endsWith('/audio/vega-creo.mp3')) rebukes.push(request.url());
  });
  await page.routeWebSocket(url => url.hostname === 'generativelanguage.googleapis.com', route => {
    session = route;
    route.onMessage(raw => {
      const message = JSON.parse(raw);
      if (message.setup) {
        instructions = message.setup.systemInstruction?.parts?.at(-1)?.text || '';
        route.send(JSON.stringify({ setupComplete: {} }));
      }
      if (message.realtimeInput?.text) opening.push(message.realtimeInput.text);
    });
  });
  await prepare(page);
  await page.getByRole('button', { name: 'Voz en vivo', exact: true }).click();
  await page.getByRole('button', { name: 'Iniciar llamada' }).click();
  await expect.poll(() => opening.length).toBe(1);
  expect(instructions).toContain('«creo que»');
  const send = serverContent => session.send(JSON.stringify({ serverContent }));

  send({ turnComplete: true });
  send({ inputTranscription: { text: 'Creo que es una memoria limitada.' } });
  await expect(page.locator('#live-rebuke')).toContainText('¿Cómo que creés?');
  await expect(page.locator('#pressure-value')).toHaveText('26%');
  await expect(page.getByRole('button', { name: 'Pedir devolución' })).toBeDisabled();
  expect(rebukes).toHaveLength(0);
  send({ outputTranscription: { text: '¿Cómo que creés? Es un examen final.' }, turnComplete: true });
  await expect(page.getByRole('button', { name: 'Pedir devolución' })).toBeEnabled();
  expect(rebukes).toHaveLength(0);

  send({ inputTranscription: { text: 'El personaje dijo «sos una idiota».' } });
  await expect(page.locator('#live-answer-text')).toContainText('El personaje dijo');
  await expect(page.locator('#verdict')).toBeHidden();

  send({ inputTranscription: { text: 'Callate la boca es una oración imperativa.' } });
  await expect(page.locator('#live-answer-text')).toContainText('oración imperativa');
  await expect(page.locator('#verdict')).toBeHidden();

  send({ interimInputTranscription: { text: 'Callate la boca' } });
  send({ interimInputTranscription: { text: 'Ah, pero sos una hija de puta' } });
  await expect(page.getByRole('button', { name: 'Pedir devolución' })).toBeDisabled();
  await expect(page.locator('#verdict')).toBeHidden();
  send({ interimInputTranscription: { text: 'Ah, pero sos una hija de puta, Vega' } });
  await expect(page.locator('#verdict')).toBeVisible();
  await expect(page.locator('#pressure-value')).toHaveText('100%');
  await expect(page.locator('#failure-line')).toContainText('Qué desubicado');
});

test('en una mesa de tres los otros dos profes intervienen por turnos', async ({ page }) => {
  await answerRequest(page, '/ai/status', route => route.fulfill({ json: { defaultProfile: 'demo', profiles: [], geminiLive: { available: true } } }));
  await answerRequest(page, '/ai/live/gemini', route => route.fulfill({ json: { token: 'auth_tokens/ficticio', setup: { model: 'models/gemini-4-live' } } }));
  let session;
  const opening = [];
  const sideClips = [];
  page.on('response', response => {
    if (/\/audio\/aside-\d\.mp3$/.test(response.url())) sideClips.push({url: response.url(), status: response.status()});
  });
  await page.routeWebSocket(url => url.hostname === 'generativelanguage.googleapis.com', route => {
    session = route;
    route.onMessage(raw => {
      const message = JSON.parse(raw);
      if (message.setup) route.send(JSON.stringify({ setupComplete: {} }));
      if (message.realtimeInput?.text) opening.push(message.realtimeInput.text);
    });
  });
  await prepare(page, { rivals: [0, 1, 6] });
  await page.getByRole('button', { name: 'Voz en vivo', exact: true }).click();
  await page.getByRole('button', { name: 'Iniciar llamada' }).click();
  await expect.poll(() => opening.length).toBe(1);
  const send = serverContent => session.send(JSON.stringify({ serverContent }));
  const pcm = Buffer.alloc(24000).toString('base64');
  const questionTurn = text => send({
    modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcm } }] },
    outputTranscription: { text }, generationComplete: true, turnComplete: true,
  });
  questionTurn('Primera pregunta');
  await expect(page.locator('#live-aside-speaker')).toHaveText('Prof. Molina');
  await expect.poll(() => sideClips.some(clip => clip.url.endsWith('aside-1.mp3') && clip.status < 300)).toBe(true);
  await expect(page.locator('#live-aside')).toBeHidden();

  questionTurn('Segunda pregunta');
  await expect(page.locator('#live-caption')).toHaveText('Segunda pregunta');
  await expect(page.locator('#live-status')).toHaveText('Te toca. Podés hablar.');
  questionTurn('Tercera pregunta');
  await expect(page.locator('#live-aside-speaker')).toHaveText('Tobi');
  await expect.poll(() => sideClips.some(clip => clip.url.endsWith('aside-6.mp3') && clip.status < 300)).toBe(true);
});

test('podés pedirle su opinión a otro profe por voz y la pregunta vuelve a quien la hizo', async ({ page }) => {
  await answerRequest(page, '/ai/status', route => route.fulfill({ json: { defaultProfile: 'demo', profiles: [], geminiLive: { available: true } } }));
  const calls = [];
  await answerRequest(page, '/ai/live/gemini', route => {
    calls.push(route.request().postDataJSON());
    return route.fulfill({ json: { token: 'auth_tokens/ficticio', setup: { model: 'models/gemini-4-live' } } });
  });
  const sessions = [];
  const setups = [];
  const openings = [];
  await page.routeWebSocket(url => url.hostname === 'generativelanguage.googleapis.com', route => {
    sessions.push(route);
    route.onMessage(raw => {
      const message = JSON.parse(raw);
      if (message.setup) {
        setups.push(message.setup);
        route.send(JSON.stringify({ setupComplete: {} }));
      }
      if (message.realtimeInput?.text) openings.push(message.realtimeInput.text);
    });
  });
  await prepare(page, { rivals: [0, 1, 6] });
  await page.getByRole('button', { name: 'Voz en vivo', exact: true }).click();
  await page.getByRole('button', { name: 'Iniciar llamada' }).click();
  await expect.poll(() => openings.length).toBe(1);
  expect(setups[0].systemInstruction.parts.at(-1).text).toContain('Si se contradice');
  const send = (i, serverContent) => sessions[i].send(JSON.stringify({ serverContent }));
  send(0, { outputTranscription: { text: 'Dame un ejemplo de memoria de trabajo.' }, turnComplete: true });
  send(0, { inputTranscription: { text: 'Leí un ejemplo del profesor Molina.' } });
  await expect(page.locator('#live-answer-text')).toContainText('profesor Molina');
  expect(calls).toHaveLength(1);
  send(0, { inputTranscription: { text: 'No quiero escuchar al profesor Molina.' } });
  await expect(page.locator('#live-answer-text')).toContainText('No quiero escuchar');
  expect(calls).toHaveLength(1);

  send(0, { inputTranscription: { text: 'Pero, ¿usted qué opina, Dr. Molina?' } });
  await expect.poll(() => openings.length).toBe(2);
  await expect(page.locator('#live-speaker')).toHaveText('Prof. Molina');
  expect(setups[1].systemInstruction.parts.at(-1).text).toContain('le devolvés la palabra a Dra. Vega');
  expect(calls[1].history.at(-1)).toEqual({speaker:'Vos',text:'Pero, ¿usted qué opina, Dr. Molina?'});
  send(1, { outputTranscription: { text: 'Pensá en un cálculo mental. Seguís con Vega.' }, generationComplete: true });
  await expect(page.locator('#live-caption')).toContainText('cálculo mental');
  await expect(page.locator('#live-speaker')).toHaveText('Prof. Molina');

  send(1, { turnComplete: true });
  await expect.poll(() => openings.length).toBe(3);
  await expect(page.locator('#live-speaker')).toHaveText('Dra. Vega');
  expect(calls.map(call=>call.character)).toEqual([0,1,0]);
  expect(calls[2].history.at(-1)).toEqual({speaker:'Prof. Molina',text:'Pensá en un cálculo mental. Seguís con Vega.'});
  expect(openings[2]).toContain('Sin volver a presentarte');

  send(2, { inputTranscription: { text: 'Tobi, ¿me podés dar tu opinión?' } });
  await expect.poll(() => openings.length).toBe(4);
  await expect(page.locator('#live-speaker')).toHaveText('Tobi');
  send(3, { turnComplete: true });
  await expect.poll(() => openings.length).toBe(5);
  await expect(page.locator('#live-speaker')).toHaveText('Dra. Vega');
});

for (const scenario of [
  { answer: 'Ah, vieja puta.' },
  { answer: 'Hacé lo que quieras, conchuda.' },
  { answer: 'Hacé lo que quieras con Shuda.' },
  { answer: 'Muy fina la señora.', teacher: 'Ante la falta de respeto, se termina el examen.' },
  { answer: 'Sos un parásito malnacido.', tool: true },
]) {
  test('la tensión llega a 100% tras detectar la falta de respeto en «'+scenario.answer+'»', async ({ page }) => {
    await answerRequest(page, '/ai/status', route => route.fulfill({ json: { defaultProfile: 'demo', profiles: [], geminiLive: { available: true } } }));
    await answerRequest(page, '/ai/live/gemini', route => route.fulfill({ json: { token: 'auth_tokens/ficticio', setup: { model: 'models/gemini-4-live' } } }));
    let session;
    let setup;
    const openings = [];
    await page.routeWebSocket(url => url.hostname === 'generativelanguage.googleapis.com', route => {
      session = route;
      route.onMessage(raw => {
        const message = JSON.parse(raw);
        if (message.setup) {
          setup = message.setup;
          route.send(JSON.stringify({ setupComplete: {} }));
        }
        if (message.realtimeInput?.text) openings.push(message.realtimeInput.text);
      });
    });
    await prepare(page);
    await page.getByRole('button', { name: 'Voz en vivo', exact: true }).click();
    await page.getByRole('button', { name: 'Iniciar llamada' }).click();
    await expect.poll(() => openings.length).toBe(1);
    const send = content => session.send(JSON.stringify(content));
    send({ serverContent: { inputTranscription: { text: 'Creo que la memoria de trabajo es limitada.' } } });
    await expect(page.locator('#pressure-value')).toHaveText('26%');
    if (scenario.teacher) {
      send({ serverContent: { outputTranscription: { text: 'Si hay una falta de respeto se termina el examen.' }, turnComplete: true } });
      await expect(page.locator('#live-caption')).toContainText('Si hay');
      await expect(page.locator('#verdict')).toBeHidden();
    }
    send({ serverContent: { inputTranscription: { text: scenario.answer } } });
    if (scenario.teacher || scenario.tool) {
      await expect(page.locator('#live-answer-text')).toHaveText(scenario.answer);
      await expect(page.locator('#verdict')).toBeHidden();
      if (scenario.teacher) {
        send({ serverContent: { outputTranscription: { text: scenario.teacher }, turnComplete: true } });
      } else {
        expect(setup.tools[0].functionDeclarations[0].name).toBe('cerrar_por_falta_de_respeto');
        send({ toolCall: { functionCalls: [{ id: 'abuse1', name: 'cerrar_por_falta_de_respeto', args: {} }] } });
      }
    }
    await expect(page.locator('#verdict')).toBeVisible();
    await expect(page.locator('#pressure-value')).toHaveText('100%');
    await expect(page.locator('#failure-line')).toContainText('Qué desubicado');
  });
}
