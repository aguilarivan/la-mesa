import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { aiConfigured, oralTurn } from './oral-ai.js';
import { createRealtimeCall } from './realtime.js';
import { demoAudioFiles } from './demo-content.js';
import { closingAudioFiles } from './exam-outcome.js';
import { createJournal } from './trading/diario.js';
import { createTradingRoutes } from './trading/rutas.js';

const files = new Map([
  ['/', ['index.html','text/html']], ['/style.css',['style.css','text/css']],
  ['/app.js',['app.js','text/javascript']], ['/characters.js',['characters.js','text/javascript']],
  ['/live-call.js',['live-call.js','text/javascript']], ['/demo-content.js',['demo-content.js','text/javascript']], ['/exam-outcome.js',['exam-outcome.js','text/javascript']], ['/venues.js',['venues.js','text/javascript']], ['/scene.js',['scene.js','text/javascript']],
  ['/mesa.webp',['mesa.webp','image/webp']], ['/plantel.webp',['plantel.webp','image/webp']],
  ['/plantel-raros.webp',['plantel-raros.webp','image/webp']], ['/escenarios.webp',['escenarios.webp','image/webp']],
  ['/three.module.js',['node_modules/three/build/three.module.js','text/javascript']],
  ['/three.core.js',['node_modules/three/build/three.core.js','text/javascript']],
  ['/stage.js',['stage.js','text/javascript']],
  ['/trading',['trading.html','text/html']], ['/trading.css',['trading.css','text/css']],
  ['/trading.js',['trading.js','text/javascript']], ['/trading-diario.js',['trading-diario.js','text/javascript']],
  ...['riesgo','estadisticas','personajes','eventos','ui'].map(name=>['/trading/'+name+'.js',['trading/'+name+'.js','text/javascript']]),
  ...[...demoAudioFiles,...closingAudioFiles].map(name=>['/audio/'+name+'.mp3',['audio/'+name+'.mp3','audio/mpeg']])
]);
function readPdf(pdf) {
  return new Promise((resolve,reject)=>{
    const child = spawn('pdftotext',['-enc','UTF-8','-','-'],{timeout:10000});
    child.on('error',reject);
    child.stdin.on('error',reject);
    child.stderr.resume();
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',piece=>{ if (output.length < 200000) output += piece; });
    child.on('close',code=>code === 0 ? resolve(output.slice(0,200000)) : reject(Error('PDF inválido')));
    child.stdin.end(pdf);
  });
}
function sendJson(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(data));
}
async function readJson(req,res,limit) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    sendJson(res,415,{error:'Consulta inválida.'});
    return undefined;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size += chunk.length;
    if (size > limit) {
      sendJson(res,413,{error:'La consulta es demasiado larga.'});
      return undefined;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    sendJson(res,400,{error:'Consulta inválida.'});
    return undefined;
  }
}
const trading = createTradingRoutes({journal:createJournal(process.env.LA_MESA_DIARIO || undefined),aiConfigured});
const port = Number(process.env.PORT || 4173);
let pdfInUse = false;
const server = createServer({requestTimeout:20000,headersTimeout:10000},async (req,res)=>{
  const localPort = req.socket.localPort;
  const allowedHosts = ['127.0.0.1','localhost'].flatMap(name=>localPort === 80 ? [name,name+':80'] : [name+':'+localPort]);
  const host = req.headers.host;
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Permissions-Policy','camera=(), geolocation=(), microphone=(self)');
  res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; media-src 'self' blob:");
  if (!allowedHosts.includes(host)) return sendJson(res,403,{error:'Accedé desde localhost.'});
  if (req.method === 'POST' && (
    ['cross-site','same-site'].includes(req.headers['sec-fetch-site']) ||
    (req.headers.origin && req.headers.origin !== 'http://'+host)
  )) return sendJson(res,403,{error:'Origen no permitido.'});

  if (req.method === 'GET' && req.url === '/ai/status') return sendJson(res,200,{enabled:aiConfigured()});
  if (req.method === 'POST' && ['/ai/turn','/ai/live'].includes(req.url)) {
    if (!aiConfigured()) return sendJson(res,503,{error:'IA sin configurar.'});
    const input = await readJson(req,res,180000);
    if (input === undefined) return;
    try {
      if (req.url === '/ai/live') {
        const answer = await createRealtimeCall(input);
        if (!answer) return sendJson(res,400,{error:'Consulta de voz inválida.'});
        return res.writeHead(200,{'Content-Type':'application/sdp','Cache-Control':'no-store'}).end(answer);
      }
      const result = await oralTurn(input);
      return result ? sendJson(res,200,result) : sendJson(res,400,{error:'Consulta inválida.'});
    } catch {
      return sendJson(res,502,{error:req.url === '/ai/live' ? 'No se pudo conectar la voz en vivo. Revisá la configuración de OpenAI.' : 'La IA no respondió.'});
    }
  }
  if (req.method === 'POST' && req.url === '/pdf') {
    if (pdfInUse) return res.writeHead(429).end('Hay otro PDF en proceso. Probá de nuevo.');
    pdfInUse = true;
    try {
      const chunks = [];
      let bytes = 0;
      if (Number(req.headers['content-length']) > 10_000_000) return res.writeHead(413).end('El archivo supera los 10 MB.');
      for await (const chunk of req.iterator({destroyOnReturn:false})) {
        bytes += chunk.length;
        if (bytes > 10_000_000) return res.writeHead(413).end('El archivo supera los 10 MB.');
        chunks.push(chunk);
      }
      const pdf = Buffer.concat(chunks);
      if (pdf.subarray(0,5).toString() !== '%PDF-') return res.writeHead(422).end('El archivo no parece ser un PDF.');
      const output = await readPdf(pdf);
      if (!output.trim()) return res.writeHead(422).end('El PDF no tiene texto seleccionable. Pegá el texto de tus apuntes.');
      return res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'}).end(output);
    } catch {
      return res.writeHead(422).end('No pude leer ese PDF. Probá con otro o pegá el texto.');
    } finally {
      pdfInUse = false;
    }
  }
  if (await trading(req,res,{sendJson,readJson})) return;
  const item = files.get(req.url);
  if (req.method !== 'GET' || !item) return res.writeHead(404).end();
  try {
    const data = await readFile(new URL(item[0],import.meta.url));
    res.writeHead(200,{'Content-Type':item[1] + (item[1].startsWith('text/') ? '; charset=utf-8' : '')}).end(data);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(port,'127.0.0.1',function(){
  const base = 'http://127.0.0.1:' + this.address().port;
  console.log('La Mesa · ' + base + '\nMesa de riesgo y diario · ' + base + '/trading');
});
