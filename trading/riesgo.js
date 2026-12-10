// Cálculo de tamaño, costos y revisión del plan. Se usa en el navegador y en el servidor.
import { upcomingEvents, daysUntil, diasPorTemporalidad } from './eventos.js';

export const ajustesBase = {capital:10000, riesgoMax:1, riesgoCartera:3, comisionPerp:0.05, comisionSpot:0.1, mantenimiento:0.5};
export const activos = {BTC:{nombre:'Bitcoin', unidad:'BTC'}, ORO:{nombre:'Oro', unidad:'oz'}};
export const temporalidades = ['4H','1D','1W'];
export const instrumentos = {spot:'Spot', perp:'Perpetuo', cfd:'CFD o futuro'};
const levelsOrder = {bloquea:0, alerta:1, info:2, ok:3};

export function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const text = String(value ?? '').trim().replace(/\s/g,'');
  if (!text) return NaN;
  // Formato argentino: «98.500,25» y «25.000» usan el punto para los miles.
  const thousands = /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(text);
  const normalized = text.includes(',') || thousands ? text.replace(/\./g,'').replace(',','.') : text;
  return Number(normalized);
}

const formatters = new Map();
export function formatNumber(value, decimals = 2) {
  if (!Number.isFinite(value)) return '—';
  if (!formatters.has(decimals)) formatters.set(decimals,new Intl.NumberFormat('es-AR',{maximumFractionDigits:decimals}));
  return formatters.get(decimals).format(value);
}
export const formatPrice = value=>formatNumber(value,Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 10 ? 2 : 4);
export const formatMoney = value=>Number.isFinite(value) ? 'US$ '+formatNumber(value,Math.abs(value) >= 100 ? 0 : 2) : '—';
export const formatQty = (value,asset)=>formatNumber(value,asset === 'BTC' ? 4 : 3)+' '+(activos[asset]?.unidad ?? '');
export const formatPct = (value,decimals = 2)=>Number.isFinite(value) ? formatNumber(value,decimals)+' %' : '—';
export const formatR = value=>Number.isFinite(value) ? (value > 0 ? '+' : '')+formatNumber(value,2)+' R' : '—';
export const formatFunding = rate=>Number.isFinite(rate) ? formatNumber(rate*100,4)+' %' : '—';
const sideName = side=>side === 'long' ? 'long' : 'short';

export function normalizeIdea(raw = {}) {
  const tf = temporalidades.includes(raw.tf) ? raw.tf : '4H';
  const instrumento = Object.hasOwn(instrumentos,raw.instrumento) ? raw.instrumento : 'perp';
  const dias = toNumber(raw.dias);
  return {
    activo:Object.hasOwn(activos,raw.activo) ? raw.activo : 'BTC',
    lado:raw.lado === 'short' ? 'short' : 'long',
    tf, instrumento,
    setup:String(raw.setup ?? '').trim().slice(0,80),
    entrada:toNumber(raw.entrada), stop:toNumber(raw.stop), objetivo:toNumber(raw.objetivo),
    riesgoPct:toNumber(raw.riesgoPct),
    apalancamiento:instrumento === 'spot' ? 1 : Math.max(1,toNumber(raw.apalancamiento) || 1),
    dias:Number.isFinite(dias) && dias >= 0 ? dias : diasPorTemporalidad[tf],
    tesis:String(raw.tesis ?? '').trim().slice(0,1500),
    grafico:/^https:\/\/\S+$/.test(raw.grafico ?? '') ? String(raw.grafico).slice(0,300) : ''
  };
}

