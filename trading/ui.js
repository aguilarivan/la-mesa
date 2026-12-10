// Utilidades de interfaz compartidas por la mesa de riesgo y el diario.
export const $ = id=>document.getElementById(id);

export function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined && text !== null && text !== '') element.textContent = text;
  if (className) element.className = className;
  return element;
}

export function button(label, className, handler) {
  const element = node('button',label,className);
  element.type = 'button';
  element.onclick = handler;
  return element;
}

export async function api(path, body) {
  const response = await fetch(path,body === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  });
  const data = await response.json().catch(()=>null);
  if (!response.ok) throw Error(data?.error || 'No pude completar la operación.');
  return data;
}

// Dictado del navegador para un campo de texto. Devuelve una función que lo detiene.
export function dictation(field, control, status) {
  let session;
  const stop = ()=>{
    const current = session;
    session = undefined;
    current?.abort();
    control.textContent = 'Dictar';
  };
  control.onclick = ()=>{
    if (session) { session.stop(); return; }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      status.textContent = 'Este navegador no admite dictado. Podés escribir.';
      return;
    }
    const recognition = new Recognition(), prefix = field.value.trim();
    session = recognition;
    recognition.lang = 'es-AR';
    recognition.interimResults = true;
    recognition.onresult = event=>{
      if (session === recognition) field.value = [prefix,...Array.from(event.results,r=>r[0].transcript)].filter(Boolean).join(' ');
      field.dispatchEvent(new Event('input',{bubbles:true}));
    };
    recognition.onerror = ()=>{ if (session === recognition) status.textContent = 'No pude abrir el micrófono. Revisá el permiso o escribí.'; };
    recognition.onend = ()=>{
      if (session === recognition) {
        session = undefined;
        control.textContent = 'Dictar';
      }
    };
    try {
      recognition.start();
      status.textContent = '';
      control.textContent = 'Detener dictado';
    } catch {
      stop();
      status.textContent = 'No pude iniciar el dictado.';
    }
  };
  return stop;
}

export function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content],{type}));
  const link = node('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function localDateTime(value = Date.now()) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function shortDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'2-digit'}) : '—';
}
