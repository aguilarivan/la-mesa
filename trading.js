// Mesa de riesgo: el plan pasa por tres especialistas antes de entrar al diario.
import { stage } from './stage.js';
import { roster } from './characters.js';
import { venues } from './venues.js';
import { mesa } from './trading/personajes.js';
import { eventosBase, diasPorTemporalidad } from './trading/eventos.js';
import {
  ajustesBase, calculate, normalizeIdea, review, questionFor, localVerdict, ruleFloor, worstVerdict, temporalidades,
  formatMoney, formatPrice, formatQty, formatNumber, formatPct, formatFunding
} from './trading/riesgo.js';
import { $, node, api, dictation } from './trading/ui.js';
import { createDiario } from './trading-diario.js';

const state = {
  journal:{ajustes:{...ajustesBase}, eventos:[], operaciones:[], eventosBase},
  market:{}, marketError:{}, ai:false, aiFailed:false
};
const form = $('plan-form');
const defaultSetups = ['Retesteo de nivel','Ruptura con cierre','Rechazo de máximo o mínimo','Pullback a la EMA 21','Barrido de liquidez'];
const verdictText = {
  aprobado:['Aprobado','El plan respeta tus reglas. Si entrás, registralo y cerralo en el diario cuando salgas.'],
  revisar:['Revisar antes de entrar','Hay puntos sin resolver. Corregí el plan o esperá una entrada mejor.'],
  rechazado:['Rechazado','El plan rompe una regla de riesgo. Corregilo antes de pensar en entrar.']
};
let session = null, busy = false, voice = true, utterance, speechTimer;

const diario = createDiario({state, onChange:journalChanged});
const stopMic = dictation($('answer'),$('mic'),$('turn-status'));

function updateMode() {
  $('ia-option').hidden = !state.ai;
  $('ai-mode').textContent = state.aiFailed ? 'REGLAS LOCALES · IA SIN CONEXIÓN' : state.ai ? 'IA CONECTADA A LA MESA' : 'REGLAS LOCALES · SIN IA';
}

function showView(name, {focus = true} = {}) {
  const journal = name === 'diario';
  $('vista-mesa').hidden = journal;
  $('vista-diario').hidden = !journal;
  $('tab-mesa').setAttribute('aria-pressed',!journal);
  $('tab-diario').setAttribute('aria-pressed',journal);
  history.replaceState(null,'',journal ? '#diario' : '#mesa');
  if (journal) {
    stopSpeech();
    diario.render();
  }
  if (focus) $(journal ? 'diario-title' : 'title').focus({preventScroll:true});
}
$('tab-mesa').onclick = ()=>showView('mesa');
$('tab-diario').onclick = ()=>showView('diario');

$('sound').onclick = ()=>{
  voice = !voice;
  $('sound').setAttribute('aria-pressed',voice);
  $('sound').querySelector('span').textContent = voice ? 'Voz activada' : 'Voz silenciada';
  if (!voice) stopSpeech();
};

function stopSpeech() {
  clearTimeout(speechTimer);
  utterance = undefined;
  stage.speaking = false;
  window.speechSynthesis?.cancel();
}

