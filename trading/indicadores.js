// Indicadores y contexto de mercado a partir de velas. Sin dependencias: se prueba con datos fijos.

export function parseKlines(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map(row=>({
    t:Number(row[0]), o:Number(row[1]), h:Number(row[2]), l:Number(row[3]), c:Number(row[4]),
    v:Number(row[5]), closeTime:Number(row[6])
  })).filter(c=>[c.t,c.o,c.h,c.l,c.c,c.closeTime].every(Number.isFinite));
}

export function sma(values, n) {
  if (values.length < n || n < 1) return null;
  let sum = 0;
  for (let i = values.length-n; i < values.length; i++) sum += values[i];
  return sum/n;
}

export function emaSeries(values, n) {
  if (values.length < n || n < 1) return [];
  const k = 2/(n+1);
  let value = values.slice(0,n).reduce((a,b)=>a+b,0)/n;
  const out = [value];
  for (let i = n; i < values.length; i++) {
    value = values[i]*k + value*(1-k);
    out.push(value);
  }
  return out;
}

export function ema(values, n) {
  return emaSeries(values,n).at(-1) ?? null;
}

// ATR de Wilder. Devuelve la serie completa para poder medir su percentil.
export function atrSeries(candles, n = 14) {
  if (candles.length <= n) return [];
  const ranges = candles.slice(1).map((c,i)=>{
    const prev = candles[i].c;
    return Math.max(c.h-c.l, Math.abs(c.h-prev), Math.abs(c.l-prev));
  });
  let value = ranges.slice(0,n).reduce((a,b)=>a+b,0)/n;
  const out = [value];
  for (let i = n; i < ranges.length; i++) {
    value = (value*(n-1)+ranges[i])/n;
    out.push(value);
  }
  return out;
}

export function percentileRank(values, x) {
  if (!values.length) return null;
  const below = values.filter(v=>v < x).length;
  const equal = values.filter(v=>v === x).length;
  return Math.round(100*(below+equal/2)/values.length);
}

export function trend(closes) {
  const fast = ema(closes,21), slow = ema(closes,50), close = closes.at(-1);
  if (fast === null || slow === null) return {estado:'sin datos', ema21:fast, ema50:slow};
  const estado = close > fast && fast > slow ? 'alcista' : close < fast && fast < slow ? 'bajista' : 'mixta';
  return {estado, ema21:fast, ema50:slow};
}

export function timeframeSummary(candles, now) {
  const closed = candles.filter(c=>c.closeTime < now);
  const closes = closed.map(c=>c.c);
  const atrs = atrSeries(closed,14);
  const atr = atrs.at(-1) ?? null;
  const pctSeries = atrs.slice(-180).map((value,i,list)=>{
    const candle = closed[closed.length-list.length+i];
    return value/candle.c;
  });
  const percentil = pctSeries.length >= 20 ? percentileRank(pctSeries,pctSeries.at(-1)) : null;
  const regimen = percentil === null ? 'sin datos' : percentil < 25 ? 'comprimida' : percentil > 75 ? 'expandida' : 'normal';
  return {
    ...trend(closes), atr, atrPct:atr && closes.length ? atr/closes.at(-1)*100 : null,
    volPercentil:percentil, regimen, ultimoCierre:closed.at(-1)?.closeTime ?? null
  };
}

function round(value) {
  if (value === null || !Number.isFinite(value)) return null;
  return value >= 1000 ? Math.round(value) : Math.round(value*100)/100;
}

export function keyLevels({d1, w1}, now) {
  const levels = [];
  const add = (nombre,precio)=>{ if (Number.isFinite(precio)) levels.push({nombre,precio:round(precio)}); };
  const week = w1.at(-1);
  if (week && week.closeTime >= now) add('Apertura semanal',week.o);
  const lastWeek = w1.filter(c=>c.closeTime < now).at(-1);
  if (lastWeek) {
    add('Máximo de la semana anterior',lastWeek.h);
    add('Mínimo de la semana anterior',lastWeek.l);
  }
  const date = new Date(now);
  const monthStart = Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1);
  const firstDay = d1.find(c=>c.t >= monthStart);
  if (firstDay && firstDay.t === monthStart) add('Apertura mensual',firstDay.o);
  const yesterday = d1.filter(c=>c.closeTime < now).at(-1);
  if (yesterday) {
    add('Máximo diario anterior',yesterday.h);
    add('Mínimo diario anterior',yesterday.l);
  }
  const dailyCloses = d1.filter(c=>c.closeTime < now).map(c=>c.c);
  const weeklyCloses = w1.filter(c=>c.closeTime < now).map(c=>c.c);
  add('SMA 200 diaria',sma(dailyCloses,200));
  add('SMA 20 semanal',sma(weeklyCloses,20));
  add('EMA 21 semanal',ema(weeklyCloses,21));
  add('SMA 50 semanal',sma(weeklyCloses,50));
  return levels.sort((a,b)=>b.precio-a.precio);
}

export function buildContext(asset, series, now, derivatives = null) {
  const price = series.h4.at(-1)?.c ?? series.d1.at(-1)?.c ?? null;
  const temporalidades = {
    '4H':timeframeSummary(series.h4,now),
    '1D':timeframeSummary(series.d1,now),
    '1W':timeframeSummary(series.w1,now)
  };
  for (const summary of Object.values(temporalidades)) {
    for (const key of ['ema21','ema50','atr']) summary[key] = round(summary[key]);
    if (summary.atrPct !== null) summary.atrPct = Math.round(summary.atrPct*100)/100;
  }
  return {activo:asset, precio:round(price), actualizado:new Date(now).toISOString(), temporalidades, niveles:keyLevels(series,now), derivados:derivatives};
}

export function summarizeDerivatives({premium, fundingHistory, openInterest}) {
  const funding = Number(premium?.lastFundingRate);
  const history = Array.isArray(fundingHistory) ? fundingHistory.map(item=>Number(item.fundingRate)).filter(Number.isFinite) : [];
  const oi = Array.isArray(openInterest) ? openInterest.map(item=>Number(item.sumOpenInterest)).filter(Number.isFinite) : [];
  if (!Number.isFinite(funding)) return null;
  return {
    funding,
    fundingPromedio7d:history.length ? history.reduce((a,b)=>a+b,0)/history.length : null,
    oiCambio24h:oi.length >= 2 && oi[0] > 0 ? Math.round((oi.at(-1)/oi[0]-1)*1000)/10 : null
  };
}
