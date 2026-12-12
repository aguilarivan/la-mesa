// Repaso espaciado: cuándo vuelve cada tema, según cómo te fue y cuánto falta para el
// examen. Acá está solo la lógica, sin pantalla: la usan app.js y los tests.

/** Los tests lo reemplazan para fijar la fecha. */
export const clock = { now: ()=>Date.now() };

const DAY = 86_400_000;
const weekdays = ['dom','lun','mar','mié','jue','vie','sáb'];

/** Los días se cuentan enteros, en la fecha local del navegador. */
export function dayOf(time = clock.now()) {
  const date = new Date(time);
  return Math.round(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/DAY);
}

/** «2026-12-18» → su día. Cualquier otra cosa, null. */
export function parseDay(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  return match ? Math.round(Date.UTC(+match[1],+match[2]-1,+match[3])/DAY) : null;
}

export const formatDay = day=>new Date(day*DAY).toISOString().slice(0,10);
const calendar = day=>new Date(day*DAY);
/** «18/12». */
export const shortDate = day=>calendar(day).getUTCDate()+'/'+(calendar(day).getUTCMonth()+1);
/** «jue» */
export const weekday = day=>weekdays[calendar(day).getUTCDay()];

/** «hoy», «mañana», «en 3 días» o «el 18/12». */
export function whenLabel(due,day = dayOf()) {
  const diff = due-day;
  if (diff <= 0) return 'hoy';
  if (diff === 1) return 'mañana';
  if (diff < 7) return 'en '+diff+' días';
  return 'el '+shortDate(due);
}

/** «Faltan 9 días», «Es mañana», «Es hoy» o «Ya pasó». */
export function examLabel(exam,day = dayOf()) {
  if (exam === null) return '';
  const diff = exam-day;
  return diff < 0 ? 'Ya pasó' : diff === 0 ? 'Es hoy' : diff === 1 ? 'Es mañana' : 'Faltan '+diff+' días';
}

const fresh = {ease:2.3,interval:0,reps:0,lapses:0};

/**
 * Lo guardado antes del repaso espaciado ({verdict, at}) se lee como si se hubiera
 * programado entonces: lo que salió bien vuelve al día siguiente; lo demás, enseguida.
 */
export function normalize(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (Number.isFinite(entry.due)) return {...fresh,...entry};
  const day = dayOf(Number.isFinite(entry.at) ? entry.at : clock.now());
  const ok = entry.verdict === 'correcta';
  return {...fresh,...entry,first:day,due:day+(ok ? 1 : 0),interval:ok ? 1 : 0,reps:ok ? 1 : 0};
}

/**
 * Después de una mesa: lo correcto vuelve cada vez más tarde (1, 3, 7… días), lo
 * incompleto vuelve mañana y lo incorrecto vuelve mañana y empieza de cero. Con fecha de
 * examen, nada vuelve después de la víspera: todo se repasa al menos una vez antes de rendir.
 */
export function schedule(previous,verdict,{exam = null} = {}) {
  const day = dayOf(), now = clock.now();
  const before = normalize(previous) || {...fresh,first:day};
  // Acertar dos veces el mismo día no estira el intervalo: ya lo repasaste hoy.
  if (verdict === 'correcta' && before.verdict === 'correcta' && Number.isFinite(before.at) && dayOf(before.at) === day) {
    return {...before,at:now};
  }
  let {ease,interval,reps,lapses} = before;
  if (verdict === 'correcta') {
    interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(interval+1,Math.round(interval*ease));
    ease = Math.min(2.8,ease+.1);
    reps++;
  } else if (verdict === 'incompleta') {
    interval = 1;
    ease = Math.max(1.3,ease-.15);
    reps = Math.min(reps,1);
  } else {
    interval = 1;
    ease = Math.max(1.3,ease-.2);
    reps = 0;
    lapses++;
  }
  let due = day+interval;
  if (exam !== null && exam > day) due = Math.min(due,Math.max(day+1,exam-1));
  return {verdict,at:now,first:before.first ?? day,due,interval:due-day,ease:Math.round(ease*100)/100,reps,lapses};
}

/**
 * El orden de la mesa: primero lo que te costó la última vez, después lo que toca
 * repasar, después lo nuevo y al final lo que todavía no vence, lo más próximo primero.
 */
export function order(pool,progress,keyOf) {
  const day = dayOf();
  const rank = source=>{
    const entry = normalize(progress[keyOf(source)]);
    if (!entry) return [2,0];
    if (entry.verdict !== 'correcta') return [0,entry.due];
    return entry.due <= day ? [1,entry.due] : [3,entry.due];
  };
  return pool.map((source,i)=>({source,i,rank:rank(source)}))
    .sort((a,b)=>a.rank[0]-b.rank[0] || a.rank[1]-b.rank[1] || a.i-b.i)
    .map(({source})=>source);
}

/**
 * Lo que toca hoy: lo que vence o venció, y una cuota de temas nuevos. Con fecha de
 * examen, los nuevos se reparten entre los días que quedan y la víspera queda para
 * repasar; sin fecha, son cuatro por día.
 */
export function plan(pool,progress,keyOf,{exam = null} = {}) {
  const day = dayOf();
  const entries = pool.map(source=>({source,entry:normalize(progress[keyOf(source)])}));
  const review = entries.filter(({entry})=>entry && entry.due <= day).map(({source})=>source);
  const unseen = entries.filter(({entry})=>!entry).map(({source})=>source);
  const startedToday = entries.filter(({entry})=>entry?.first === day).length;
  const left = exam === null || exam < day ? null : exam-day;
  const quota = left === null ? 4 : left <= 1 ? unseen.length+startedToday : Math.ceil((unseen.length+startedToday)/(left-1));
  const fresh = unseen.slice(0,Math.max(0,quota-startedToday));
  return {review:order(review,progress,keyOf),fresh,unseen:unseen.length,left};
}

/** Cuántos temas vencen en cada uno de los próximos días. Hoy incluye lo atrasado. */
export function agenda(pool,progress,keyOf,days = 7) {
  const day = dayOf();
  const counts = Array(days).fill(0);
  for (const source of pool) {
    const entry = normalize(progress[keyOf(source)]);
    if (!entry) continue;
    const offset = Math.max(0,entry.due-day);
    if (offset < days) counts[offset]++;
  }
  return counts.map((count,i)=>({day:day+i,count}));
}
