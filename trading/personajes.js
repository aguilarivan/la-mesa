// La mesa de riesgo reutiliza tres modelos del plantel del examen (índices de characters.js).
export const mesa = [
  {
    id:'riesgo', modelo:0, nombre:'Dra. Vega', rol:'Gestora de riesgo',
    descripcion:'Revisa cuánto perdés si sale mal, el tamaño, el apalancamiento y los costos. No negocia tus límites.',
    pregunta:'Si este trade sale mal tres veces seguidas, ¿cuánto de tu cuenta perdiste y qué hacés en el cuarto?'
  },
  {
    id:'oso', modelo:5, nombre:'Profe Cruz', rol:'Abogado del diablo',
    descripcion:'Arma el mejor argumento en contra de tu idea a partir de la estructura y los niveles del gráfico.',
    pregunta:'¿Qué tendrías que ver en el gráfico para darte cuenta de que te equivocaste antes de que toque el stop?'
  },
  {
    id:'macro', modelo:4, nombre:'Dr. Salvatierra', rol:'Macro y derivados',
    descripcion:'Mira el calendario, el funding, el open interest y si las temporalidades altas acompañan.',
    pregunta:'¿Qué evento de las próximas semanas podría mover el precio en tu contra y qué vas a hacer si pasa?'
  }
];