export function calculate(idea, settings = ajustesBase, funding = null) {
  const {lado, entrada, stop, objetivo, riesgoPct, instrumento} = idea;
  const capital = toNumber(settings.capital);
  const errores = [];
  if (!(entrada > 0)) errores.push('Falta el precio de entrada.');
  if (!(stop > 0)) errores.push('Falta el stop.');
  if (!(objetivo > 0)) errores.push('Falta el objetivo.');
  if (!(riesgoPct > 0) || riesgoPct > 100) errores.push('El riesgo por trade va entre 0 y 100 %.');
  if (!(capital > 0)) errores.push('Cargá tu capital en Ajustes.');
  if (!errores.length) {
    if (lado === 'long' && !(stop < entrada)) errores.push('En un long, el stop va debajo de la entrada.');
    if (lado === 'short' && !(stop > entrada)) errores.push('En un short, el stop va arriba de la entrada.');
    if (lado === 'long' && !(objetivo > entrada)) errores.push('En un long, el objetivo va arriba de la entrada.');
    if (lado === 'short' && !(objetivo < entrada)) errores.push('En un short, el objetivo va debajo de la entrada.');
  }
  if (errores.length) return {valido:false, errores};
  const riesgoMonto = capital*riesgoPct/100;
  const distancia = Math.abs(entrada-stop);
  const cantidad = riesgoMonto/distancia;
  const nocional = cantidad*entrada;
  const leveraged = instrumento !== 'spot';
  const apalancamiento = leveraged ? Math.max(1,idea.apalancamiento || 1) : 1;
  const maintenance = (toNumber(settings.mantenimiento) || 0)/100;
  const liquidacion = leveraged ?
    (lado === 'long' ? entrada*(1-1/apalancamiento+maintenance) : entrada*(1+1/apalancamiento-maintenance)) : null;
  const feeRate = (toNumber(instrumento === 'spot' ? settings.comisionSpot : settings.comisionPerp) || 0)/100;
  const comisiones = nocional*feeRate*2;
  let fundingCost = null;
  if (instrumento === 'perp' && Number.isFinite(funding)) {
    const costo = nocional*funding*3*idea.dias*(lado === 'long' ? 1 : -1);
    fundingCost = {tasa:funding, dias:idea.dias, costo, costoR:costo/riesgoMonto};
  }
  const rr = Math.abs(objetivo-entrada)/distancia;
  const ganancia = Math.abs(objetivo-entrada)*cantidad;
  return {
    valido:true, errores:[], capital, riesgoMonto, distancia, distanciaPct:distancia/entrada*100,
    cantidad, nocional, apalancamiento, apalancamientoNecesario:nocional/capital,
    margen:nocional/apalancamiento, liquidacion, rr,
    rrNeto:(ganancia-comisiones-(fundingCost?.costo ?? 0))/(riesgoMonto+comisiones),
    comisiones, comisionesR:comisiones/riesgoMonto, funding:fundingCost
  };
}

export function opposes(side, trendState) {
  return (side === 'long' && trendState === 'bajista') || (side === 'short' && trendState === 'alcista');
}

function closedByDate(trades) {
  return trades
    .filter(t=>t.estado === 'cerrado' && Number.isFinite(t.resultadoR) && t.cierre?.fecha)
    .sort((a,b)=>a.cierre.fecha.localeCompare(b.cierre.fecha));
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b)=>a-b);
  const middle = Math.floor(sorted.length/2);
  return sorted.length%2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2;
}

