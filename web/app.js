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
function extract(text) {
  const entries = text.split(/\n+/).flatMap(line=>line.length < 330 ? [line] : (line.match(/[^.!?]+[.!?]*/g) || []));
  const sources = entries.map(line=>{
    const quote = line.trim().replace(/^#+\s*|^[-*•]\s*/g,'').slice(0,520);
    const label = quote.match(/^([^:]{3,60}):\s*(.+)/);
    const subject = quote.match(/^(.{3,70}?)\s+(?:es|son|permite|consiste|representa|incluye)\s/i);
    const topic = label?.[1] || subject?.[1] || quote.split(/[,.!?;\s]+/).slice(0,7).join(' ');
    return {topic,quote,keys:[...new Set(words(label?.[2] || quote))].slice(0,25)};
  }).filter(s=>s.topic.length > 2 && s.keys.length > 1);
  return [...new Map(sources.map(s=>[s.topic.toLowerCase(),s])).values()];
}
let turn = 0, questions = [], answers = [], sources = [], voice = true, utterance, timer, mic, uploadVersion = 0;
let status = null, profileId = localStorage.getItem('la-mesa:perfil') || '';
let aiFailed = false, sttFailed = false, ttsFailed = false, busy = false, speechId = 0;
let loadingMaterial = false, setupStep = 'material';
const recorder = new Recorder(transcribe);
const player = new SpeechPlayer($('voice-audio'));
const roles = [['stt','Escucha'],['llm','Pregunta'],['tts','Habla']];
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
  const pieces = roles.map(([role])=>profile[role]);
  $('profile-detail').replaceChildren(...roles.map(([role,verb])=>{
    const piece = profile[role];
    const item = node('span',verb+': '+piece.label+(piece.available ? '' : ' · no disponible'));
    if (!piece.available) {
      item.className = 'missing';
      item.title = piece.reason || '';
    }
    return item;
  }));
  const destinations = [...new Set(pieces.filter(piece=>piece.available && piece.sendsTo).map(piece=>piece.sendsTo))];
  const missing = pieces.find(piece=>!piece.available);
  $('profile-privacy').textContent = [
    destinations.length ? 'Salen datos hacia: '+destinations.join(', ')+'.' : 'Todo queda en tu computadora.',
    missing ? missing.reason+' Mientras tanto lo resuelve el navegador.' : ''
  ].filter(Boolean).join(' ');
}
$('profile').onchange = ()=>{
  profileId = $('profile').value;
  localStorage.setItem('la-mesa:perfil',profileId);
  aiFailed = sttFailed = ttsFailed = false;
  describeProfile();
  updateMode();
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
function setBusy(value,message = '') {
  busy = value;
  for (const id of ['send','pass','finish','repeat','mic','answer']) $(id).disabled = value;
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
  $('rival-detail').textContent = rival.description;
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
    const choice = button([portrait,bio],ch.name,position >= 0,()=>toggleRival(id));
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
async function speak() {
  stopSpeech();
  stage.beat++;
  if (!voice) return;
  const {ch,question,reaction} = questions[turn];
  if (!question) return;
  const text = [reaction,question].filter(Boolean).join(' ');
  if (serverPiece('tts') && !ttsFailed) {
    const id = speechId, character = roster.indexOf(ch);
    try {
      await player.play(profileId+'|'+character+'|'+text,async()=>{
        const response = await fetch('/tts',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({profile:profileId,character,text})
        });
        if (!response.ok) throw Error((await response.json().catch(()=>null))?.error || 'No se pudo generar la voz.');
        return response.blob();
      },()=>id === speechId);
      return;
    } catch (error) {
      if (id !== speechId) return;
      if (error.name === 'NotAllowedError') {
        $('exam-status').textContent = 'Tocá «Escuchar pregunta» para oír al profe.';
        return;
      }
      ttsFailed = true;
      $('exam-status').textContent = error.message+' Uso la voz del navegador.';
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
function openTurn() {
  const {ch,question,slot,reaction,followUp} = questions[turn];
  stage.active = slot;
  $('speaker').textContent = ch.name + ' · ' + (followUp ? 'Repregunta' : ch.type);
  $('question').textContent = question;
  $('round-label').textContent = 'PREGUNTA '+(turn+1)+' / '+questions.length;
  $('scene-caption').textContent = ch.name + ' tiene la palabra.';
  $('answer').value = '';
  $('exam-status').textContent = '';
  $('reaction').hidden = !reaction;
  $('reaction').textContent = reaction || '';
  renderCast();
  // Cada personaje lee su pregunta con su voz, salvo que la voz esté silenciada.
  if (voice) speak();
}
function stopMic() {
  recorder.cancel();
  const session = mic;
  mic = undefined;
  session?.abort();
  resetMicButton();
}
function finish() {
  stopMic();
  stopSpeech();
  stage.active = -1;
  renderCast();
  show('results','La mesa terminó','Revisá tus respuestas junto con los apuntes.','EXAMEN FINALIZADO');
  $('round-label').textContent = 'DEVOLUCIÓN';
  $('scene-caption').textContent = 'La mesa cerró el examen.';
  const answered = answers.filter(a=>a.value).length;
  $('result-summary').textContent = answered+(answered===1 ? ' respuesta. ' : ' respuestas. ')+'Revisá lo que dijiste y comparalo con el material.';
  const content = questions.slice(0,answers.length).flatMap(({source,ch,question},i)=>{
    const result = answers[i];
    const reflection = result.feedback || (result.value ? (result.matches.length ?
      'Términos en común: '+result.matches.join(', ') : 'Sin coincidencias de términos. Compará las ideas con el extracto.') : '');
    return [
      {label:ch.name+' · Pregunta',text:question},
      {label:'Tu respuesta',text:result.value || 'Sin respuesta.'},
      ...(reflection ? [{label:'Devolución',text:reflection}] : []),
      {label:'Extracto de tus apuntes',text:source.quote}
    ];
  });
  setReview(content);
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
  if (stage.seats.length) setStep('venue');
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
        profile:profileId, phase, character:roster.indexOf(item.ch),
        notes:relatedNotes(item.source,answer),
        history:answers.map((entry,i)=>({teacher:questions[i].ch.name,question:questions[i].question,answer:entry.value})),
        question:item.question || '', answer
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
function localFollowUp(item,value,matches) {
  const topic = '«'+item.source.topic+'»';
  if (!value) return 'Probemos por otro lado. ¿Qué idea básica podés contarme sobre '+topic+'?';
  const parts = value.split(/\s+/);
  const excerpt = parts.slice(0,18).join(' ').replace(/[.!?]+$/,'');
  const missing = item.source.keys.find(word=>!matches.includes(word));
  const originalTerm = item.source.quote.match(/\p{L}+/gu)?.find(word=>words(word)[0]===missing);
  const lead = 'Dijiste «'+excerpt+(parts.length>18 ? '…»' : '»')+'. ';
  const probes = [
    '¿Qué significa eso exactamente para '+topic+'? Justificá la parte más importante.',
    '¿Podés desarrollar esa idea en un paso más?'+(originalTerm ? ' Pensá cómo entra «'+originalTerm+'».' : ''),
    'Si tuvieras que aplicar eso mañana, ¿cuál sería el primer paso y cómo sabrías si funcionó?',
    '¿Cómo me mostrarías eso con algo que me pueda pasar un día cualquiera?',
    originalTerm ? '¿Cómo se conecta eso con «'+originalTerm+'» en los apuntes?' : '¿Qué concepto de los apuntes sostiene esa idea?',
    '¿Podés darme un caso en que lo que dijiste deje de cumplirse y decir por qué?',
    'Sí, pero ¿por qué pasa eso? Si me pasara en el recreo, ¿qué vería primero?',
    '¿Qué tendría que saber de la vida en la Tierra para entender eso? Explicame el supuesto más básico.',
    'Ahora sacá el circo de la explicación. ¿Qué parte de tu ejemplo funciona igual en la vida real y cuál no?'
  ];
  return lead + probes[roster.indexOf(item.ch)];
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
  setBusy(true,usesAi() ? item.ch.name+' está pensando…' : '');
  try {
    const outcome = willFollow || value ? await requestTurn(item,willFollow ? 'repregunta' : 'devolución',value) : null;
    answers.push({value,matches,feedback:value ? outcome?.feedback : ''});
    turn++;
    if (!next) {
      finish();
      return;
    }
    if (willFollow) {
      next.question = outcome?.question || localFollowUp(item,value,matches);
      next.reaction = outcome?.feedback || '';
    } else {
      const opening = await requestTurn(next,'apertura');
      next.question = opening?.question || next.ch.ask(next.source.topic);
    }
    openTurn();
  } finally {
    setBusy(false);
    if (aiFailed && !$('exam').hidden) $('exam-status').textContent = 'Se cortó la IA. Seguimos con repreguntas locales.';
  }
}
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
  return true;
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
  liveCall.connect({character:id,notes:liveNotes,history:liveHistory.slice(-16)});
}
$('start-live').onclick = ()=>{
  if (status?.live?.available !== true || !prepareNotes()) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    $('setup-status').textContent = 'Este navegador no admite llamadas con micrófono.';
    return;
  }
  stopSpeech();
  liveNotes = $('material').value;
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
  show('live','Estás rindiendo','El profe te escucha por el micrófono y responde en el momento.','EXAMEN EN VIVO');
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
  show('results','La mesa terminó','Podés revisar lo que se habló en la llamada.','EXAMEN FINALIZADO');
  $('round-label').textContent = 'REGISTRO DE LA CHARLA';
  $('scene-caption').textContent = 'La mesa cerró el examen.';
  $('result-summary').textContent = liveHistory.length ? 'La transcripción se genera durante la llamada.' : 'La sesión terminó sin una transcripción.';
  setReview(liveHistory.map(({speaker,text})=>({label:speaker,text})));
  liveHistory = [];
  $('title').focus({preventScroll:true});
}
$('end-live').onclick = endLive;
window.addEventListener('pagehide',()=>liveCall?.close());
$('start').onclick = async()=>{
  if (!prepareNotes()) return;
  questions = stage.seats.flatMap((id,slot)=>{
    const ch = roster[id], source = sources[slot%sources.length];
    return [{slot,ch,source,question:''},{slot,ch,source,question:'',followUp:true}];
  });
  turn = 0;
  answers = [];
  aiFailed = false;
  $('start').disabled = true;
  await modeReady;
  updateMode();
  $('start').disabled = false;
  show('exam','Estás rindiendo','Escuchá la pregunta y respondé con tus palabras.','EXAMEN EN CURSO');
  $('question').textContent = '';
  $('reaction').hidden = true;
  setBusy(true,'La mesa está preparando la primera pregunta…');
  const first = questions[0];
  const opening = await requestTurn(first,'apertura');
  first.question = opening?.question || first.ch.ask(first.source.topic);
  setBusy(false);
  openTurn();
  if (aiFailed) $('exam-status').textContent = 'La IA no respondió. Seguimos con repreguntas locales.';
  $('title').focus({preventScroll:true});
};
$('restart').onclick = ()=>{
  show('setup','','','VISTA PREVIA');
  $('title').focus({preventScroll:true});
};
$('sound').onclick = ()=>{
  voice = !voice;
  $('sound').setAttribute('aria-pressed',voice);
  $('sound').querySelector('span').textContent = voice ? 'Voz activada' : 'Voz silenciada';
  $('live-audio').muted = !voice;
  if (!voice && !liveCall) stopSpeech(); else if (voice && !$('exam').hidden && !busy) speak();
};
async function startRecording() {
  stopSpeech();
  $('mic').disabled = true;
  try {
    await recorder.start();
    $('mic').textContent = 'Terminar de hablar';
    $('mic').setAttribute('aria-pressed','true');
    $('exam-status').textContent = 'Te escucho. Tocá «Terminar de hablar» cuando termines.';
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
  if (!voice || !window.speechSynthesis) {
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
show('setup','','','VISTA PREVIA');
