// Configuración (⚙), en tres pasos: el modo de IA, lo que ese modo necesita
// (claves o instalación) y un resumen antes de guardar. Se guarda en el .env de
// La Mesa con POST /config, que nunca devuelve una clave.
const $ = id=>document.getElementById(id);

const roles = [['stt','Escucha'],['llm','Pregunta y evalúa'],['tts','Habla'],['rag','Busca en tus apuntes']];
const providerLabels = {
  stt:{browser:'Dictado del navegador',whisper:'Whisper (local)',openai:'OpenAI'},
  llm:{rules:'Reglas simples, sin IA',ollama:'Ollama (local)',openai:'OpenAI',anthropic:'Claude (Anthropic)',bedrock:'Claude en Amazon Bedrock'},
  tts:{browser:'Voz del navegador',piper:'Piper (local)',edge:'Edge TTS',openai:'OpenAI'},
  rag:{keywords:'Palabras clave',ollama:'Embeddings de Ollama',openai:'Embeddings de OpenAI'}
};
// Qué proveedor necesita qué clave.
const keyOf = {openai:'openai',anthropic:'anthropic',bedrock:'bedrock'};
const keyNames = {openai:'OpenAI',anthropic:'Anthropic',bedrock:'Amazon Bedrock'};
const keyFormats = {
  openai:[/^sk-[A-Za-z0-9_-]{12,}$/,'La clave de OpenAI empieza con «sk-».'],
  anthropic:[/^sk-ant-[A-Za-z0-9_-]{12,}$/,'La clave de Anthropic empieza con «sk-ant-».'],
  bedrock:[/^[A-Za-z0-9+/=_.:-]{20,}$/,'La clave de Amazon Bedrock no parece válida.']
};
const groups = [
  ['Sin IA',['demo']],
  ['En la nube',['claude','nube','bedrock']],
  ['En tu computadora',['local','local-edge']],
  ['A medida',['personalizado']]
];
const modeHints = {
  demo:'Compara tus palabras con las de tus apuntes. No necesita nada.',
  claude:'Claude pregunta y evalúa. El navegador escucha y habla.',
  nube:'OpenAI escucha, pregunta y habla. Incluye la voz en vivo.',
  bedrock:'Claude en AWS. El modelo tiene que estar disponible en la región elegida.',
  local:'Whisper, Ollama y Piper. Nada sale de tu computadora.',
  'local-edge':'Como Local, con la voz de Edge TTS (necesita internet).',
  personalizado:'Elegí un proveedor para cada pieza.'
};
const steps = ['Modo','Conexión','Revisar'];

let config = null, removals = new Set(), step = 0, visited = 0, mode = 'demo', showAllKeys = false;
let app;

/**
 * @param {{status:()=>any, profileId:()=>string, onSaved:(profile:string)=>Promise<void>}} host
 */
export function setupSettings(host) {
  app = host;
  const dialog = $('settings-dialog');
  for (const button of document.querySelectorAll('[data-open-settings]')) button.onclick = ()=>open(dialog);
  $('settings-close').onclick = ()=>dialog.close();
  $('settings-back').onclick = ()=>step ? go(step-1) : dialog.close();
  $('settings-modes').onchange = event=>{
    if (event.target.name !== 'ai-mode') return;
    mode = event.target.value;
    // Otro modo puede pedir otras claves: hay que volver a pasar por la conexión.
    visited = 0;
    renderSteps();
  };
  $('settings-steps').onclick = event=>{
    const target = event.target.closest('button[data-step]');
    if (target) go(Number(target.dataset.step));
  };
  $('show-all-keys').onclick = ()=>{
    showAllKeys = true;
    renderConnection();
  };
  for (const id of Object.keys(keyNames)) {
    $('forget-'+id).onclick = ()=>{
      removals.add(id);
      $('key-'+id).value = '';
      renderKeys();
    };
    $('key-'+id).oninput = ()=>{
      removals.delete(id);
      $('key-'+id).removeAttribute('aria-invalid');
      renderKeys();
    };
  }
  $('settings-form').onsubmit = async event=>{
    event.preventDefault();
    if (step < 2) go(step+1);
    else await save(dialog);
  };
}

