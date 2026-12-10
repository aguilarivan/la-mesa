// Métricas y patrones de conducta del diario. Todo en múltiplos de R para comparar trades de distinto tamaño.
import { opposes, formatNumber } from './riesgo.js';

const sum = values=>values.reduce((a,b)=>a+b,0);
const mean = values=>values.length ? sum(values)/values.length : null;
const round = (value,digits = 2)=>value === null || !Number.isFinite(value) ? null : Math.round(value*10**digits)/10**digits;
const time = value=>Date.parse(value ?? '');

export const erroresFrecuentes = [
  'Moví el stop', 'Entré tarde', 'Salí antes de tiempo', 'Tamaño excesivo',
  'Fuera de mi plan', 'Entré por FOMO', 'Revancha', 'No respeté la invalidación'
];
export const emociones = ['Tranquilo', 'Confiado', 'Ansioso', 'Eufórico', 'Frustrado', 'Con miedo'];

export function resultR(trade, exitPrice) {
  const {lado, entrada, stop} = trade ?? {};
  const risk = lado === 'long' ? entrada-stop : stop-entrada;
  if (!(risk > 0) || !Number.isFinite(exitPrice)) return null;
  return round((lado === 'long' ? exitPrice-entrada : entrada-exitPrice)/risk);
}

export function plannedRR(trade) {
  const risk = Math.abs(trade.entrada-trade.stop);
  return risk > 0 ? Math.abs(trade.objetivo-trade.entrada)/risk : null;
}

export function closedTrades(trades) {
  return trades
    .filter(t=>t.estado === 'cerrado' && Number.isFinite(t.resultadoR) && Number.isFinite(time(t.cierre?.fecha)))
    .sort((a,b)=>time(a.cierre.fecha)-time(b.cierre.fecha));
}

export function summarize(list) {
  const results = list.map(t=>t.resultadoR);
  const wins = results.filter(r=>r > 0), losses = results.filter(r=>r < 0);
  const won = sum(wins), lost = -sum(losses);
  return {
    n:results.length,
    acierto:results.length ? round(wins.length/results.length*100,1) : null,
    expectativa:round(mean(results)),
    totalR:round(sum(results)),
    factor:lost > 0 ? round(won/lost) : null,
    promedioGanador:round(mean(wins)),
    promedioPerdedor:round(mean(losses))
  };
}

function groupBy(list, key) {
  const groups = new Map();
  for (const trade of list) {
    const name = key(trade) || 'Sin dato';
    if (!groups.has(name)) groups.set(name,[]);
    groups.get(name).push(trade);
  }
  return [...groups].map(([clave,items])=>({clave,...summarize(items)})).sort((a,b)=>b.n-a.n || a.clave.localeCompare(b.clave));
}

export const verdictLabel = trade=>trade.mesa?.veredicto ? {aprobado:'Aprobado', revisar:'Revisar', rechazado:'Rechazado'}[trade.mesa.veredicto] : 'Sin mesa';

export function statistics(trades) {
  const closed = closedTrades(trades);
  let equity = 0, peak = 0, drawdown = 0, lossStreak = 0, worstStreak = 0;
  const curva = [0];
  for (const {resultadoR} of closed) {
    equity += resultadoR;
    peak = Math.max(peak,equity);
    drawdown = Math.max(drawdown,peak-equity);
    curva.push(round(equity));
    lossStreak = resultadoR < 0 ? lossStreak+1 : 0;
    worstStreak = Math.max(worstStreak,lossStreak);
  }
  let current = 0;
  for (let i = closed.length-1; i >= 0; i--) {
    const sign = Math.sign(closed[i].resultadoR);
    if (!sign || (current && Math.sign(current) !== sign)) break;
    current += sign;
  }
  const open = trades.filter(t=>t.estado === 'abierto');
  return {
    ...summarize(closed),
    maxDrawdownR:round(drawdown), curva, rachaPerdedoraMax:worstStreak, rachaActual:current,
    abiertas:open.length, riesgoAbierto:round(sum(open.map(t=>Number(t.riesgoPct) || 0))),
    ideas:trades.filter(t=>t.estado === 'idea').length,
    grupos:{
      setup:groupBy(closed,t=>t.setup),
      temporalidad:groupBy(closed,t=>t.tf),
      activo:groupBy(closed,t=>t.activo === 'ORO' ? 'Oro' : 'Bitcoin'),
      mesa:groupBy(closed,verdictLabel),
      lado:groupBy(closed,t=>t.lado === 'short' ? 'Short' : 'Long')
    }
  };
}

const openedAt = trade=>time(trade.apertura || trade.creado);

