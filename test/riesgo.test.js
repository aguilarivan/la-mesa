import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, normalizeIdea, review, questionFor, localVerdict, ruleFloor, worstVerdict, toNumber, ajustesBase } from '../trading/riesgo.js';
import { mesa } from '../trading/personajes.js';

const settings = {...ajustesBase, capital:10000, riesgoMax:1, riesgoCartera:3, comisionPerp:.05, mantenimiento:.5};
const idea = extra=>normalizeIdea({activo:'BTC', lado:'long', tf:'1D', instrumento:'perp', apalancamiento:3, entrada:100000, stop:98000, objetivo:106000, riesgoPct:1, dias:10, ...extra});
const now = Date.parse('2026-12-10T15:00:00Z');
const context = {
  activo:'BTC', precio:100500,
  temporalidades:{
    '4H':{estado:'alcista', atr:900, regimen:'normal', volPercentil:50},
    '1D':{estado:'alcista', atr:2500, regimen:'normal', volPercentil:50},
    '1W':{estado:'alcista', atr:7000, regimen:'normal', volPercentil:50}
  },
  niveles:[], derivados:{funding:.0001, fundingPromedio7d:.0001, oiCambio24h:2}
};

test('acepta números con coma decimal', ()=>{
  assert.equal(toNumber('0,5'),.5);
  assert.equal(toNumber('98.500,25'),98500.25);
  assert.equal(toNumber('98500.25'),98500.25);
  assert.equal(toNumber('25.000'),25000);
  assert.equal(toNumber('0.125'),.125);
  assert.equal(toNumber('2650.5'),2650.5);
  assert.ok(Number.isNaN(toNumber('')));
});

test('calcula tamaño, R:R, liquidación y costos', ()=>{
  const calc = calculate(idea(),settings,.0001);
  assert.equal(calc.valido,true);
  assert.equal(calc.riesgoMonto,100);
  assert.equal(calc.cantidad,.05);
  assert.equal(calc.nocional,5000);
  assert.equal(calc.rr,3);
  assert.ok(Math.abs(calc.liquidacion-100000*(1-1/3+.005)) < 1e-6);
  assert.ok(Math.abs(calc.comisiones-5) < 1e-9);
  assert.ok(Math.abs(calc.funding.costo-15) < 1e-9,'0,01 % × 3 × 10 días sobre 5000');
  assert.ok(calc.rrNeto < calc.rr);
});

test('rechaza planes incoherentes', ()=>{
  assert.equal(calculate(idea({stop:101000}),settings).valido,false);
  assert.equal(calculate(idea({lado:'short'}),settings).valido,false);
  assert.match(calculate(idea({entrada:''}),settings).errores[0],/entrada/);
});

test('un plan limpio no tiene bloqueos y se aprueba', ()=>{
  const plan = idea();
  const checks = review({idea:plan, calculo:calculate(plan,settings,.0001), contexto:context, ajustes:settings, ahora:now});
  assert.deepEqual(checks.filter(c=>['bloquea','alerta'].includes(c.nivel)),[]);
  assert.ok(checks.some(c=>c.nivel === 'info' && /funding se llevan 0,2 R/.test(c.texto)));
  assert.ok(checks.some(c=>c.nivel === 'ok'));
  assert.equal(ruleFloor(checks),'aprobado');
  assert.equal(localVerdict(checks,['Entro por el retesteo del máximo semanal','Si pierde el nivel en cierre diario salgo','No hay eventos y el funding es neutro']).estado,'aprobado');
});

test('bloquea riesgo excesivo y liquidación antes del stop', ()=>{
  const plan = idea({riesgoPct:2, apalancamiento:60});
  const checks = review({idea:plan, calculo:calculate(plan,settings), contexto:context, ajustes:settings, ahora:now});
  const blocked = checks.filter(c=>c.nivel === 'bloquea').map(c=>c.texto).join(' ');
  assert.match(blocked,/límite por trade/);
  assert.match(blocked,/liquidan/);
  assert.equal(localVerdict(checks,[]).estado,'rechazado');
});

