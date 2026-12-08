// Configuración (⚙): el modo de IA, las claves y el perfil personalizado.
// Se guarda en el .env de La Mesa con POST /config, que nunca devuelve una clave.
const $ = id=>document.getElementById(id);

const pieces = [['stt','Escucha'],['llm','Pregunta'],['tts','Habla'],['rag','Busca en tus apuntes']];
const providerLabels = {
  stt:{browser:'Dictado del navegador',whisper:'Whisper (local)',openai:'OpenAI'},
  llm:{rules:'Reglas simples, sin IA',ollama:'Ollama (local)',openai:'OpenAI',anthropic:'Claude (Anthropic)',bedrock:'Claude en Amazon Bedrock'},
  tts:{browser:'Voz del navegador',piper:'Piper (local)',edge:'Edge TTS',openai:'OpenAI'},
  rag:{keywords:'Palabras clave',ollama:'Embeddings de Ollama',openai:'Embeddings de OpenAI'}
};
const keyFields = [
  {id:'openai',input:'key-openai',name:'OpenAI'},
  {id:'anthropic',input:'key-anthropic',name:'Anthropic'},
  {id:'bedrock',input:'key-bedrock',name:'Amazon Bedrock'}
];
// Qué hace falta para cada modo, en una línea.
const modeHints = {
  demo:'Sin IA: compara tus palabras con las de tus apuntes. No necesita nada.',
  local:'Todo en tu computadora: Whisper, Ollama y Piper.',
  'local-edge':'Como Local, pero habla con Edge TTS (necesita internet).',
  nube:'OpenAI escucha, pregunta y habla. Habilita la voz en vivo.',
  claude:'Claude pregunta y evalúa. Escuchan y hablan el dictado y la voz del navegador.',
  bedrock:'Claude en tu cuenta de AWS. Escuchan y hablan el dictado y la voz del navegador.',
  personalizado:'Elegí quién escucha, quién pregunta, quién habla y quién busca.'
};

let config = null, removals = new Set();

/**
 * @param {{status:()=>any, profileId:()=>string, onSaved:(profile:string)=>Promise<void>}} app
 */
export function setupSettings(app) {
  const dialog = $('settings-dialog');
  const open = async ()=>{
    $('settings-status').textContent = '';
    removals = new Set();
    for (const {input} of keyFields) $(input).value = '';
    dialog.showModal();
    try {
      const response = await fetch('/config');
      if (!response.ok) throw Error();
      config = await response.json();
    } catch {
      config = null;
      $('settings-status').textContent = 'No pude leer la configuración. ¿Está corriendo La Mesa con npm start?';
    }
    render(app);
  };
  for (const button of document.querySelectorAll('[data-open-settings]')) button.onclick = open;
  $('settings-cancel').onclick = ()=>dialog.close();
  $('settings-modes').onchange = ()=>renderCustom(app);
  $('settings-form').onsubmit = async event=>{
    event.preventDefault();
    await save(app,dialog);
  };
  for (const {id} of keyFields) {
    $('forget-'+id).onclick = ()=>{
      removals.add(id);
      $('key-'+id).value = '';
      renderKeys();
    };
  }
}

