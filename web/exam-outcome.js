const insult = '(?:pelotud[oa]|bolud[oa]|forr[oa]|imbecil|idiota|estupid[oa]|tarad[oa]|mogolic[oa]|gil(?:a|es)?|hij[oa] de(?: la| mil| re mil)? puta|conchud[oa]|viej[oa] put[oa]|vie[jg][oa] de mierda|profe(?:sor(?:a)?)? de mierda)';
const directInsult = new RegExp(
  '^(?:(?:ah|ay|eh|bueno|pero|che|dale|profe(?:sor(?:a)?)?|doctora?|vos|usted)\\s+)*' +
  '(?:(?:sos|eres|usted es) (?:un[ao]? )?(?:(?:re|alta?|tremend[oa]|terrible|flor de|viej[oa]) )*'+insult+'\\b' +
  '|(?:anda(?:te)?|vete|vayase) (?:a la mierda|a cagar|a la puta que te pario|a la concha de tu madre)\\b' +
  '|(?:la concha de tu madre|chupame (?:un huevo|la pija)|cerra el orto|callate la boca)\\b' +
  '|(?:hac[ea] lo que (?:quieras|quiera) )?(?:que )?'+insult+'(?:\\s+(?:profe|doctora?))?$)',
);
const insultVocative = new RegExp('^'+insult+'$');
const uncertain = /^(?:(?:eh|mmm+|bueno|perdon|profe)\s+)*(?:(?:no se(?: la respuesta)?|ni idea|me trabe|me bloquee|me quede en blanco|estoy trabad[oa]|no me sale|no me acuerdo|paso|pasemos)(?:\s+(?:profe|perdon|nada|no se|me trabe|me quede en blanco))*)$/;

function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

function removeQuotes(value) {
  return normalize(value).replace(/«[^»]*»|“[^”]*”|"[^"]*"|'[^']*'/g, ' ');
}

export function insultEvidence(value, examiner = '') {
  const clean = removeQuotes(value);
  const name = normalize(examiner).split(/\s+/).at(-1)?.replace(/[^a-z]/g, '');
  for (const sentence of clean.split(/[.!?;\n]+/)) {
    let clause = sentence.trim();
    if (name && (clause.startsWith(name+',') || clause.startsWith(name+' '))) {
      clause = clause.slice(name.length).replace(/^,?\s+/, '');
    }
    const spoken = clause.replace(/[,¿¡:\s]+/g,' ').trim();
    const withoutName = name && spoken.endsWith(' '+name) ? spoken.slice(0,-name.length).trim() : spoken;
    const match = directInsult.exec(withoutName);
    if (match) {
      const remainder = withoutName.slice(match[0].length).trim();
      if (!/^(?:es (?:lo que|una? (?:frase|oracion|expresion|insulto))|fue lo que|dijo el personaje)\b/.test(remainder)) return match[0];
    }
    const vocative = clause.match(/,\s*([^,]+)$/)?.[1]?.trim();
    if (vocative && insultVocative.test(vocative) &&
        !/\b(?:dijo|dice|la palabra|la frase|el termino)\b/.test(withoutName)) return vocative;
  }
  return '';
}

export function examinerClosedForDisrespect(value) {
  const line = removeQuotes(value).replace(/[,¿¡:\s]+/g,' ').trim();
  return /(?:^|[.!?]\s+)(?:ante|por|debido a) (?:esa |esta |la |tu |su )?(?:falta de respeto|insulto(?: directo)?)\s+(?:se (?:termina|cierra)|doy por terminado|cierro|termino|corto) (?:el examen|el oral|la mesa)\b/.test(line) ||
    /(?:^|[.!?]\s+)(?:doy por terminado|cierro|termino|corto|se (?:termina|cierra)) (?:el examen|el oral|la mesa) (?:por|debido a) (?:esa |esta |la |tu |su )?(?:falta de respeto|insulto(?: directo)?)\b/.test(line);
}

export function classifyAnswer(value, { passed = false, examiner = '' } = {}) {
  if (passed) return 'stuck';
  if (insultEvidence(value,examiner)) return 'insult';
  const plain = removeQuotes(value).replace(/[^a-z\s]+/g,' ').replace(/\s+/g,' ').trim();
  return uncertain.test(plain) ? 'stuck' : 'answer';
}

