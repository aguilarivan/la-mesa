// Diario de trading: métricas en R, patrones de conducta y registro de cada operación.
import { statistics, patterns, resultR, toCsv, erroresFrecuentes, emociones, verdictLabel } from './trading/estadisticas.js';
import { normalizeIdea, toNumber, formatPrice, formatR, formatPct, formatMoney, formatNumber, activos, ajustesBase } from './trading/riesgo.js';
import { eventosBase } from './trading/eventos.js';
import { $, node, button, api, dictation, download, localDateTime, shortDate } from './trading/ui.js';

const groupNames = {setup:'Setup', temporalidad:'Temporalidad', activo:'Activo', mesa:'Veredicto de la mesa', lado:'Dirección'};
const filterNames = {todas:'Todas', abierto:'Abiertas', idea:'Ideas', cerrado:'Cerradas', descartado:'Descartadas'};
const stateNames = {idea:'Idea', abierto:'Abierta', cerrado:'Cerrada', descartado:'Descartada'};
const closeReasons = {objetivo:'Objetivo', stop:'Stop', trailing:'Stop dinámico', manual:'Manual'};
const svgNs = 'http://www.w3.org/2000/svg';

export function createDiario({state, onChange}) {
  let group = 'setup', filter = 'todas', editing = null, closing = null, draftEvents = [];
  const expanded = new Set();
  const trades = ()=>state.journal.operaciones;
  const status = text=>{ $('diario-status').textContent = text; };

  function changed() {
    render();
    onChange();
  }

  function upsert(trade) {
    const list = trades();
    const index = list.findIndex(t=>t.id === trade.id);
    if (index >= 0) list[index] = trade;
    else list.push(trade);
    changed();
  }

  function kpi(label, value, note = '', tone = '') {
    const card = node('div',null,'kpi '+tone);
    card.append(node('span',label),node('strong',value));
    if (note) card.append(node('small',note));
    return card;
  }

  function renderKpis(stats) {
    const length = Math.abs(stats.rachaActual);
    const streak = length === 0 ? '—' : length+' '+(stats.rachaActual > 0 ? 'ganada' : 'perdida')+(length === 1 ? '' : 's');
    $('kpis').replaceChildren(
      kpi('Cerradas',String(stats.n),stats.ideas ? stats.ideas+' ideas guardadas' : ''),
      kpi('Acierto',formatPct(stats.acierto,1)),
      kpi('Expectativa',formatR(stats.expectativa),'por trade',stats.expectativa > 0 ? 'up' : stats.expectativa < 0 ? 'down' : ''),
      kpi('Total',formatR(stats.totalR),'',stats.totalR > 0 ? 'up' : stats.totalR < 0 ? 'down' : ''),
      kpi('Factor de beneficio',stats.factor === null ? '—' : formatNumber(stats.factor,2),'ganado ÷ perdido'),
      kpi('Máx. drawdown',stats.maxDrawdownR ? '−'+formatNumber(stats.maxDrawdownR,2)+' R' : '—','peor racha: '+stats.rachaPerdedoraMax),
      kpi('Abiertas',String(stats.abiertas),stats.abiertas ? formatPct(stats.riesgoAbierto)+' en riesgo' : ''),
      kpi('Racha actual',streak)
    );
  }

  function renderCurve(stats) {
    const points = stats.curva;
    $('curva-nota').textContent = stats.n && stats.n < 20 ? 'Muestra chica: menos de 20 trades cerrados.' : '';
    if (points.length < 2) {
      $('curva').replaceChildren(node('p','Cuando cierres trades vas a ver acá cómo crece o cae tu cuenta en R.','muted'));
      return;
    }
    const width = 600, height = 170, pad = 14;
    const min = Math.min(0,...points), max = Math.max(0,...points);
    const span = max-min || 1;
    const x = i=>pad+i*(width-2*pad)/(points.length-1);
    const y = value=>height-pad-(value-min)*(height-2*pad)/span;
    const svg = document.createElementNS(svgNs,'svg');
    svg.setAttribute('viewBox','0 0 '+width+' '+height);
    svg.setAttribute('role','img');
    svg.setAttribute('aria-label','Curva acumulada: '+formatR(points.at(-1))+' después de '+(points.length-1)+' trades.');
    const zero = document.createElementNS(svgNs,'line');
    for (const [key,value] of Object.entries({x1:pad, x2:width-pad, y1:y(0), y2:y(0), class:'zero'})) zero.setAttribute(key,value);
    const line = document.createElementNS(svgNs,'polyline');
    line.setAttribute('points',points.map((value,i)=>x(i).toFixed(1)+','+y(value).toFixed(1)).join(' '));
    line.setAttribute('class',points.at(-1) >= 0 ? 'equity up' : 'equity down');
    const end = document.createElementNS(svgNs,'circle');
    for (const [key,value] of Object.entries({cx:x(points.length-1), cy:y(points.at(-1)), r:4, class:line.getAttribute('class')})) end.setAttribute(key,value);
    svg.append(zero,line,end);
    $('curva').replaceChildren(svg);
  }

  function renderPatterns() {
    const found = patterns(trades());
    $('revision').hidden = !state.ai;
    $('patrones').replaceChildren(...(found.length ? found.map(pattern=>{
      const item = node('li',null,pattern.resto !== null && pattern.expectativa < pattern.resto ? 'malo' : 'neutro');
      item.append(node('strong',pattern.titulo),node('span',pattern.detalle));
      return item;
    }) : [node('li','Todavía no hay datos para detectar patrones. Cada patrón necesita al menos dos trades cerrados.','vacio')]));
  }

  function renderGroups(stats) {
    $('grupo-tabs').replaceChildren(...Object.entries(groupNames).map(([key,label])=>{
      const chip = button(label,'chip',()=>{ group = key; renderGroups(stats); });
      chip.setAttribute('aria-pressed',key === group);
      return chip;
    }));
    const rows = stats.grupos[group];
    const head = node('tr');
    for (const label of [groupNames[group],'Trades','Acierto','Expectativa','Total']) head.append(node('th',label));
    const body = rows.length ? rows.map(row=>{
      const tr = node('tr');
      tr.append(node('td',row.clave),node('td',String(row.n)),node('td',formatPct(row.acierto,0)),
        node('td',formatR(row.expectativa),row.expectativa > 0 ? 'up' : row.expectativa < 0 ? 'down' : ''),node('td',formatR(row.totalR)));
      return tr;
    }) : [emptyRow(5,'Sin trades cerrados todavía.')];
    $('grupos').replaceChildren(wrap('thead',head),wrap('tbody',...body));
  }

  function wrap(tag, ...children) {
    const element = node(tag);
    element.append(...children);
    return element;
  }

  function emptyRow(columns, text) {
    const tr = node('tr');
    const td = node('td',text,'vacio');
    td.colSpan = columns;
    tr.append(td);
    return tr;
  }

  function link(url, label) {
    const anchor = node('a',label);
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    return anchor;
  }

  function detail(trade) {
    const box = node('div',null,'detalle');
    const add = (label,text)=>{ if (text) box.append(node('h4',label),node('p',text)); };
    add('Tesis',trade.tesis);
    if (trade.mesa) {
      add('Veredicto de la mesa',verdictLabel(trade)+(trade.mesa.resumen ? '. '+trade.mesa.resumen : ''));
      for (const item of trade.mesa.preguntas ?? []) {
        add(({riesgo:'Vega',oso:'Cruz',macro:'Salvatierra'}[item.quien] ?? 'Mesa')+' preguntó',item.pregunta+' · Respuesta: '+(item.respuesta || 'sin respuesta'));
      }
    }
    if (trade.contexto?.tendencia) {
      add('Contexto al entrar',Object.entries(trade.contexto.tendencia).map(([tf,value])=>tf+' '+(value ?? '—')).join(' · '));
    }
    if (trade.cierre) {
      add('Cierre',closeReasons[trade.cierre.motivo]+' a '+formatPrice(trade.cierre.precio)+' el '+shortDate(trade.cierre.fecha)+
        (Number.isFinite(trade.cierre.stopFinal) ? ' · stop final '+formatPrice(trade.cierre.stopFinal) : '')+
        (trade.cierre.emocion ? ' · '+trade.cierre.emocion.toLowerCase() : ''));
      add('Errores marcados',(trade.cierre.errores ?? []).join(', '));
      add('Qué aprendiste',trade.cierre.nota);
    }
    const links = [trade.grafico && link(trade.grafico,'Gráfico de entrada'),trade.cierre?.grafico && link(trade.cierre.grafico,'Gráfico de cierre')].filter(Boolean);
    if (links.length) {
      const paragraph = wrap('p',...links.flatMap((anchor,i)=>i ? [' · ',anchor] : [anchor]));
      paragraph.className = 'enlaces';
      box.append(paragraph);
    }
    if (!box.childNodes.length) box.append(node('p','Sin notas.','enlaces muted'));
    return box;
  }

  function renderTrades() {
    $('filtros').replaceChildren(...Object.entries(filterNames).map(([key,label])=>{
      const count = key === 'todas' ? trades().length : trades().filter(t=>t.estado === key).length;
      const chip = button(label+' '+count,'chip',()=>{ filter = key; renderTrades(); });
      chip.setAttribute('aria-pressed',key === filter);
      return chip;
    }));
    const list = trades()
      .filter(t=>filter === 'todas' || t.estado === filter)
      .sort((a,b)=>Date.parse(b.apertura || b.creado)-Date.parse(a.apertura || a.creado));
    const head = node('tr');
    for (const label of ['Fecha','Activo','TF','Lado','Setup','Entrada','Stop','Objetivo','Riesgo','Mesa','Estado','Resultado','']) head.append(node('th',label));
    const rows = list.flatMap(trade=>{
      const tr = node('tr');
      const verdict = node('td',verdictLabel(trade),'mesa-'+(trade.mesa?.veredicto ?? 'sin'));
      const result = trade.estado === 'cerrado' ? formatR(trade.resultadoR) : '—';
      tr.append(
        node('td',shortDate(trade.apertura || trade.creado)), node('td',trade.activo === 'ORO' ? 'Oro' : 'BTC'), node('td',trade.tf),
        node('td',trade.lado === 'short' ? 'Short' : 'Long'), node('td',trade.setup || '—'),
        node('td',formatPrice(trade.entrada)), node('td',formatPrice(trade.stop)), node('td',formatPrice(trade.objetivo)),
        node('td',formatPct(trade.riesgoPct)), verdict, node('td',stateNames[trade.estado]),
        node('td',result,trade.resultadoR > 0 ? 'up' : trade.resultadoR < 0 ? 'down' : '')
      );
      const actions = node('td',null,'acciones');
      const open = expanded.has(trade.id);
      const toggle = button(open ? 'Ocultar' : 'Ver','text-button',()=>{
        if (open) expanded.delete(trade.id); else expanded.add(trade.id);
        renderTrades();
      });
      toggle.setAttribute('aria-expanded',open);
      actions.append(toggle);
      if (trade.estado === 'idea') actions.append(button('Entré','text-button',()=>markEntered(trade)));
      if (trade.estado === 'abierto') actions.append(button('Cerrar','text-button',()=>openClose(trade)));
      if (trade.estado === 'cerrado') actions.append(button('Cierre','text-button',()=>openClose(trade)));
      actions.append(button('Editar','text-button',()=>openEditor(trade)),button('Borrar','text-button',()=>remove(trade)));
      tr.append(actions);
      if (!open) return [tr];
      const extra = node('tr',null,'fila-detalle');
      const cell = node('td');
      cell.colSpan = 13;
      cell.append(detail(trade));
      extra.append(cell);
      return [tr,extra];
    });
    $('operaciones').replaceChildren(wrap('thead',head),wrap('tbody',...(rows.length ? rows : [emptyRow(13,filter === 'todas' ?
      'Todavía no hay operaciones. Pasá una idea por la mesa o cargá una con «Nueva operación».' : 'No hay operaciones en este filtro.')])));
  }

  function render() {
    const stats = statistics(trades());
    renderKpis(stats);
    renderCurve(stats);
    renderPatterns();
    renderGroups(stats);
    renderTrades();
  }

  async function save(operacion, message) {
    const {trade} = await api('/diario/guardar',{operacion});
    upsert(trade);
    status(message);
    return trade;
  }

  async function markEntered(trade) {
    try {
      await save({...trade, estado:'abierto', apertura:new Date().toISOString()},'Operación marcada como abierta.');
    } catch (error) {
      status(error.message);
    }
  }

  async function remove(trade) {
    if (!confirm('¿Borrar esta operación del diario? No se puede deshacer.')) return;
    try {
      await api('/diario/borrar',{id:trade.id});
      state.journal.operaciones = trades().filter(t=>t.id !== trade.id);
      expanded.delete(trade.id);
      changed();
      status('Operación borrada.');
    } catch (error) {
      status(error.message);
    }
  }

  // Editor de operaciones
  const editor = $('form-operacion');
  function openEditor(trade = null) {
    editing = trade;
    const values = trade ?? {activo:'BTC', lado:'long', tf:'1D', instrumento:'perp', apalancamiento:3, riesgoPct:Math.min(1,state.journal.ajustes.riesgoMax), estado:'abierto', apertura:new Date().toISOString()};
    $('dlg-operacion-title').textContent = trade ? 'Editar operación' : 'Nueva operación';
    for (const field of ['activo','lado','tf','setup','entrada','stop','objetivo','riesgoPct','instrumento','apalancamiento','grafico','tesis']) {
      editor.elements[field].value = values[field] ?? '';
    }
    const closed = trade?.estado === 'cerrado';
    editor.elements.estado.closest('label').hidden = closed;
    editor.elements.estado.value = closed ? 'abierto' : values.estado;
    editor.elements.apertura.value = values.apertura ? localDateTime(values.apertura) : '';
    $('operacion-status').textContent = closed ? 'Está cerrada: si cambiás entrada o stop, se recalcula el resultado en R.' : '';
    $('dlg-operacion').showModal();
  }
  $('guardar-operacion').onclick = async()=>{
    const raw = Object.fromEntries(new FormData(editor));
    const idea = normalizeIdea(raw);
    const estado = editing?.estado === 'cerrado' ? 'cerrado' : raw.estado;
    const apertura = raw.apertura ? new Date(raw.apertura).toISOString() : null;
    try {
      await save({
        ...(editing ?? {}), ...idea, dias:editing?.dias ?? idea.dias, estado, apertura,
        capital:editing?.capital ?? state.journal.ajustes.capital
      },editing ? 'Operación actualizada.' : 'Operación agregada al diario.');
      $('dlg-operacion').close();
    } catch (error) {
      $('operacion-status').textContent = error.message;
    }
  };
  $('nueva').onclick = ()=>openEditor();

  // Cierre
  const closer = $('form-cierre');
  $('emociones').replaceChildren(node('option','Elegí una opción'),...emociones.map(name=>node('option',name)));
  $('emociones').options[0].value = '';
  $('errores').replaceChildren(...erroresFrecuentes.map(name=>{
    const label = node('label',null,'check');
    const box = node('input');
    box.type = 'checkbox';
    box.name = 'errores';
    box.value = name;
    label.append(box,' '+name);
    return label;
  }));
  const stopCloseMic = dictation($('cierre-nota'),$('cierre-mic'),$('cierre-status'));
  function previewClose() {
    if (!closing) return;
    const r = resultR(closing,toNumber(closer.elements.precio.value));
    $('cierre-r').textContent = r === null ? '' : 'Resultado: '+formatR(r)+' · '+formatMoney(r*closing.riesgoMonto);
    $('cierre-r').className = 'calc-line '+(r > 0 ? 'up' : r < 0 ? 'down' : '');
  }
  closer.oninput = previewClose;
  function openClose(trade) {
    closing = trade;
    const close = trade.cierre ?? {};
    $('dlg-cierre-title').textContent = trade.cierre ? 'Editar cierre' : 'Cerrar operación';
    $('cierre-resumen').textContent = (trade.lado === 'short' ? 'Short ' : 'Long ')+activos[trade.activo].nombre+' '+trade.tf+
      ' · entrada '+formatPrice(trade.entrada)+' · stop '+formatPrice(trade.stop)+' · objetivo '+formatPrice(trade.objetivo);
    closer.elements.precio.value = close.precio ?? '';
    closer.elements.fecha.value = localDateTime(close.fecha ?? Date.now());
    closer.elements.motivo.value = close.motivo ?? 'manual';
    closer.elements.stopFinal.value = close.stopFinal ?? '';
    closer.elements.emocion.value = close.emocion ?? '';
    closer.elements.grafico.value = close.grafico ?? '';
    closer.elements.nota.value = close.nota ?? '';
    for (const box of closer.querySelectorAll('input[name=errores]')) box.checked = (close.errores ?? []).includes(box.value);
    $('cierre-status').textContent = '';
    previewClose();
    $('dlg-cierre').showModal();
  }
  $('dlg-cierre').addEventListener('close',stopCloseMic);
  $('guardar-cierre').onclick = async()=>{
    if (!closing) return;
    const data = new FormData(closer);
    const stopFinal = toNumber(data.get('stopFinal'));
    try {
      await save({
        ...closing, estado:'cerrado',
        cierre:{
          precio:toNumber(data.get('precio')), fecha:data.get('fecha') ? new Date(data.get('fecha')).toISOString() : '',
          motivo:data.get('motivo'), stopFinal:Number.isFinite(stopFinal) ? stopFinal : null,
          emocion:data.get('emocion'), grafico:data.get('grafico'), nota:data.get('nota'), errores:data.getAll('errores')
        }
      },'Operación cerrada. Revisá si aparece algún patrón nuevo.');
      $('dlg-cierre').close();
    } catch (error) {
      $('cierre-status').textContent = error.message;
    }
  };

  // Ajustes y calendario
  const settings = $('form-ajustes');
  function renderEvents() {
    const today = new Date().toISOString().slice(0,10);
    const base = (state.journal.eventosBase ?? eventosBase).filter(e=>e.fecha >= today).map(e=>({...e, base:true}));
    const items = [...base,...draftEvents.map((e,i)=>({...e, index:i}))].sort((a,b)=>a.fecha.localeCompare(b.fecha));
    $('eventos').replaceChildren(...(items.length ? items.map(event=>{
      const item = node('li');
      item.append(node('span',event.fecha),node('strong',event.nombre),node('small',event.impacto === 'alto' ? 'Impacto alto' : 'Impacto medio'));
      if (event.base) item.append(node('small','Fed','muted'));
      else item.append(button('Quitar','text-button',()=>{ draftEvents.splice(event.index,1); renderEvents(); }));
      return item;
    }) : [node('li','Sin eventos próximos.','muted')]));
  }
  $('ajustes').onclick = ()=>{
    const values = {...ajustesBase,...state.journal.ajustes};
    for (const key of Object.keys(ajustesBase)) settings.elements[key].value = String(values[key]);
    draftEvents = (state.journal.eventos ?? []).map(e=>({...e}));
    $('ajustes-status').textContent = '';
    renderEvents();
    $('dlg-ajustes').showModal();
  };
  $('evento-agregar').onclick = ()=>{
    const fecha = $('evento-fecha').value, nombre = $('evento-nombre').value.trim();
    if (!fecha || !nombre) {
      $('ajustes-status').textContent = 'Poné fecha y nombre del evento.';
      return;
    }
    draftEvents.push({fecha, nombre, impacto:$('evento-impacto').value});
    $('evento-nombre').value = '';
    $('ajustes-status').textContent = '';
    renderEvents();
  };
  $('guardar-ajustes').onclick = async()=>{
    const ajustes = Object.fromEntries(Object.keys(ajustesBase).map(key=>[key,toNumber(settings.elements[key].value)]));
    try {
      const result = await api('/diario/ajustes',{ajustes, eventos:draftEvents});
      state.journal.ajustes = result.ajustes;
      state.journal.eventos = result.eventos;
      $('dlg-ajustes').close();
      changed();
      status('Ajustes guardados.');
    } catch (error) {
      $('ajustes-status').textContent = error.message;
    }
  };

  // Revisión con IA
  $('revision').onclick = async()=>{
    const stats = statistics(trades());
    if (!stats.n) {
      status('Cerrá al menos un trade para pedir una revisión.');
      return;
    }
    $('revision').disabled = true;
    $('revision-out').hidden = false;
    $('revision-out').replaceChildren(node('p','La mesa está leyendo tu diario…','muted'));
    const {curva, ...summary} = stats;
    const recent = trades().filter(t=>t.estado === 'cerrado').slice(-40).map(t=>({
      activo:t.activo, lado:t.lado, tf:t.tf, setup:t.setup, riesgoPct:t.riesgoPct, resultadoR:t.resultadoR,
      mesa:t.mesa?.veredicto ?? null, tendencia1W:t.contexto?.tendencia?.['1W'] ?? null,
      motivo:t.cierre?.motivo, errores:t.cierre?.errores, emocion:t.cierre?.emocion, nota:t.cierre?.nota?.slice(0,300)
    }));
    try {
      const result = await api('/diario/revision',{estadisticas:{...summary, curvaFinal:curva.at(-1)}, patrones:patterns(trades()), operaciones:recent});
      const list = node('ul');
      list.append(...result.hallazgos.map(text=>node('li',text)));
      const rule = node('p',null,'regla');
      rule.append(node('b','Regla para la semana: '),document.createTextNode(result.regla));
      $('revision-out').replaceChildren(node('p',result.resumen),list,rule);
    } catch (error) {
      $('revision-out').replaceChildren(node('p',error.message,'muted'));
    } finally {
      $('revision').disabled = false;
    }
  };

  // Exportar e importar
  const stamp = ()=>new Date().toISOString().slice(0,10);
  $('exportar-csv').onclick = ()=>download('diario-trading-'+stamp()+'.csv','﻿'+toCsv(trades()),'text/csv;charset=utf-8');
  $('exportar-json').onclick = ()=>download('diario-trading-'+stamp()+'.json',JSON.stringify({
    version:1, exportado:new Date().toISOString(), ajustes:state.journal.ajustes, eventos:state.journal.eventos, operaciones:trades()
  },null,1),'application/json');
  $('importar').onclick = ()=>$('importar-archivo').click();
  $('importar-archivo').onchange = async()=>{
    const file = $('importar-archivo').files[0];
    $('importar-archivo').value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const result = await api('/diario/importar',{operaciones:Array.isArray(data) ? data : data.operaciones});
      const fresh = await api('/diario');
      state.journal = fresh;
      changed();
      status('Importé '+result.importadas+(result.importadas === 1 ? ' operación' : ' operaciones')+(result.omitidas ? '. Omití '+result.omitidas+' con datos inválidos.' : '.'));
    } catch (error) {
      status(error instanceof SyntaxError ? 'Ese archivo no es un respaldo JSON válido.' : error.message);
    }
  };

  return {render, upsert};
}