export function patterns(trades) {
  const closed = closedTrades(trades);
  const found = [];
  const compare = (id, titulo, match, extra = ()=>'')=>{
    const yes = closed.filter(match), rest = closed.filter(t=>!match(t));
    if (yes.length < 2) return;
    const a = summarize(yes), b = rest.length ? summarize(rest) : null;
    const versus = b ? ' contra '+fmt(b.expectativa)+' en el resto' : '';
    found.push({
      id, titulo, n:yes.length, expectativa:a.expectativa, resto:b?.expectativa ?? null,
      costo:b ? round((b.expectativa-a.expectativa)*yes.length) : null,
      detalle:yes.length+' trades, expectativa de '+fmt(a.expectativa)+versus+'.'+extra(yes,rest)
    });
  };
  const movedStop = t=>{
    const final = t.cierre?.stopFinal;
    const moved = Number.isFinite(final) && (t.lado === 'long' ? final < t.stop : final > t.stop);
    return moved || (t.cierre?.errores ?? []).includes('Moví el stop');
  };
  compare('stop','Moviste el stop en contra',movedStop);
  compare('semanal','Operaste contra la tendencia semanal',t=>opposes(t.lado,t.contexto?.tendencia?.['1W']));
  compare('mesa','Operaste contra el veredicto de la mesa',t=>['rechazado','revisar'].includes(t.mesa?.veredicto));
  compare('sin-mesa','Operaste sin pasar por la mesa',t=>!t.mesa);
  const priorCloses = t=>closed.filter(u=>u !== t && time(u.cierre.fecha) <= openedAt(t));
  compare('revancha','Entraste menos de 12 h después de una pérdida',t=>{
    const last = priorCloses(t).at(-1);
    return Boolean(last && last.resultadoR < 0 && openedAt(t)-time(last.cierre.fecha) < 12*3600000);
  });
  compare('dos-perdidas','Entraste después de dos pérdidas seguidas',t=>{
    const lastTwo = priorCloses(t).slice(-2);
    return lastTwo.length === 2 && lastTwo.every(u=>u.resultadoR < 0);
  },(yes,rest)=>{
    const a = mean(yes.map(t=>Number(t.riesgoPct)).filter(Number.isFinite));
    const b = mean(rest.map(t=>Number(t.riesgoPct)).filter(Number.isFinite));
    return a !== null && b !== null && a > b*1.1 ? ' Además arriesgaste '+formatNumber(a,2)+' % contra '+formatNumber(b,2)+' % habitual.' : '';
  });
  compare('anticipada','Cerraste antes de tiempo con ganancia',t=>{
    const planned = plannedRR(t);
    return t.cierre?.motivo === 'manual' && t.resultadoR > 0 && planned && t.resultadoR < planned*.5;
  });
  const tags = new Set(closed.flatMap(t=>t.cierre?.errores ?? []));
  for (const tag of tags) {
    if (tag === 'Moví el stop') continue;
    compare('error:'+tag,'Marcaste «'+tag+'»',t=>(t.cierre?.errores ?? []).includes(tag));
  }
  return found.sort((a,b)=>(b.costo ?? -Infinity)-(a.costo ?? -Infinity));
}

function fmt(value) {
  if (value === null) return '—';
  return (value > 0 ? '+' : '')+formatNumber(value,2)+' R';
}

const csvFields = [
  ['id',t=>t.id], ['estado',t=>t.estado], ['creado',t=>t.creado], ['apertura',t=>t.apertura],
  ['activo',t=>t.activo], ['lado',t=>t.lado], ['temporalidad',t=>t.tf], ['setup',t=>t.setup],
  ['instrumento',t=>t.instrumento], ['apalancamiento',t=>t.apalancamiento],
  ['entrada',t=>t.entrada], ['stop',t=>t.stop], ['objetivo',t=>t.objetivo],
  ['riesgo_pct',t=>t.riesgoPct], ['riesgo_monto',t=>t.riesgoMonto], ['cantidad',t=>t.cantidad],
  ['veredicto_mesa',t=>t.mesa?.veredicto], ['tendencia_1w',t=>t.contexto?.tendencia?.['1W']],
  ['cierre_fecha',t=>t.cierre?.fecha], ['cierre_precio',t=>t.cierre?.precio], ['stop_final',t=>t.cierre?.stopFinal],
  ['motivo_cierre',t=>t.cierre?.motivo], ['resultado_r',t=>t.resultadoR], ['emocion',t=>t.cierre?.emocion],
  ['errores',t=>(t.cierre?.errores ?? []).join(' | ')], ['tesis',t=>t.tesis], ['nota_cierre',t=>t.cierre?.nota],
  ['grafico',t=>t.grafico], ['grafico_cierre',t=>t.cierre?.grafico]
];

export function toCsv(trades) {
  const cell = value=>{
    if (value === undefined || value === null) return '';
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text) && !/^-?\d/.test(text)) text = "'"+text;
    return /[",\n;]/.test(text) ? '"'+text.replace(/"/g,'""')+'"' : text;
  };
  return [csvFields.map(([name])=>name).join(','),...trades.map(t=>csvFields.map(([,get])=>cell(get(t))).join(','))].join('\n');
}