function render(app) {
  const status = app.status();
  const profiles = (status?.profiles || []).filter(profile=>profile.id !== 'personalizado');
  const selected = app.profileId();
  const options = [...profiles.map(profile=>({id:profile.id,label:profile.label,profile})),{id:'personalizado',label:'Personalizado'}];
  $('settings-modes').replaceChildren(...options.map(({id,label,profile})=>{
    const option = document.createElement('label');
    option.className = 'mode-choice';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'ai-mode';
    radio.value = id;
    radio.checked = id === selected || (!options.some(item=>item.id === selected) && id === 'demo');
    // El nombre del radio es el del modo; lo demás lo describe.
    radio.setAttribute('aria-labelledby','mode-name-'+id);
    radio.setAttribute('aria-describedby','mode-hint-'+id);
    const text = document.createElement('span');
    const title = document.createElement('strong');
    title.id = 'mode-name-'+id;
    title.textContent = label;
    const hint = document.createElement('small');
    hint.id = 'mode-hint-'+id;
    hint.textContent = modeHints[id] || '';
    text.append(title,hint);
    const missing = profile && ['stt','llm','tts'].map(role=>profile[role]).find(piece=>!piece.available);
    if (missing) {
      const warning = document.createElement('small');
      warning.className = 'missing';
      warning.textContent = missing.reason || 'Le falta una pieza.';
      hint.append(document.createElement('br'),warning);
    }
    option.append(radio,text);
    return option;
  }));
  renderCustom(app);
  renderKeys();
  $('bedrock-region').value = config?.bedrockRegion || 'us-east-1';
  const live = status?.live;
  $('settings-live').textContent = live?.available
    ? 'La voz en vivo está disponible: usa la API Realtime de OpenAI.'
    : 'La voz en vivo solo funciona con OpenAI (API Realtime). Claude y Bedrock no tienen voz en tiempo real: con ellos, la mesa usa el dictado y la voz del navegador.';
}

function chosenMode() {
  return document.querySelector('input[name=ai-mode]:checked')?.value || 'demo';
}

function renderCustom(app) {
  const custom = chosenMode() === 'personalizado';
  $('settings-custom').hidden = !custom;
  if (!custom) return;
  const base = config?.custom || app.status()?.profiles?.find(profile=>profile.id === app.profileId());
  $('settings-custom-fields').replaceChildren(...pieces.map(([piece,label])=>{
    const field = document.createElement('div');
    field.className = 'custom-field';
    const caption = document.createElement('label');
    caption.htmlFor = 'custom-'+piece;
    caption.textContent = label;
    const select = document.createElement('select');
    select.id = 'custom-'+piece;
    const ids = config?.options?.[piece] || Object.keys(providerLabels[piece]);
    select.replaceChildren(...ids.map(id=>{
      const option = document.createElement('option');
      option.value = id;
      option.textContent = providerLabels[piece][id] || id;
      return option;
    }));
    const current = typeof base?.[piece] === 'string' ? base[piece] : base?.[piece]?.id;
    if (current && ids.includes(current)) select.value = current;
    field.append(caption,select);
    return field;
  }));
}

function renderKeys() {
  for (const {id,name} of keyFields) {
    const key = config?.keys?.[id];
    const removing = removals.has(id);
    const state = $('state-'+id);
    state.textContent = removing ? 'Se borra al guardar' :
      key?.fromSystem ? 'Definida en el entorno del sistema' :
      key?.configured ? 'Guardada' : 'Sin clave';
    state.dataset.state = removing ? 'removing' : key?.configured ? 'ready' : 'missing';
    $('forget-'+id).hidden = !key?.configured || key.fromSystem || removing;
    $('key-'+id).placeholder = key?.configured ? 'Pegá otra clave para reemplazarla' : 'Pegá tu clave de '+name;
  }
}

async function save(app,dialog) {
  const mode = chosenMode();
  const body = {profile:mode === 'demo' ? null : mode};
  const keys = {};
  for (const {id,input} of keyFields) {
    const value = $(input).value.trim();
    if (value) keys[id] = value;
    else if (removals.has(id)) keys[id] = null;
  }
  if (Object.keys(keys).length) body.keys = keys;
  const region = $('bedrock-region').value.trim();
  if (region && region !== config?.bedrockRegion) body.bedrockRegion = region;
  if (mode === 'personalizado') {
    body.custom = Object.fromEntries(pieces.map(([piece])=>[piece,$('custom-'+piece).value]));
  }
  $('settings-save').disabled = true;
  $('settings-status').textContent = 'Guardando…';
  try {
    const response = await fetch('/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data = await response.json().catch(()=>({}));
    if (!response.ok) throw Error(data.error || 'No pude guardar la configuración.');
    config = data;
    for (const {input} of keyFields) $(input).value = '';
    await app.onSaved(mode);
    dialog.close();
  } catch (error) {
    $('settings-status').textContent = error.message;
  } finally {
    $('settings-save').disabled = false;
  }
}
