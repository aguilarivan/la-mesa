// La ficha de cada personaje vive en characters.json, que también lee la API
// para elegir su voz. Acá se adapta al formato que usan app.js y scene.js.
const response = await fetch('/characters.json');
if (!response.ok) throw Error('No se pudo cargar el plantel.');
const cards = await response.json();
const color = hex=>parseInt(hex.slice(1),16);

export const roster = cards.map(card=>({
  id:card.id,
  name:card.name,
  type:card.type,
  description:card.description,
  teaches:card.teaches,
  teach:card.teach,
  intro:card.intro,
  rubric:card.rubric,
  followUp:(topic,term)=>(term && card.followUpTerm ? card.followUpTerm : card.followUp)
    .replaceAll('{tema}',topic).replaceAll('{termino}',term || ''),
  skin:color(card.look.skin),
  hair:color(card.look.hair),
  cloth:color(card.look.cloth),
  style:card.look.style,
  rate:card.voice.browser.rate,
  pitch:card.voice.browser.pitch,
  ask:topic=>card.ask.replaceAll('{tema}',topic)
}));