// Devuelve observaciones para cada integrante de la mesa. nivel: bloquea, alerta, info u ok.
export function review({idea, calculo, contexto = null, operaciones = [], ajustes = ajustesBase, eventos = [], ahora = Date.now()}) {
  const checks = [];
  const add = (quien,nivel,texto,pregunta = '')=>checks.push({quien,nivel,texto,pregunta});
  if (!calculo?.valido) {
    for (const error of calculo?.errores ?? ['El plan está incompleto.']) add('riesgo','bloquea',error);
    return checks;
  }
  const {lado, tf, activo, entrada, stop, objetivo, riesgoPct, instrumento} = idea;
  const riesgoMax = toNumber(ajustes.riesgoMax), riesgoCartera = toNumber(ajustes.riesgoCartera);

  // Riesgo
  if (riesgoPct > riesgoMax) {
    add('riesgo','bloquea','Arriesgás '+formatPct(riesgoPct)+' y tu límite por trade es '+formatPct(riesgoMax)+'.',
      'Tu regla dice '+formatPct(riesgoMax)+' por trade. ¿Por qué esta idea merecería romperla?');
  }
  if (instrumento === 'spot' && calculo.nocional > calculo.capital) {
    add('riesgo','bloquea','En spot necesitás '+formatMoney(calculo.nocional)+' y tu capital es '+formatMoney(calculo.capital)+'.',
      '¿Cómo vas a ajustar el tamaño para que entre en tu capital sin mover el stop a un lugar arbitrario?');
  }
  if (instrumento !== 'spot' && calculo.margen > calculo.capital) {
    add('riesgo','bloquea','Con '+formatNumber(calculo.apalancamiento,1)+'x el margen ('+formatMoney(calculo.margen)+') supera tu capital.',
      '¿Qué apalancamiento necesitás de verdad para este tamaño?');
  }
  if (calculo.liquidacion !== null) {
    const beyond = lado === 'long' ? calculo.liquidacion >= stop : calculo.liquidacion <= stop;
    const gap = Math.abs(stop-calculo.liquidacion);
    if (beyond) {
      add('riesgo','bloquea','Con '+formatNumber(calculo.apalancamiento,1)+'x te liquidan cerca de '+formatPrice(calculo.liquidacion)+', antes de tu stop.',
        '¿Por qué tanto apalancamiento si el tamaño ya lo define el stop?');
    } else if (gap < calculo.distancia*.5) {
      add('riesgo','alerta','La liquidación ('+formatPrice(calculo.liquidacion)+') queda muy cerca del stop.',
        'Si hay una mecha fuerte, ¿preferís que te saque el stop o la liquidación? Bajá el apalancamiento y contame cómo queda.');
    }
  }
  if (instrumento !== 'spot' && calculo.apalancamiento > 10) {
    add('riesgo','alerta','Usás '+formatNumber(calculo.apalancamiento,1)+'x de apalancamiento.',
      'Tu tamaño necesita '+formatNumber(calculo.apalancamientoNecesario,1)+'x. ¿Para qué querés el resto?');
  }
  const open = operaciones.filter(t=>t.estado === 'abierto');
  const openRisk = open.reduce((sum,t)=>sum+(Number(t.riesgoPct) || 0),0);
  if (open.length && openRisk+riesgoPct > riesgoCartera) {
    add('riesgo','alerta','Con este trade tendrías '+formatPct(openRisk+riesgoPct)+' de la cuenta en riesgo. Tu tope es '+formatPct(riesgoCartera)+'.',
      'Ya tenés '+open.length+(open.length === 1 ? ' operación abierta' : ' operaciones abiertas')+'. ¿Cerrás o achicás alguna antes de sumar esta?');
  }
  if (calculo.rr < 1) {
    add('riesgo','alerta','Ganás menos de lo que arriesgás: R:R '+formatNumber(calculo.rr,2)+'.',
      'Con un R:R de '+formatNumber(calculo.rr,2)+' necesitás acertar más de '+formatPct(100/(1+calculo.rr),0)+' de las veces. ¿Tus números lo respaldan?');
  } else if (calculo.rr < 1.5) {
    add('riesgo','alerta','El R:R es de '+formatNumber(calculo.rr,2)+'. Deja poco margen para errores y costos.',
      '¿Por qué tu objetivo está ahí y no en el siguiente nivel? ¿Qué tasa de acierto tiene este setup en tu diario?');
  }
  const costR = calculo.comisionesR+Math.max(0,calculo.funding?.costoR ?? 0);
  if (costR > .1) {
    add('riesgo',costR > .25 ? 'alerta' : 'info','Comisiones'+(calculo.funding?.costo > 0 ? ' y funding' : '')+' se llevan '+formatNumber(costR,2)+' R.',
      'Los costos te comen '+formatNumber(costR,2)+' R. ¿Cambiarías de instrumento o de horizonte?');
  }
  if (calculo.funding && calculo.funding.costo < 0) {
    add('riesgo','info','Con el funding actual cobrarías unos '+formatMoney(-calculo.funding.costo)+' en '+formatNumber(calculo.funding.dias,0)+' días.');
  }
  const closed = closedByDate(operaciones);
  const lastTwo = closed.slice(-2);
  if (lastTwo.length === 2 && lastTwo.every(t=>t.resultadoR < 0)) {
    const usual = median(closed.map(t=>Number(t.riesgoPct)).filter(Number.isFinite));
    if (usual !== null && riesgoPct > usual*1.1) {
      add('riesgo','alerta','Venís de dos pérdidas y subís el riesgo de '+formatPct(usual)+' a '+formatPct(riesgoPct)+'.',
        'Después de dos pérdidas querés arriesgar más que de costumbre. ¿Es por el setup o por recuperar?');
    } else {
      add('riesgo','info','Venís de dos pérdidas seguidas.',
        'Venís de dos pérdidas. ¿Este trade está en tu plan o lo estás buscando para recuperar?');
    }
  }
  const lastLoss = closed.filter(t=>t.resultadoR < 0).at(-1);
  const hoursSinceLoss = lastLoss ? (ahora-Date.parse(lastLoss.cierre.fecha))/3600000 : Infinity;
  if (hoursSinceLoss >= 0 && hoursSinceLoss < 12) {
    add('riesgo','alerta','Cerraste una pérdida hace '+formatNumber(hoursSinceLoss,0)+' h.',
      'Hace '+formatNumber(hoursSinceLoss,0)+' horas cerraste una pérdida. ¿Qué cambió en el gráfico desde entonces?');
  }

  // Oso
  const frames = contexto?.temporalidades;
  if (frames) {
    const weekly = frames['1W']?.estado, daily = frames['1D']?.estado;
    if (opposes(lado,weekly)) {
      add('oso','alerta','El semanal está '+weekly+' y vas '+sideName(lado)+'.',
        'El 1W está '+weekly+'. ¿Qué te hace pensar que este '+sideName(lado)+' en '+tf+' no es solo un rebote dentro de esa tendencia?');
    } else if (tf !== '1W' && opposes(lado,daily)) {
      add('oso','info','El diario está '+daily+' y vas '+sideName(lado)+'.',
        'El 1D está '+daily+'. ¿Qué te confirma que el diario va a girar a tu favor?');
    }
    const atr = frames[tf]?.atr;
    if (atr > 0) {
      const multiple = calculo.distancia/atr;
      if (multiple < .5) {
        add('oso','alerta','Tu stop está a '+formatNumber(multiple,2)+' ATR de '+tf+'. El ruido de una sola vela lo puede tocar.',
          'Tu stop está a '+formatNumber(multiple,2)+' ATR. ¿Qué invalida tu idea en ese precio exacto, además de que te deja un tamaño más grande?');
      } else if (multiple > 3) {
        add('oso','info','El stop está a '+formatNumber(multiple,1)+' ATR de '+tf+'. Es amplio para esa temporalidad.');
      }
      const tolerance = atr*.3;
      const nearStop = (contexto.niveles ?? []).find(level=>Math.abs(level.precio-stop) <= tolerance && Math.abs(level.precio-entrada) > tolerance);
      if (nearStop) {
        const inFront = lado === 'long' ? nearStop.precio < stop : nearStop.precio > stop;
        add('oso','alerta',inFront ?
          'Tu stop queda antes de '+nearStop.nombre+' ('+formatPrice(nearStop.precio)+'). Si el precio va a buscar ese nivel, te saca antes.' :
          'Tu stop está pegado a '+nearStop.nombre+' ('+formatPrice(nearStop.precio)+'). Ahí se juntan stops y el precio suele barrerlos.',
          '¿Por qué tu stop está tan cerca de '+nearStop.nombre+'? ¿Qué pasa si el precio barre ese nivel y después sigue a tu favor?');
      }
      if (contexto.precio && Math.abs(entrada-contexto.precio) > 2*atr) {
        add('oso','info','Tu entrada está a '+formatNumber(Math.abs(entrada-contexto.precio)/atr,1)+' ATR del precio actual ('+formatPrice(contexto.precio)+').');
      }
    }
    const path = (contexto.niveles ?? [])
      .filter(level=>lado === 'long' ? level.precio > entrada && level.precio < objetivo : level.precio < entrada && level.precio > objetivo)
      .sort((a,b)=>Math.abs(a.precio-entrada)-Math.abs(b.precio-entrada));
    if (path.length) {
      const first = path[0];
      const share = Math.abs(first.precio-entrada)/Math.abs(objetivo-entrada);
      add('oso',share < .6 ? 'alerta' : 'info','Antes del objetivo está '+first.nombre+' en '+formatPrice(first.precio)+'.',
        'Entre tu entrada y el objetivo está '+first.nombre+' ('+formatPrice(first.precio)+'). ¿Qué hacés si el precio rebota ahí?');
    }
    const regime = frames[tf]?.regimen;
    if (regime === 'expandida') add('oso','info','La volatilidad de '+tf+' está alta (percentil '+frames[tf].volPercentil+').');
    if (regime === 'comprimida') add('oso','info','La volatilidad de '+tf+' está comprimida (percentil '+frames[tf].volPercentil+'). Suele anticipar un movimiento fuerte, para cualquier lado.');
  }

  // Macro
  if (!contexto) add('macro','info','Sin datos de mercado. La mesa revisa solo tu plan.');
  for (const event of upcomingEvents(eventos,ahora,idea.dias)) {
    const days = daysUntil(event.fecha,ahora);
    const when = days === 0 ? 'hoy' : days === 1 ? 'mañana' : 'en '+days+' días';
    add('macro',event.impacto === 'alto' ? 'alerta' : 'info',event.nombre+' '+when+' ('+event.fecha+'), dentro de tu horizonte.',
      'Hay '+event.nombre+' '+when+'. ¿Vas a mantener la posición durante el anuncio, achicarla o mover el stop?');
  }
  const derivatives = contexto?.derivados;
  if (activo === 'BTC' && derivatives) {
    const rate = derivatives.funding;
    if (lado === 'long' && rate >= .0003) {
      add('macro','alerta','Funding en '+formatFunding(rate)+' cada 8 h: los largos están pagando caro.',
        'El funding está en '+formatFunding(rate)+'. ¿Qué pasa con tu long si esos largos apalancados se liquidan en cascada?');
    } else if (lado === 'short' && rate <= -.0001) {
      add('macro','alerta','Funding negativo ('+formatFunding(rate)+'): hay muchos cortos amontonados.',
        'El funding está negativo. ¿Qué pasa con tu short si esos cortos tienen que cerrar de golpe?');
    }
    if (derivatives.oiCambio24h >= 8) add('macro','info','El open interest subió '+formatPct(derivatives.oiCambio24h,1)+' en 24 h. Entró apalancamiento nuevo.');
  }
  const other = activo === 'BTC' ? 'ORO' : 'BTC';
  const sameSide = open.find(t=>t.activo === other && t.lado === lado);
  if (sameSide) {
    add('macro','alerta','Ya tenés un '+sideName(lado)+' abierto en '+activos[other].nombre.toLowerCase()+'. A veces se mueven juntos y sumarías riesgo en la misma dirección.',
      'Ya estás '+sideName(lado)+' en '+activos[other].nombre.toLowerCase()+'. Si el dólar se fortalece de golpe y caen los dos, ¿cuánto perdés en total?');
  }
  if (frames) {
    const states = temporalidades.map(name=>frames[name]?.estado);
    const aligned = states.filter(state=>(lado === 'long' && state === 'alcista') || (lado === 'short' && state === 'bajista')).length;
    if (aligned === 3) add('macro','ok','Las tres temporalidades acompañan tu dirección.');
  }
  return checks.sort((a,b)=>levelsOrder[a.nivel]-levelsOrder[b.nivel]);
}

