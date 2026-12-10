// Datos públicos de Binance, sin clave. El oro se sigue con PAXG/USDT, un token respaldado por oro físico.
import { parseKlines, buildContext, summarizeDerivatives } from './indicadores.js';

const spotHosts = ['https://api.binance.com','https://data-api.binance.vision'];
const futuresHost = 'https://fapi.binance.com';
export const simbolos = {
  BTC:{par:'BTCUSDT', fuente:'Binance · BTC/USDT', derivados:'BTCUSDT'},
  ORO:{par:'PAXGUSDT', fuente:'Binance · PAXG/USDT, token que sigue al oro spot', derivados:null}
};
const cache = new Map();
const cacheMs = 60000;

async function getJson(url, request) {
  const response = await request(url,{signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});
  if (!response.ok) throw Error('HTTP '+response.status);
  return response.json();
}

async function klines(symbol, interval, limit, request) {
  let lastError;
  for (const host of spotHosts) {
    try {
      const rows = parseKlines(await getJson(host+'/api/v3/klines?symbol='+symbol+'&interval='+interval+'&limit='+limit,request));
      if (rows.length) return rows;
      lastError = Error('Sin velas');
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function derivatives(symbol, request) {
  if (!symbol) return null;
  const [premium, fundingHistory, openInterest] = await Promise.allSettled([
    getJson(futuresHost+'/fapi/v1/premiumIndex?symbol='+symbol,request),
    getJson(futuresHost+'/fapi/v1/fundingRate?symbol='+symbol+'&limit=21',request),
    getJson(futuresHost+'/futures/data/openInterestHist?symbol='+symbol+'&period=4h&limit=7',request)
  ]);
  if (premium.status !== 'fulfilled') return null;
  return summarizeDerivatives({
    premium:premium.value,
    fundingHistory:fundingHistory.status === 'fulfilled' ? fundingHistory.value : [],
    openInterest:openInterest.status === 'fulfilled' ? openInterest.value : []
  });
}

export async function marketContext(asset, {request = fetch, now = Date.now()} = {}) {
  const symbol = simbolos[asset];
  if (!symbol) return null;
  const cached = cache.get(asset);
  if (cached && now-cached.at < cacheMs) return cached.value;
  const [h4, d1, w1, derived] = await Promise.all([
    klines(symbol.par,'4h',500,request),
    klines(symbol.par,'1d',400,request),
    klines(symbol.par,'1w',500,request),
    derivatives(symbol.derivados,request).catch(()=>null)
  ]);
  const value = {...buildContext(asset,{h4,d1,w1},now,derived), fuente:symbol.fuente};
  cache.set(asset,{at:now,value});
  return value;
}

export function clearMarketCache() {
  cache.clear();
}
