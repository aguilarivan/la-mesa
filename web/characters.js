// La ficha de cada personaje vive en characters.json, que también lee la API
// para elegir su voz. Acá se adapta al formato que usan app.js y scene.js.
const response = await fetch('/characters.json');
if (!response.ok) throw Error('No se pudo cargar el plantel.');
const cards = await response.json();
const color = hex=>parseInt(hex.slice(1),16);

// Sin IA, cada repregunta abre con una muletilla del personaje, una sí y una no, rotando para no repetir.
const filler = card=>{
  let turn = Math.floor(Math.random()*card.speech.fillers.length*2);
  return ()=>(turn++ % 2 ? '' : card.speech.fillers[(turn >> 1) % card.speech.fillers.length]);
};
export const roster = cards.map(card=>({
  id:card.id,
  name:card.name,
  type:card.type,
  description:card.description,
  teaches:card.teaches,
  strongLanguage:Boolean(card.strongLanguage),
  teach:card.teach,
  intro:card.intro,
  rubric:card.rubric,
  speech:card.speech,
  filler:filler(card),
  followUp:(topic,term)=>(term && card.followUpTerm ? card.followUpTerm : card.followUp)
    .replaceAll('{tema}',topic).replaceAll('{termino}',term || ''),
  skin:color(card.look.skin),
  hair:color(card.look.hair),
  cloth:color(card.look.cloth),
  style:card.look.style,
  rate:card.voice.browser.rate,
  pitch:card.voice.browser.pitch,
  ask:topic=>card.ask.replaceAll('{tema}',topic),
  // Bolillero: cómo da la palabra y cómo marca un tema que no apareció en la exposición.
  expose:(number,title)=>card.expose.replaceAll('{numero}',String(number)).replaceAll('{bolilla}',title),
  omitted:topic=>card.omitted.replaceAll('{tema}',topic)
}));