/** El aviso del diálogo: rojo si algo falló. */
function status(text,tone = '') {
  $('settings-status').textContent = text;
  $('settings-status').dataset.tone = tone;
}
async function open(dialog) {
  status('');
  removals = new Set();
  showAllKeys = false;
  for (const id of Object.keys(keyNames)) $('key-'+id).value = '';
  $('bedrock-region').value = '';
  $('settings-custom').replaceChildren();
  const profiles = app.status()?.profiles || [];
  mode = profiles.some(profile=>profile.id === app.profileId()) ? app.profileId() : 'demo';
  step = visited = 0;
  dialog.showModal();
  renderModes();
  renderSteps();
  try {
    const response = await fetch('/config');
    if (!response.ok) throw Error();
    config = await response.json();
  } catch {
    config = null;
    status('No pude leer la configuración. ¿Está corriendo La Mesa con npm start?','error');
  }
  renderModes();
}

function go(target) {
  if (target > visited + 1 || target === step) return;
  if (target > step && step === 1 && !checkKeys()) return;
  step = target;
  visited = Math.max(visited,step);
  status('');
  if (step === 1) renderConnection();
  if (step === 2) renderSummary();
  renderSteps();
  document.querySelector(`.settings-step[data-step="${step}"] .settings-lead`)?.focus({preventScroll:true});
}

function renderSteps() {
  document.querySelectorAll('.settings-step').forEach(section=>{ section.hidden = Number(section.dataset.step) !== step; });
  $('settings-steps').querySelectorAll('button').forEach(button=>{
    const index = Number(button.dataset.step);
    button.disabled = index > visited + 1;
    button.dataset.state = index === step ? 'current' : index < step ? 'done' : '';
    if (index === step) button.setAttribute('aria-current','step');
    else button.removeAttribute('aria-current');
  });
  $('settings-back').textContent = step ? 'Atrás' : 'Cancelar';
  $('settings-next').textContent = step === 2 ? 'Guardar' : 'Siguiente';
}

// Paso 1: los modos, agrupados, con su estado.
function renderModes() {
  const profiles = (app.status()?.profiles || []).filter(profile=>profile.id !== 'personalizado');
  const byId = Object.fromEntries(profiles.map(profile=>[profile.id,profile]));
  const known = new Set(groups.flatMap(([,ids])=>ids));
  // Un perfil que el servidor ofrezca y no esté en los grupos va con los de la nube.
  const extra = profiles.map(profile=>profile.id).filter(id=>!known.has(id));
  $('settings-modes').replaceChildren(...groups.map(([title,ids])=>{
    const shown = [...ids,...(title === 'En la nube' ? extra : [])].filter(id=>id === 'personalizado' || byId[id]);
    if (!shown.length) return document.createTextNode('');
    const group = document.createElement('fieldset');
    group.className = 'mode-group';
    const legend = document.createElement('legend');
    legend.textContent = title;
    group.append(legend,...shown.map(id=>modeChoice(id,byId[id])));
    return group;
  }));
}

function modeChoice(id,profile) {
  const option = document.createElement('label');
  option.className = 'mode-choice';
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = 'ai-mode';
  radio.value = id;
  radio.checked = id === mode;
  radio.setAttribute('aria-labelledby','mode-name-'+id);
  radio.setAttribute('aria-describedby','mode-hint-'+id+' mode-state-'+id);
  const text = document.createElement('span');
  const title = document.createElement('strong');
  title.id = 'mode-name-'+id;
  title.textContent = profile?.label || 'Personalizado';
  const hint = document.createElement('small');
  hint.id = 'mode-hint-'+id;
  hint.textContent = modeHints[id] || '';
  text.append(title,hint);
  const state = document.createElement('span');
  state.id = 'mode-state-'+id;
  state.className = 'mode-state';
  const missing = profile && ['stt','llm','tts'].map(role=>profile[role]).find(piece=>!piece.available);
  state.dataset.state = !profile ? '' : missing ? 'missing' : 'ready';
  state.textContent = !profile ? '' : !missing ? 'Listo' : keyOf[missing.id] ? 'Falta la clave' : 'Falta instalar';
  option.append(radio,text,state);
  return option;
}

