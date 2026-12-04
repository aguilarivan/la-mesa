const directInsult = /^(?:(?:profe(?:sor(?:a)?)?|doctora?|vos)\s+)*(?:(?:sos|eres|usted es)\s+(?:un[ao]?\s+)?(?:pelotud[oa]|bolud[oa]|forr[oa]|imbecil|idiota|estupid[oa]|hij[oa] de puta)\b|(?:anda(?:te)?|vete|vayase) a la mierda\b|(?:profe(?:sor(?:a)?)?|viej[oa]) de mierda\b|(?:la concha de tu madre|andate a cagar)\b)/;
const uncertain = /^(?:(?:eh|mmm+|bueno|perdon|profe)\s+)*(?:(?:no se(?: la respuesta)?|ni idea|me trabe|me bloquee|me quede en blanco|estoy trabad[oa]|no me sale|no me acuerdo|paso|pasemos)(?:\s+(?:profe|perdon|nada|no se|me trabe|me quede en blanco))*)$/;

function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

export function classifyAnswer(value, { passed = false, examiner = '' } = {}) {
  if (passed) return 'stuck';
  const clean = normalize(value).replace(/«[^»]*»|“[^”]*”|"[^"]*"/g, ' ');
  const name = normalize(examiner).split(/\s+/).at(-1)?.replace(/[^a-z]/g, '');
  for (const sentence of clean.split(/[.!?;\n]+/)) {
    let clause = sentence.trim();
    if (name && (clause.startsWith(name+',') || clause.startsWith(name+' '))) {
      clause = clause.slice(name.length).replace(/^,?\s+/, '');
    }
    if (directInsult.test(clause.replace(/[,¿¡:\s]+/g,' ').trim())) return 'insult';
  }
  const plain = clean.replace(/[^a-z\s]+/g,' ').replace(/\s+/g,' ').trim();
  return uncertain.test(plain) ? 'stuck' : 'answer';
}

export const stuckLimit = 2;

export const closingLines = [
  {stuck:'Dejá nomás. Hoy no aprobás. Volvé cuando puedas explicar el tema con tus palabras.',insult:'Hasta acá llegamos. Así no te voy a tomar el examen.'},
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
