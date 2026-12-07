export const example = `Ciclo del agua: el agua circula entre la superficie de la Tierra y la atmósfera. Puede cambiar de estado durante el recorrido.
Evaporación: cuando el Sol calienta el agua de mares, lagos o charcos, parte del agua líquida se convierte en vapor y pasa al aire.
Condensación: cuando el aire se enfría, parte del vapor se convierte en gotitas. En la atmósfera, las gotitas pueden formar nubes.
Precipitación: cuando las gotas o los cristales de una nube crecen, pueden caer como lluvia, nieve o granizo.
Infiltración: parte del agua que cae se mete en la tierra y puede acumularse bajo el suelo.
Escorrentía: otra parte corre por la superficie hacia arroyos, ríos y mares, desde donde puede volver a evaporarse.`;

// IDs correspond to the character roster. A null speaker is the student.
export const demoCast = [0,6,8];
export const demoLines = [
  {speaker:0,text:'Empecemos fácil. Sale el sol y el charco desaparece. ¿Adónde fue el agua?'},
  {speaker:null,text:'Se evaporó. Pasó de ser agua líquida a vapor y se mezcló con el aire.'},
  {speaker:6,to:0,text:'Pará, profe. ¿Y si el vapor no se ve, cómo termina haciendo una nube?'},
  {speaker:0,to:6,text:'Buena pregunta, Tobi. A ver, explicáselo vos.'},
  {speaker:null,text:'Cuando el aire se enfría, parte del vapor se convierte en gotitas. Eso se llama condensación.'},
  {speaker:8,to:6,text:'Ajá. Como el vaso frío que le dejé al nene. Se mojó por afuera y me acusó de pincharlo.'},
  {speaker:6,to:8,text:'¡No lo pinché! ¿Entonces las gotitas de afuera salieron del aire?'},
  {speaker:null,text:'Sí, del vapor que estaba en el aire. Y en las nubes, si las gotas crecen lo suficiente, caen como lluvia.'},
  {speaker:0,text:'Ahí está. Explicaste evaporación y condensación, y conectaste ese ejemplo con la lluvia.'},
  {speaker:8,to:0,text:'Listo. Aprobado el vaso. Ahora falta ver qué hacemos con el charco.'}
];
export const voiceSamples = [
  'Definí el término con precisión. Si usás un ejemplo, justificá por qué sirve.',
  'Tomate tu tiempo. Arrancá por lo que tenés claro y después vemos el resto.',
  'Dame una situación concreta. Contame qué harías primero y por qué.',
  'Yo arranco de cero. ¿Me lo explicás con un ejemplo de todos los días?',
  'Definí los dos conceptos. Después decime qué relación hay entre ellos.',
  'Eso funciona en tu ejemplo. ¿En qué caso dejaría de ser cierto?',
  'Che, ¿pero por qué? ¿Eso me puede pasar en el recreo?',
  'En mi planeta eso no existe. Explicame desde el principio, terrícola.',
  'Te escucho. Si tu ejemplo necesita un elefante, mejor que sea uno que entre por la puerta.'
];
export const demoAudioFiles = [
  ...demoLines.map((_,i)=>'demo-'+i),
  ...voiceSamples.map((_,i)=>'rival-'+i)
];


// Comentarios propios de cada rival, entre intervenciones del profe que lleva el oral.
export const sideRemarks = [
  'A ver si va al punto.',
  'Tranqui, tenemos tiempo.',
  'Eso quiero verlo en un caso.',
  'Uy, esa me costaría.',
  'Que no falte la definición.',
  'Esa tiene una trampita.',
  'Che, esa la quiero escuchar.',
  'Anoto eso para mi planeta.',
  'Esta parte me la perdí en el circo.'
];
