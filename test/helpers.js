// Velas sintéticas con el formato de Binance para las pruebas.
export const hour = 3600000;

export function rows({count, start, step, from, drift, wave = 0}) {
  const out = [];
  let price = from;
  for (let i = 0; i < count; i++) {
    const open = price;
    const close = open+drift+Math.sin(i/3)*wave;
    const high = Math.max(open,close)+Math.abs(drift)*.6+5;
    const low = Math.min(open,close)-Math.abs(drift)*.6-5;
    const t = start+i*step;
    out.push([t,String(open),String(high),String(low),String(close),'10',t+step-1]);
    price = close;
  }
  return out;
}

// Mercado alcista que termina en `now` con la última vela de cada temporalidad abierta.
export function bullishSeries(now, base = 60000) {
  const make = (count,step,drift)=>rows({count, step, from:base-count*drift, drift, wave:drift*2, start:Math.floor(now/step)*step-(count-1)*step});
  return {h4:make(500,4*hour,8), d1:make(400,24*hour,40), w1:make(500,7*24*hour,200)};
}