function speak(text, member) {
  stopSpeech();
  stage.beat++;
  if (!voice || !text || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  const character = roster[member.modelo];
  const line = new SpeechSynthesisUtterance(text);
  utterance = line;
  line.lang = 'es-AR';
  const voices = speechSynthesis.getVoices().filter(v=>v.lang.startsWith('es'));
  line.voice = voices.length ? voices[member.modelo%voices.length] : null;
  line.rate = character.rate;
  line.pitch = character.pitch;
  line.onstart = ()=>{ if (utterance === line) stage.speaking = true; };
  line.onboundary = ()=>{ if (utterance === line) stage.beat++; };
  line.onend = line.onerror = ()=>{ if (utterance === line) stopSpeech(); };
  speechTimer = setTimeout(()=>{ if (utterance === line) stopSpeech(); },35000);
  speechSynthesis.speak(line);
}

function renderCast() {
  $('cast').style.setProperty('--rivals','3');
  $('cast').replaceChildren(...[1,0,2].map(seat=>{
    const member = mesa[seat];
    const card = node('div');
    card.classList.toggle('active',seat === stage.active);
    card.append(node('strong',member.nombre),node('small',member.rol));
    card.title = member.descripcion;
    return card;
  }));
}

function show(panel) {
  for (const id of ['plan','turno','resultado']) $(id).hidden = id !== panel;
  $('layout').dataset.stage = panel === 'plan' ? 'setup' : panel;
  const verdictShown = panel === 'resultado' && session?.resultado;
  $('verdict').hidden = !verdictShown;
  if (!verdictShown) delete $('scene').dataset.veredicto;
  $('scene-status').textContent = {plan:'MESA DE OPERACIONES', turno:'REVISIÓN EN CURSO', resultado:'VEREDICTO'}[panel];
  if (panel === 'plan') {
    $('round-label').textContent = 'PLAN';
    $('scene-caption').textContent = 'La mesa espera tu plan.';
  }
}

function fillSetups() {
  const used = state.journal.operaciones.map(t=>t.setup).filter(Boolean);
  $('setups').replaceChildren(...[...new Set([...used,...defaultSetups])].map(name=>{
    const option = node('option');
    option.value = name;
    return option;
  }));
}

const currentAsset = ()=>form.elements.activo.value;
const fundingFor = (idea, context = state.market[idea.activo])=>idea.activo === 'BTC' ? context?.derivados?.funding ?? null : null;

function renderMarket(asset, loading = false) {
  const context = state.market[asset];
  $('usar-precio').disabled = !context?.precio;
  if (!context) {
    $('market').replaceChildren(node('small',loading ? 'Trayendo datos de Binance…' : state.marketError[asset] || '','muted'));
    return;
  }
  const row = node('div',null,'market-row');
  row.append(node('strong',(asset === 'BTC' ? 'BTC ' : 'Oro ')+formatPrice(context.precio)));
  for (const tf of temporalidades) {
    const frame = context.temporalidades[tf];
    const chip = node('span',tf+' '+frame.estado,'chip trend-'+frame.estado.replace(/\s/g,'-'));
    chip.title = 'Precio contra EMA 21 y EMA 50 de '+tf+'. Volatilidad '+frame.regimen+'.';
    row.append(chip);
  }
  if (context.derivados) row.append(node('span','Funding '+formatFunding(context.derivados.funding),'chip'));
  $('market').replaceChildren(row,node('small',context.fuente,'muted'));
}

async function loadMarket(asset) {
  if (state.market[asset] && Date.now()-Date.parse(state.market[asset].actualizado) < 60000) return state.market[asset];
  renderMarket(asset,true);
  try {
    state.market[asset] = await api('/mercado?activo='+asset);
    delete state.marketError[asset];
  } catch (error) {
    state.marketError[asset] = error.message;
  }
  if (currentAsset() === asset) {
    renderMarket(asset);
    updateCalc();
  }
  return state.market[asset] ?? null;
}

function calcRows(idea, calc) {
  const costs = calc.comisiones+Math.max(0,calc.funding?.costo ?? 0);
  const rows = [
    ['Tamaño',formatQty(calc.cantidad,idea.activo)],
    ['Nocional',formatMoney(calc.nocional)],
    ['Arriesgás',formatMoney(calc.riesgoMonto)+' · '+formatPct(idea.riesgoPct)],
    ['R:R',formatNumber(calc.rr,2)+' · neto '+formatNumber(calc.rrNeto,2)],
    ['Distancia al stop',formatPct(calc.distanciaPct)],
    idea.instrumento === 'spot' ? ['Capital usado',formatPct(calc.nocional/calc.capital*100,0)] :
      ['Liquidación aprox.',formatPrice(calc.liquidacion)+' · margen '+formatMoney(calc.margen)],
    ['Costos estimados',formatMoney(costs)+' · '+formatNumber(costs/calc.riesgoMonto,2)+' R']
  ];
  if (calc.funding) {
    rows.push(['Funding en '+formatNumber(calc.funding.dias,0)+' días',(calc.funding.costo >= 0 ? 'pagás ' : 'cobrás ')+formatMoney(Math.abs(calc.funding.costo))]);
  }
  return rows;
}

function renderCalc(target, idea, calc) {
  if (!calc.valido) {
    const empty = [idea.entrada,idea.stop,idea.objetivo].every(Number.isNaN);
    const item = node('div',null,'calc-empty');
    item.append(node('dt','Cálculo'),node('dd',empty ? 'Completá entrada, stop y objetivo para ver el tamaño.' : calc.errores[0]));
    target.replaceChildren(item);
    return;
  }
  target.replaceChildren(...calcRows(idea,calc).map(([label,value])=>{
    const item = node('div');
    item.append(node('dt',label),node('dd',value));
    return item;
  }));
}

function updateCalc() {
  const idea = normalizeIdea(Object.fromEntries(new FormData(form)));
  $('campo-apalancamiento').hidden = idea.instrumento === 'spot';
  form.elements.dias.placeholder = String(diasPorTemporalidad[idea.tf]);
  const calc = calculate(idea,state.journal.ajustes,fundingFor(idea));
  renderCalc($('calc'),idea,calc);
  return {idea, calc};
}
form.oninput = ()=>{
  $('plan-status').textContent = '';
  updateCalc();
};
form.elements.activo.onchange = ()=>loadMarket(currentAsset());
$('usar-precio').onclick = ()=>{
  const price = state.market[currentAsset()]?.precio;
  if (!price) return;
  form.elements.entrada.value = String(price);
  updateCalc();
};

function setBusy(value, message = '') {
  busy = value;
  for (const id of ['send','pass','mic','answer','repeat','a-la-mesa']) $(id).disabled = value;
  $('turn-status').textContent = message;
}

function deskPayload() {
  const {idea, calculo, contexto, checks, turns} = session;
  const pick = ['riesgoMonto','distancia','distanciaPct','cantidad','nocional','apalancamiento','apalancamientoNecesario','margen','liquidacion','rr','rrNeto','comisiones','comisionesR','funding'];
  return {
    idea:{...idea, grafico:undefined},
    calculo:Object.fromEntries(pick.map(key=>[key,calculo[key]])),
    contexto:contexto ? {precio:contexto.precio, temporalidades:contexto.temporalidades, niveles:contexto.niveles, derivados:contexto.derivados} : null,
    observaciones:checks.map(({quien,nivel,texto})=>({quien,nivel,texto})),
    historial:turns.filter(t=>t.pregunta).map(t=>({quien:t.member.nombre, pregunta:t.pregunta, respuesta:t.respuesta}))
  };
}

async function askAI(body) {
  if (!session.ai || state.aiFailed) return null;
  try {
    return await api('/mesa/turno',{...body,...deskPayload()});
  } catch {
    state.aiFailed = true;
    updateMode();
    return null;
  }
}

form.onsubmit = async event=>{
  event.preventDefault();
  if (busy) return;
  const {idea, calc} = updateCalc();
  if (!calc.valido) {
    $('plan-status').textContent = calc.errores.join(' ');
    return;
  }
  busy = true;
  $('a-la-mesa').disabled = true;
  $('plan-status').textContent = 'Preparando la mesa…';
  const contexto = await loadMarket(idea.activo);
  busy = false;
  $('a-la-mesa').disabled = false;
  $('plan-status').textContent = '';
  const calculo = calculate(idea,state.journal.ajustes,fundingFor(idea,contexto));
  const checks = review({
    idea, calculo, contexto, operaciones:state.journal.operaciones, ajustes:state.journal.ajustes,
    eventos:[...(state.journal.eventosBase ?? eventosBase),...(state.journal.eventos ?? [])], ahora:Date.now()
  });
  state.aiFailed = false;
  updateMode();
  session = {idea, calculo, contexto, checks, turns:mesa.map(member=>({member, pregunta:'', respuesta:''})), index:0, ai:state.ai && $('usar-ia').checked};
  show('turno');
  await openTurn();
};

function renderObservations(member) {
  const own = session.checks.filter(check=>check.quien === member.id);
  $('obs').replaceChildren(...(own.length ? own : [{nivel:'ok', texto:'Sin observaciones de este lado.'}]).map(check=>{
    const item = node('li',check.texto,'nivel-'+check.nivel);
    item.prepend(node('b',{bloquea:'Bloquea',alerta:'Alerta',info:'Dato',ok:'Bien'}[check.nivel]));
    return item;
  }));
}

async function openTurn() {
  const current = session;
  const turn = current.turns[current.index];
  const {member} = turn;
  stage.active = current.index;
  stage.lookAt = -1;
  renderCast();
  $('speaker').textContent = member.nombre+' · '+member.rol;
  $('round-label').textContent = 'PREGUNTA '+(current.index+1)+' / '+current.turns.length;
  $('scene-caption').textContent = member.nombre+' tiene la palabra.';
  $('question').textContent = '';
  $('answer').value = '';
  renderObservations(member);
  setBusy(true,current.ai && !state.aiFailed ? member.nombre+' está mirando tu plan…' : '');
  const result = await askAI({fase:'pregunta', personaje:member.id});
  if (session !== current) return;
  turn.pregunta = result?.pregunta || questionFor(member,current.checks,current.idea.activo);
  setBusy(false,current.ai && state.aiFailed ? 'La IA no respondió. Sigo con las preguntas de la mesa.' : '');
  $('question').textContent = turn.pregunta;
  speak(turn.pregunta,member);
  $('answer').focus({preventScroll:true});
}

async function answer(passed) {
  if (busy || !session) return;
  const value = passed ? '' : $('answer').value.trim();
  if (!value && !passed) {
    $('turn-status').textContent = 'Escribí, dictá o pasá la pregunta.';
    return;
  }
  stopMic();
  stopSpeech();
  session.turns[session.index].respuesta = value;
  session.index++;
  if (session.index < session.turns.length) await openTurn();
  else await deliberate();
}
$('send').onclick = ()=>answer(false);
$('pass').onclick = ()=>answer(true);
$('repeat').onclick = ()=>{
  const turn = session?.turns[session.index];
  if (!voice) $('turn-status').textContent = 'Activá la voz para escuchar.';
  else if (turn?.pregunta) speak(turn.pregunta,turn.member);
};
$('answer').onkeydown = event=>{
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) answer(false);
};

