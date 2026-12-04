export const roster = [
  ['Dra. Vega','Hija de puta',0xbc826c,0xbfb6b6,0x35253d,'glasses',1.04,.87,t=>'Definí «'+t+'» con precisión. ¿Qué detalle sería un error dejar afuera?'],
  ['Prof. Molina','Viejo chad',0xbf926e,0x968781,0x655441,'beard',.87,.78,t=>'Tomate tu tiempo. ¿Cómo explicarías «'+t+'» en tus propias palabras?'],
  ['Lic. Rojas','Va a los casos',0x995e45,0x261a1a,0x692b3c,'bun',1.01,1.09,t=>'Inventá una situación donde se aplique «'+t+'». ¿Qué harías y por qué?'],
  ['Lola','De cero',0xd28d68,0x963e20,0x314e65,'bun',1.08,1.35,t=>'Nunca escuché hablar de «'+t+'». ¿Me lo explicás con palabras simples y un ejemplo de todos los días?'],
  ['Dr. Salvatierra','De teoría',0x8d5a3e,0x251c1b,0x283450,'glasses',.9,.73,t=>'¿Qué conceptos necesitás para entender «'+t+'» y cómo se relacionan?'],
  ['Profe Cruz','Te discute todo',0xb57455,0x622e3e,0x68452f,'short',.96,1.03,t=>'¿En qué caso «'+t+'» dejaría de aplicar? Justificá tu respuesta.'],
  ['Tobi','¿Pero por qué?',0xc58864,0x37201c,0x996213,'kid',1.06,1.4,t=>'Che, ¿por qué existe «'+t+'»? Explicámelo con algo que pase en el recreo.'],
  ['Zeta','Alien sin contexto',0x79b699,0x46536d,0x372453,'alien',.91,.92,t=>'Pregunta terrestre: ¿qué es «'+t+'»? Explicámelo sin dar nada por sabido.'],
  ['Pipo','Payaso serio',0xc58a76,0x356d69,0x61283f,'clown',.95,1.12,t=>'Explicame «'+t+'» como si pasara en un circo. Después decime dónde deja de servir la comparación.']
].map(([name,type,skin,hair,cloth,style,rate,pitch,ask])=>({name,type,skin,hair,cloth,style,rate,pitch,ask}));
const personalities = [
  'Te corta si das vueltas. Te pide que definas cada término y que justifiques lo que afirmás.',
  'Te da tiempo, reformula si te trabás y te orienta con una pista corta.',
  'Te pone un caso concreto y te pregunta qué harías, en qué orden y por qué.',
  'Hace de cuenta que no sabe nada. Te pide palabras simples y ejemplos de todos los días.',
  'Te pide que definas ideas y expliques cómo se relacionan entre sí.',
  'Busca una excepción o un contraejemplo y te pide que defiendas tu respuesta.',
  'Tiene nueve años y pregunta «¿pero por qué?» hasta que puede entenderlo con un ejemplo del recreo.',
  'Viene de otro planeta. Te obliga a definir esas palabras que en la Tierra todos dan por obvias.',
  'Te pide una analogía absurda. Cuando te reís, te pregunta en qué punto falla.'
];
roster.forEach((character,i)=>{ character.description = personalities[i]; });
