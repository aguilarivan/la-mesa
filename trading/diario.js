// Diario de trading guardado en un archivo JSON local (datos/diario.json, fuera de Git).
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ajustesBase, calculate, normalizeIdea, toNumber } from './riesgo.js';
import { resultR } from './estadisticas.js';

const estados = ['idea','abierto','cerrado','descartado'];
const motivos = ['objetivo','stop','manual','trailing'];
const veredictos = ['aprobado','revisar','rechazado'];
const quienes = ['riesgo','oso','macro'];
const maxTrades = 5000;

const text = (value,limit)=>String(value ?? '').trim().slice(0,limit);
const isoDate = value=>{
  const time = Date.parse(value ?? '');
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};
const link = value=>/^https:\/\/\S+$/.test(value ?? '') ? String(value).slice(0,300) : '';
const finite = value=>{
  const number = toNumber(value);
  return Number.isFinite(number) ? number : null;
};
const round = (value,digits)=>Math.round(value*10**digits)/10**digits;
const trendState = value=>['alcista','bajista','mixta'].includes(value) ? value : null;
const list = (value,limit)=>Array.isArray(value) ? value.slice(0,limit) : [];

function sanitizeDesk(desk) {
  if (!desk || typeof desk !== 'object' || !veredictos.includes(desk.veredicto)) return null;
  return {
    veredicto:desk.veredicto,
    motivos:list(desk.motivos,10).map(item=>text(item,300)).filter(Boolean),
    resumen:text(desk.resumen,800),
    preguntas:list(desk.preguntas,6).map(item=>({
      quien:quienes.includes(item?.quien) ? item.quien : 'riesgo',
      pregunta:text(item?.pregunta,450),
      respuesta:text(item?.respuesta,2500)
    })),
    ia:desk.ia === true,
    fecha:isoDate(desk.fecha) ?? new Date().toISOString()
  };
}

function sanitizeContext(context) {
  if (!context || typeof context !== 'object') return null;
  const trend = context.tendencia ?? {};
  return {
    precio:finite(context.precio),
    tendencia:{'4H':trendState(trend['4H']), '1D':trendState(trend['1D']), '1W':trendState(trend['1W'])},
    regimen:text(context.regimen,20) || null,
    funding:finite(context.funding)
  };
}

function sanitizeClose(close) {
  const precio = finite(close?.precio), fecha = isoDate(close?.fecha);
  if (!(precio > 0) || !fecha) return null;
  return {
    precio, fecha,
    stopFinal:finite(close.stopFinal),
    motivo:motivos.includes(close.motivo) ? close.motivo : 'manual',
    nota:text(close.nota,2000),
    errores:[...new Set(list(close.errores,12).map(item=>text(item,60)).filter(Boolean))],
    emocion:text(close.emocion,30),
    grafico:link(close.grafico)
  };
}

export function sanitizeTrade(input, settings = ajustesBase, previous = null, now = Date.now()) {
  if (!input || typeof input !== 'object') return {error:'Operación inválida.'};
  const idea = normalizeIdea(input);
  const capital = finite(input.capital) ?? previous?.capital ?? finite(settings.capital);
  const calc = calculate(idea,{...settings,capital});
  if (!calc.valido) return {error:calc.errores[0]};
  const estado = estados.includes(input.estado) ? input.estado : 'idea';
  let cierre = null, resultadoR = null;
  if (estado === 'cerrado') {
    cierre = sanitizeClose(input.cierre);
    if (!cierre) return {error:'Para cerrar la operación falta el precio o la fecha de salida.'};
    resultadoR = resultR(idea,cierre.precio);
  }
  const entered = estado === 'abierto' || estado === 'cerrado';
  return {trade:{
    id:typeof input.id === 'string' && /^[\w-]{8,64}$/.test(input.id) ? input.id : randomUUID(),
    creado:previous?.creado ?? isoDate(input.creado) ?? new Date(now).toISOString(),
    estado, ...idea, capital,
    riesgoMonto:round(calc.riesgoMonto,2), cantidad:round(calc.cantidad,8),
    apertura:entered ? isoDate(input.apertura) ?? previous?.apertura ?? new Date(now).toISOString() : null,
    mesa:sanitizeDesk(input.mesa) ?? previous?.mesa ?? null,
    contexto:sanitizeContext(input.contexto) ?? previous?.contexto ?? null,
    cierre, resultadoR
  }};
}

