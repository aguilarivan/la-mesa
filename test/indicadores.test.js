import test from 'node:test';
import assert from 'node:assert/strict';
import { parseKlines, sma, ema, atrSeries, percentileRank, trend, buildContext, summarizeDerivatives } from '../trading/indicadores.js';
import { bullishSeries, rows, hour } from './helpers.js';

test('medias y ATR con valores conocidos', ()=>{
  assert.equal(sma([1,2,3,4,5],5),3);
  assert.equal(sma([1,2],3),null);
  assert.equal(ema([2,2,2,2],3),2);
  const candles = parseKlines(rows({count:20,start:0,step:hour,from:100,drift:0}));
  const atr = atrSeries(candles,14).at(-1);
  assert.ok(Math.abs(atr-10) < 1e-9,'rango constante de 10');
  assert.equal(percentileRank([1,2,3,4],4),88);
});

test('la tendencia distingue alcista, bajista y mixta', ()=>{
  const up = Array.from({length:80},(_,i)=>100+i);
  const down = Array.from({length:80},(_,i)=>200-i);
  assert.equal(trend(up).estado,'alcista');
  assert.equal(trend(down).estado,'bajista');
  assert.equal(trend([...up,120]).estado,'mixta');
  assert.equal(trend([1,2,3]).estado,'sin datos');
});

test('el contexto ignora la vela abierta y arma niveles', ()=>{
  const now = Date.UTC(2026,11,10,13);
  const raw = bullishSeries(now);
  const series = {h4:parseKlines(raw.h4), d1:parseKlines(raw.d1), w1:parseKlines(raw.w1)};
  const context = buildContext('BTC',series,now,null);
  assert.equal(context.precio,Math.round(series.h4.at(-1).c));
  for (const tf of ['4H','1D','1W']) {
    assert.equal(context.temporalidades[tf].estado,'alcista',tf);
    assert.ok(context.temporalidades[tf].atr > 0);
    assert.ok(context.temporalidades[tf].ultimoCierre < now);
  }
  const names = context.niveles.map(level=>level.nombre);
  for (const name of ['Apertura semanal','Máximo de la semana anterior','Apertura mensual','SMA 200 diaria','EMA 21 semanal','SMA 50 semanal']) {
    assert.ok(names.includes(name),name);
  }
  const prices = context.niveles.map(level=>level.precio);
  assert.deepEqual(prices,[...prices].sort((a,b)=>b-a));
});

test('resume funding y open interest de Binance', ()=>{
  const summary = summarizeDerivatives({
    premium:{lastFundingRate:'0.00012'},
    fundingHistory:[{fundingRate:'0.0001'},{fundingRate:'0.0003'}],
    openInterest:[{sumOpenInterest:'100'},{sumOpenInterest:'105'},{sumOpenInterest:'110'}]
  });
  assert.equal(summary.funding,.00012);
  assert.ok(Math.abs(summary.fundingPromedio7d-.0002) < 1e-12);
  assert.equal(summary.oiCambio24h,10);
  assert.equal(summarizeDerivatives({premium:{}}),null);
});