test('el oso marca contra tendencia, stop corto y niveles en el camino', ()=>{
  const bearish = {...context, temporalidades:{...context.temporalidades, '1W':{estado:'bajista', atr:7000}, '1D':{estado:'bajista', atr:2500, regimen:'expandida', volPercentil:90}},
    niveles:[{nombre:'Máximo de la semana anterior', precio:101500},{nombre:'Mínimo diario anterior', precio:99150}]};
  const plan = idea({stop:99000, objetivo:104000});
  const checks = review({idea:plan, calculo:calculate(plan,settings), contexto:bearish, ajustes:settings, ahora:now});
  const bear = checks.filter(c=>c.quien === 'oso');
  assert.ok(bear.some(c=>/semanal está bajista/.test(c.texto)));
  assert.ok(bear.some(c=>c.nivel === 'alerta' && /ATR/.test(c.texto)));
  assert.ok(bear.some(c=>c.nivel === 'alerta' && /Antes del objetivo/.test(c.texto)));
  assert.ok(bear.some(c=>/pegado a Mínimo diario anterior/.test(c.texto)));
  assert.match(questionFor(mesa[1],checks,'BTC'),/1W está bajista/);
});

test('macro mira eventos, funding y exposición correlacionada', ()=>{
  const plan = idea();
  const hot = {...context, derivados:{funding:.0005, oiCambio24h:9}};
  const open = [{estado:'abierto', activo:'ORO', lado:'long', riesgoPct:1}];
  const events = [{fecha:'2026-12-15', nombre:'CPI de EE. UU.', impacto:'alto'},{fecha:'2027-03-17', nombre:'FOMC', impacto:'alto'}];
  const checks = review({idea:plan, calculo:calculate(plan,settings,.0005), contexto:hot, operaciones:open, ajustes:settings, eventos:events, ahora:now});
  const macro = checks.filter(c=>c.quien === 'macro').map(c=>c.texto).join(' ');
  assert.match(macro,/CPI de EE. UU. en 5 días/);
  assert.doesNotMatch(macro,/FOMC/);
  assert.match(macro,/largos están pagando caro/);
  assert.match(macro,/open interest subió/);
  assert.match(macro,/abierto en oro/);
});

test('detecta riesgo creciente después de dos pérdidas y revancha', ()=>{
  const closed = (fecha,r)=>({estado:'cerrado', resultadoR:r, riesgoPct:1, cierre:{fecha}});
  const history = [closed('2026-12-01T10:00:00Z',1.2),closed('2026-12-08T10:00:00Z',-1),closed('2026-12-10T09:00:00Z',-1)];
  const plan = idea({riesgoPct:1, });
  const checks = review({idea:{...plan, riesgoPct:1.5}, calculo:calculate({...plan, riesgoPct:1.5},settings), contexto:context, operaciones:history, ajustes:{...settings, riesgoMax:2}, ahora:now});
  const risk = checks.filter(c=>c.quien === 'riesgo').map(c=>c.texto).join(' ');
  assert.match(risk,/dos pérdidas y subís el riesgo/);
  assert.match(risk,/Cerraste una pérdida hace 6 h/);
});

test('el peor veredicto manda', ()=>{
  assert.equal(worstVerdict('aprobado','revisar'),'revisar');
  assert.equal(worstVerdict('rechazado','aprobado'),'rechazado');
  assert.equal(worstVerdict('aprobado','inventado'),'aprobado');
  assert.equal(localVerdict([{nivel:'alerta', texto:'x'}],['ok','']).estado,'revisar');
});

test('el oro pregunta por dólar y tasas reales si no hay observaciones', ()=>{
  assert.match(questionFor(mesa[2],[],'ORO'),/dólar/);
  assert.equal(questionFor(mesa[0],[],'BTC'),mesa[0].pregunta);
});
