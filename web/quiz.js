// El concurso: hasta diez preguntas de cuatro opciones con un premio que crece.
// Acá está solo la lógica del juego, sin pantalla: la usa app.js y la prueban los tests.

/** Los tests lo reemplazan para que el orden de las opciones sea fijo. */
export const random = { next: Math.random };

export const prizes = [1000, 2000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000];
/** Con diez preguntas, acertar la quinta asegura su premio aunque después te equivoques. */
const safeFromTop = 6;

export const money = amount=>'$'+amount.toLocaleString('es-AR');
/** Para leer en voz alta: «$25.000» suena mejor dicho como pesos. */
export const spokenMoney = amount=>amount === 1000000 ? 'un millón de pesos' : amount.toLocaleString('es-AR')+' pesos';

export function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length-1; i > 0; i--) {
    const j = Math.floor(random.next()*(i+1));
    [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
}

/** La escalera para una cantidad de preguntas: siempre termina en el millón. */
export function ladder(count) {
  const steps = prizes.slice(prizes.length-count);
  return {steps,safe:count-safeFromTop};
}

/** Lo que te llevás: al plantarte, lo ganado; al errar, lo asegurado. */
export function winnings({steps,safe},reached,{failed = false} = {}) {
  if (!failed) return reached > 0 ? steps[reached-1] : 0;
  return safe >= 0 && reached > safe ? steps[safe] : 0;
}

const labeled = /^([^:]{3,60}):\s*(.+)/;
const subject = /^(.{3,70}?)\s+(?:es|son|permite|consiste|representa|incluye)\s/i;
const plain = text=>text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const optionKey = text=>plain(text).replace(/\s+/g,' ').trim();

/** Qué dicen los apuntes del tema, si la línea tiene la forma «Tema: definición» o «Tema es…». */
export function definitionOf(source) {
  const label = source.quote.match(labeled);
  if (label && label[1].trim() === source.topic) return label[2].trim();
  const match = source.quote.match(subject);
  if (match && match[1] === source.topic) return source.quote.slice(match[1].length).trim();
  return '';
}

/** Tapa en la definición las palabras del tema, para no regalar la respuesta. */
export function masked(text,topic) {
  const stems = plain(topic).match(/\p{L}{5,}/gu)?.map(word=>word.slice(0,5)) || [];
  return text.replace(/\p{L}+/gu,word=>stems.some(stem=>plain(word).startsWith(stem)) ? '____' : word);
}

/** Corta un texto largo en una palabra entera. */
function short(text,max) {
  if (text.length <= max) return text;
  const cut = text.lastIndexOf(' ',max);
  return text.slice(0,cut > 0 ? cut : max).replace(/[,;:.]$/,'')+'…';
}

/**
 * Sin IA, las preguntas salen de los apuntes: primero «¿a qué tema corresponde esta definición?»
 * para cada tema y después la vuelta, «¿qué describe a este tema?». Hacen falta cuatro temas definidos.
 */
export function localQuestions(pool,count = prizes.length) {
  const describe = item=>short(masked(definitionOf(item).split(/(?<=[.!?])\s/)[0],item.topic),110);
  const clue = item=>short(masked(definitionOf(item),item.topic),220);
  const topics = new Set(), descriptions = new Set(), clues = new Set();
  const usable = pool.filter(source=>{
    if (!definitionOf(source)) return false;
    const topic = optionKey(source.topic), description = optionKey(describe(source)), hint = optionKey(clue(source));
    if (topics.has(topic) || descriptions.has(description) || clues.has(hint)) return false;
    topics.add(topic);
    descriptions.add(description);
    clues.add(hint);
    return true;
  });
  if (usable.length < 4) return [];
  const items = ['topic','definition'].flatMap(kind=>usable.map(source=>({kind,source})));
  return items.slice(0,count).map(({kind,source})=>{
    const others = shuffle(usable.filter(item=>item !== source)).slice(0,3);
    return kind === 'topic' ? {
      source,
      question:'¿A qué tema corresponde esta definición?',
      quote:'«'+clue(source)+'»',
      answer:source.topic,
      wrong:others.map(item=>item.topic)
    } : {
      source,
      question:'¿Cuál de estas opciones describe «'+source.topic+'»?',
      quote:'',
      answer:describe(source),
      wrong:others.map(describe)
    };
  });
}

/** Las cuatro opciones en orden al azar y cuál es la correcta. */
export function arrange({answer,wrong}) {
  const options = shuffle([answer,...wrong.slice(0,3)]);
  return {options,correct:options.indexOf(answer)};
}

/** 50/50: saca dos opciones incorrectas. */
export function fiftyFifty(correct) {
  return shuffle([0,1,2,3].filter(i=>i !== correct)).slice(0,2).sort();
}

/**
 * Qué dice la gente: porcentajes por opción. Cuanto más alta la pregunta, menos sabe la gente,
 * y en las últimas puede equivocarse.
 */
export function audience(correct,alive,level) {
  const sure = .78-level*.045;
  const weights = alive.map(i=>i === correct ? sure+random.next()*.25 : random.next()*(1-sure));
  const total = weights.reduce((sum,weight)=>sum+weight,0);
  const votes = weights.map(weight=>Math.round(100*weight/total));
  // El redondeo puede dejar 99 o 101: la diferencia va a la opción más votada.
  const top = votes.indexOf(Math.max(...votes));
  votes[top] += 100-votes.reduce((sum,vote)=>sum+vote,0);
  return Object.fromEntries(alive.map((option,i)=>[option,votes[i]]));
}