async function deliberate() {
  const current = session;
  stage.active = -1;
  renderCast();
  $('round-label').textContent = 'DELIBERACIÓN';
  $('scene-caption').textContent = 'La mesa delibera.';
  setBusy(true,current.ai && !state.aiFailed ? 'La mesa delibera…' : '');
  const local = localVerdict(current.checks,current.turns.map(t=>t.respuesta));
  const ai = await askAI({fase:'veredicto'});
  setBusy(false);
  if (session !== current) return;
  const veredicto = ai ? worstVerdict(ruleFloor(current.checks),ai.veredicto) : local.estado;
  const motivos = ai ? [...current.checks.filter(c=>['bloquea','alerta'].includes(c.nivel)).map(c=>c.texto),...ai.puntos] : local.motivos;
  const fallback = veredicto === 'aprobado' && motivos.length ?
    'El plan respeta tus reglas, pero revisá estas observaciones antes de entrar.' : verdictText[veredicto][1];
  // Si las reglas endurecen el veredicto de la IA, su resumen ya no corresponde.
  const resumen = ai && ai.veredicto === veredicto && ai.resumen ? ai.resumen : fallback;
  current.resultado = {veredicto, resumen, motivos, ia:Boolean(ai)};
  renderResult();
}

function renderResult() {
  const {resultado, idea, calculo} = session;
  const observed = resultado.veredicto === 'aprobado' && resultado.motivos.length > 0;
  const title = observed ? 'Aprobado con observaciones' : verdictText[resultado.veredicto][0];
  show('resultado');
  $('scene').dataset.veredicto = resultado.veredicto;
  $('verdict-title').textContent = verdictText[resultado.veredicto][0];
  $('round-label').textContent = title.toUpperCase();
  $('scene-caption').textContent = resultado.ia ? 'Veredicto con reglas de riesgo e IA.' : 'Veredicto con reglas de riesgo locales.';
  $('result-title').textContent = title;
  $('result-summary').textContent = resultado.resumen;
  $('motivos').replaceChildren(...(resultado.motivos.length ? resultado.motivos : ['Sin alertas de riesgo.']).map(text=>node('li',text)));
  renderCalc($('result-calc'),idea,calculo);
  $('result-status').textContent = '';
  const rejected = resultado.veredicto === 'rechazado';
  $('registrar').textContent = rejected ? 'Registrar igual' : 'Registrar entrada';
  $('registrar').className = rejected ? 'secondary' : 'primary';
  $('guardar-idea').className = rejected ? 'primary' : 'secondary';
  $('registrar').disabled = $('guardar-idea').disabled = false;
  stage.active = 0;
  renderCast();
  speak(title+'. '+resultado.resumen,mesa[0]);
}

