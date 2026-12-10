// Calendario macro base. Fuente: Reserva Federal, calendario de 2027 revisado y publicado el 12/11/2026.
// Las fechas son tentativas hasta que se confirman en la reunión anterior. La decisión se anuncia el segundo día.
// CPI, empleo y otros datos se cargan desde Ajustes en el diario.
export const eventosBase = [
  {fecha:'2027-01-27', nombre:'FOMC · decisión de tasas', impacto:'alto'},
  {fecha:'2027-03-17', nombre:'FOMC · decisión de tasas', impacto:'alto'},
  {fecha:'2027-04-28', nombre:'FOMC · decisión de tasas', impacto:'alto'},
  {fecha:'2027-06-09', nombre:'FOMC · decisión de tasas', impacto:'alto'},
  {fecha:'2027-07-28', nombre:'FOMC · decisión de tasas', impacto:'alto'},
  {fecha:'2027-09-15', nombre:'FOMC · decisión de tasas', impacto:'alto'},
  {fecha:'2027-10-27', nombre:'FOMC · reunión de estrategia, sin decisión de tasas', impacto:'medio'},
  {fecha:'2027-11-17', nombre:'FOMC · decisión de tasas', impacto:'alto'}
];

export const diasPorTemporalidad = {'4H':3, '1D':10, '1W':35};

const day = 86400000;
const dateKey = time=>new Date(time).toISOString().slice(0,10);

export function upcomingEvents(events, now, days) {
  const from = dateKey(now), to = dateKey(now+Math.max(0,days)*day);
  return events
    .filter(event=>/^\d{4}-\d{2}-\d{2}$/.test(event?.fecha) && event.fecha >= from && event.fecha <= to)
    .sort((a,b)=>a.fecha.localeCompare(b.fecha));
}

export function daysUntil(date, now) {
  return Math.round((Date.parse(date+'T12:00:00Z')-Date.parse(dateKey(now)+'T12:00:00Z'))/day);
}
