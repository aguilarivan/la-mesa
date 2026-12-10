import test from 'node:test';
import assert from 'node:assert/strict';
import { statistics, patterns, resultR, toCsv } from '../trading/estadisticas.js';

let day = 0;
function trade(r, extra = {}) {
  day++;
  const open = new Date(Date.UTC(2026,9,day,10)).toISOString();
  const close = new Date(Date.UTC(2026,9,day,20)).toISOString();
  return {
    id:'t'+day, estado:'cerrado', activo:'BTC', lado:'long', tf:'1D', setup:'Retesteo', entrada:100, stop:90, objetivo:130,
    riesgoPct:1, apertura:open, resultadoR:r, mesa:{veredicto:'aprobado'}, contexto:{tendencia:{'1W':'alcista'}},
    cierre:{fecha:close, precio:100+r*10, motivo:r > 0 ? 'objetivo' : 'stop', errores:[]}, ...extra
  };
}

test('resultado en R para long y short', ()=>{
  assert.equal(resultR({lado:'long', entrada:100, stop:90},120),2);
  assert.equal(resultR({lado:'short', entrada:100, stop:110},105),-.5);
  assert.equal(resultR({lado:'long', entrada:100, stop:100},120),null);
});

test('métricas, drawdown, rachas y grupos', ()=>{
  day = 0;
  const trades = [trade(2),trade(-1),trade(-1),trade(3,{setup:'Ruptura', tf:'4H'}),trade(-1),{id:'x', estado:'abierto', riesgoPct:.5},{id:'y', estado:'idea'}];
  const stats = statistics(trades);
  assert.equal(stats.n,5);
  assert.equal(stats.acierto,40);
  assert.equal(stats.expectativa,.4);
  assert.equal(stats.totalR,2);
  assert.equal(stats.factor,1.67);
  assert.equal(stats.maxDrawdownR,2);
  assert.equal(stats.rachaPerdedoraMax,2);
  assert.equal(stats.rachaActual,-1);
  assert.deepEqual(stats.curva,[0,2,1,0,3,2]);
  assert.equal(stats.abiertas,1);
  assert.equal(stats.riesgoAbierto,.5);
  assert.equal(stats.ideas,1);
  assert.equal(stats.grupos.setup[0].clave,'Retesteo');
  assert.equal(stats.grupos.temporalidad.find(g=>g.clave === '4H').totalR,3);
});

test('patrones de conducta con su costo', ()=>{
  day = 0;
  const trades = [
    trade(2), trade(1.5), trade(2.5),
    trade(-1.6,{cierre:{fecha:new Date(Date.UTC(2026,9,4,20)).toISOString(), precio:84, stopFinal:85, motivo:'stop', errores:[]}}),
    trade(-1,{contexto:{tendencia:{'1W':'bajista'}}, mesa:{veredicto:'rechazado'}}),
    trade(-1,{contexto:{tendencia:{'1W':'bajista'}}, mesa:{veredicto:'revisar'}, cierre:{fecha:new Date(Date.UTC(2026,9,6,20)).toISOString(), precio:90, motivo:'stop', errores:['Moví el stop','Entré por FOMO']}}),
    trade(.4,{cierre:{fecha:new Date(Date.UTC(2026,9,7,20)).toISOString(), precio:104, motivo:'manual', errores:['Entré por FOMO']}}),
    trade(.5,{cierre:{fecha:new Date(Date.UTC(2026,9,8,20)).toISOString(), precio:105, motivo:'manual', errores:[]}})
  ];
  const found = patterns(trades);
  const ids = found.map(p=>p.id);
  for (const id of ['stop','semanal','mesa','anticipada','error:Entré por FOMO']) assert.ok(ids.includes(id),id);
  const weekly = found.find(p=>p.id === 'semanal');
  assert.equal(weekly.n,2);
  assert.equal(weekly.expectativa,-1);
  assert.match(weekly.detalle,/expectativa de −?-1 R/);
  assert.ok(found[0].costo >= found.at(-1).costo,'ordenados por costo');
});

test('detecta entradas tras dos pérdidas y revancha', ()=>{
  day = 0;
  const a = trade(-1), b = trade(-1);
  const c = trade(-1,{apertura:new Date(Date.parse(b.cierre.fecha)+2*3600000).toISOString(), riesgoPct:2});
  c.cierre.fecha = new Date(Date.parse(c.apertura)+3600000).toISOString();
  const d = trade(-1,{apertura:new Date(Date.parse(c.cierre.fecha)+3600000).toISOString(), riesgoPct:2});
  const found = patterns([a,b,c,d,trade(2),trade(1)]);
  const after = found.find(p=>p.id === 'dos-perdidas');
  assert.ok(after);
  assert.equal(after.n,3);
  assert.match(after.detalle,/arriesgaste 1,67 % contra 1 % habitual/);
  assert.equal(found.find(p=>p.id === 'revancha')?.n,2);
});

test('CSV con escapes y sin fórmulas', ()=>{
  const csv = toCsv([{id:'a', estado:'cerrado', tesis:'=HYPERLINK("x")', setup:'Ruptura, con cierre', resultadoR:-1}]);
  const [header,row] = csv.split('\n');
  assert.ok(header.startsWith('id,estado'));
  assert.match(row,/"Ruptura, con cierre"/);
  assert.match(row,/"'=HYPERLINK\(""x""\)"/);
  assert.match(row,/,-1,/);
});
