// Las materias que quedan guardadas en este navegador, sin cuentas: los apuntes, la fecha
// del examen, cómo te fue en cada tema y las mesas que hiciste. Cada parte va en su propia
// clave, así guardar el progreso no reescribe los apuntes.
const indexKey = 'la-mesa:materias';
// Antes de las materias, los apuntes y el progreso eran uno solo.
const legacyNotes = 'la-mesa:apuntes', legacyProgress = 'la-mesa:progreso';
const notesKey = id=>'la-mesa:apuntes:'+id;
const progressKey = id=>'la-mesa:progreso:'+id;
const historyKey = id=>'la-mesa:historial:'+id;
export const defaultName = 'Mis apuntes';
const HISTORY = 60;

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
/** Devuelve si se pudo guardar. Sin lugar en el navegador, la mesa sigue igual. */
function write(key,value) {
  try {
    localStorage.setItem(key,JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
function remove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Sin acceso al almacenamiento no hay nada que borrar.
  }
}

let index = {current:'',list:[]};
const newId = ()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const blank = (name = defaultName)=>({id:newId(),name,exam:'',named:false});
/** El índice se guarda recién cuando hay algo que recordar: abrir La Mesa no deja rastros. */
const persist = ()=>write(indexKey,index);

/** «Biología celular.pdf» → «Biología celular». Las etiquetas genéricas no dan nombre. */
export function nameFrom(label = '') {
  if (!label || /^(?:Seleccionar archivo|Tus apuntes|Texto pegado)$/.test(label)) return '';
  return label.replace(/\.(?:pdf|txt|md)$/i,'').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim().slice(0,60);
}

/** Abre lo guardado. La primera vez, los apuntes y el progreso de antes pasan a ser una materia. */
export function open() {
  const saved = read(indexKey);
  if (Array.isArray(saved?.list) && saved.list.length) index = saved;
  else {
    index = {current:'',list:[blank()]};
    index.current = index.list[0].id;
    const notes = read(legacyNotes), progress = read(legacyProgress);
    const id = index.current;
    if (typeof notes?.text === 'string' && notes.text.trim()) {
      write(notesKey(id),notes);
      index.list[0].name = nameFrom(notes.label) || defaultName;
    }
    if (progress && typeof progress === 'object') write(progressKey(id),progress);
    if (notes || progress) {
      persist();
      remove(legacyNotes);
      remove(legacyProgress);
    }
  }
  if (!index.list.some(item=>item.id === index.current)) index.current = index.list[0].id;
  return current();
}

export const list = ()=>index.list;
export const current = ()=>index.list.find(item=>item.id === index.current);
export const find = id=>index.list.find(item=>item.id === id);

export function select(id) {
  if (!find(id)) return current();
  index.current = id;
  persist();
  return current();
}

export function create(name = '') {
  const materia = blank(name.trim() || 'Materia '+(index.list.length+1));
  materia.named = Boolean(name.trim());
  index.list.push(materia);
  index.current = materia.id;
  persist();
  return materia;
}

/** Cambia el nombre o la fecha del examen («AAAA-MM-DD» o vacío). */
export function update(id,changes) {
  const materia = find(id);
  if (!materia) return null;
  Object.assign(materia,changes);
  persist();
  return materia;
}

/** Borra una materia con sus apuntes, su progreso y su historial. Si era la última, queda una vacía. */
export function drop(id) {
  for (const key of [notesKey(id),progressKey(id),historyKey(id)]) remove(key);
  index.list = index.list.filter(item=>item.id !== id);
  if (!index.list.length) index.list.push(blank());
  if (!find(index.current)) index.current = index.list[0].id;
  persist();
  return current();
}

export const notes = id=>read(notesKey(id));
/** Guarda los apuntes. Si la materia todavía no tiene nombre propio, toma el del archivo. */
export function saveNotes(id,value) {
  const materia = find(id);
  const name = nameFrom(value.label);
  if (materia && !materia.named && name) materia.name = name;
  const saved = write(notesKey(id),value);
  persist();
  return saved;
}

export const progress = id=>{
  const saved = read(progressKey(id));
  return saved && typeof saved === 'object' ? saved : {};
};
export function saveProgress(id,value) {
  const saved = write(progressKey(id),value);
  persist();
  return saved;
}

export const history = id=>{
  const saved = read(historyKey(id));
  return Array.isArray(saved) ? saved : [];
};
/** Anota una mesa terminada. Quedan las últimas sesenta. */
export function addHistory(id,entry) {
  const saved = write(historyKey(id),[entry,...history(id)].slice(0,HISTORY));
  persist();
  return saved;
}

/** Si hay algo guardado en este navegador. */
export function hasData() {
  try {
    return Boolean(localStorage.getItem(indexKey) || localStorage.getItem(legacyNotes) || localStorage.getItem(legacyProgress));
  } catch {
    return false;
  }
}

/** Borra todas las materias. El perfil y el modo elegidos se quedan. */
export function clear() {
  let keys = [];
  try {
    keys = Object.keys(localStorage);
  } catch {
    // Sin acceso al almacenamiento no hay nada que borrar.
  }
  for (const key of keys) {
    if (key === indexKey || key === legacyNotes || key === legacyProgress || /^la-mesa:(?:apuntes|progreso|historial):/.test(key)) remove(key);
  }
  index = {current:'',list:[blank()]};
  index.current = index.list[0].id;
  return current();
}
