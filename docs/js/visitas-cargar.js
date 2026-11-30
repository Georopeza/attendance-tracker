// Pantalla "Cargar desde un documento": elegir archivo, revisar la vista previa y confirmar.
import { fechaCorta } from './fechas.js';
import * as V from './visitas.js';
import * as I from './visitas-importar.js';
import { leerArchivo } from './leer-archivo.js';
import { esc, toast, confirmar, formulario } from './ui.js';
import { tarjeta, titulo, boton, botonPri, pildora, vacio, volver } from './atomos.js';
import { c, enc, hoja, libro, ESTILO } from './excel.js';
import { descargarBlob } from './pdf.js';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const ESTADOS = {
  nuevo: ['Listo', 'bg-emerald-100 text-emerald-800'],
  parecido: ['Revisar', 'bg-amber-100 text-amber-800'],
  repetido: ['Ya está', 'bg-slate-200 text-slate-700'],
  error: ['Error', 'bg-red-100 text-red-800'],
};

function pantallaElegir(st, ui) {
  const cargas = (st.visitas.cargas || []).slice().reverse();
  return `${titulo('Cargar desde un documento', 'Elige el archivo con las visitas que se esperan o con la lista de instituciones y medios. Antes de guardar nada verás una vista previa para revisar.')}
  ${ui.impError ? `<div class="mb-3 rounded-xl bg-red-100 px-4 py-3 text-sm text-red-900"><b class="block">${esc(ui.impError.titulo)}</b>${esc(ui.impError.detalle)}</div>` : ''}
  <div class="space-y-3">
    ${tarjeta(`<label class="flex min-h-[56px] cursor-pointer items-center justify-center rounded-xl bg-blue-700 px-4 text-center text-base font-semibold text-white">Elegir un archivo
      <input type="file" accept=".xlsx,.xls,.csv,.pdf,.txt,application/pdf" data-a="imp-archivo" class="sr-only"></label>
      <p class="mt-2 text-xs text-slate-500">Sirve Excel (.xlsx), CSV, PDF con texto o un .txt. Se lee en este teléfono; el archivo no sale de él.</p>`)}
    ${tarjeta(`<details><summary class="flex min-h-[44px] cursor-pointer select-none items-center text-sm font-medium text-slate-700">O pega el texto aquí (Word, correo, mensaje…)</summary>
      <textarea id="imp-texto" rows="6" class="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Pega aquí el contenido del documento"></textarea>
      <div class="mt-2">${botonPri('Leer el texto', 'data-a="imp-texto"')}</div></details>`)}
    ${tarjeta(`<h2 class="mb-1 font-semibold">¿Cómo debe verse el documento?</h2>
      <p class="text-sm text-slate-600">Lo más fácil es un Excel con una fila por visita y estas columnas (las que no tengas, déjalas fuera):</p>
      <p class="mt-2 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700"><b>Fecha · Hora · Tipo · Nombre · Personas · Observaciones</b></p>
      <ul class="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600"><li>Con <b>fecha</b>: queda como visita <b>esperada</b>; cuando llegan, se confirma con un toque.</li><li>Sin fecha: el nombre se agrega a la lista para elegirlo al registrar.</li></ul>
      <div class="mt-3">${boton('Descargar plantilla de Excel', 'data-a="imp-plantilla"')}</div>`)}
    ${cargas.length ? tarjeta(`<h2 class="mb-1 font-semibold">Cargas anteriores</h2>${cargas.map(k => {
      const pend = (st.visitas.esperadas || []).filter(e => k.esperadas.includes(e.id)).length;
      return `<div class="flex items-center justify-between gap-2 border-t border-slate-100 py-2 first:border-0"><span class="min-w-0 text-sm"><b class="block truncate">${esc(k.archivo || 'Carga')}</b><span class="text-xs text-slate-500">${esc(k.creada.slice(0, 10).split('-').reverse().join('/'))} · ${plural(k.esperadas.length, 'visita esperada', 'visitas esperadas')} · ${plural(k.entidades.length, 'nombre', 'nombres')}${k.esperadas.length ? ` · ${pend} sin registrar` : ''}</span></span>
        ${boton('Deshacer', `data-a="imp-deshacer" data-id="${k.id}"`, 'border border-slate-300 bg-white !px-3 !text-xs')}</div>`;
    }).join('')}<p class="mt-2 text-xs text-slate-500">Deshacer quita lo que esa carga agregó y todavía no se usó. Las visitas ya registradas no se tocan.</p>`) : ''}
  </div>`;
}

