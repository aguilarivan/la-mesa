import { roster } from './characters.js';
import { LiveCall } from './live-call.js';
import { venues } from './venues.js';
import { Recorder, SpeechPlayer } from './voice.js';
import { example, demoCast, demoLines } from './demo-content.js';
import { classifyAnswer, stuckLimit, closingLines } from './exam-outcome.js';
import { prizes, money, spokenMoney, ladder, winnings, localQuestions, arrange, fiftyFifty, audience } from './quiz.js';
import { setupSettings } from './settings.js';

export const stage = { seats:[], venue:0, active:-1, lookAt:-1, speaking:false, beat:0, voiceLevel:()=>liveCall?.voiceLevel() };
let liveCall, liveNotes = '', liveHistory = [];
const $ = id=>document.getElementById(id);
$('title').tabIndex = -1;
const ignored = new Set('para como sobre donde esta este cada desde siempre porque entre durante puede pueden cuando ejemplo mismo otros otra algunas'.split(' '));
const words = text => (text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/\p{L}{4,}/gu) || []).filter(w=>!ignored.has(w));
// Títulos de unidad: «# La memoria», «Unidad 2: La memoria», «Tema IV»…
const heading = /^(?:#{1,3}\s+(.{2,80})|((?:unidad|tema|cap[ií]tulo|bolilla|m[oó]dulo|parte)\s+[\dIVXLC]+\b[^.]{0,70}))$/i;
function extract(text) {
  let section = '';
  const entries = text.split(/\n+/).flatMap(line=>{
    const title = line.trim().match(heading);
    if (title) {
      section = (title[1] || title[2]).replace(/[\s:.·-]+$/,'');
      return [];
    }
    return (line.length < 330 ? [line] : (line.match(/[^.!?]+[.!?]*/g) || [])).map(entry=>({entry,section}));
  });
  const sources = entries.map(({entry,section})=>{
    const quote = entry.trim().replace(/^#+\s*|^[-*•]\s*/g,'').slice(0,520);
    const label = quote.match(/^([^:]{3,60}):\s*(.+)/);
    const subject = quote.match(/^(.{3,70}?)\s+(?:es|son|permite|consiste|representa|incluye)\s/i);
    const topic = label?.[1] || subject?.[1] || quote.split(/[,.!?;\s]+/).slice(0,7).join(' ');
    return {topic,quote,section,keys:[...new Set(words(label?.[2] || quote))].slice(0,25)};
  }).filter(s=>s.topic.length > 2 && s.keys.length > 1);
  return [...new Map(sources.map(s=>[s.topic.toLowerCase(),s])).values()];
}
let turn = 0, questions = [], answers = [], sources = [], voice = true, utterance, timer, mic, uploadVersion = 0;
let status = null, profileId = localStorage.getItem('la-mesa:perfil') || '';
let aiFailed = false, sttFailed = false, ttsFailed = false, busy = false, speechId = 0;
// Lo que dice ahora el personaje, para leerlo y repetirlo.
let speech = null, summaryVersion = 0;
// Colección de apuntes del oral en curso.
let collection = null, ragFailed = false, examLaunchVersion = 0;
let recordingRequest = 0;
const modes = {
  aprender:{
    detail:'Te presentan un fragmento de tus apuntes y te preguntan sobre él. Los que no enseñan te piden que se lo expliques.',
    exam:['Estás aprendiendo','Escuchá la explicación y respondé con tus palabras.','CLASE EN CURSO'],
    results:['La clase terminó','Repasá lo que aprendiste junto con tus apuntes.','CLASE FINALIZADA','DEVOLUCIÓN DE LA CLASE','Terminaste la clase']
  },
  practicar:{
    detail:'Preguntas y repreguntas, con pistas y una devolución en cada respuesta.',
    exam:['Estás practicando','Escuchá la pregunta y respondé con tus palabras.','PRÁCTICA EN CURSO'],
    results:['La mesa terminó','Revisá tus respuestas junto con tus apuntes.','PRÁCTICA FINALIZADA','DEVOLUCIÓN DE PRÁCTICA','Terminaste la práctica']
  },
  rendir:{
    detail:'Examen sin ayudas. La devolución y una nota orientativa llegan al final.',
    exam:['Estás rindiendo','Respondé sin ayudas. La devolución llega al final.','EXAMEN EN CURSO'],
    results:['La mesa terminó','Esta es la devolución de tu examen.','EXAMEN FINALIZADO','DEVOLUCIÓN DEL EXAMEN','Terminaste el examen']
  },
  concurso:{
    detail:'Hasta diez preguntas de cuatro opciones, con un premio que llega al millón. Tenés un 50/50 y Qué dice la gente. Si errás, te llevás lo asegurado.'
  }
};
// Lo que queda guardado en este navegador, sin cuentas: los apuntes y cómo te fue en cada tema.
const notesKey = 'la-mesa:apuntes', progressKey = 'la-mesa:progreso';
function readSaved(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function save(key,value) {
  try {
    localStorage.setItem(key,JSON.stringify(value));
  } catch {
    // Sin lugar en el navegador: no se recuerda, pero el oral sigue igual.
  }
  renderSaved();
}
// Tema → {verdict, at}: el peor veredicto de la última mesa en la que salió.
let progress = readSaved(progressKey) || {};
const pastOf = source=>progress[source.topic.toLowerCase()];
const isWeak = source=>Boolean(pastOf(source)) && pastOf(source).verdict !== 'correcta';
let weakTopics = [];
let mode = localStorage.getItem('la-mesa:modo');
if (!modes[mode]) mode = 'practicar';
let loadingMaterial = false, setupStep = 'material', previewId = -1;
// Un insulto o dos trabas seguidas cierran el oral.
let consecutiveStalls = 0, examFailure = null, verdictTimer;
// Clips grabados: muestras de voz, la demo y el cierre del examen.
const clip = new Audio();
clip.preload = 'auto';
let clipVersion = 0, demoIndex = 0, demoGap, savedSetup, demoPaused = false;
const recorder = new Recorder(transcribe);
const player = new SpeechPlayer($('voice-audio'));
const roles = [['stt','Escucha'],['llm','Pregunta'],['tts','Habla']];
// Opcional: sin ella, la mesa elige los fragmentos de los apuntes por palabras clave.
const searchRole = ['rag','Busca'];
const modeReady = loadStatus();
setupSettings({
  status:()=>status,
  profileId:()=>profileId,
  async onSaved(chosen) {
    examLaunchVersion++;
    profileId = chosen;
    localStorage.setItem('la-mesa:perfil',profileId);
    $('allow-cloud-index').checked = false;
    aiFailed = sttFailed = ttsFailed = false;
    await loadStatus();
  }
});
async function loadStatus() {
  try {
    const response = await fetch('/ai/status');
    if (response.ok) status = await response.json();
  } catch {
    status = null;
  }
  if (!status?.profiles?.some(item=>item.id === profileId)) profileId = status?.defaultProfile || 'demo';
  renderProfiles();
  updateMode();
}
const currentProfile = ()=>status?.profiles?.find(item=>item.id === profileId);
// Devuelve la pieza del perfil (stt, llm o tts) si la resuelve el servidor y está lista.
function serverPiece(role) {
  const piece = currentProfile()?.[role];
  return piece?.runsIn === 'server' && piece.available ? piece : null;
}
const usesAi = ()=>Boolean(serverPiece('llm')) && !aiFailed;
const recordsOnServer = ()=>Boolean(serverPiece('stt')) && !sttFailed && Recorder.supported();
function renderProfiles() {
  const profiles = status?.profiles || [];
  if (profiles.length) {
    $('profile').replaceChildren(...profiles.map(item=>{
      const ready = roles.every(([role])=>item[role].available);
      const option = node('option',item.label+(ready ? '' : ' · incompleto'));
      option.value = item.id;
      return option;
    }));
  }
  $('profile').value = profileId;
  describeProfile();
}
function describeProfile() {
  const profile = currentProfile();
  const externalSearch = serverPiece('rag')?.sendsTo;
  $('cloud-index-option').hidden = !externalSearch || !serverPiece('llm');
  if (externalSearch) $('cloud-index-destination').textContent = externalSearch;
  if (!profile) {
    $('profile-detail').replaceChildren();
    $('profile-privacy').textContent = 'Sin conexión con la API: se usan el dictado y la voz del navegador.';
    return;
  }
  const shown = [...roles,searchRole].filter(([role])=>profile[role]);
  const pieces = shown.map(([role])=>profile[role]);
  $('profile-detail').replaceChildren(...shown.map(([role,verb])=>{
    const piece = profile[role];
    const item = node('span',verb+': '+piece.label+(piece.available ? '' : ' · no disponible'));
    if (!piece.available) {
      item.className = 'missing';
      item.title = piece.reason || '';
    }
    return item;
  }));
  const destinations = [...new Set(pieces.filter(piece=>piece.available && piece.sendsTo).map(piece=>piece.sendsTo))];
  const missing = roles.map(([role])=>profile[role]).find(piece=>!piece.available);
  const search = profile.rag;
  $('profile-privacy').textContent = [
    destinations.length ? 'Salen datos hacia: '+destinations.join(', ')+'.' : 'Todo queda en tu computadora.',
    profile.llm?.sendsTo && profile.llm.available ? 'Para hacerte preguntas, '+profile.llm.sendsTo+' recibe fragmentos de los apuntes y tus respuestas.' : '',
    missing ? missing.reason+' Mientras tanto lo resuelve el navegador.' :
      search && !search.available ? search.reason+' Mientras tanto, la mesa elige los fragmentos de tus apuntes por palabras clave.' : ''
  ].filter(Boolean).join(' ');
}
async function indexNotes(profile,allowExternal) {
  const response = await fetch('/rag/index',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({profile,text:$('material').value.slice(0,200000),allowExternal})
  });
  if (!response.ok) throw Error('Búsqueda no disponible');
  return (await response.json()).collection || null;
}
$('profile').onchange = ()=>{
  examLaunchVersion++;
  profileId = $('profile').value;
  $('allow-cloud-index').checked = false;
  localStorage.setItem('la-mesa:perfil',profileId);
  aiFailed = sttFailed = ttsFailed = false;
  describeProfile();
  updateMode();
};
function updateMode() {
  const quiz = mode === 'concurso';
  const live = status?.live?.available === true && !quiz;
  $('start-live').disabled = !live;
  $('start').classList.toggle('primary',!live);
  $('start').classList.toggle('secondary',live);
  $('start').textContent = quiz ? 'Empezar el concurso' : 'Empezar por texto';
  $('live-availability').hidden = false;
  $('live-availability').textContent = quiz ? 'El concurso se juega tocando las opciones: la voz en vivo no aplica.' :
    live ? 'La voz en vivo envía apuntes y audio a OpenAI.' :
    'La voz en vivo necesita una clave de OpenAI: cargala en ⚙ Configuración. Claude y Bedrock no tienen voz en tiempo real.';
  const label = (currentProfile()?.label || 'Demo sin IA').toUpperCase();
  $('ai-mode').textContent = label+' · '+(aiFailed ? 'IA SIN CONEXIÓN, REPREGUNTAS LOCALES' : usesAi() ? 'IA CONECTADA AL ORAL' : 'REPREGUNTAS LOCALES');
  if (!recorder.recording && !mic) resetMicButton();
}
function resetMicButton() {
  const server = recordsOnServer();
  $('mic').textContent = server ? 'Hablar' : 'Dictar';
  $('mic').title = server ? 'Grabá tu respuesta: se transcribe con '+serverPiece('stt').label+'.' : 'El navegador puede enviar el audio a su proveedor de dictado.';
  $('mic').setAttribute('aria-pressed','false');
}
$('allow-cloud-index').onchange = ()=>{ examLaunchVersion++; };
function renderMode() {
  document.querySelectorAll('input[name=mode]').forEach(input=>{ input.checked = input.value === mode; });
  $('mode-detail').textContent = modes[mode].detail;
  updateMode();
}
document.querySelectorAll('input[name=mode]').forEach(input=>{
  input.onchange = ()=>{
    examLaunchVersion++;
    mode = input.value;
    localStorage.setItem('la-mesa:modo',mode);
    renderMode();
  };
});
function setBusy(value,message = '') {
  busy = value;
  for (const id of ['send','pass','finish','repeat','mic','answer','hint-button','next']) $(id).disabled = value;
  $('exam').setAttribute('aria-busy',value);
  $('exam-status').textContent = message;
}
function node(tag,value) {
  const element = document.createElement(tag);
  if (value) element.textContent = value;
  return element;
}
function button(body,label,selected,handler) {
  const element = node('button');
  element.type = 'button';
  element.setAttribute('aria-pressed',selected);
  element.title = label;
  element.append(...body);
  element.onclick = handler;
  return element;
}
function renderCast() {
  $('cast').style.setProperty('--rivals','3');
  $('cast').dataset.count = 3;
  $('cast').replaceChildren(...[1,0,2].map(i=>{
    const id = stage.seats[i];
    const card = node('div');
    card.classList.toggle('active',i === stage.active);
    card.classList.toggle('empty-seat',id === undefined);
    if (id === undefined) card.append(node('small','Silla libre'));
    else card.append(node('strong',roster[id].name),node('small',roster[id].type));
    return card;
  }));
}
function describeRival(id) {
  const rival = roster[id];
  previewId = id;
  $('voice-preview').hidden = false;
  $('voice-preview').setAttribute('aria-label','Escuchar voz de '+rival.name);
  const art = $('rival-profile-art');
  setPortrait(art,id);
  art.hidden = false;
  $('rival-name').textContent = rival.name+' · '+rival.type;
  $('rival-detail').textContent = rival.description+(rival.teaches ?
    ' En el modo Aprender, te explica antes de preguntar.' : ' En el modo Aprender, te pide que le expliques vos.')+
    (rival.strongLanguage ? ' Lenguaje fuerte.' : '');
}
function setPortrait(portrait,id) {
  portrait.classList.toggle('portrait-unusual',id >= 6);
  portrait.style.setProperty('--column',String(id%3));
  portrait.style.setProperty('--row',String(id >= 6 ? 0 : Math.floor(id/3)));
  portrait.style.setProperty('--character-color','#'+roster[id].cloth.toString(16).padStart(6,'0'));
}
function seatCount() {
  const seats = stage.seats.length;
  return seats ? seats+' de 3' : 'Elegí al menos 1 rival';
}
function renderRoster() {
  $('selection-count').textContent = seatCount();
  $('to-venue').disabled = !stage.seats.length;
  $('roster').classList.toggle('has-picks',stage.seats.length > 0);
  renderSteps();
  $('roster').replaceChildren(...roster.map((ch,id)=>{
    const position = stage.seats.indexOf(id);
    const portrait = node('span');
    portrait.className = 'portrait';
    setPortrait(portrait,id);
    portrait.setAttribute('aria-hidden','true');
    const bio = node('span');
    bio.className = 'rival-bio';
    bio.append(node('strong',ch.name),node('span',ch.type),node('small',ch.description));
    const body = [portrait,bio];
    const tags = node('span');
    tags.className = 'card-tags';
    if (ch.teaches) {
      const tag = node('span','Enseña');
      tag.className = 'teaches-tag';
      tag.title = 'En el modo Aprender, te explica antes de preguntar.';
      tags.append(tag);
    }
    if (ch.strongLanguage) {
      const tag = node('span','Lenguaje fuerte');
      tag.className = 'strong-tag';
      tag.title = 'Te insulta todo el tiempo, en broma.';
      tags.append(tag);
    }
    if (tags.children.length) body.push(tags);
    if (position >= 0) {
      const badge = node('span');
      badge.className = 'pick-number';
      badge.setAttribute('aria-hidden','true');
      badge.append(node('b','✓'),node('span','En la mesa'));
      bio.prepend(badge);
    }
    const choice = button(body,ch.name+(ch.teaches ? ', enseña' : ''),position >= 0,()=>toggleRival(id));
    choice.setAttribute('aria-description',ch.description);
    const describe = ()=>describeRival(id);
    choice.onfocus = describe;
    choice.onpointerenter = describe;
    return choice;
  }));
}
function toggleRival(id) {
  describeRival(id);
  const position = stage.seats.indexOf(id);
  if (position >= 0) stage.seats.splice(position,1);
  else if (stage.seats.length < 3) stage.seats.push(id);
  else {
    $('selection-count').textContent = 'Mesa llena: sacá a uno para sumar otro';
    return;
  }
  renderRoster();
  renderCast();
  $('roster').children[id].focus({preventScroll:true});
}
const stepText = {
  material:['Cargá tus apuntes','Subí el material que querés practicar o arrancá con el ejemplo.'],
  rivals:['Elegí a tus rivales','Tocá un retrato para sumarlo a la mesa, hasta tres. Abajo ves cómo pregunta cada uno.'],
  venue:['Elegí modo y sala','Definí cómo te toman y dónde. La vista previa muestra tu mesa.']
};
const fileLabel = 'Seleccionar archivo';
// Cada paso hecho muestra un ✓ y lo que elegiste. Se puede ir a cualquier paso que ya tenga lo que necesita.
function renderSteps() {
  const notes = !loadingMaterial && Boolean($('material').value.trim());
  const seats = stage.seats.length;
  const label = $('file-label').textContent;
  const done = [notes, notes && seats > 0, false];
  const summary = [label === fileLabel ? 'Texto pegado' : label, seats === 1 ? '1 en la mesa' : seats+' en la mesa', ''];
  const ready = [true, notes, notes && seats > 0];
  const why = ['', 'Primero cargá tus apuntes', notes ? 'Primero elegí al menos un rival' : 'Primero cargá tus apuntes'];
  const active = Object.keys(stepText).indexOf(setupStep);
  $('setup-steps').querySelectorAll('button').forEach((control,i)=>{
    const current = i === active;
    control.disabled = !current && !ready[i];
    control.classList.toggle('done',done[i] && !current);
    control.querySelector('small').textContent = done[i] && !current ? summary[i] : '';
    control.title = control.disabled ? why[i] : '';
    if (current) control.setAttribute('aria-current','step');
    else control.removeAttribute('aria-current');
  });
}
function goToStep(name) {
  if (name === 'material') return setStep(name);
  if (loadingMaterial || !checkNotes()) return setStep('material');
  if (name === 'venue' && !stage.seats.length) return setStep('rivals');
  setStep(name);
}
function roomLabel() {
  $('round-label').textContent = venues[stage.venue].name;
}
function titleText(title,subtitle) {
  $('title').replaceChildren(document.createTextNode(title),node('span','.'));
  $('intro').textContent = subtitle;
}
function setStep(name,{focus=true}={}) {
  if (name !== setupStep) examLaunchVersion++;
  if (name !== 'rivals' && !savedSetup) {
    stopPreview();
    $('voice-preview').textContent = 'Escuchar voz';
  }
  setupStep = name;
  $('layout').dataset.setup = name;
  $('setup').hidden = name !== 'material';
  $('selection').hidden = name !== 'rivals';
  $('venue-panel').hidden = name !== 'venue';
  titleText(...stepText[name]);
  roomLabel();
  $('scene-caption').textContent = name === 'rivals' ? 'Los rivales se suman a medida que los elegís.' : 'Vista previa desde tu silla.';
  renderSteps();
  if (focus) $('title').focus({preventScroll:true});
  if (name === 'venue') {
    renderFocus();
    renderPast();
  }
}
// Para practicar una parte: las unidades, si los apuntes tienen títulos, o si no los temas.
function renderFocus() {
  const sections = [...new Set(sources.map(source=>source.section).filter(Boolean))];
  const by = sections.length > 1 ? 'section' : 'topic';
  const names = by === 'section' ? sections : sources.length > 1 ? sources.map(source=>source.topic) : [];
  const chosen = $('focus').value;
  $('focus').replaceChildren(new Option('Todo el material',''),...names.map(name=>new Option(name,name)));
  $('focus').value = names.includes(chosen) ? chosen : '';
  $('focus').dataset.by = by;
  $('focus-field').hidden = !names.length;
}
function focusPool() {
  const chosen = $('focus').value;
  return chosen ? sources.filter(source=>source[$('focus').dataset.by] === chosen) : sources;
}
const pastText = {incompleta:'te salió incompleta',incorrecta:'te salió mal','sin respuesta':'quedó sin responder'};
function renderPast() {
  const weak = focusPool().filter(isWeak);
  $('past').hidden = !weak.length;
  if (!weak.length) return;
  const [first,second] = weak;
  $('past').textContent = (weak.length === 1 ? 'La última vez «'+first.topic+'» '+pastText[pastOf(first).verdict] :
    'La última vez te costaron «'+first.topic+'» y '+(weak.length === 2 ? '«'+second.topic+'»' : (weak.length-1)+' temas más'))+
    ': la mesa empieza por ahí.';
}
$('focus').onchange = renderPast;
/** Primero lo que te costó, después lo que nunca te preguntaron y al final lo que ya sabías, desde lo más viejo. */
function prioritize(pool) {
  const rank = source=>{
    const past = pastOf(source);
    return !past ? [1,0] : past.verdict === 'correcta' ? [2,past.at] : [0,0];
  };
  return pool.map((source,i)=>({source,i,rank:rank(source)}))
    .sort((a,b)=>a.rank[0]-b.rank[0] || a.rank[1]-b.rank[1] || a.i-b.i)
    .map(({source})=>source);
}
function renderVenues() {
  const chosen = venues[stage.venue];
  $('venues').replaceChildren(...venues.map((venue,i)=>{
    const art = node('span');
    art.className = 'venue-art';
    art.setAttribute('aria-hidden','true');
    const item = button([art,node('strong',venue.name)],venue.name,i===stage.venue,()=>{
      stage.venue = i;
      renderVenues();
      roomLabel();
      $('venues').children[i].focus({preventScroll:true});
    });
    item.style.setProperty('--venue-color',venue.color);
    item.style.setProperty('--column',String(i%3));
    item.style.setProperty('--row',String(Math.floor(i/3)));
    item.setAttribute('aria-description',venue.description);
    return item;
  }));
  $('venue-detail').textContent = chosen.description;
  $('scene').style.setProperty('--venue-color',chosen.color);
  $('scene').dataset.venue = chosen.id;
}
function show(name,title,subtitle,status) {
  examLaunchVersion++;
  for (const id of ['demo','exam','live','quiz','failure','results']) {
    $(id).hidden = id !== name;
    $('step-'+id)?.classList.toggle('current',id === name || (id === 'exam' && ['live','demo','quiz'].includes(name)) || (id === 'results' && name === 'failure'));
  }
  $('step-setup').classList.toggle('current',name==='setup');
  $('layout').dataset.stage = name;
  delete $('layout').dataset.verdict;
  if (name !== 'failure') $('verdict').hidden = true;
  $('setup-steps').hidden = name !== 'setup';
  $('scene-status').textContent = status;
  if (name === 'setup') setStep('material',{focus:false});
  else {
    for (const id of ['setup','selection','venue-panel']) $(id).hidden = true;
    titleText(title,subtitle);
  }
  renderCast();
}
function stopClip() {
  clipVersion++;
  clearTimeout(demoGap);
  clip.onended = clip.onplaying = clip.onpause = clip.onerror = null;
  clip.pause();
  stage.speaking = false;
}
function stopPreview() {
  stopClip();
  stage.active = -1;
  stage.lookAt = -1;
  renderCast();
}
function loadClip(name,started,ended,failed) {
  stopClip();
  const version = clipVersion;
  clip.src = '/audio/'+name+'.mp3';
  clip.muted = !voice;
  clip.onplaying = ()=>{ if (version === clipVersion) started(); };
  clip.onpause = ()=>{ if (version === clipVersion) stage.speaking = false; };
  clip.onended = ()=>{ if (version === clipVersion) ended(); };
  clip.onerror = ()=>{ if (version === clipVersion) failed(); };
  clip.play().catch(()=>{ if (version === clipVersion) failed(); });
}
$('voice-preview').onclick = ()=>{
  if (previewId < 0) return;
  if (!voice) $('sound').click();
  const id = previewId;
  const restore = ()=>{
    stopPreview();
    $('voice-preview').textContent = 'Escuchar voz';
  };
  $('voice-preview').textContent = 'Escuchando…';
  stage.active = stage.seats.indexOf(id);
  renderCast();
  loadClip('rival-'+id,()=>{
    stage.speaking = stage.active >= 0;
    stage.beat++;
  },restore,restore);
};
function renderDemoLine() {
  const line = demoLines[demoIndex];
  if (!line) {
    stopClip();
    stage.active = stage.lookAt = -1;
    renderCast();
    $('demo-speaker').textContent = 'Terminó la demo';
    $('demo-line').textContent = 'Ahora podés probar el mismo tema con tu propia mesa.';
    $('demo-controls').hidden = true;
    $('demo-finished').hidden = false;
    $('demo-note').textContent = 'Elegí tus rivales y respondé con tus palabras.';
    $('round-label').textContent = 'CICLO DEL AGUA';
    $('scene-caption').textContent = 'Terminó la demostración.';
    $('demo-practice').focus({preventScroll:true});
    return;
  }
  const name = line.speaker === null ? 'Estudiante' : roster[line.speaker].name;
  stage.active = stage.seats.indexOf(line.speaker);
  stage.lookAt = stage.seats.indexOf(line.to);
  renderCast();
  $('demo-speaker').textContent = name;
  $('demo-line').textContent = line.text;
  $('round-label').textContent = (demoIndex+1)+' / '+demoLines.length;
  $('scene-caption').textContent = name+' tiene la palabra.';
  $('demo-controls').hidden = false;
  $('demo-finished').hidden = true;
  demoPaused = false;
  $('demo-pause').textContent = 'Pausar';
  $('demo-note').textContent = 'Ejemplo guiado con voces sintéticas.';
  const failed = ()=>{
    if (demoPaused) return;
    demoPaused = true;
    stage.speaking = false;
    $('demo-pause').textContent = 'Reproducir';
    $('demo-note').textContent = 'No se pudo reproducir el audio. Podés seguir con Siguiente.';
  };
  loadClip('demo-'+demoIndex,()=>{
    if (demoPaused) return;
    $('demo-pause').textContent = 'Pausar';
    stage.speaking = stage.active >= 0;
    stage.beat++;
  },()=>{
    stage.speaking = false;
    if (!demoPaused) demoGap = setTimeout(nextDemoLine,350);
  },failed);
}
function nextDemoLine() {
  demoIndex++;
  renderDemoLine();
}
function leaveDemo(practice=false) {
  const setup = savedSetup;
  if (!setup) return;
  savedSetup = null;
  stopPreview();
  stage.seats = setup.seats;
  stage.venue = setup.venue;
  renderRoster();
  renderVenues();
  show('setup','','','VISTA PREVIA');
  if (practice) {
    $('sample').click();
    if (checkNotes()) setStep('rivals');
  } else {
    setStep(setup.step);
    $('watch-demo').focus({preventScroll:true});
  }
}
$('watch-demo').onclick = ()=>{
  savedSetup = {seats:[...stage.seats],venue:stage.venue,step:setupStep};
  stopSpeech();
  stage.seats = [...demoCast];
  stage.venue = venues.findIndex(({id})=>id==='harvard');
  renderVenues();
  demoIndex = 0;
  show('demo','Mirá cómo sería un oral','Una demostración guiada sobre el ciclo del agua.','DEMO DEL ORAL');
  renderDemoLine();
  $('title').focus({preventScroll:true});
};
$('exit-demo').onclick = ()=>leaveDemo();
$('demo-practice').onclick = ()=>leaveDemo(true);
$('demo-replay').onclick = ()=>{
  demoIndex = 0;
  renderDemoLine();
  $('demo-pause').focus({preventScroll:true});
};
$('demo-next').onclick = nextDemoLine;
$('demo-pause').onclick = ()=>{
  if (!demoPaused) {
    demoPaused = true;
    clearTimeout(demoGap);
    clip.pause();
    $('demo-pause').textContent = 'Reanudar';
    return;
  }
  demoPaused = false;
  if (clip.ended) nextDemoLine();
  else clip.play().catch(()=>{
    demoPaused = true;
    $('demo-note').textContent = 'No se pudo reproducir el audio. Podés seguir con Siguiente.';
  });
};
window.addEventListener('pagehide',stopClip);
function stopSpeech() {
  speechId++;
  clearTimeout(timer);
  utterance = undefined;
  stage.speaking = false;
  window.speechSynthesis?.cancel();
  player.stop();
}
$('voice-audio').onplaying = ()=>{
  stage.speaking = true;
  stage.beat++;
};
$('voice-audio').onpause = $('voice-audio').onended = ()=>{ stage.speaking = false; };
// Partes de la lectura, cortadas entre frases: la primera es corta para que la voz empiece antes.
function speechParts(text) {
  const parts = [];
  let current = '';
  for (const sentence of text.match(/[^]*?[.!?…]+["»”)]*(?:\s+|$)|[^]+$/g) || []) {
    if (current && (current+sentence).length > (parts.length ? 500 : 160)) {
      parts.push(current.trim());
      current = '';
    }
    current += sentence;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}
async function synthesize(character,text) {
  const response = await fetch('/tts',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({profile:profileId,character,text})
  });
  if (!response.ok) throw Error((await response.json().catch(()=>null))?.error || 'No se pudo generar la voz.');
  return response.blob();
}
async function speak() {
  stopSpeech();
  stage.beat++;
  if (!voice || !speech?.text) return;
  const ch = speech.ch, text = speech.text.slice(0,2400);
  if (serverPiece('tts') && !ttsFailed) {
    const id = speechId, character = roster.indexOf(ch), parts = speechParts(text);
    try {
      await player.play(parts.map(part=>({key:profileId+'|'+character+'|'+part,load:()=>synthesize(character,part)})),()=>id === speechId);
      return;
    } catch (error) {
      if (id !== speechId) return;
      if (error.name === 'NotAllowedError') {
        $('exam-status').textContent = 'Tocá «Escuchar de nuevo» para oír al profe.';
        return;
      }
      ttsFailed = true;
      $('exam-status').textContent = error.message+' Uso la voz del navegador.';
      // Sigue desde la parte que no se pudo leer.
      browserSpeak(ch,parts.slice(player.position).join(' '));
      return;
    }
  }
  browserSpeak(ch,text);
}
function browserSpeak(ch,text) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  const line = new SpeechSynthesisUtterance(text);
  utterance = line;
  line.lang = 'es-AR';
  const voices = speechSynthesis.getVoices().filter(v=>v.lang.startsWith('es'));
  line.voice = voices[roster.indexOf(ch)%voices.length] || null;
  line.rate = ch.rate;
  line.pitch = ch.pitch;
  line.onstart = ()=>{ if (utterance===line) stage.speaking = true; };
  line.onboundary = ()=>{ if (utterance===line) stage.beat++; };
  line.onend = line.onerror = ()=>{ if (utterance===line) stopSpeech(); };
  timer = setTimeout(()=>{ if (utterance===line) stopSpeech(); },35000);
  speechSynthesis.speak(line);
}
const verdictText = {correcta:'Correcta',incompleta:'Incompleta',incorrecta:'Incorrecta','sin respuesta':'Sin respuesta'};
// Sin IA, el veredicto sale de las palabras en común con los apuntes, y se dice así.
const matchText = {correcta:'Coincide con los apuntes',incompleta:'Coincide en parte',incorrecta:'Coincide poco','sin respuesta':'Sin respuesta'};
const verdictLabel = evaluation=>(evaluation.by === 'ia' ? verdictText : matchText)[evaluation.verdict];
function renderAssessment(evaluation) {
  const box = $('assessment');
  box.hidden = !evaluation;
  if (!evaluation) return;
  const chip = node('span',verdictLabel(evaluation));
  chip.className = 'verdict-chip';
  chip.dataset.verdict = evaluation.verdict;
  box.replaceChildren(chip,...(evaluation.missing ? [node('span','Te faltó: '+evaluation.missing)] : []));
}
// Respuesta: se escribe o se dicta. Devolución: se lee la corrección y se sigue.
function examStep(step) {
  const feedback = step === 'feedback';
  $('exam').dataset.step = step;
  $('source').hidden = true;
  for (const id of ['answer-label','answer','answer-actions','pass']) $(id).hidden = feedback;
  $('feedback-actions').hidden = !feedback;
  $('hint-button').hidden = feedback || mode === 'rendir';
  $('hint').hidden = true;
  $('hint-button').setAttribute('aria-expanded','false');
}
function openTurn() {
  const {ch,question,slot,followUp,explanation,assessment} = questions[turn];
  const reaction = followUp ? questions[turn].reaction : questions[turn].stall;
  examStep('answer');
  stage.active = slot;
  const role = followUp ? 'Repregunta' : explanation ? (ch.teaches ? 'Explica' : 'Te consulta') : ch.type;
  $('speaker').textContent = ch.name + ' · ' + role;
  $('question').textContent = question;
  $('round-label').textContent = 'PREGUNTA '+(turn+1)+' / '+questions.length;
  $('scene-caption').textContent = ch.name + ' tiene la palabra.';
  $('answer').value = '';
  $('exam-status').textContent = '';
  renderAssessment(mode === 'rendir' ? null : assessment);
  $('reaction').hidden = !reaction;
  $('reaction').textContent = reaction || '';
  $('explanation').hidden = !explanation;
  $('explanation').textContent = explanation || '';
  $('explanation').scrollTop = 0;
  renderCast();
  // Cada personaje lee lo suyo con su voz, salvo que la voz esté silenciada.
  speech = {ch,text:[reaction,explanation,question].filter(Boolean).join(' ')};
  if (voice) speak();
}
/** La corrección o devolución de una respuesta, antes de pasar al siguiente fragmento. */
function showFeedback(item,answer) {
  examStep('feedback');
  stage.active = item.slot;
  $('speaker').textContent = item.ch.name+' · '+(mode === 'aprender' ? 'Corrección' : 'Devolución');
  renderAssessment(answer.evaluation);
  $('reaction').hidden = true;
  $('explanation').hidden = true;
  $('question').textContent = answer.feedback;
  // De dónde sale la corrección: el fragmento de la pregunta y, si la búsqueda encontró otro, ese también.
  $('source-text').textContent = ['«'+item.source.quote+'»',...consultedPages(item,answer).slice(0,1).map(page=>page.text)].join('\n\n');
  $('source').open = false;
  $('source').hidden = false;
  $('exam-status').textContent = questions[turn] ? '' : 'Era la última pregunta.';
  $('next').textContent = questions[turn] ? 'Seguir' : 'Ver la devolución';
  renderCast();
  speech = {ch:item.ch,text:answer.feedback};
  if (voice) speak();
  $('next').focus({preventScroll:true});
  // Mientras leés la corrección, la mesa ya prepara la pregunta siguiente.
  const next = questions[turn];
  if (next) next.opening ||= requestTurn(next,'apertura');
}
function stopMic() {
  recordingRequest++;
  recorder.cancel();
  $('mic').disabled = busy;
  const session = mic;
  mic = undefined;
  session?.abort();
  resetMicButton();
}
function resetOutcome() {
  clearTimeout(verdictTimer);
  consecutiveStalls = 0;
  examFailure = null;
}
function recordAttempt(value,passed=false) {
  const id = stage.seats[stage.active];
  const kind = classifyAnswer(value,{passed,examiner:roster[id]?.name});
  consecutiveStalls = kind === 'stuck' ? consecutiveStalls+1 : 0;
  return {
    firstStall:kind === 'stuck' && consecutiveStalls === 1,
    failure:kind === 'insult' ? 'insult' : consecutiveStalls >= stuckLimit ? 'stuck' : null
  };
}
function revealFailure() {
  if (!examFailure || !$('verdict').hidden) return;
  clearTimeout(verdictTimer);
  stopClip();
  $('layout').dataset.verdict = 'revealed';
  $('verdict').hidden = false;
  $('failure-reason').hidden = false;
  $('failure-actions').hidden = false;
  $('skip-verdict').hidden = true;
  $('round-label').textContent = 'DESAPROBADO';
  $('failure-title').focus({preventScroll:true});
}
function closeExam(reason,examMode) {
  const id = stage.seats[stage.active];
  const ch = roster[id];
  const cause = reason === 'insult' ? 'El oral se cerró por un insulto directo.' : 'Quedaste sin responder dos veces seguidas.';
  examFailure = {mode:examMode,cause};
  stopMic();
  stopSpeech();
  speech = null;
  liveCall?.close();
  liveCall = undefined;
  liveNotes = '';
  show('failure','La mesa se cierra','Escuchá la devolución final.','EXAMEN INTERRUMPIDO');
  $('round-label').textContent = ch.name;
  $('scene-caption').textContent = ch.name+' cierra la mesa.';
  $('failure-speaker').textContent = ch.name;
  $('failure-line').textContent = closingLines[id][reason];
  $('failure-reason').textContent = cause;
  $('failure-title').tabIndex = -1;
  $('verdict').hidden = true;
  $('failure-reason').hidden = true;
  $('failure-actions').hidden = true;
  $('skip-verdict').hidden = false;
  const began = ()=>{
    stage.speaking = true;
    stage.beat++;
  };
  verdictTimer = setTimeout(revealFailure,7500);
  if (voice) loadClip('close-'+id+'-'+reason,began,revealFailure,revealFailure);
  else {
    clearTimeout(verdictTimer);
    verdictTimer = setTimeout(revealFailure,1400);
  }
  $('title').focus({preventScroll:true});
}
$('skip-verdict').onclick = revealFailure;
$('failure-review').onclick = ()=>{
  const failure = examFailure;
  if (!failure) return;
  if (failure.mode === 'live') endLive();
  else finish();
  titleText('Desaprobado',failure.cause);
  $('scene-status').textContent = 'EXAMEN INTERRUMPIDO';
  $('title').focus({preventScroll:true});
};
$('retry-exam').onclick = ()=>{
  if (!examFailure) return;
  const id = examFailure.mode === 'live' ? 'start-live' : 'start';
  stopClip();
  $(id).click();
};
const score = {correcta:1,incompleta:.5,incorrecta:0,'sin respuesta':0};
function topicResults(done) {
  const topics = new Map();
  for (const {item,answer} of done) {
    const entry = topics.get(item.source.topic) || {topic:item.source.topic,ok:true,missing:new Set()};
    if (answer.evaluation.verdict !== 'correcta') entry.ok = false;
    if (answer.evaluation.missing) entry.missing.add(answer.evaluation.missing);
    topics.set(item.source.topic,entry);
  }
  return [...topics.values()];
}
function localSummary(done,topics) {
  const good = done.filter(({answer})=>answer.evaluation.verdict === 'correcta').length;
  const comment = !done.some(({answer})=>answer.value) ? 'No llegaste a responder. Probá de nuevo, aunque sea con lo que recuerdes.' :
    good === done.length ? 'Respondiste bien todas las preguntas.' :
    good ? 'Respondiste bien '+good+' de '+done.length+' preguntas. Repasá los temas marcados antes de la próxima mesa.' :
    'Todavía no respondiste bien ninguna pregunta. Volvé a los apuntes y probá el modo Aprender.';
  const suggestions = topics.filter(topic=>!topic.ok).slice(0,3).map(topic=>topic.missing.size ?
    'Repasá «'+topic.topic+'»: te faltó '+[...topic.missing].map(term=>'«'+term+'»').join(', ')+'.' :
    'Explicá «'+topic.topic+'» en voz alta, sin mirar los apuntes.');
  return {comment,suggestions};
}
async function requestSummary(done) {
  try {
    const response = await fetch('/ai/summary',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({profile:profileId,mode,items:done.map(({item,answer})=>({
        character:roster.indexOf(item.ch),topic:item.source.topic,question:item.question,
        answer:answer.value,verdict:answer.evaluation.verdict,missing:answer.evaluation.missing
      }))})
    });
    if (!response.ok) throw Error('IA no disponible');
    return await response.json();
  } catch {
    return null;
  }
}
// La devolución va completa en un solo recorrido: primero el resumen, después cada pregunta.
function reviewSummary({comment,suggestions},topics) {
  const section = node('section');
  section.className = 'review-summary';
  section.append(node('h3','Comentario de la mesa'),node('p',comment));
  const good = topics.filter(topic=>topic.ok).map(topic=>topic.topic);
  const weak = topics.filter(topic=>!topic.ok).map(topic=>topic.topic);
  const groups = [['Dominaste',good,'good'],['Para repasar',weak,'weak']].filter(([,list])=>list.length);
  if (groups.length) {
    const columns = node('div');
    columns.className = 'review-topics';
    columns.append(...groups.map(([label,list,kind])=>{
      const group = node('div');
      const items = node('ul');
      items.className = 'topic-chips';
      items.dataset.kind = kind;
      items.append(...list.map(topic=>node('li',topic)));
      group.append(node('h4',label),items);
      return group;
    }));
    section.append(columns);
  }
  if (suggestions.length) {
    const list = node('ul');
    list.className = 'review-suggestions';
    list.append(...suggestions.map(item=>node('li',item)));
    section.append(node('h4','Sugerencias'),list);
  }
  return section;
}
function reviewAnswer({item,answer},index) {
  const {evaluation} = answer;
  const card = node('li');
  card.className = 'review-item';
  const header = node('header');
  const chip = node('span',verdictLabel(evaluation));
  chip.className = 'verdict-chip';
  chip.dataset.verdict = evaluation.verdict;
  header.append(node('span',String(index+1)),node('strong',item.ch.name),chip);
  header.firstChild.className = 'review-number';
  card.append(header);
  if (item.explanation) {
    const explanation = node('p',item.explanation);
    explanation.className = 'review-explanation';
    card.append(explanation);
  }
  const question = node('p',item.question);
  question.className = 'review-question';
  card.append(question);
  const reply = node('div');
  reply.className = 'review-answer';
  reply.append(node('span','Tu respuesta'+(answer.usedHint ? ' · con pista' : '')),node('p',answer.value || 'Sin respuesta.'));
  card.append(reply);
  const verdict = node('div');
  verdict.className = 'review-evaluation';
  if (answer.feedback) verdict.append(node('p',answer.feedback));
  if (evaluation.missing) verdict.append(node('p','Te faltó: '+evaluation.missing));
  if (evaluation.criteria?.length) {
    const criteria = node('ul');
    criteria.className = 'review-criteria';
    criteria.append(...evaluation.criteria.map((met,i)=>{
      const entry = node('li',item.ch.rubric[i]);
      entry.dataset.met = String(Boolean(met));
      return entry;
    }));
    verdict.append(criteria);
  }
  if (!verdict.childElementCount) verdict.append(node('p','Pasaste la pregunta.'));
  card.append(verdict);
  const source = node('details');
  source.className = 'review-source';
  const consulted = consultedPages(item,answer);
  source.append(node('summary','Según tus apuntes'),node('blockquote',item.source.quote),
    ...(consulted.length ? [node('p','También consultó:'),...consulted.map(page=>node('blockquote',page.text))] : []));
  card.append(source);
  return card;
}
function renderReview(summary,topics,done) {
  const box = $('review');
  const scroll = box.scrollTop;
  const answers = node('ol');
  answers.className = 'review-answers';
  answers.append(...done.map(reviewAnswer));
  box.replaceChildren(reviewSummary(summary,topics),...(done.length ? [node('h3','Tus respuestas'),answers] : []));
  box.scrollTop = scroll;
}
// La transcripción de la voz en vivo, como una conversación.
function renderTranscript(history) {
  const list = node('ol');
  list.className = 'review-transcript';
  list.append(...history.map(({speaker,text})=>{
    const line = node('li');
    line.append(node('strong',speaker),node('p',text));
    return line;
  }));
  $('review').replaceChildren(...(history.length ? [list] : []));
  $('review').scrollTop = 0;
}
// Hasta dos fragmentos más que encontró la búsqueda en los apuntes.
function consultedPages(item,answer) {
  const sources = answer.sources?.length ? answer.sources : item.sources || [];
  const start = item.source.quote.slice(0,60);
  return sources.filter(source=>!source.text.includes(start)).slice(0,2).map(({text})=>({
    label:'Fragmento que consultó la mesa',
    text:'«'+(text.length > 240 ? text.slice(0,text.lastIndexOf(' ',240)).trim()+'…' : text)+'»'
  }));
}
function saveProgress(done) {
  const now = Date.now(), seen = new Map();
  for (const {item,answer} of done) {
    const key = item.source.topic.toLowerCase(), {verdict} = answer.evaluation;
    const before = seen.get(key);
    seen.set(key,before && score[before] <= score[verdict] ? before : verdict);
  }
  for (const [key,verdict] of seen) progress[key] = {verdict,at:now};
  // Los 500 temas más recientes alcanzan para varias materias.
  progress = Object.fromEntries(Object.entries(progress).sort((a,b)=>b[1].at-a[1].at).slice(0,500));
  save(progressKey,progress);
}
async function finish() {
  stopMic();
  stopSpeech();
  speech = null;
  stage.active = -1;
  renderCast();
  const [title,subtitle,sceneStatus,eyebrow,heading] = modes[mode].results;
  show('results',title,subtitle,sceneStatus);
  $('result-eyebrow').textContent = eyebrow;
  $('result-title').textContent = heading;
  $('round-label').textContent = 'DEVOLUCIÓN';
  $('scene-caption').textContent = mode === 'aprender' ? 'La mesa cerró la clase.' : 'La mesa cerró el examen.';
  const done = questions.slice(0,answers.length).map((item,i)=>({item,answer:answers[i]}));
  const topics = topicResults(done);
  saveProgress(done);
  weakTopics = topics.filter(topic=>!topic.ok).map(topic=>topic.topic);
  $('review-weak').hidden = !weakTopics.length;
  const answered = done.filter(({answer})=>answer.value).length;
  // Nota orientativa: promedio de los veredictos, con correcta 1 e incompleta ½.
  const points = done.reduce((sum,{answer})=>sum+score[answer.evaluation.verdict],0);
  const grade = done.length ? Math.max(1,Math.round(10*points/done.length)) : 0;
  $('result-grade').hidden = mode !== 'rendir' || !done.length;
  $('result-grade').replaceChildren(document.createTextNode(String(grade)),node('small','/10'),node('span','Nota orientativa'));
  const byRules = done.some(({answer})=>answer.value && answer.evaluation.by !== 'ia');
  const base = answered+(answered === 1 ? ' respuesta' : ' respuestas')+' sobre '+topics.length+(topics.length === 1 ? ' tema.' : ' temas.')+
    (byRules ? ' Sin IA, la evaluación compara tus palabras con las de tus apuntes.' : '');
  $('result-summary').textContent = base;
  const version = ++summaryVersion;
  // Cuando llega el comentario de la IA, se reemplaza sin mover lo que se está leyendo.
  const render = summary=>renderReview(summary,topics,done);
  // Quien preside la mesa, en la primera silla, lee el comentario.
  const read = ({comment,suggestions})=>{
    stage.active = 0;
    renderCast();
    const note = mode === 'rendir' && done.length ? 'Tu nota orientativa es '+grade+'.' : '';
    speech = {ch:roster[stage.seats[0]],text:[note,comment,...suggestions].filter(Boolean).join(' ')};
    if (voice) speak();
  };
  const local = localSummary(done,topics);
  $('review').scrollTop = 0;
  render(local);
  if (!usesAi() || !answered) {
    read(local);
    return;
  }
  $('result-summary').textContent = base+' La mesa está escribiendo su comentario…';
  const summary = await requestSummary(done);
  if (version !== summaryVersion || $('results').hidden) return;
  $('result-summary').textContent = base;
  if (summary) render(summary);
  read(summary || local);
}
$('setup-steps').querySelectorAll('button').forEach(control=>{
  control.onclick = ()=>goToStep(control.dataset.go);
});
$('to-rivals').onclick = ()=>{
  if (!loadingMaterial && checkNotes()) setStep('rivals');
};
$('back-material').onclick = ()=>setStep('material');
$('back-rivals').onclick = ()=>setStep('rivals');
$('to-venue').onclick = ()=>{
  if (!stage.seats.length) return;
  setStep('venue');
};
$('voice-help').onclick = ()=>$('voice-dialog').showModal();
function relatedNotes(source,answer = '') {
  const query = new Set(words(source.topic+' '+answer));
  const nearby = sources.filter(item=>item!==source).map(item=>({
    item, score:item.keys.filter(word=>query.has(word)).length
  })).sort((a,b)=>b.score-a.score).slice(0,12).map(({item})=>item.quote);
  return [source.quote,...nearby].join('\n');
}
async function requestTurn(item,phase,answer = '') {
  if (!usesAi()) return null;
  try {
    const response = await fetch('/ai/turn',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        profile:profileId, mode, phase, character:roster.indexOf(item.ch),
        topic:item.source.topic, passage:item.source.quote,
        notes:relatedNotes(item.source,answer),
        history:answers.map((entry,i)=>({teacher:questions[i].ch.name,question:questions[i].question,answer:entry.value})),
        question:item.question || '', answer, collection:collection || undefined
      })
    });
    if (!response.ok) throw Error('IA no disponible');
    return await response.json();
  } catch {
    aiFailed = true;
    updateMode();
    return null;
  }
}
// La palabra tal como aparece en los apuntes, para una clave normalizada.
function termFor(source,key) {
  return key ? source.quote.match(/\p{L}+/gu)?.find(word=>words(word)[0]===key) : undefined;
}
function localFollowUp(item,value,matches) {
  const topic = '«'+item.source.topic+'»';
  if (!value) return 'Probemos por otro lado. ¿Qué idea básica podés contarme sobre '+topic+'?';
  const parts = value.split(/\s+/);
  const excerpt = parts.slice(0,18).join(' ').replace(/[.!?]+$/,'');
  const missing = item.source.keys.find(word=>!matches.includes(word));
  const lead = 'Dijiste «'+excerpt+(parts.length>18 ? '…»' : '»')+'. ';
  const filler = item.ch.filler();
  return (filler ? filler+' ' : '') + lead + item.ch.followUp(topic,termFor(item.source,missing));
}
// Sin IA: cuántas de las primeras palabras clave del fragmento usó la respuesta.
function localEvaluation(item,matches) {
  const keys = item.source.keys.slice(0,8);
  const ratio = keys.filter(key=>matches.includes(key)).length/Math.min(keys.length,5);
  const verdict = ratio >= .6 ? 'correcta' : ratio >= .25 ? 'incompleta' : 'incorrecta';
  const missing = verdict === 'correcta' ? '' : termFor(item.source,keys.find(key=>!matches.includes(key))) || '';
  return {verdict,missing,by:'reglas'};
}
function evaluate(item,value,matches,outcome) {
  if (!value) return {verdict:'sin respuesta',missing:'',by:'reglas'};
  return outcome?.evaluation ? {...outcome.evaluation,by:'ia'} : localEvaluation(item,matches);
}
function localFeedback(item,{verdict,missing}) {
  const topic = '«'+item.source.topic+'»';
  const text = verdict === 'correcta' ? 'Bien: tu respuesta usa las ideas de tus apuntes sobre '+topic+'.' :
    verdict === 'incompleta' ? 'Vas bien, pero te faltó '+(missing ? '«'+missing+'»' : 'una parte de la idea')+'.' :
    'Revisá '+topic+': tu respuesta casi no coincide con tus apuntes.';
  // En el modo Aprender, la corrección vuelve a la idea correcta.
  return mode === 'aprender' && verdict !== 'correcta' ? text+' Tus apuntes dicen: «'+item.source.quote+'»' : text;
}
function localHint(item) {
  const said = item.followUp ? answers.at(-1)?.matches || [] : [];
  const keys = item.source.keys.slice(0,8).filter(key=>!said.includes(key));
  const terms = [...new Set(keys.map(key=>termFor(item.source,key)).filter(Boolean))].slice(0,2);
  return terms.length ? 'Pensá en '+terms.map(term=>'«'+term+'»').join(' y ')+'.' : 'Volvé a la idea central de «'+item.source.topic+'».';
}
function applyOpening(item,opening) {
  item.question = opening?.question || item.ch.ask(item.source.topic);
  item.hint = opening?.hint || '';
  item.sources = opening?.sources || [];
  if (mode === 'aprender') item.explanation = opening?.explanation || item.ch.intro+' «'+item.source.quote+'»';
}
/** Abre el turno siguiente, que empieza con un fragmento nuevo, o cierra la mesa. */
async function advance() {
  const next = questions[turn];
  if (!next) {
    finish();
    return;
  }
  setBusy(true,usesAi() ? next.ch.name+' está preparando '+(mode === 'aprender' ? 'la explicación…' : 'la pregunta…') : '');
  try {
    applyOpening(next,await (next.opening || requestTurn(next,'apertura')));
    openTurn();
  } finally {
    setBusy(false);
    if (aiFailed && !$('exam').hidden) $('exam-status').textContent = 'Se cortó la IA. Seguimos con repreguntas locales.';
  }
}
async function submit(passed) {
  if (busy) return;
  const value = passed ? '' : $('answer').value.trim();
  if (!value && !passed) {
    $('exam-status').textContent = 'Escribí, dictá o pasá la pregunta.';
    return;
  }
  stopMic();
  stopSpeech();
  const item = questions[turn];
  const said = new Set(words(value));
  const matches = item.source.keys.filter(word=>said.has(word));
  const attempt = recordAttempt(value,passed);
  if (attempt.failure) {
    const insult = attempt.failure === 'insult';
    answers.push({value,matches,usedHint:Boolean(item.hintShown),sources:[],
      feedback:insult ? 'Se cerró la mesa por un insulto directo.' : 'Segunda pregunta seguida sin respuesta.',
      evaluation:{verdict:insult ? 'incorrecta' : 'sin respuesta',missing:'',by:'reglas'}});
    turn++;
    closeExam(attempt.failure,'text');
    return;
  }
  const next = questions[turn+1];
  const willFollow = next?.followUp;
  let showCorrection = false;
  setBusy(true,usesAi() ? item.ch.name+' está pensando…' : '');
  try {
    const outcome = willFollow || value ? await requestTurn(item,willFollow ? 'repregunta' : 'devolución',value) : null;
    const evaluation = evaluate(item,value,matches,outcome);
    const feedback = value ? outcome?.feedback || localFeedback(item,evaluation) : '';
    answers.push({value,matches,feedback,evaluation,usedHint:Boolean(item.hintShown),sources:outcome?.sources || []});
    turn++;
    // La primera traba da otra oportunidad: lo dice quien pregunta después.
    if (attempt.firstStall && next) next.stall = 'Tomate un momento. Probá explicar algo básico antes de pasar otra vez.';
    if (willFollow) {
      next.question = outcome?.question || localFollowUp(item,value,matches);
      next.hint = outcome?.hint || '';
      // En el modo Rendir, la devolución espera al final.
      next.reaction = [mode === 'rendir' ? '' : feedback,next.stall].filter(Boolean).join(' ');
      next.assessment = mode === 'rendir' || !value ? null : evaluation;
      openTurn();
    } else showCorrection = mode !== 'rendir' && Boolean(value);
  } finally {
    setBusy(false);
    if (aiFailed && !$('exam').hidden) $('exam-status').textContent = 'Se cortó la IA. Seguimos con repreguntas locales.';
  }
  if (showCorrection) showFeedback(item,answers.at(-1));
  else if (!willFollow) advance();
}
$('hint-button').onclick = ()=>{
  const item = questions[turn];
  if (!item) return;
  item.hint ||= localHint(item);
  item.hintShown = true;
  const open = $('hint').hidden;
  $('hint').hidden = !open;
  $('hint').textContent = item.hint;
  $('hint-button').setAttribute('aria-expanded',String(open));
};
$('next').onclick = ()=>advance();
/** El estado de los apuntes: rojo si hay que hacer algo, verde si quedó listo. */
function setupStatus(text,tone = '') {
  $('setup-status').textContent = text;
  $('setup-status').dataset.tone = tone;
}
function setMaterial(value,label) {
  $('allow-cloud-index').checked = false;
  $('material').value = value.slice(0,200000);
  $('file-label').textContent = label;
  setupStatus('Material listo.','ok');
  const topics = extract($('material').value).length;
  renderUpload(topics ? (topics === 1 ? '1 tema' : topics+' temas')+' · tocá para cambiar el archivo' : '');
}
/** La tarjeta de carga muestra si ya hay material: un ✓, el nombre y cuántos temas encontró. */
function renderUpload(loaded = '') {
  $('upload').classList.toggle('loaded',Boolean(loaded));
  $('upload-icon').textContent = loaded ? '✓' : '↥';
  $('file-hint').textContent = loaded || 'PDF, TXT o Markdown · hasta 10 MB';
  $('sample-line').hidden = Boolean(loaded);
  if (!loaded) $('file-label').textContent = fileLabel;
  renderSteps();
}
$('sample').onclick = ()=>{
  uploadVersion++;
  loadingMaterial = false;
  $('to-rivals').disabled = false;
  setMaterial(example,'Ejemplo · Ciclo del agua');
};
$('material').oninput = ()=>{
  $('allow-cloud-index').checked = false;
  uploadVersion++;
  loadingMaterial = false;
  $('to-rivals').disabled = false;
  setupStatus('');
  renderUpload();
};
$('upload').onclick = ()=>$('file').click();
$('file').onchange = async()=>{
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  const version = ++uploadVersion;
  loadingMaterial = true;
  $('to-rivals').disabled = true;
  setupStatus('Leyendo material…');
  renderSteps();
  try {
    if (file.size > 10_000_000) throw Error('El archivo supera los 10 MB.');
    let value;
    if (/\.pdf$/i.test(file.name)) {
      const response = await fetch('/pdf',{method:'POST',headers:{'Content-Type':'application/pdf'},body:file});
      if (!response.ok) throw Error((await response.json().catch(()=>null))?.error || 'No pude leer ese PDF.');
      value = await response.text();
    } else if (/\.(txt|md)$/i.test(file.name)) value = await file.text();
    else throw Error('Elegí un PDF, TXT o MD.');
    if (!value.trim()) throw Error('El archivo está vacío.');
    if (version === uploadVersion) setMaterial(value,file.name);
  } catch (error) {
    if (version === uploadVersion) setupStatus(error.message,'error');
  } finally {
    if (version === uploadVersion) {
      loadingMaterial = false;
      $('to-rivals').disabled = false;
      renderSteps();
    }
  }
};
function checkNotes() {
  sources = extract($('material').value);
  if (!sources.length) {
    setupStatus('Agregá material con contenido o probá el ejemplo.','error');
    return false;
  }
  save(notesKey,{text:$('material').value,label:$('file-label').textContent});
  return true;
}
function renderSaved() {
  $('saved').hidden = !localStorage.getItem(notesKey) && !localStorage.getItem(progressKey);
}
$('forget').onclick = ()=>{
  $('allow-cloud-index').checked = false;
  localStorage.removeItem(notesKey);
  localStorage.removeItem(progressKey);
  progress = {};
  $('material').value = '';
  renderUpload();
  setupStatus('Se borraron los apuntes y el progreso de este navegador.','ok');
  renderSaved();
};
// Borrar los índices está en Configuración: el aviso va en el estado del diálogo.
function indexStatus(text,tone = '') {
  $('settings-status').textContent = text;
  $('settings-status').dataset.tone = tone;
}
$('clear-index').onclick = async()=>{
  const button = $('clear-index');
  button.disabled = true;
  indexStatus('Borrando los índices locales…');
  try {
    const response = await fetch('/rag/index',{method:'DELETE'});
    if (!response.ok) throw Error();
    collection = null;
    indexStatus('Se borraron todos los índices de apuntes del servicio local.','ok');
  } catch {
    indexStatus('No se pudieron borrar los índices. Verificá que el servicio local esté activo y volvé a intentar.','error');
  } finally {
    button.disabled = false;
  }
};
function restoreNotes() {
  const saved = readSaved(notesKey);
  if (typeof saved?.text !== 'string' || !saved.text.trim()) return;
  setMaterial(saved.text,saved.label && saved.label !== fileLabel ? saved.label : 'Tus apuntes');
  setupStatus('Seguís con los apuntes de la última vez.','ok');
}
function prepareNotes() {
  if (!checkNotes()) {
    setStep('material');
    return false;
  }
  if (!stage.seats.length) {
    setStep('rivals');
    return false;
  }
  return true;
}
function liveState(text,speaking = false) {
  $('live-status').textContent = text;
  if (speaking && !stage.speaking) stage.beat++;
  stage.speaking = speaking;
}
function switchLive(slot) {
  if (!liveCall) return;
  const id = stage.seats[slot];
  const ch = roster[id];
  stage.active = slot;
  renderCast();
  $('live-speaker').textContent = ch.name;
  $('scene-caption').textContent = ch.name + ' tiene la palabra.';
  $('live-caption').textContent = '';
  $('enable-audio').hidden = true;
  liveState('Conectando con '+ch.name+'…');
  $('live-rivals').replaceChildren(...stage.seats.map((rival,i)=>{
    const choice = button([node('span',roster[rival].name)],roster[rival].name,i===slot,()=>switchLive(i));
    choice.className = 'secondary';
    choice.disabled = i===slot;
    return choice;
  }));
  liveCall.connect({character:id,mode,notes:liveNotes,history:liveHistory.slice(-16)});
}
$('start-live').onclick = ()=>{
  if (status?.live?.available !== true || !prepareNotes()) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    setupStatus('Este navegador no admite llamadas con micrófono.','error');
    return;
  }
  resetOutcome();
  stopSpeech();
  liveNotes = $('focus').value ? focusPool().map(source=>source.quote).join('\n') : $('material').value;
  liveHistory = [];
  $('live-audio').muted = !voice;
  $('live-mic').disabled = false;
  $('live-mic').setAttribute('aria-pressed','false');
  $('live-mic').textContent = 'Silenciar micrófono';
  liveCall = new LiveCall($('live-audio'),{
    onState:(text,speaking,blocked)=>{
      if (blocked) $('enable-audio').hidden = false;
      liveState(text,speaking);
    },
    onCaption:text=>{ $('live-caption').textContent = text.length > 215 ? '… '+text.slice(-215).replace(/^\S+\s*/,'') : text; },
    onLine:(role,text)=>{
      if (!text?.trim()) return;
      const speaker = role === 'teacher' ? roster[stage.seats[stage.active]].name : 'Vos';
      liveHistory.push({speaker,text});
      if (role === 'student') {
        const attempt = recordAttempt(text);
        if (attempt.failure) closeExam(attempt.failure,'live');
      }
    },
    onError:message=>{
      liveState(message);
      $('live-mic').disabled = true;
      $('live-rivals').children[stage.active].disabled = false;
    }
  });
  const [title,,sceneStatus] = modes[mode].exam;
  show('live',title,'El profe te escucha por el micrófono y responde en el momento.',sceneStatus.replace('EN CURSO','EN VIVO'));
  $('round-label').textContent = 'MICRÓFONO';
  switchLive(0);
  $('title').focus({preventScroll:true});
};
$('enable-audio').onclick = async()=>{
  try {
    if (!voice) $('sound').click();
    await $('live-audio').play();
    $('enable-audio').hidden = true;
  } catch {
    liveState('El navegador sigue bloqueando el audio.');
  }
};
$('live-mic').onclick = ()=>{
  if (!liveCall) return;
  const mute = !liveCall.muted;
  liveCall.setMicMuted(mute);
  $('live-mic').setAttribute('aria-pressed',mute);
  $('live-mic').textContent = mute ? 'Reactivar micrófono' : 'Silenciar micrófono';
  $('round-label').textContent = mute ? 'MICRÓFONO SILENCIADO' : 'MICRÓFONO';
};
function endLive() {
  liveCall?.close();
  liveCall = undefined;
  liveNotes = '';
  stage.active = -1;
  stage.speaking = false;
  renderCast();
  const [title,,sceneStatus] = modes[mode].results;
  show('results',title,'Podés revisar lo que se habló en la llamada.',sceneStatus);
  summaryVersion++;
  speech = null;
  $('review-weak').hidden = true;
  $('result-eyebrow').textContent = 'VOZ EN VIVO';
  $('result-title').textContent = 'Terminó la charla';
  $('result-grade').hidden = true;
  $('round-label').textContent = 'REGISTRO DE LA CHARLA';
  $('scene-caption').textContent = mode === 'aprender' ? 'La mesa cerró la clase.' : 'La mesa cerró el examen.';
  $('result-summary').textContent = liveHistory.length ? 'La transcripción se genera durante la llamada.' : 'La sesión terminó sin una transcripción.';
  renderTranscript(liveHistory);
  liveHistory = [];
  $('title').focus({preventScroll:true});
}
$('end-live').onclick = endLive;
window.addEventListener('pagehide',()=>liveCall?.close());
// Cada fragmento sale una sola vez: con pocos fragmentos, preguntan menos rivales.
function buildQuestions(pool) {
  const perRival = mode === 'aprender' ? 2 : 1;
  return stage.seats.slice(0,Math.ceil(pool.length/perRival)).flatMap((id,slot)=>{
    const ch = roster[id];
    // Aprender: dos fragmentos por personaje, cada uno con su explicación y su corrección.
    if (mode === 'aprender') return pool.slice(slot*2,slot*2+2).map(source=>({slot,ch,source,question:''}));
    const source = pool[slot];
    return [{slot,ch,source,question:''},{slot,ch,source,question:'',followUp:true}];
  });
}
async function startExam(pool,trigger) {
  trigger.disabled = true;
  const launch = ++examLaunchVersion;
  await modeReady;
  if (launch !== examLaunchVersion) {
    trigger.disabled = false;
    return;
  }
  const allowExternal = $('allow-cloud-index').checked;
  const rag = serverPiece('rag');
  const useIndex = rag && serverPiece('llm') && (!rag.sendsTo || allowExternal) && !$('clear-index').disabled;
  let indexed = null;
  if (useIndex) {
    $('venue-status').textContent = 'Preparando la búsqueda en tus apuntes…';
    indexed = await indexNotes(profileId,allowExternal).catch(()=>null);
    $('venue-status').textContent = '';
  }
  trigger.disabled = false;
  if (launch !== examLaunchVersion) return;
  resetOutcome();
  stopClip();
  questions = buildQuestions(pool);
  turn = 0;
  answers = [];
  aiFailed = false;
  ragFailed = Boolean(useIndex && !indexed);
  collection = indexed;
  updateMode();
  show('exam',...modes[mode].exam);
  for (const id of ['assessment','reaction','explanation']) $(id).hidden = true;
  $('question').textContent = '';
  examStep('answer');
  await advance();
  if (aiFailed) $('exam-status').textContent = 'La IA no respondió. Seguimos con repreguntas locales.';
  else if (ragFailed) $('exam-status').textContent = 'No se pudo preparar la búsqueda en tus apuntes: la mesa usa los fragmentos que coinciden por palabras clave.';
  $('title').focus({preventScroll:true});
}
// El concurso: preguntas de cuatro opciones con un premio que crece. Conduce la mesa, uno por pregunta.
let game = null, stopTimer;
const letters = 'ABCD';
// Cuánto se tarda en revelar si acertaste: el suspenso es parte del juego.
const quizSuspense = 1400;
const quizLevel = i=>game.count > 1 ? Math.round(1+9*i/(game.count-1)) : 1;
function quizHost(i) {
  const slot = i % stage.seats.length;
  return {slot,ch:roster[stage.seats[slot]]};
}
/** Con IA, la pregunta la arma quien conduce; si no hay IA o falla, sale de los apuntes. */
async function quizQuestion(i) {
  const current = game, host = quizHost(i);
  if (usesAi()) {
    const source = current.pool[i % current.pool.length];
    try {
      const response = await fetch('/ai/quiz',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          profile:profileId, character:roster.indexOf(host.ch), level:quizLevel(i),
          topic:source.topic, passage:source.quote, notes:relatedNotes(source), previous:current.asked.slice(-10)
        })
      });
      if (!response.ok) throw Error('IA no disponible');
      return {...host,...await response.json(),source,quote:'',by:'ia'};
    } catch {
      if (current === game) {
        aiFailed = true;
        updateMode();
      }
    }
  }
  const local = current.local[i];
  return local ? {...host,...local,intro:'',by:'reglas'} : null;
}
async function startQuiz(pool,trigger) {
  trigger.disabled = true;
  const launch = ++examLaunchVersion;
  await modeReady;
  trigger.disabled = false;
  if (launch !== examLaunchVersion) return;
  aiFailed = false;
  const local = localQuestions(pool);
  if (!usesAi() && !local.length) {
    $('venue-status').textContent = 'Para jugar sin IA, tus apuntes necesitan al menos cuatro temas escritos como «Tema: definición».';
    return;
  }
  $('venue-status').textContent = '';
  resetOutcome();
  stopClip();
  stopSpeech();
  const count = usesAi() ? prizes.length : local.length;
  game = {pool,local,count,ladder:ladder(count),index:0,reached:0,asked:[],results:[],removed:[],
    used:{fifty:false,people:false},item:null,next:null,phase:'loading'};
  updateMode();
  show('quiz','Concurso','Elegí una de las cuatro opciones. Si errás, te llevás lo asegurado.','CONCURSO EN CURSO');
  await quizAdvance();
  $('title').focus({preventScroll:true});
}
function quizLadder() {
  const {steps,safe} = game.ladder;
  $('quiz-ladder').replaceChildren(...steps.map((amount,i)=>{
    const step = node('li',money(amount));
    step.dataset.state = i < game.reached ? 'done' : i === game.index ? 'current' : 'next';
    if (i === safe) step.dataset.safe = '';
    step.title = 'Pregunta '+(i+1)+': '+money(amount)+(i === safe ? ', queda asegurado' : '');
    return step;
  }));
  $('quiz-amount').textContent = money(steps[game.index]);
  $('quiz-safe').textContent = safe < 0 ? '' : game.reached > safe ? 'Asegurado: '+money(steps[safe]) :
    'Se asegura en la pregunta '+(safe+1);
  clearTimeout(stopTimer);
  delete $('quiz-stop').dataset.confirm;
  const banked = winnings(game.ladder,game.reached);
  $('quiz-stop').textContent = banked ? 'Me planto con '+money(banked) : 'Me retiro';
}
function quizLifelines(active) {
  for (const [id,used] of [['quiz-fifty',game.used.fifty],['quiz-people',game.used.people]]) {
    $(id).disabled = !active || used;
    $(id).classList.toggle('used',used);
  }
  $('quiz-stop').hidden = !active;
}
async function quizAdvance() {
  const current = game, i = current.index, host = quizHost(i);
  current.phase = 'loading';
  quizLadder();
  quizLifelines(false);
  $('quiz-host').textContent = host.ch.name+' · Pregunta '+(i+1)+' de '+current.count;
  $('round-label').textContent = 'PREGUNTA '+(i+1)+' / '+current.count;
  for (const id of ['quiz-line','quiz-question']) $(id).textContent = '';
  $('quiz-quote').hidden = $('quiz-source').hidden = $('quiz-after').hidden = true;
  $('quiz-options').replaceChildren();
  // En el teléfono el panel quedó abajo, en el botón: la pregunta nueva se lee desde arriba.
  $('quiz').scrollTop = 0;
  $('quiz-status').textContent = usesAi() ? host.ch.name+' está preparando la pregunta…' : '';
  stage.active = host.slot;
  renderCast();
  const item = await (current.next || quizQuestion(i));
  current.next = null;
  if (current !== game) return;
  // Se cortó la IA y no quedan preguntas armadas desde los apuntes.
  if (!item) finishQuiz('planted','Se cortó la IA y tus apuntes no alcanzan para seguir sin ella.');
  else quizShow(item);
}
function localIntro(item,i) {
  const filler = item.ch.filler();
  const line = i === 0 ? 'Arranca el concurso.' : i === game.count-1 ? 'La última. Si acertás, te llevás el millón.' :
    i === game.ladder.safe ? 'Si acertás esta, la plata queda asegurada.' : ['Vamos con la siguiente.','Atención a esta.','Pensala bien.','Otra más.'][i%4];
  return (filler ? filler+' ' : '')+line;
}
function quizShow(item) {
  const i = game.index;
  Object.assign(item,arrange(item));
  item.intro ||= localIntro(item,i);
  game.item = item;
  game.removed = [];
  game.asked.push(item.question);
  game.phase = 'ask';
  quizLadder();
  quizLifelines(true);
  $('quiz-line').textContent = item.intro;
  $('quiz-question').textContent = item.question;
  $('quiz-quote').hidden = !item.quote;
  $('quiz-quote').textContent = item.quote;
  $('quiz-options').classList.toggle('long',item.options.some(option=>option.length > 38));
  $('quiz-options').replaceChildren(...item.options.map((option,index)=>{
    const votes = node('small');
    votes.className = 'votes';
    const choice = button([node('b',letters[index]),node('span',option),votes],letters[index]+': '+option,false,()=>quizChoose(index));
    choice.removeAttribute('aria-pressed');
    choice.className = 'quiz-option';
    return choice;
  }));
  $('quiz-status').textContent = aiFailed && item.by !== 'ia' ? 'Se cortó la IA: seguimos con preguntas armadas desde tus apuntes.' : '';
  $('scene-caption').textContent = item.ch.name+' conduce el concurso.';
  // Las opciones se leen si son cortas, como en la tele.
  const read = item.options.join('').length < 170 ? item.options.map((option,index)=>letters[index]+': '+option+'.').join(' ') : '';
  speech = {ch:item.ch,text:['Pregunta '+(i+1)+', por '+spokenMoney(game.ladder.steps[i])+'.',item.intro,item.question,item.quote,read].filter(Boolean).join(' ')};
  if (voice) speak();
  // Mientras pensás, la mesa ya prepara la siguiente.
  if (i+1 < game.count) game.next = quizQuestion(i+1);
}
function quizChoose(index) {
  if (game?.phase !== 'ask' || game.removed.includes(index)) return;
  const current = game, choices = [...$('quiz-options').children];
  current.phase = 'locked';
  stopSpeech();
  quizLifelines(false);
  for (const choice of choices) choice.disabled = true;
  choices[index].dataset.state = 'locked';
  $('quiz-status').textContent = 'Respuesta '+letters[index]+'…';
  setTimeout(()=>{ if (current === game) quizReveal(index); },quizSuspense);
}
function quizReveal(index) {
  const item = game.item, i = game.index, right = index === item.correct, last = i+1 === game.count;
  const choices = [...$('quiz-options').children];
  choices[item.correct].dataset.state = 'correct';
  if (!right) choices[index].dataset.state = 'wrong';
  game.results.push({item,chosen:item.options[index],right,amount:game.ladder.steps[i]});
  if (right) game.reached = i+1;
  game.phase = right && !last ? 'right' : 'over';
  quizLadder();
  const filler = item.ch.filler();
  const correct = 'la '+letters[item.correct]+': «'+item.options[item.correct]+'»';
  const line = right ? item.reactionRight || (filler ? filler+' ' : '')+'¡Correcto!' :
    (item.reactionWrong || (filler ? filler+' ' : '')+'No.')+' La correcta era '+correct+'.';
  $('quiz-line').textContent = line;
  $('quiz-status').textContent = right ? 'Ganaste '+money(game.ladder.steps[i])+'.' : '';
  $('quiz-source-text').textContent = [item.explanation,'«'+item.source.quote+'»'].filter(Boolean).join('\n\n');
  $('quiz-source').open = false;
  $('quiz-source').hidden = false;
  $('quiz-after').hidden = false;
  $('quiz-next').textContent = !right ? 'Ver el resultado' : last ? 'Ver el premio' : 'Siguiente pregunta';
  speech = {ch:item.ch,text:line+(right ? ' Tenés '+spokenMoney(game.ladder.steps[i])+'.' : '')};
  if (voice) speak();
  $('quiz-next').focus({preventScroll:true});
  // En una pantalla chica, el botón para seguir puede quedar fuera de la vista.
  $('quiz-after').scrollIntoView({block:'nearest'});
}
// Con el teclado: A, B, C o D eligen la opción.
document.addEventListener('keydown',event=>{
  if ($('quiz').hidden || game?.phase !== 'ask' || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.('input,textarea,select,dialog')) return;
  const index = letters.indexOf(event.key.toUpperCase());
  if (index >= 0 && event.key.length === 1) quizChoose(index);
});
$('quiz-next').onclick = ()=>{
  if (!game) return;
  if (game.phase === 'over') finishQuiz(game.reached === game.count ? 'won' : 'failed');
  else if (game.phase === 'right') {
    game.index++;
    quizAdvance();
  }
};
$('quiz-repeat').onclick = ()=>{
  if (speech) speak();
};
$('quiz-fifty').onclick = ()=>{
  if (game?.phase !== 'ask' || game.used.fifty) return;
  game.used.fifty = true;
  game.removed = fiftyFifty(game.item.correct);
  const choices = [...$('quiz-options').children];
  for (const index of game.removed) {
    choices[index].disabled = true;
    choices[index].dataset.state = 'removed';
    choices[index].querySelector('.votes').textContent = '';
    choices[index].style.removeProperty('--votes');
  }
  quizLifelines(true);
  const left = [0,1,2,3].filter(index=>!game.removed.includes(index)).map(index=>letters[index]);
  const line = 'Quedan la '+left[0]+' y la '+left[1]+'.';
  $('quiz-status').textContent = '50/50: '+line;
  speech = {ch:game.item.ch,text:line};
  if (voice) speak();
};
$('quiz-people').onclick = ()=>{
  if (game?.phase !== 'ask' || game.used.people) return;
  game.used.people = true;
  const alive = [0,1,2,3].filter(index=>!game.removed.includes(index));
  const votes = audience(game.item.correct,alive,quizLevel(game.index));
  const choices = [...$('quiz-options').children];
  for (const [index,share] of Object.entries(votes)) {
    choices[index].style.setProperty('--votes',share+'%');
    choices[index].querySelector('.votes').textContent = share+'%';
  }
  quizLifelines(true);
  const [top,share] = Object.entries(votes).sort((a,b)=>b[1]-a[1])[0];
  const line = 'La gente votó: el '+share+'% dice la '+letters[top]+'.';
  $('quiz-status').textContent = line;
  speech = {ch:game.item.ch,text:line};
  if (voice) speak();
};
// Plantarse pide un segundo toque, para no perder el premio por un toque sin querer.
$('quiz-stop').onclick = ()=>{
  if (game?.phase !== 'ask') return;
  if ($('quiz-stop').dataset.confirm) {
    finishQuiz('planted');
    return;
  }
  const banked = winnings(game.ladder,game.reached);
  $('quiz-stop').dataset.confirm = 'true';
  $('quiz-stop').textContent = banked ? '¿Seguro? Tocá de nuevo y te llevás '+money(banked) : '¿Seguro? Tocá de nuevo para retirarte';
  stopTimer = setTimeout(()=>{ if (game?.phase === 'ask') quizLadder(); },4000);
};
function quizReviewItem({item,chosen,right,amount},index) {
  const card = node('li');
  card.className = 'review-item';
  const header = node('header');
  const chip = node('span',right ? 'Correcta' : 'Incorrecta');
  chip.className = 'verdict-chip';
  chip.dataset.verdict = right ? 'correcta' : 'incorrecta';
  header.append(node('span',String(index+1)),node('strong',item.ch.name+' · por '+money(amount)),chip);
  header.firstChild.className = 'review-number';
  const question = node('p',[item.question,item.quote].filter(Boolean).join('\n'));
  question.className = 'review-question';
  const reply = node('div');
  reply.className = 'review-answer';
  reply.append(node('span','Tu respuesta'),node('p',chosen));
  const verdict = node('div');
  verdict.className = 'review-evaluation';
  if (!right) verdict.append(node('p','La correcta: '+item.options[item.correct]));
  if (item.explanation) verdict.append(node('p',item.explanation));
  const source = node('details');
  source.className = 'review-source';
  source.append(node('summary','Según tus apuntes'),node('blockquote',item.source.quote));
  card.append(header,question,reply,...(verdict.childElementCount ? [verdict] : []),source);
  return card;
}
function finishQuiz(reason,note = '') {
  const current = game;
  game = null;
  clearTimeout(stopTimer);
  stopSpeech();
  const amount = winnings(current.ladder,current.reached,{failed:reason === 'failed'});
  const done = current.results, good = done.filter(entry=>entry.right).length;
  const heading = reason === 'won' ? '¡Ganaste el millón!' : reason === 'planted' ? (amount ? 'Te plantaste' : 'Te retiraste') :
    amount ? 'Te llevás lo asegurado' : 'Te vas sin premio';
  show('results','Terminó el concurso','Repasá las preguntas junto con tus apuntes.','CONCURSO TERMINADO');
  $('result-eyebrow').textContent = 'RESULTADO DEL CONCURSO';
  $('result-title').textContent = heading;
  $('round-label').textContent = 'RESULTADO';
  $('scene-caption').textContent = 'Terminó el concurso.';
  $('result-grade').hidden = false;
  $('result-grade').replaceChildren(document.createTextNode(money(amount)),node('span','Premio'));
  const byRules = done.some(entry=>entry.item.by !== 'ia');
  $('result-summary').textContent = [note,'Acertaste '+good+' de '+done.length+(done.length === 1 ? ' pregunta.' : ' preguntas.'),
    byRules ? 'Sin IA, las preguntas salen de las definiciones de tus apuntes.' : ''].filter(Boolean).join(' ');
  saveProgress(done.map(({item,right})=>({item,answer:{evaluation:{verdict:right ? 'correcta' : 'incorrecta'}}})));
  const topics = [...done.reduce((all,{item,right})=>{
    const topic = item.source.topic;
    all.set(topic,{topic,ok:right && (all.get(topic)?.ok ?? true)});
    return all;
  },new Map()).values()];
  weakTopics = topics.filter(topic=>!topic.ok).map(topic=>topic.topic);
  $('review-weak').hidden = !weakTopics.length;
  const result = format=>reason === 'won' ? 'Acertaste todas y te llevás '+format(amount)+'.' :
    reason === 'planted' ? (amount ? 'Te plantaste con '+format(amount)+'.' : 'Te retiraste sin premio.') :
    'Te equivocaste en la pregunta '+done.length+'. '+(amount ? 'Te llevás lo asegurado: '+format(amount)+'.' : 'Te vas sin premio.');
  const suggestions = done.filter(entry=>!entry.right).map(({item})=>item.options[item.correct] === item.source.topic ?
    'Repasá la definición de «'+item.source.topic+'».' : 'Repasá «'+item.source.topic+'»: la respuesta era «'+item.options[item.correct]+'».');
  const list = node('ol');
  list.className = 'review-answers';
  list.append(...done.map(quizReviewItem));
  $('review').replaceChildren(reviewSummary({comment:result(money),suggestions},topics),...(done.length ? [node('h3','Tus respuestas'),list] : []));
  $('review').scrollTop = 0;
  // Quien preside la mesa anuncia el premio.
  stage.active = 0;
  renderCast();
  const ch = roster[stage.seats[0]], filler = ch.filler();
  speech = {ch,text:(filler ? filler+' ' : '')+result(spokenMoney)};
  if (voice) speak();
}
$('start').onclick = ()=>{
  if (!prepareNotes()) return;
  if (mode === 'concurso') startQuiz(prioritize(focusPool()),$('start'));
  else startExam(prioritize(focusPool()),$('start'));
};
// En el concurso, lo que costó va primero; el resto completa las preguntas.
$('review-weak').onclick = ()=>mode === 'concurso' ? startQuiz(prioritize(focusPool()),$('review-weak')) :
  startExam(sources.filter(source=>weakTopics.includes(source.topic)),$('review-weak'));
