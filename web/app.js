import { roster } from './characters.js';
import { LiveCall } from './live-call.js';
import { venues } from './venues.js';
import { Recorder, SpeechPlayer } from './voice.js';

export const stage = { seats:[], venue:0, active:-1, speaking:false, beat:0, voiceLevel:()=>liveCall?.voiceLevel() };
let liveCall, liveNotes = '', liveHistory = [];
const $ = id=>document.getElementById(id);
$('title').tabIndex = -1;
const example = `Memoria de trabajo: mantiene y manipula información durante un período breve. Su capacidad es limitada. Se usa al resolver un cálculo mental.
Memoria episódica: registra experiencias personales situadas en un momento y lugar. Por ejemplo, recordar el primer día de clases.
Recuperación activa: practicar traer a la mente lo que estudiaste sin mirar los apuntes. Ayuda a detectar lagunas y fortalece el recuerdo.
Repetición espaciada: distribuir el estudio en sesiones separadas en el tiempo. Permite reforzar el recuerdo cuando empieza a debilitarse.
Interferencia: la información anterior o posterior puede dificultar la recuperación de otro recuerdo.
Codificación: transforma la información percibida en una representación que puede almacenarse. Relacionarla con conocimientos previos facilita que quede registrada.`;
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
// Búsqueda en los apuntes (RAG): el índice pedido para el perfil y el texto, y la colección del oral en curso.
let notesIndex = null, collection = null, ragFailed = false;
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
let loadingMaterial = false, setupStep = 'material';
const recorder = new Recorder(transcribe);
const player = new SpeechPlayer($('voice-audio'));
const roles = [['stt','Escucha'],['llm','Pregunta'],['tts','Habla']];
// Opcional: sin ella, la mesa elige los fragmentos de los apuntes por palabras clave.
const searchRole = ['rag','Busca'];
const modeReady = loadStatus();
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
    missing ? missing.reason+' Mientras tanto lo resuelve el navegador.' :
      search && !search.available ? search.reason+' Mientras tanto, la mesa elige los fragmentos de tus apuntes por palabras clave.' : ''
  ].filter(Boolean).join(' ');
}
/** Indexa los apuntes para buscar en ellos durante el oral. Devuelve la colección, o null si no se puede. */
function indexNotes() {
  if (!usesAi() || !serverPiece('rag')) return Promise.resolve(null);
  const text = $('material').value.slice(0,200000);
  const key = profileId+'\n'+text;
  if (notesIndex?.key === key) return notesIndex.promise;
  const promise = fetch('/rag/index',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({profile:profileId,text})
  }).then(async response=>{
    if (!response.ok) throw Error('Búsqueda no disponible');
    return (await response.json()).collection || null;
  }).catch(()=>null);
  notesIndex = {key,promise};
  // Si falló, el próximo intento vuelve a probar.
  promise.then(value=>{ if (!value && notesIndex?.promise === promise) notesIndex = null; });
  return promise;
}
$('profile').onchange = ()=>{
  profileId = $('profile').value;
  localStorage.setItem('la-mesa:perfil',profileId);
  aiFailed = sttFailed = ttsFailed = false;
  describeProfile();
  updateMode();
  if (setupStep === 'venue') indexNotes();
};
function updateMode() {
  const live = status?.live?.available === true;
  $('start-live').disabled = !live;
  $('live-availability').hidden = !live;
  $('live-availability').textContent = 'La voz en vivo envía apuntes y audio a OpenAI.';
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
function renderMode() {
  document.querySelectorAll('input[name=mode]').forEach(input=>{ input.checked = input.value === mode; });
  $('mode-detail').textContent = modes[mode].detail;
}
document.querySelectorAll('input[name=mode]').forEach(input=>{
  input.onchange = ()=>{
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
  $('rival-name').textContent = rival.name+' · '+rival.type;
  $('rival-detail').textContent = rival.description+(rival.teaches ?
    ' En el modo Aprender, te explica antes de preguntar.' : ' En el modo Aprender, te pide que le expliques vos.');
}
function renderRoster() {
  $('selection-count').textContent = stage.seats.length + ' de 3';
  $('to-venue').disabled = !stage.seats.length;
  $('roster').replaceChildren(...roster.map((ch,id)=>{
    const position = stage.seats.indexOf(id);
    const portrait = node('span');
    const unusual = id >= 6;
    portrait.className = unusual ? 'portrait portrait-unusual' : 'portrait';
    portrait.style.setProperty('--column',String(id%3));
    portrait.style.setProperty('--row',String(unusual ? 0 : Math.floor(id/3)));
    portrait.style.setProperty('--character-color','#'+ch.cloth.toString(16).padStart(6,'0'));
    portrait.setAttribute('aria-hidden','true');
    if (position >= 0) {
      const badge = node('span',String(position+1));
      badge.className = 'pick-number';
      portrait.append(badge);
    }
    const bio = node('span');
    bio.className = 'rival-bio';
    bio.append(node('strong',ch.name),node('span',ch.type),node('small',ch.description));
    const body = [portrait,bio];
    if (ch.teaches) {
      const tag = node('span','Enseña');
      tag.className = 'teaches-tag';
      body.push(tag);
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
    $('selection-count').textContent = 'Mesa llena';
    return;
  }
  renderRoster();
  renderCast();
  $('roster').children[id].focus({preventScroll:true});
}
const stepText = {
  material:['Cargá tus apuntes','Subí el material que querés practicar o arrancá con el ejemplo.'],
  rivals:['Elegí a tus rivales','Podés sentar hasta tres. Tocá un retrato para ver cómo pregunta.'],
  venue:['Elegí el escenario','Cambiá de sala y mirá cómo queda tu mesa antes de rendir.']
};
function roomLabel() {
  $('round-label').textContent = venues[stage.venue].name;
}
function titleText(title,subtitle) {
  $('title').replaceChildren(document.createTextNode(title),node('span','.'));
  $('intro').textContent = subtitle;
}
function setStep(name,{focus=true}={}) {
  setupStep = name;
  $('layout').dataset.setup = name;
  $('setup').hidden = name !== 'material';
  $('selection').hidden = name !== 'rivals';
  $('venue-panel').hidden = name !== 'venue';
  titleText(...stepText[name]);
  roomLabel();
  $('scene-caption').textContent = name === 'rivals' ? 'Los rivales se suman a medida que los elegís.' : 'Vista previa desde tu silla.';
  const active = Object.keys(stepText).indexOf(setupStep);
  $('setup-steps').querySelectorAll('button').forEach((control,i)=>{
    control.disabled = i > active;
    if (i === active) control.setAttribute('aria-current','step');
    else control.removeAttribute('aria-current');
  });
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
    const item = button([node('strong',venue.name)],venue.name,i===stage.venue,()=>{
      stage.venue = i;
      renderVenues();
      roomLabel();
      $('venues').children[i].focus({preventScroll:true});
    });
    item.style.setProperty('--venue-color',venue.color);
    item.setAttribute('aria-description',venue.description);
    return item;
  }));
  $('venue-detail').textContent = chosen.description;
  $('scene').style.setProperty('--venue-color',chosen.color);
  $('scene').dataset.venue = chosen.id;
}
function show(name,title,subtitle,status) {
  for (const id of ['exam','live','results']) {
    $(id).hidden = id !== name;
    $('step-'+id)?.classList.toggle('current',id === name || (id === 'exam' && name === 'live'));
  }
  $('step-setup').classList.toggle('current',name==='setup');
  $('layout').dataset.stage = name;
  $('setup-steps').hidden = name !== 'setup';
  $('scene-status').textContent = status;
  if (name === 'setup') setStep('material',{focus:false});
  else {
    for (const id of ['setup','selection','venue-panel']) $(id).hidden = true;
    titleText(title,subtitle);
  }
  renderCast();
}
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
  chip.className = 'verdict';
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
  const {ch,question,slot,reaction,followUp,explanation,assessment} = questions[turn];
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
  recorder.cancel();
  const session = mic;
  mic = undefined;
  session?.abort();
  resetMicButton();
}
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
function summaryPages({comment,suggestions},topics) {
  const good = topics.filter(topic=>topic.ok).map(topic=>topic.topic);
  const review = topics.filter(topic=>!topic.ok).map(topic=>topic.topic);
  return [
    {label:'Comentario de la mesa',text:comment},
    ...(good.length ? [{label:'Dominaste',text:good.join('\n')}] : []),
    ...(review.length ? [{label:'Para repasar',text:review.join('\n')}] : []),
    ...(suggestions.length ? [{label:'Sugerencias',text:suggestions.map(item=>'• '+item).join('\n')}] : [])
  ];
}
function answerPages({item,answer}) {
  const {evaluation} = answer;
  const criteria = evaluation.criteria?.map((met,i)=>(met ? '✓ ' : '✗ ')+item.ch.rubric[i]).join('\n');
  const detail = [answer.feedback,evaluation.missing && 'Te faltó: '+evaluation.missing,criteria].filter(Boolean).join('\n');
  return [
    ...(item.explanation ? [{label:item.ch.name+' · Explicación',text:item.explanation}] : []),
    {label:item.ch.name+' · Pregunta',text:item.question},
    {label:'Tu respuesta'+(answer.usedHint ? ' · con pista' : ''),text:answer.value || 'Sin respuesta.'},
    {label:'Evaluación · '+verdictLabel(evaluation),text:detail || 'Pasaste la pregunta.'},
    {label:'Extracto de tus apuntes',text:item.source.quote},
    ...consultedPages(item,answer)
  ];
}
// Hasta dos fragmentos más que encontró la búsqueda en los apuntes, cada uno en su página.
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
  // Cuando llega el comentario de la IA, se reemplaza sin mover la página que se está leyendo.
  const render = (summary,keepPage)=>{
    const index = keepPage ? reviewIndex : 0;
    setReview([...summaryPages(summary,topics),...done.flatMap(answerPages)]);
    reviewIndex = Math.min(index,reviewPages.length-1);
    renderReview();
  };
  // Quien preside la mesa, en la primera silla, lee el comentario.
  const read = ({comment,suggestions})=>{
    stage.active = 0;
    renderCast();
    const note = mode === 'rendir' && done.length ? 'Tu nota orientativa es '+grade+'.' : '';
    speech = {ch:roster[stage.seats[0]],text:[note,comment,...suggestions].filter(Boolean).join(' ')};
    if (voice) speak();
  };
  const local = localSummary(done,topics);
  render(local,false);
  if (!usesAi() || !answered) {
    read(local);
    return;
  }
  $('result-summary').textContent = base+' La mesa está escribiendo su comentario…';
  const summary = await requestSummary(done);
  if (version !== summaryVersion || $('results').hidden) return;
  $('result-summary').textContent = base;
  if (summary) render(summary,true);
  read(summary || local);
}
let reviewPages = [], reviewIndex = 0;
function setReview(content) {
  reviewIndex = 0;
  reviewPages = content.flatMap(({label,text})=>{
    const pages = [];
    let rest = text.trim();
    while (rest) {
      const boundary = rest.length > 260 ? rest.lastIndexOf(' ',260) : rest.length;
      const split = boundary > 30 ? boundary : Math.min(rest.length,260);
      pages.push({label,text:rest.slice(0,split)});
      rest = rest.slice(split).trimStart();
    }
    return pages;
  });
  renderReview();
}
function renderReview() {
  const page = reviewPages[reviewIndex];
  $('review').replaceChildren(...(page ? [node('h3',page.label),node('p',page.text)] : []));
  $('review-nav').hidden = reviewPages.length < 2;
  $('review-count').textContent = (reviewIndex+1)+' / '+reviewPages.length;
  $('review-prev').disabled = reviewIndex === 0;
  $('review-next').disabled = reviewIndex >= reviewPages.length-1;
}
$('review-prev').onclick = ()=>{ reviewIndex--; renderReview(); };
$('review-next').onclick = ()=>{ reviewIndex++; renderReview(); };
$('setup-steps').querySelectorAll('button').forEach(control=>{
  control.onclick = ()=>setStep(control.dataset.go);
});
$('to-rivals').onclick = ()=>{
  if (!loadingMaterial && checkNotes()) setStep('rivals');
};
$('back-material').onclick = ()=>setStep('material');
$('back-rivals').onclick = ()=>setStep('rivals');
$('to-venue').onclick = ()=>{
  if (!stage.seats.length) return;
  setStep('venue');
  // Los apuntes se indexan mientras elegís el escenario y el modo.
  modeReady.then(indexNotes);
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
  return lead + item.ch.followUp(topic,termFor(item.source,missing));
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
    if (willFollow) {
      next.question = outcome?.question || localFollowUp(item,value,matches);
      next.hint = outcome?.hint || '';
      // En el modo Rendir, la devolución espera al final.
      next.reaction = mode === 'rendir' ? '' : feedback;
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
function setMaterial(value,label) {
  $('material').value = value.slice(0,200000);
  $('file-label').textContent = label;
  $('setup-status').textContent = 'Material listo.';
}
$('sample').onclick = ()=>{
  uploadVersion++;
  loadingMaterial = false;
  $('to-rivals').disabled = false;
  setMaterial(example,'Ejemplo · Memoria y aprendizaje');
};
$('material').oninput = ()=>{
  uploadVersion++;
  loadingMaterial = false;
  $('to-rivals').disabled = false;
  $('file-label').textContent = 'Cargá tus apuntes';
  $('setup-status').textContent = '';
};
$('upload').onclick = ()=>$('file').click();
$('file').onchange = async()=>{
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  const version = ++uploadVersion;
  loadingMaterial = true;
  $('to-rivals').disabled = true;
  $('setup-status').textContent = 'Leyendo material…';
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
    if (version === uploadVersion) $('setup-status').textContent = error.message;
  } finally {
    if (version === uploadVersion) {
      loadingMaterial = false;
      $('to-rivals').disabled = false;
    }
  }
};
function checkNotes() {
  sources = extract($('material').value);
  if (!sources.length) {
    $('setup-status').textContent = 'Agregá material con contenido o probá el ejemplo.';
    return false;
  }
  save(notesKey,{text:$('material').value,label:$('file-label').textContent});
  return true;
}
function renderSaved() {
  $('saved').hidden = !localStorage.getItem(notesKey) && !localStorage.getItem(progressKey);
}
$('forget').onclick = ()=>{
  localStorage.removeItem(notesKey);
  localStorage.removeItem(progressKey);
  progress = {};
  $('material').value = '';
  $('file-label').textContent = 'Cargá tus apuntes';
  $('setup-status').textContent = 'Se borraron los apuntes y el progreso guardados.';
  renderSaved();
};
function restoreNotes() {
  const saved = readSaved(notesKey);
  if (typeof saved?.text !== 'string' || !saved.text.trim()) return;
  setMaterial(saved.text,saved.label && saved.label !== 'Cargá tus apuntes' ? saved.label : 'Tus apuntes');
  $('setup-status').textContent = 'Seguís con los apuntes de la última vez.';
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
    $('setup-status').textContent = 'Este navegador no admite llamadas con micrófono.';
    return;
  }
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
  setReview(liveHistory.map(({speaker,text})=>({label:speaker,text})));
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
  questions = buildQuestions(pool);
  turn = 0;
  answers = [];
  aiFailed = ragFailed = false;
  collection = null;
  trigger.disabled = true;
  const place = ()=>$('layout').dataset.stage+'|'+setupStep;
  const from = place();
  await modeReady;
  updateMode();
  if (usesAi() && serverPiece('rag')) {
    $('venue-status').textContent = 'Preparando la búsqueda en tus apuntes…';
    collection = await indexNotes();
    ragFailed = !collection;
    $('venue-status').textContent = '';
  }
  trigger.disabled = false;
  // Si mientras tanto fuiste a otro paso, el oral no arranca.
  if (place() !== from) return;
  show('exam',...modes[mode].exam);
  for (const id of ['assessment','reaction','explanation']) $(id).hidden = true;
  $('question').textContent = '';
  examStep('answer');
  await advance();
  if (aiFailed) $('exam-status').textContent = 'La IA no respondió. Seguimos con repreguntas locales.';
  else if (ragFailed) $('exam-status').textContent = 'No se pudo preparar la búsqueda en tus apuntes: la mesa usa los fragmentos que coinciden por palabras clave.';
  $('title').focus({preventScroll:true});
}
$('start').onclick = ()=>{
  if (prepareNotes()) startExam(prioritize(focusPool()),$('start'));
};
$('review-weak').onclick = ()=>startExam(sources.filter(source=>weakTopics.includes(source.topic)),$('review-weak'));
$('restart').onclick = ()=>{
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
  if (!voice && !liveCall) stopSpeech(); else if (voice && (!$('exam').hidden || !$('results').hidden) && !busy) speak();
};
async function startRecording() {
  stopSpeech();
  $('mic').disabled = true;
  try {
    await recorder.start();
    $('mic').textContent = 'Terminar de hablar';
    $('mic').setAttribute('aria-pressed','true');
    $('exam-status').textContent = 'Te escucho. Cuando termines, hacé una pausa o tocá «Terminar de hablar».';
  } catch (error) {
    resetMicButton();
    $('exam-status').textContent = error.name === 'NotAllowedError' ?
      'El navegador no dio permiso para usar el micrófono. Podés escribir tu respuesta.' :
      'No pude abrir el micrófono. Podés escribir tu respuesta.';
  } finally {
    $('mic').disabled = busy;
  }
}
async function transcribe(audio) {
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
