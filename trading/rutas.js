// Rutas HTTP de la mesa de riesgo y el diario. Devuelven true si atendieron la consulta.
import { marketContext } from './mercado.js';
import { deskTurn, journalReview } from './mesa-ia.js';
import { eventosBase } from './eventos.js';

export function createTradingRoutes({journal, aiConfigured, market = marketContext, desk = deskTurn, review = journalReview}) {
  async function journalCall(res, sendJson, task) {
    try {
      const result = await task();
      sendJson(res,result?.error ? 400 : 200,result);
    } catch (error) {
      sendJson(res,500,{error:/diario/.test(error.message) ? error.message : 'No pude leer ni guardar el diario.'});
    }
  }
  async function aiCall(res, sendJson, task) {
    if (!aiConfigured()) return sendJson(res,503,{error:'IA sin configurar.'});
    try {
      const result = await task();
      sendJson(res,result ? 200 : 400,result ?? {error:'Consulta inválida.'});
    } catch {
      sendJson(res,502,{error:'La IA no respondió.'});
    }
  }
  return async function handle(req, res, {sendJson, readJson}) {
    const {pathname, searchParams} = new URL(req.url,'http://localhost');
    if (req.method === 'GET' && pathname === '/diario') {
      await journalCall(res,sendJson,async()=>({...await journal.load(), eventosBase, ia:aiConfigured()}));
      return true;
    }
    if (req.method === 'GET' && pathname === '/mercado') {
      const asset = searchParams.get('activo');
      if (!['BTC','ORO'].includes(asset)) {
        sendJson(res,400,{error:'Activo inválido.'});
        return true;
      }
      try {
        sendJson(res,200,await market(asset));
      } catch {
        sendJson(res,502,{error:'No pude traer datos de Binance. La mesa puede revisar igual tu plan.'});
      }
      return true;
    }
    const posts = {
      '/diario/guardar':[60000,body=>journalCall(res,sendJson,()=>journal.saveTrade(body?.operacion))],
      '/diario/borrar':[2000,body=>journalCall(res,sendJson,()=>journal.deleteTrade(String(body?.id ?? '')))],
      '/diario/ajustes':[60000,body=>journalCall(res,sendJson,()=>journal.saveSettings(body))],
      '/diario/importar':[8000000,body=>journalCall(res,sendJson,()=>journal.importTrades(body))],
      '/diario/revision':[200000,body=>aiCall(res,sendJson,()=>review(body))],
      '/mesa/turno':[120000,body=>aiCall(res,sendJson,()=>desk(body))]
    };
    if (req.method === 'POST' && Object.hasOwn(posts,pathname)) {
      const [limit,run] = posts[pathname];
      const body = await readJson(req,res,limit);
      if (body !== undefined) await run(body);
      return true;
    }
    return false;
  };
}