$('restart').onclick = ()=>{
  resetOutcome();
  stopSpeech();
  stage.active = -1;
  show('setup','','','VISTA PREVIA');
  $('title').focus({preventScroll:true});
};
$('sound').onclick = ()=>{
  voice = !voice;
  $('sound').setAttribute('aria-pressed',voice);
  $('sound').querySelector('span').textContent = voice ? 'Voz activada' : 'Voz silenciada';
  $('live-audio').muted = !voice;
  clip.muted = !voice;
  if (savedSetup || !$('failure').hidden) return;
  if (!voice && !liveCall) stopSpeech(); else if (voice && (!$('exam').hidden || !$('quiz').hidden || !$('results').hidden) && !busy) speak();
};
async function startRecording() {
  const request = ++recordingRequest;
  stopSpeech();
  $('mic').disabled = true;
  try {
    if (!(await recorder.start()) || request !== recordingRequest) return;
    $('mic').textContent = 'Terminar de hablar';
    $('mic').setAttribute('aria-pressed','true');
    $('exam-status').textContent = 'Te escucho. Cuando termines, hacé una pausa o tocá «Terminar de hablar».';
  } catch (error) {
    if (request !== recordingRequest) return;
    resetMicButton();
    $('exam-status').textContent = error.name === 'NotAllowedError' ?
      'El navegador no dio permiso para usar el micrófono. Podés escribir tu respuesta.' :
      'No pude abrir el micrófono. Podés escribir tu respuesta.';
  } finally {
    if (request === recordingRequest) $('mic').disabled = busy;
  }
}
async function transcribe(audio) {
  if ($('exam').hidden || $('exam').dataset.step !== 'answer' || busy) return;
  resetMicButton();
  const asked = turn, prefix = $('answer').value.trim();
  setBusy(true,'Transcribiendo tu respuesta…');
  let message = '';
  try {
    const query = new URLSearchParams({profile:profileId,prompt:questions[asked]?.question || ''});
    const response = await fetch('/stt?'+query,{
      method:'POST',headers:{'Content-Type':audio.type || 'audio/webm'},body:audio
    });
    const result = await response.json().catch(()=>null);
    if (!response.ok) {
      // Si el servicio no está o falló, el resto del examen se dicta con el navegador.
      if (response.status >= 500) sttFailed = true;
      throw Error(result?.error || 'No pude transcribir el audio.');
    }
    if (!result?.text) throw Error('No se escuchó nada. Probá de nuevo, más cerca del micrófono.');
    if (turn === asked && !$('exam').hidden) {
      $('answer').value = [prefix,result.text].filter(Boolean).join(' ');
      message = 'Revisá el texto y tocá «Responder».';
    }
  } catch (error) {
    message = error.message+' Podés escribir tu respuesta.';
  } finally {
    setBusy(false,message);
    resetMicButton();
  }
  if (message.startsWith('Revisá')) $('send').focus();
}
$('mic').onclick = ()=>{
  if (recorder.recording) { recorder.stop(); return; }
  if (mic) { mic.stop(); return; }
  if (recordsOnServer()) { startRecording(); return; }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    $('exam-status').textContent = 'Este navegador no admite dictado. Podés responder por escrito.';
    return;
  }
  stopSpeech();
  const session = new Recognition(), prefix = $('answer').value.trim();
  mic = session;
  session.lang = 'es-AR';
  session.interimResults = true;
  session.onresult = e=>{
    if (mic === session) $('answer').value = [prefix,...Array.from(e.results,r=>r[0].transcript)].filter(Boolean).join(' ');
  };
  session.onerror = ()=>{
    if (mic === session) $('exam-status').textContent = 'No pude abrir el micrófono. Revisá el permiso o escribí tu respuesta.';
  };
  session.onend = ()=>{
    if (mic === session) {
      mic = undefined;
      resetMicButton();
    }
  };
  try {
    session.start();
    $('exam-status').textContent = '';
    $('mic').textContent = 'Detener dictado';
  } catch {
    stopMic();
    $('exam-status').textContent = 'No pude iniciar el dictado.';
  }
};
$('repeat').onclick = ()=>{
  if (!voice || (!serverPiece('tts') && !window.speechSynthesis)) {
    $('exam-status').textContent = voice ? 'Este navegador no lee por voz.' : 'Activá la voz para escuchar.';
    return;
  }
  stopMic();
  speak();
};
$('pass').onclick = ()=>submit(true);
$('send').onclick = ()=>submit(false);
$('finish').onclick = finish;
renderRoster();
renderVenues();
renderMode();
restoreNotes();
renderSaved();
show('setup','','','VISTA PREVIA');