export function addressedExaminer(value,names) {
  const clean = removeQuotes(value).replace(/[^a-z\s]+/g,' ').replace(/\s+/g,' ').trim();
  if (/\b(?:no (?:quiero|dije|pregunte|te pregunto)|(?:me|nos) pregunt(?:o|amos) que|dij(?:e|iste|o) que)\b/.test(clean)) return -1;
  const opinion = '(?:que (?:opinas?|pensas?|piensas?|dices?|te parece|le parece)|cual es (?:tu|su) opinion|(?:me|nos) (?:puedes?|podes) dar (?:tu|su) opinion)';
  const title = '(?:(?:dr|dra|doctor|doctora|prof|profe|profesor|profesora|lic|licenciado|licenciada) )?';
  const direct = names.findIndex(name=>{
    const lastName = normalize(name).match(/[a-z]+$/)[0];
    return new RegExp(
      '\\b(?:'+opinion+' (?:(?:vos|usted|el|la) )?|(?:dale|pasale) la palabra a(?:l)? '+
      '|quiero escuchar (?:a(?:l)? |la opinion de(?:l)? ))'+title+lastName+'\\b'
    ).test(clean);
  });
  return direct !== -1 ? direct : names.findIndex(name=>{
    const lastName = normalize(name).match(/[a-z]+$/)[0];
    return new RegExp('\\b'+lastName+' (?:(?:y )?(?:vos|usted) )?'+opinion+'\\b').test(clean);
  });
}

export const vegaRebuke = '¿Cómo que creés? Estás en un examen final, flaco. Decime qué es y por qué.';

export function hedgesAnswer(value) {
  const clean = normalize(value).replace(/[,¿¡:\s]+/g,' ').trim();
  return /^(?:(?:eh|mmm+|bueno|y|yo) )*(?:creo que|me parece que|supongo que|diria que|capaz que)\b/.test(clean);
}

export function answerPressure(kind,hesitant,strict) {
  if (kind === 'stuck') return strict ? 44 : 36;
  if (hesitant) return strict ? 26 : 8;
  return 0;
}

export const correctionPressure = {incorrecta:22,incompleta:10,correcta:-12};
export const stuckLimit = 2;

export const closingLines = [
  {stuck:'Dejá nomás. Hoy no aprobás. Volvé cuando puedas explicar el tema con tus palabras.',insult:'Qué desubicado. Acá no se permiten faltas de respeto. Desaprobado.'},
  {stuck:'Por hoy lo dejamos acá. Repasá el tema y volvé a intentarlo con calma.',insult:'Voy a cerrar el oral. Podemos equivocarnos, pero hay que hablar con respeto.'},
  {stuck:'Cerramos por hoy. La próxima arrancá con un caso concreto y explicame qué harías.',insult:'Corto el examen acá. Para seguir, necesitamos mantener el respeto.'},
  {stuck:'Dejémoslo acá. La próxima empezá con el ejemplo más simple que se te ocurra.',insult:'Así no puedo seguir preguntándote. Cerramos el examen.'},
  {stuck:'Hasta acá. Para la próxima, repasá las definiciones y cómo se conectan entre sí.',insult:'Ese comentario termina el examen. Hasta acá llegamos.'},
  {stuck:'No alcanza para seguir hoy. Volvé con una idea que puedas sostener con los apuntes.',insult:'Podés discutir conmigo. Si me insultás, el examen termina acá.'},
  {stuck:'Bueno, hasta acá. Para la próxima traeme un ejemplo del recreo.',insult:'Che, así no da. Yo no sigo si me hablás así.'},
  {stuck:'Examen terrestre cerrado. Traé un ejemplo más claro en el próximo intento.',insult:'En mi planeta también cortamos el examen si nos hablan así. Fin de la transmisión.'},
  {stuck:'Cerramos la función por hoy. La próxima traé un ejemplo y arrancamos de ahí.',insult:'Hasta acá la función. Se pueden hacer chistes sin faltarnos el respeto.'}
];
export const closingAudioFiles = closingLines.flatMap((lines,i)=>Object.keys(lines).map(reason=>'close-'+i+'-'+reason));