const selTipo = (st, f) => `<select data-a="imp-tipo" data-id="${f.id}" aria-label="Tipo" class="max-w-[9rem] rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs">${V.tiposActivos(st).map(t => `<option value="${esc(t.id)}" ${t.id === f.tipoId ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select>`;

function filaEsperada(st, f) {
  const [txt, cl] = ESTADOS[f.estado];
  return `<div class="border-t border-slate-100 py-3 first:border-0 ${f.sel ? '' : 'opacity-60'}"><div class="flex items-start gap-3">
    <input type="checkbox" data-a="imp-sel" data-id="${f.id}" ${f.sel ? 'checked' : ''} ${f.estado === 'error' ? 'disabled' : ''} aria-label="Cargar esta fila" class="mt-1 h-6 w-6 flex-none accent-blue-700">
    <div class="min-w-0 flex-1"><div class="flex flex-wrap items-center gap-x-2"><b>${f.fecha ? esc(fechaCorta(f.fecha)) : 'Sin fecha'}${f.hora ? ' · ' + esc(f.hora) : ''}</b>${pildora(txt, cl)}</div>
      <p class="text-sm">${f.nombre ? esc(f.nombre) : '<span class="text-slate-500">Sin nombre (se anota al llegar)</span>'}${f.personas ? ` · <b>${plural(Number(f.personas), 'persona', 'personas')}</b>` : ''}</p>
      ${f.nota ? `<p class="text-xs text-slate-500">${esc(f.nota)}</p>` : ''}${f.aviso ? `<p class="text-xs ${f.estado === 'error' ? 'text-red-700' : 'text-amber-700'}">${esc(f.aviso)}</p>` : ''}
      <div class="mt-2 flex flex-wrap items-center gap-2">${selTipo(st, f)}${boton('Corregir', `data-a="imp-editar" data-id="${f.id}"`, 'border border-slate-300 bg-white !min-h-[36px] !px-3 !text-xs')}${f.sugerido ? boton(`Es «${esc(f.sugerido)}»`, `data-a="imp-igual" data-id="${f.id}"`, 'border border-amber-300 bg-amber-50 !min-h-[36px] !px-3 !text-xs') : ''}</div></div></div></div>`;
}
function filaNombre(st, f) {
  const [txt, cl] = ESTADOS[f.estado];
  return `<div class="border-t border-slate-100 py-2 first:border-0 ${f.sel ? '' : 'opacity-60'}"><div class="flex items-center gap-3">
    <input type="checkbox" data-a="imp-sel" data-id="${f.id}" ${f.sel ? 'checked' : ''} ${f.estado === 'error' ? 'disabled' : ''} aria-label="Agregar este nombre" class="h-6 w-6 flex-none accent-blue-700">
    <div class="min-w-0 flex-1"><div class="flex flex-wrap items-center gap-x-2"><b class="break-words text-sm">${esc(f.nombre || '(sin nombre)')}</b>${pildora(txt, cl)}</div>
      ${f.personas ? `<p class="text-xs text-slate-500">${plural(Number(f.personas), 'acreditación', 'acreditaciones')} en el documento</p>` : ''}${f.aviso ? `<p class="text-xs ${f.estado === 'error' ? 'text-red-700' : 'text-amber-700'}">${esc(f.aviso)}</p>` : ''}
      <div class="mt-1 flex flex-wrap items-center gap-2">${selTipo(st, f)}${boton('Corregir', `data-a="imp-editar" data-id="${f.id}"`, 'border border-slate-300 bg-white !min-h-[36px] !px-3 !text-xs')}${f.sugerido ? boton(`Es «${esc(f.sugerido)}»`, `data-a="imp-igual" data-id="${f.id}"`, 'border border-amber-300 bg-amber-50 !min-h-[36px] !px-3 !text-xs') : ''}</div></div></div></div>`;
}

function pantallaPrevia(st, ui) {
  const imp = ui.imp, filas = imp.filas, r = I.resumenCarga(filas);
  const esp = filas.filter(f => f.tipoPieza === 'esperada'), nom = filas.filter(f => f.tipoPieza === 'nombre');
  const grupos = []; for (const f of nom) { let g = grupos.find(x => x.t === (f.grupo || '')); if (!g) { g = { t: f.grupo || '', filas: [] }; grupos.push(g); } g.filas.push(f); }
  const marcar = (k, t) => `<span class="flex gap-1">${boton('Todo', `data-a="imp-todos" data-k="${k}" data-x="1"`, 'border border-slate-300 bg-white !min-h-[36px] !px-3 !text-xs')}${boton('Ninguno', `data-a="imp-todos" data-k="${k}" data-x="0"`, 'border border-slate-300 bg-white !min-h-[36px] !px-3 !text-xs')}</span>`;
  const partes = [r.esperadas ? plural(r.esperadas, 'visita esperada', 'visitas esperadas') + (r.personas ? ` (${r.personas} personas)` : '') : '', r.nombres ? plural(r.nombres, 'nombre nuevo', 'nombres nuevos') : ''].filter(Boolean);
  const total = r.esperadas + r.nombres;
  return `${titulo('Revisa antes de cargar', `${esc(imp.archivo || 'Texto pegado')}: esto es lo que se entendió. Aún no se guardó nada.`)}
  ${imp.avisos.map(a => `<p class="mb-3 rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-900">${esc(a)}</p>`).join('')}
  <div class="space-y-3">
    ${tarjeta(`<p class="text-sm">${total ? `Se va a cargar: <b>${esc(partes.join(' y '))}</b>.` : '<b>No hay nada marcado para cargar.</b>'}</p>
      ${r.errores ? `<p class="mt-1 text-sm text-red-700">Corrige o desmarca las filas con error.</p>` : ''}
      <p class="mt-1 text-xs text-slate-500">Marca o desmarca cada fila, cambia su tipo o toca «Corregir». Las filas «Ya está» no se cargan otra vez.</p>
      <div class="mt-3 grid gap-2">${`<button data-a="imp-confirmar" ${total && !r.errores ? '' : 'disabled'} class="min-h-[56px] rounded-xl bg-blue-700 text-lg font-semibold text-white disabled:opacity-40">Cargar${total ? ' ' + total : ''}</button>`}${boton('Elegir otro archivo', 'data-a="imp-cancelar"')}</div>`)}
    ${esp.length ? tarjeta(`<div class="mb-1 flex items-center justify-between gap-2"><h2 class="font-semibold">Visitas esperadas (${esp.length})</h2>${marcar('esperada')}</div>
      <p class="mb-1 text-xs text-slate-500">Aparecerán en Visitas, en su día, con un botón «Llegaron» que ya trae la fecha, la hora y el nombre.</p>${esp.map(f => filaEsperada(st, f)).join('')}`) : ''}
    ${grupos.map((g, i) => tarjeta(`<div class="mb-1 flex items-center justify-between gap-2"><h2 class="font-semibold">${g.t ? esc(g.t) : 'Nombres'} (${g.filas.length})</h2>${marcar('g' + i)}</div>${g.filas.map(f => filaNombre(st, f)).join('')}`)).join('')}
    ${nom.length ? tarjeta(`<label class="block text-sm text-slate-700">Poner todos los nombres como:<select data-a="imp-tipo-todos" class="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">(elige un tipo)</option>${V.tiposActivos(st).filter(t => t.conNombre).map(t => `<option value="${esc(t.id)}">${esc(t.nombre)}</option>`).join('')}</select></label>`) : ''}
  </div>`;
}

export function vistaCargar({ st, ui }) {
  const cuerpo = ui.imp && ui.imp.filas ? pantallaPrevia(st, ui) : pantallaElegir(st, ui);
  return `${volver('#/visitas', 'Visitas')}${cuerpo}`;
}

function cargarPiezas(st, ui, r, archivo) {
  if (!r.piezas.length) { ui.impError = { titulo: `No encontré visitas ni nombres en «${archivo}».`, detalle: r.avisos[0] || 'Prueba con un Excel con las columnas Fecha, Hora, Nombre y Personas, o pega el texto.' }; return false; }
  ui.impError = null; ui.imp = { archivo, avisos: r.avisos, filas: I.armarFilas(st, r.piezas) }; window.scrollTo(0, 0); return true;
}
const fila = (ui, d) => ui.imp.filas.find(f => f.id === Number(d.id));
const reevaluar = (st, f) => { I.evaluar(st, f); if (f.estado === 'error' || f.estado === 'repetido') f.sel = false; else if (f.estado === 'nuevo' || f.estado === 'parecido') f.sel = f.sel !== false; };

export const accionesCargar = {
  'imp-archivo': async ({ st, ui, el }) => {
    const archivo = el.files && el.files[0]; if (!archivo) return false;
    ui.impError = null;
    try { const r = await leerArchivo(archivo); el.value = ''; return cargarPiezas(st, ui, r, archivo.name || 'el archivo'); }
    catch (e) {
      console.error(e); el.value = '';
      ui.impError = { titulo: 'No pude leer ese archivo.', detalle: `${e && e.message ? e.message : e}. Prueba con un Excel, o abre el documento, copia el contenido y pégalo como texto.` };
      return false;
    }
  },
  'imp-texto': ({ st, ui }) => {
    const t = (document.getElementById('imp-texto') || {}).value || '';
    if (!t.trim()) { toast('Pega primero el texto.', 'error'); return false; }
    ui.impError = null;
    const r = I.leerTexto(t);
    return cargarPiezas(st, ui, r.piezas.length ? r : I.leerTabla(t.split(/\r?\n/).map(l => l.split(/\t|;/))), 'Texto pegado');
  },
  'imp-cancelar': ({ ui }) => { ui.imp = null; ui.impError = null; return false; },
  'imp-sel': ({ st, ui, d, el }) => { const f = fila(ui, d); f.sel = el.checked; return false; },
  'imp-todos': ({ ui, d }) => {
    const grupos = []; ui.imp.filas.filter(f => f.tipoPieza === 'nombre').forEach(f => { if (!grupos.includes(f.grupo || '')) grupos.push(f.grupo || ''); });
    const alcance = d.k === 'esperada' ? f => f.tipoPieza === 'esperada' : f => f.tipoPieza === 'nombre' && (f.grupo || '') === grupos[Number(d.k.slice(1))];
    ui.imp.filas.filter(alcance).forEach(f => { f.sel = d.x === '1' && f.estado !== 'error' && f.estado !== 'repetido'; });
    return false;
  },
  'imp-tipo': ({ st, ui, d, el }) => { const f = fila(ui, d); f.tipoId = el.value; f.avisoTipo = ''; reevaluar(st, f); return false; },
  'imp-tipo-todos': ({ st, ui, el }) => { if (!el.value) return false; ui.imp.filas.filter(f => f.tipoPieza === 'nombre').forEach(f => { f.tipoId = el.value; reevaluar(st, f); }); return false; },
  'imp-igual': ({ st, ui, d }) => { const f = fila(ui, d); f.nombre = f.sugerido; reevaluar(st, f); return false; },
  'imp-editar': async ({ st, ui, d }) => {
    const f = fila(ui, d), esp = f.tipoPieza === 'esperada';
    const campos = [{ n: 'nombre', t: 'text', l: 'Nombre', v: f.nombre, req: !esp },
      ...(esp ? [{ n: 'fecha', t: 'date', l: 'Fecha', v: f.fecha }, { n: 'hora', t: 'time', l: 'Hora (opcional)', v: f.hora, req: false }, { n: 'personas', t: 'number', l: 'Personas (opcional)', v: f.personas, req: false }, { n: 'nota', t: 'text', l: 'Observación', v: f.nota, req: false }] : [])];
    const v = await formulario({ titulo: esp ? 'Corregir visita esperada' : 'Corregir nombre', campos });
    if (!v) return false;
    f.nombre = (v.nombre || '').trim();
    if (esp) { f.fecha = v.fecha; f.fechaCruda = ''; f.hora = v.hora || ''; f.personas = v.personas ? Number(v.personas) : ''; f.nota = v.nota || ''; }
    f.sel = true; reevaluar(st, f); if (f.estado === 'error') f.sel = false; return false;
  },
  'imp-confirmar': async ({ st, ui }) => {
    const r = I.aplicarCarga(st, ui.imp.filas, ui.imp.archivo);
    if (r.error) { toast(r.error, 'error'); return false; }
    ui.imp = null; toast(`Listo: ${plural(r.esperadas, 'visita esperada', 'visitas esperadas')} y ${plural(r.nombres, 'nombre nuevo', 'nombres nuevos')}.`);
    location.hash = '#/visitas'; return true;
  },
  'imp-deshacer': async ({ st, d }) => {
    const k = (st.visitas.cargas || []).find(x => x.id === Number(d.id)); if (!k) return false;
    const ok = await confirmar({ titulo: '¿Deshacer esta carga?', mensaje: 'Se quitan las visitas esperadas que no se han registrado y los nombres sin visitas que esa carga agregó.', boton: 'Sí, deshacer', peligro: true });
    if (!ok) return false;
    const r = I.deshacerCarga(st, k.id); toast(`Se quitaron ${plural(r.esperadas, 'visita esperada', 'visitas esperadas')} y ${plural(r.nombres, 'nombre', 'nombres')}.`); return true;
  },
  'imp-plantilla': () => {
    const filas = [enc(['Fecha', 'Hora', 'Tipo', 'Nombre', 'Personas', 'Observaciones'])];
    for (let i = 0; i < 20; i++) filas.push(['', '', '', '', '', ''].map(x => c(x)));
    const ayuda = [[c('Cómo llenar la hoja «Visitas»', ESTILO.titulo)], [],
      [c('Fecha: 26/11/2026 (día/mes/año).')], [c('Hora: 10:00 o 1:00 p.m. (opcional).')],
      [c('Tipo: el tipo de visitante tal como se llama en la aplicación, por ejemplo Institución o Medio (opcional).')],
      [c('Nombre: quién viene (opcional si solo se sabe la fecha y cuántos).')], [c('Personas: cuántas personas se esperan (opcional).')], [c('Observaciones: lo que quieras recordar (opcional).')], [],
      [c('Con fecha, la fila queda como visita esperada. Sin fecha, el nombre solo se agrega a la lista.')], [c('Borra las filas que no uses; las vacías se ignoran.')]];
    descargarBlob(libro([['Visitas', hoja(filas, [14, 10, 18, 36, 11, 40], { congelar: 1 })], ['Cómo llenar', hoja(ayuda, [100])]], 'Plantilla de visitas'), 'plantilla-visitas.xlsx');
    toast('Plantilla guardada en tu teléfono.'); return false;
  },
};