export function questionFor(member, checks, asset) {
  const own = checks.filter(check=>check.quien === member.id && check.pregunta && check.nivel !== 'ok');
  if (own.length) return own[0].pregunta;
  if (member.id === 'macro' && asset === 'ORO') return '¿Qué están haciendo el dólar y los rendimientos reales, y cómo afectan tu idea en oro?';
  return member.pregunta;
}

const wordCount = text=>String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
const verdictOrder = ['aprobado','revisar','rechazado'];

export function ruleFloor(checks) {
  if (checks.some(c=>c.nivel === 'bloquea')) return 'rechazado';
  return checks.filter(c=>c.nivel === 'alerta').length >= 3 ? 'revisar' : 'aprobado';
}

export function worstVerdict(...verdicts) {
  return verdicts.filter(v=>verdictOrder.includes(v)).reduce((a,b)=>verdictOrder.indexOf(b) > verdictOrder.indexOf(a) ? b : a,'aprobado');
}

export function localVerdict(checks, answers = []) {
  const blockers = checks.filter(c=>c.nivel === 'bloquea');
  const alerts = checks.filter(c=>c.nivel === 'alerta');
  const thin = answers.filter(answer=>wordCount(answer) < 5).length;
  const estado = worstVerdict(ruleFloor(checks),thin >= 2 || (alerts.length && thin) ? 'revisar' : 'aprobado');
  const motivos = [...blockers,...alerts].map(c=>c.texto);
  if (thin) motivos.push(thin === 1 ? 'Una pregunta quedó sin respuesta concreta.' : thin+' preguntas quedaron sin respuesta concreta.');
  return {estado, motivos};
}