// Las piezas del modo elegido: las del perfil del servidor o las del personalizado.
function chosenPieces() {
  if (mode === 'personalizado') {
    const base = config?.custom || {};
    return Object.fromEntries(roles.map(([role])=>[role,$('custom-'+role)?.value || base[role] || Object.keys(providerLabels[role])[0]]));
  }
  const profile = app.status()?.profiles?.find(item=>item.id === mode);
  return Object.fromEntries(roles.map(([role])=>[role,profile?.[role]?.id]));
}

// Lo que se sabe de cada proveedor por los perfiles del servidor: si está listo y por qué no.
function pieceInfo(role,id) {
  for (const profile of app.status()?.profiles || []) {
    if (profile[role]?.id === id) return profile[role];
  }
  return null;
}

function neededKeys(pieces) {
  return [...new Set(Object.values(pieces).map(id=>keyOf[id]).filter(Boolean))];
}

// Paso 2: solo lo que necesita el modo elegido.
function renderConnection() {
  const custom = mode === 'personalizado';
  $('settings-custom').hidden = !custom;
  if (custom && !$('settings-custom').childElementCount) renderCustom();
  const pieces = chosenPieces();
  const keys = neededKeys(pieces);
  const local = roles.map(([role])=>[role,pieces[role]]).filter(([,id])=>['whisper','piper','edge','ollama'].includes(id));
  const intro = [];
  if (custom) intro.push('Elegí quién hace cada parte.');
  if (keys.length) intro.push(keys.length === 1 ? 'Este modo necesita una clave de '+keyNames[keys[0]]+'.' : 'Este modo necesita claves de '+keys.map(key=>keyNames[key]).join(' y ')+'.');
  if (local.length) intro.push('Usa programas que corren en tu computadora.');
  if (!intro.length) intro.push('Este modo no necesita claves ni instalación. Tocá Siguiente para revisar y guardar.');
  $('connection-intro').textContent = intro.join(' ');
  $('step-connection-title').textContent = 'Lo que necesita «'+modeLabel()+'»';
  renderLocalNeeds(local);
  for (const id of Object.keys(keyNames)) $('field-'+id).hidden = !showAllKeys && !keys.includes(id);
  $('keys-note').hidden = !showAllKeys && !keys.length;
  $('show-all-keys').hidden = showAllKeys;
  $('bedrock-region').value = $('bedrock-region').value || config?.bedrockRegion || 'us-east-1';
  renderKeys();
}

function renderCustom() {
  const current = chosenPieces();
  $('settings-custom').replaceChildren(...roles.map(([role,label])=>{
    const field = document.createElement('div');
    field.className = 'custom-field';
    const caption = document.createElement('label');
    caption.htmlFor = 'custom-'+role;
    caption.textContent = label;
    const select = document.createElement('select');
    select.id = 'custom-'+role;
    const ids = config?.options?.[role] || Object.keys(providerLabels[role]);
    select.replaceChildren(...ids.map(id=>{
      const option = document.createElement('option');
      option.value = id;
      option.textContent = providerLabels[role][id] || id;
      return option;
    }));
    if (ids.includes(current[role])) select.value = current[role];
    select.onchange = renderConnection;
    field.append(caption,select);
    return field;
  }));
}

function renderLocalNeeds(local) {
  const items = local.map(([role,id])=>{
    const info = pieceInfo(role,id);
    const item = document.createElement('li');
    item.dataset.state = info?.available ? 'ready' : 'missing';
    const name = document.createElement('strong');
    name.textContent = providerLabels[role][id];
    const detail = document.createElement('span');
    detail.textContent = info?.available ? 'Listo.' : info?.reason || 'Instalá el servicio local con «npm run ai:instalar» y reiniciá con «npm start».';
    item.append(name,detail);
    return item;
  });
  $('local-needs').replaceChildren(...items);
  $('local-needs').hidden = !items.length;
}

