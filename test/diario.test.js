import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createJournal, sanitizeTrade } from '../trading/diario.js';
import { createTradingRoutes } from '../trading/rutas.js';
import { deskTurn, journalReview } from '../trading/mesa-ia.js';

const plan = {activo:'BTC', lado:'long', tf:'1D', instrumento:'perp', apalancamiento:3, entrada:100000, stop:98000, objetivo:106000, riesgoPct:1, setup:'Retesteo'};

async function tempJournal(t) {
  const dir = await mkdtemp(join(tmpdir(),'diario-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return createJournal(join(dir,'datos','diario.json'));
}

test('guarda, cierra y borra operaciones en un archivo local', async t=>{
  const journal = await tempJournal(t);
  const empty = await journal.load();
  assert.equal(empty.operaciones.length,0);
  assert.equal(empty.ajustes.capital,10000);
  const {trade} = await journal.saveTrade({...plan, estado:'abierto', mesa:{veredicto:'aprobado', motivos:['ok'], preguntas:[{quien:'oso', pregunta:'¿Y?', respuesta:'Porque sí'}]}, contexto:{tendencia:{'1W':'alcista','1D':'raro'}}});
  assert.equal(trade.riesgoMonto,100);
  assert.equal(trade.cantidad,.05);
  assert.ok(trade.apertura);
  assert.equal(trade.contexto.tendencia['1D'],null);
  const closed = await journal.saveTrade({...trade, estado:'cerrado', cierre:{precio:104000, fecha:'2026-12-12T10:00:00Z', motivo:'manual', errores:['Salí antes de tiempo','Salí antes de tiempo']}});
  assert.equal(closed.trade.resultadoR,2);
  assert.deepEqual(closed.trade.cierre.errores,['Salí antes de tiempo']);
  assert.equal(closed.trade.mesa.veredicto,'aprobado','conserva la mesa al editar');
  const saved = JSON.parse(await readFile(journal.path,'utf8'));
  assert.equal(saved.operaciones.length,1);
  assert.equal((await journal.deleteTrade(trade.id)).ok,true);
  assert.ok((await journal.deleteTrade(trade.id)).error);
});

test('valida antes de guardar', async t=>{
  const journal = await tempJournal(t);
  assert.match((await journal.saveTrade({...plan, stop:101000})).error,/stop/);
  assert.match((await journal.saveTrade({...plan, estado:'cerrado'})).error,/precio o la fecha/);
  const odd = sanitizeTrade({...plan, id:'../../etc', grafico:'javascript:alert(1)', estado:'raro'});
  assert.notEqual(odd.trade.id,'../../etc');
  assert.equal(odd.trade.grafico,'');
  assert.equal(odd.trade.estado,'idea');
});

test('ajustes, eventos e importación', async t=>{
  const journal = await tempJournal(t);
  const settings = await journal.saveSettings({ajustes:{capital:'25.000', riesgoMax:0.5, riesgoCartera:-3}, eventos:[{fecha:'2026-12-15', nombre:'CPI'},{fecha:'mañana', nombre:'x'}]});
  assert.equal(settings.ajustes.capital,25000);
  assert.equal(settings.ajustes.riesgoMax,.5);
  assert.equal(settings.ajustes.riesgoCartera,3,'conserva el valor si el nuevo es inválido');
  assert.deepEqual(settings.eventos,[{fecha:'2026-12-15', nombre:'CPI', impacto:'alto'}]);
  const result = await journal.importTrades({operaciones:[{...plan, id:'importada-1'},{...plan, entrada:'nada'}]});
  assert.deepEqual(result,{importadas:1, omitidas:1});
  const data = await journal.load();
  assert.equal(data.operaciones[0].capital,25000);
});

test('no pisa un diario dañado', async t=>{
  const journal = await tempJournal(t);
  await journal.saveTrade(plan);
  await writeFile(journal.path,'{roto');
  await assert.rejects(journal.saveTrade(plan),/dañado/);
  assert.equal(await readFile(journal.path,'utf8'),'{roto');
});

function fakeResponse() {
  return {
    status:0, body:null,
    writeHead(status) { this.status = status; return this; },
    end(body) { this.body = body; }
  };
}

test('rutas: diario, mercado y mesa sin IA', async t=>{
  const journal = await tempJournal(t);
  let aiOn = false;
  const routes = createTradingRoutes({journal, aiConfigured:()=>aiOn, market:async asset=>({activo:asset, precio:1}),
    desk:async body=>({pregunta:'¿'+body.personaje+'?'})});
  const sendJson = (res,status,data)=>{ res.status = status; res.body = data; };
  const call = async (method,url,body)=>{
    const res = fakeResponse();
    const handled = await routes({method,url},res,{sendJson, readJson:async()=>body});
    return {handled, ...res};
  };
  assert.equal((await call('GET','/otra')).handled,false);
  const listed = await call('GET','/diario');
  assert.equal(listed.status,200);
  assert.ok(listed.body.eventosBase.length >= 8);
  assert.equal(listed.body.ia,false);
  assert.equal((await call('GET','/mercado?activo=ETH')).status,400);
  assert.equal((await call('GET','/mercado?activo=ORO')).body.activo,'ORO');
  assert.equal((await call('POST','/mesa/turno',{fase:'pregunta'})).status,503);
  aiOn = true;
  assert.equal((await call('POST','/mesa/turno',{personaje:'oso'})).body.pregunta,'¿oso?');
  const saved = await call('POST','/diario/guardar',{operacion:plan});
  assert.equal(saved.status,200);
  assert.equal((await call('POST','/diario/guardar',{operacion:{...plan, stop:200000}})).status,400);
});

test('la IA recibe datos acotados y devuelve formatos validados', async ()=>{
  let sent;
  const request = async (url,options)=>{
    sent = JSON.parse(options.body);
    const kind = sent.response_format.json_schema.name;
    const content = kind === 'mesa_pregunta' ? {pregunta:'  ¿Dónde está tu invalidación?  '} :
      kind === 'mesa_veredicto' ? {veredicto:'revisar', resumen:'Falta invalidación.', puntos:['a','',' b ']} :
      {resumen:'Muestra chica.', hallazgos:['x'], regla:'No operes después de dos pérdidas.'};
    return {ok:true, json:async()=>({choices:[{message:{content:JSON.stringify(content)}}]})};
  };
  const question = await deskTurn({fase:'pregunta', personaje:'riesgo', idea:{...plan, tesis:'x'.repeat(5000)}, historial:[]},request);
  assert.equal(question.pregunta,'¿Dónde está tu invalidación?');
  const user = JSON.parse(sent.messages[1].content);
  assert.equal(user.plan.tesis.length,2500);
  assert.match(user.rol,/Gestora de riesgo/);
  assert.equal(sent.response_format.json_schema.strict,true);
  const verdict = await deskTurn({fase:'veredicto', idea:plan},request);
  assert.deepEqual(verdict.puntos,['a','b']);
  assert.equal(await deskTurn({fase:'pregunta', personaje:'nadie', idea:plan},request),null);
  const reviewed = await journalReview({estadisticas:{n:3}},request);
  assert.equal(reviewed.regla,'No operes después de dos pérdidas.');
});
