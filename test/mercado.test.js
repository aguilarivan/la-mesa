import test from 'node:test';
import assert from 'node:assert/strict';
import { marketContext, clearMarketCache } from '../trading/mercado.js';
import { bullishSeries } from './helpers.js';

const now = Date.UTC(2026,11,10,13);

function fakeBinance({spotDown = [], futuresDown = false} = {}) {
  const calls = [];
  const series = bullishSeries(now);
  const request = async url=>{
    calls.push(url);
    const {hostname, pathname, searchParams} = new URL(url);
    const reply = (ok,data)=>({ok, status:ok ? 200 : 451, json:async()=>data});
    if (spotDown.includes(hostname)) return reply(false,{});
    if (pathname === '/api/v3/klines') return reply(true,{'4h':series.h4,'1d':series.d1,'1w':series.w1}[searchParams.get('interval')]);
    if (futuresDown) return reply(false,{});
    if (pathname.endsWith('premiumIndex')) return reply(true,{lastFundingRate:'0.0001'});
    if (pathname.endsWith('fundingRate')) return reply(true,[{fundingRate:'0.0001'}]);
    if (pathname.endsWith('openInterestHist')) return reply(true,[{sumOpenInterest:'100'},{sumOpenInterest:'104'}]);
    return reply(false,{});
  };
  return {calls, request};
}

test('arma el contexto de BTC con velas y derivados de Binance', async ()=>{
  clearMarketCache();
  const {calls, request} = fakeBinance();
  const context = await marketContext('BTC',{request, now});
  assert.equal(context.activo,'BTC');
  assert.equal(context.temporalidades['1W'].estado,'alcista');
  assert.equal(context.derivados.funding,.0001);
  assert.equal(context.derivados.oiCambio24h,4);
  assert.ok(calls.some(url=>url.includes('symbol=BTCUSDT&interval=1w&limit=500')));
  const again = await marketContext('BTC',{request, now:now+1000});
  assert.equal(again,context,'usa la caché durante un minuto');
});

test('el oro usa PAXG, sin derivados, y cae al espejo público si api.binance.com no responde', async ()=>{
  clearMarketCache();
  const {calls, request} = fakeBinance({spotDown:['api.binance.com']});
  const context = await marketContext('ORO',{request, now});
  assert.equal(context.derivados,null);
  assert.match(context.fuente,/PAXG/);
  assert.ok(calls.some(url=>url.startsWith('https://data-api.binance.vision/api/v3/klines?symbol=PAXGUSDT')));
  assert.ok(!calls.some(url=>url.includes('fapi')));
});

test('sin futuros sigue con las velas; sin velas falla', async ()=>{
  clearMarketCache();
  const context = await marketContext('BTC',{request:fakeBinance({futuresDown:true}).request, now});
  assert.equal(context.derivados,null);
  clearMarketCache();
  await assert.rejects(marketContext('BTC',{request:fakeBinance({spotDown:['api.binance.com','data-api.binance.vision']}).request, now}));
  assert.equal(await marketContext('ETH',{request:fakeBinance().request, now}),null);
});
