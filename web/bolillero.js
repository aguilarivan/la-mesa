// El bolillero: cada bolilla es una unidad del programa. Sacás una (o dos y elegís), la
// exponés sin interrupciones y la mesa repregunta. Acá está solo la lógica, sin pantalla:
// la usan app.js y los tests. El bolillero 3D está en bolillero-3d.js.
import { words } from './text.js';

/** Los tests lo reemplazan para que salga siempre la misma bolilla. */
export const random = { next: Math.random };

/** Con más temas sueltos, se agrupan para que el bolillero no pase de doce bolillas. */
const MAX_GROUPED = 12;

/** «Unidad 2: La memoria» → «La memoria». Si el título es solo el número, queda igual. */
export function cleanTitle(title) {
  const rest = title.replace(/^(?:unidad|tema|cap[ií]tulo|bolilla|m[oó]dulo|parte)\s+[\dIVXLC]+\b\s*[:.·—–-]?\s*/i,'').trim();
  return rest || title;
}

/** «A», «A y B», «A, B y C» o «A, B y 3 temas más». */
export function listTopics(names) {
  if (names.length <= 1) return names[0] || '';
  if (names.length <= 3) return names.slice(0,-1).join(', ')+' y '+names.at(-1);
  return names.slice(0,2).join(', ')+' y '+(names.length-2)+' temas más';
}

function chunk(sources) {
  const size = sources.length <= 3 ? 1 : Math.max(2,Math.ceil(sources.length/MAX_GROUPED));
  const groups = [];
  for (let i = 0; i < sources.length; i += size) groups.push(sources.slice(i,i+size));
  // Un tema suelto al final se suma a la bolilla anterior.
  if (size > 1 && groups.length > 1 && groups.at(-1).length === 1) groups.at(-2).push(...groups.pop());
  return groups;
}

/**
 * Las bolillas del programa, numeradas desde 1: las unidades, si los apuntes tienen
 * títulos; si no, los temas en orden, agrupados de a dos o más.
 */
export function program(sources) {
  const sections = [...new Set(sources.map(source=>source.section || ''))];
  const groups = sections.filter(Boolean).length > 1 ?
    sections.map(section=>({
      title:section ? cleanTitle(section) : 'Introducción',
      sources:sources.filter(source=>(source.section || '') === section)
    })) :
    chunk(sources).map(group=>({title:listTopics(group.map(source=>source.topic)),sources:group}));
  return groups.map((group,i)=>({number:i+1,...group}));
}

/** Números de bolilla al azar, sin repetir. */
export function draw(count,howMany = 1) {
  const left = Array.from({length:count},(_,i)=>i+1);
  const drawn = [];
  while (drawn.length < Math.min(howMany,count)) drawn.push(left.splice(Math.floor(random.next()*left.length),1)[0]);
  return drawn;
}

/** La bolilla como un fragmento más: su título y la unidad entera, para pedir la exposición y evaluarla. */
export function unitSource(bolilla) {
  return {
    topic:'Bolilla '+bolilla.number+': '+bolilla.title,
    quote:bolilla.sources.map(source=>source.quote).join('\n').slice(0,6000),
    section:bolilla.sources[0]?.section || '',
    keys:[...new Set(bolilla.sources.flatMap(source=>source.keys))].slice(0,40),
    unit:bolilla
  };
}

/**
 * Sin IA: qué temas de la bolilla desarrolló la exposición. Un tema cuenta si lo nombró y
 * usó alguna de sus ideas clave, o si usó la mitad de ellas aunque no lo haya nombrado.
 * `ratio` dice cuántas ideas clave usó y `missing`, la primera que faltó.
 */
export function coverage(sources,text) {
  const said = new Set(words(text));
  return sources.map(source=>{
    const keys = source.keys.slice(0,6);
    const hits = keys.filter(key=>said.has(key)).length;
    const name = words(source.topic);
    const named = name.length > 0 && name.every(word=>said.has(word));
    return {
      covered:named ? hits >= 1 : hits >= Math.max(2,Math.ceil(keys.length/2)),
      ratio:keys.length ? hits/keys.length : 0,
      missing:keys.find(key=>!said.has(key)) || ''
    };
  });
}

/** Sin IA: el veredicto de la exposición según cuántos temas desarrolló. Una muy breve no llega a correcta. */
export function expositionVerdict(results,text) {
  const share = results.filter(result=>result.covered).length/Math.max(1,results.length);
  const verdict = share >= .75 ? 'correcta' : share >= .4 ? 'incompleta' : 'incorrecta';
  return verdict === 'correcta' && text.trim().split(/\s+/).length < 25 ? 'incompleta' : verdict;
}

/** 95 → «1:35». */
export const clockText = seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