function bounded(value, min, max, fallback) {
  const number = finite(value);
  return number !== null && number >= min && number <= max ? number : fallback;
}

export function sanitizeSettings(input = {}, current = ajustesBase) {
  return {
    capital:bounded(input.capital,1,1e12,current.capital),
    riesgoMax:bounded(input.riesgoMax,.01,100,current.riesgoMax),
    riesgoCartera:bounded(input.riesgoCartera,.01,100,current.riesgoCartera),
    comisionPerp:bounded(input.comisionPerp,0,5,current.comisionPerp),
    comisionSpot:bounded(input.comisionSpot,0,5,current.comisionSpot),
    mantenimiento:bounded(input.mantenimiento,0,20,current.mantenimiento)
  };
}

export function sanitizeEvents(input) {
  return list(input,200)
    .filter(event=>/^\d{4}-\d{2}-\d{2}$/.test(event?.fecha) && Number.isFinite(Date.parse(event.fecha)) && text(event?.nombre,80))
    .map(event=>({fecha:event.fecha, nombre:text(event.nombre,80), impacto:event.impacto === 'medio' ? 'medio' : 'alto'}));
}

const emptyJournal = ()=>({version:1, ajustes:{...ajustesBase}, eventos:[], operaciones:[]});

export function createJournal(file = new URL('../datos/diario.json',import.meta.url)) {
  const path = file instanceof URL ? fileURLToPath(file) : file;
  let queue = Promise.resolve();
  const serial = task=>{
    const run = queue.then(task,task);
    queue = run.catch(()=>{});
    return run;
  };
  async function load() {
    let raw;
    try {
      raw = await readFile(path,'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return emptyJournal();
      throw error;
    }
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      throw Error('El archivo del diario está dañado. Revisá '+path+' antes de seguir.');
    }
    return {
      version:1,
      ajustes:sanitizeSettings(data.ajustes,ajustesBase),
      eventos:sanitizeEvents(data.eventos),
      operaciones:Array.isArray(data.operaciones) ? data.operaciones.filter(t=>t && typeof t.id === 'string') : []
    };
  }
  async function persist(data) {
    await mkdir(dirname(path),{recursive:true});
    const temporary = path+'.tmp';
    await writeFile(temporary,JSON.stringify(data,null,1));
    await rename(temporary,path);
  }
  return {
    path, load,
    saveTrade:input=>serial(async()=>{
      const data = await load();
      const index = data.operaciones.findIndex(t=>t.id === input?.id);
      if (index < 0 && data.operaciones.length >= maxTrades) return {error:'El diario llegó al máximo de '+maxTrades+' operaciones.'};
      const result = sanitizeTrade(input,data.ajustes,index >= 0 ? data.operaciones[index] : null);
      if (result.error) return result;
      if (index >= 0) data.operaciones[index] = result.trade;
      else data.operaciones.push(result.trade);
      await persist(data);
      return result;
    }),
    deleteTrade:id=>serial(async()=>{
      const data = await load();
      const remaining = data.operaciones.filter(t=>t.id !== id);
      if (remaining.length === data.operaciones.length) return {error:'No encontré esa operación.'};
      data.operaciones = remaining;
      await persist(data);
      return {ok:true};
    }),
    saveSettings:input=>serial(async()=>{
      const data = await load();
      data.ajustes = sanitizeSettings(input?.ajustes,data.ajustes);
      if (input?.eventos !== undefined) data.eventos = sanitizeEvents(input.eventos);
      await persist(data);
      return {ajustes:data.ajustes, eventos:data.eventos};
    }),
    importTrades:input=>serial(async()=>{
      const data = await load();
      const incoming = list(input?.operaciones,maxTrades);
      let imported = 0, skipped = 0;
      for (const item of incoming) {
        const index = data.operaciones.findIndex(t=>t.id === item?.id);
        const result = sanitizeTrade(item,data.ajustes,index >= 0 ? data.operaciones[index] : null);
        if (result.error || (index < 0 && data.operaciones.length >= maxTrades)) {
          skipped++;
          continue;
        }
        if (index >= 0) data.operaciones[index] = result.trade;
        else data.operaciones.push(result.trade);
        imported++;
      }
      if (imported) await persist(data);
      return {importadas:imported, omitidas:skipped};
    })
  };
}