function renderKeys() {
  for (const id of Object.keys(keyNames)) {
    const key = config?.keys?.[id];
    const typed = Boolean($('key-'+id).value.trim());
    const removing = removals.has(id);
    const state = $('state-'+id);
    state.textContent = removing ? 'Se borra al guardar' : typed ? 'Nueva' :
      key?.fromSystem ? 'Definida en el sistema' : key?.configured ? 'Guardada' : 'Sin clave';
    state.dataset.state = removing ? 'removing' : typed || key?.configured ? 'ready' : 'missing';
    $('forget-'+id).hidden = !key?.configured || key.fromSystem || removing || typed;
    $('key-'+id).placeholder = key?.configured ? 'Pegá otra clave para reemplazarla' : 'Pegá tu clave';
  }
}

function hasKey(id) {
  return Boolean($('key-'+id).value.trim()) || (Boolean(config?.keys?.[id]?.configured) && !removals.has(id));
}

// Antes de seguir: el formato de las claves que se pegaron.
function checkKeys() {
  for (const [id,[pattern,message]] of Object.entries(keyFormats)) {
    const value = $('key-'+id).value.trim();
    if (value && !pattern.test(value)) {
      $('key-'+id).setAttribute('aria-invalid','true');
      status(message,'error');
      $('key-'+id).focus();
      return false;
    }
  }
  return true;
}

function modeLabel() {
  return mode === 'personalizado' ? 'Personalizado' : app.status()?.profiles?.find(item=>item.id === mode)?.label || 'Demo sin IA';
}

// Paso 3: qué hace cada pieza, la voz en vivo y adónde van los datos.
function renderSummary() {
  const pieces = chosenPieces();
  const rows = [['Modo',modeLabel(),'']];
  const destinations = new Set();
  for (const [role,label] of roles) {
    const id = pieces[role];
    const key = keyOf[id];
    const info = pieceInfo(role,id);
    let note = '';
    if (key && !hasKey(key)) note = 'Falta la clave de '+keyNames[key]+': mientras tanto lo resuelve el navegador.';
    else if (!key && info && !info.available) note = info.reason || 'No está disponible.';
    if (info?.sendsTo && (!key || hasKey(key))) destinations.add(info.sendsTo);
    rows.push([label,providerLabels[role][id] || info?.label || id,note]);
  }
  $('settings-summary').replaceChildren(...rows.flatMap(([term,value,note])=>{
    const dt = document.createElement('dt');
    dt.textContent = term;
    const dd = document.createElement('dd');
    dd.textContent = value;
    if (note) {
      const warning = document.createElement('small');
      warning.textContent = note;
      dd.append(warning);
    }
    return [dt,dd];
  }));
  const live = [app.status()?.geminiLive?.available && 'Gemini',hasKey('openai') && 'OpenAI'].filter(Boolean);
  const liveSummary = live.length ? 'Voz en vivo disponible con '+live.join(' y ')+'.' :
    'Para usar la voz en vivo, conectá Gemini desde el oral o configurá una clave de OpenAI.';
  const facts = [
    destinations.size ? 'Salen datos hacia: '+[...destinations].join(', ')+'.' : 'Tus apuntes y respuestas no salen de tu computadora (salvo el dictado y la voz del navegador, si funcionan en línea).',
    liveSummary,
    'El modo queda guardado en el archivo .env y se usa enseguida, sin reiniciar.'
  ];
  $('settings-facts').replaceChildren(...facts.map(text=>{
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
}

async function save(dialog) {
  const body = {profile:mode === 'demo' ? null : mode};
  const keys = {};
  for (const id of Object.keys(keyNames)) {
    const value = $('key-'+id).value.trim();
    if (value) keys[id] = value;
    else if (removals.has(id)) keys[id] = null;
  }
  if (Object.keys(keys).length) body.keys = keys;
  const region = $('bedrock-region').value.trim();
  if (region && config && region !== config.bedrockRegion) body.bedrockRegion = region;
  if (mode === 'personalizado') body.custom = chosenPieces();
  $('settings-next').disabled = true;
  status('Guardando…');
  try {
    const response = await fetch('/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data = await response.json().catch(()=>({}));
    if (!response.ok) throw Error(data.error || 'No pude guardar la configuración.');
    config = data;
    for (const id of Object.keys(keyNames)) $('key-'+id).value = '';
    await app.onSaved(mode);
    dialog.close();
  } catch (error) {
    status(error.message,'error');
  } finally {
    $('settings-next').disabled = false;
  }
}
