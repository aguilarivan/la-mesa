// Palabras de un texto para compararlo con los apuntes: en minúsculas, sin tildes,
// de cuatro letras o más y sin las más comunes. La usan app.js y el bolillero.
const ignored = new Set('para como sobre donde esta este cada desde siempre porque entre durante puede pueden cuando ejemplo mismo otros otra algunas'.split(' '));

export const words = text => (text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/\p{L}{4,}/gu) || []).filter(w=>!ignored.has(w));