async function saveFromDesk(estado) {
  const {idea, contexto, turns, resultado} = session;
  const now = new Date().toISOString();
  const operacion = {
    id:session.guardada, ...idea, estado, capital:state.journal.ajustes.capital,
    apertura:estado === 'abierto' ? now : null,
    mesa:{
      veredicto:resultado.veredicto, motivos:resultado.motivos, resumen:resultado.resumen, ia:resultado.ia, fecha:now,
      preguntas:turns.map(t=>({quien:t.member.id, pregunta:t.pregunta, respuesta:t.respuesta}))
    },
    contexto:contexto ? {
      precio:contexto.precio,
      tendencia:Object.fromEntries(temporalidades.map(tf=>[tf,contexto.temporalidades[tf]?.estado])),
      regimen:contexto.temporalidades[idea.tf]?.regimen, funding:contexto.derivados?.funding ?? null
    } : null
  };
  $('registrar').disabled = $('guardar-idea').disabled = true;
  try {
    const {trade} = await api('/diario/guardar',{operacion});
    session.guardada = trade.id;
    diario.upsert(trade);
    $('result-status').textContent = estado === 'abierto' ?
      'Quedó registrada en el diario. Cerrala desde la pestaña Diario cuando salgas.' : 'Quedó guardada como idea en el diario.';
  } catch (error) {
    $('result-status').textContent = error.message;
    $('registrar').disabled = $('guardar-idea').disabled = false;
  }
}
$('registrar').onclick = ()=>saveFromDesk('abierto');
$('guardar-idea').onclick = ()=>saveFromDesk('idea');

function backToPlan() {
  stopMic();
  stopSpeech();
  session = null;
  busy = false;
  setBusy(false);
  stage.active = -1;
  renderCast();
  show('plan');
  updateCalc();
  form.elements.entrada.focus({preventScroll:true});
}
$('cancelar').onclick = backToPlan;
$('corregir').onclick = backToPlan;

function journalChanged() {
  fillSetups();
  updateCalc();
}

async function loadJournal() {
  try {
    const data = await api('/diario');
    state.journal = data;
    state.ai = data.ia === true;
  } catch (error) {
    $('plan-status').textContent = error.message;
    $('diario-status').textContent = error.message;
  }
  form.elements.riesgoPct.value = String(Math.min(1,state.journal.ajustes.riesgoMax));
  updateMode();
  journalChanged();
  diario.render();
}

window.addEventListener('pagehide',stopSpeech);
stage.seats = mesa.map(member=>member.modelo);
stage.venue = venues.length;
renderCast();
show('plan');
updateMode();
updateCalc();
showView(location.hash === '#diario' ? 'diario' : 'mesa',{focus:false});
loadJournal();
loadMarket(currentAsset());
