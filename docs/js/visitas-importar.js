// Cargar visitas desde un documento (Excel, CSV, PDF o texto pegado). Lógica sin pantalla.
//
// Un documento se lee en dos pasos para que nadie tenga que adivinar nada:
//   1. LEER: de la hoja o del texto salen "piezas" (leerTabla / leerTexto).
//        - "esperada": una visita con fecha (y quizá hora, nombre y cuántas personas). Queda anotada como esperada
//          y, cuando llegan, se confirma con un toque (la fecha, la hora y el nombre ya vienen puestos).
//        - "nombre": una institución, medio u otro nombre sin fecha. Se agrega a la lista para elegirlo al registrar.
//   2. REVISAR: armarFilas() las convierte en filas con un estado (listo, nombre nuevo, parecido, repetido, error)
//        que la persona corrige y confirma; solo entonces aplicarCarga() cambia los datos.
// Nada de lo que se lee se guarda hasta confirmar. Una carga completa se puede deshacer (deshacerCarga).
import { nuevoId } from './store.js';
import { deMin } from './horas.js';

export const norm = s => String(s == null ? '' : s).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
const pad = n => String(n).padStart(2, '0');
const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const DIAS_SEMANA = /^(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b[\s,.:-]*/;

// ---------- fechas, horas y números tal como vienen en los documentos ----------
const fechaValida = (a, m, d) => { const x = new Date(Date.UTC(a, m - 1, d)); return x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === d; };
const aFecha = (a, m, d) => (fechaValida(a, m, d) ? `${a}-${pad(m)}-${pad(d)}` : '');

/** '2026-11-26' desde "26/11/2026", "2026-11-26", "26 de noviembre de 2026" o un número de serie de Excel. '' si no se entiende. */
export function leerFecha(v) {
  if (v instanceof Date) return aFecha(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return '';
    const x = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5);
    return aFecha(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
  }
  const s = norm(v);
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return aFecha(+m[1], +m[2], +m[3]);
  m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) return aFecha(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = s.match(/(\d{1,2}) de ([a-z]+)(?: de | del |,? )(\d{4})/);
  if (m && MESES[m[2]]) return aFecha(+m[3], MESES[m[2]], +m[1]);
  return '';
}

/** 'HH:MM' desde "10:00", "1:00 p.m.", "9 am" o una fracción de día de Excel. '' si no se entiende. */
export function leerHora(v) {
  if (typeof v === 'number') {
    const f = v % 1; if (!(f > 0)) return '';
    const min = Math.round(f * 1440); return min >= 1440 ? '' : deMin(min);
  }
  const s = norm(v).replace(/\./g, '');
  const m = s.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|a m|p m)?\b/);
  if (!m || (!m[2] && !m[3])) return '';
  let h = +m[1]; const mi = m[2] ? +m[2] : 0, ap = m[3] ? m[3][0] : '';
  if (mi > 59 || h > 23) return '';
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  if (ap && +m[1] > 12) return '';
  return `${pad(h)}:${pad(mi)}`;
}

const aEntero = v => { const n = typeof v === 'number' ? v : parseInt(String(v).replace(/[^\d]/g, ''), 10); return Number.isInteger(n) && n > 0 ? n : 0; };

// ---------- leer una tabla (Excel o CSV): filas de celdas ----------
const SINONIMOS = {
  fecha: ['fecha', 'dia'],
  hora: ['hora', 'horario', 'hora de llegada', 'hora de inicio'],
  tipo: ['tipo', 'tipo de visitante', 'categoria', 'clase'],
  nombre: ['nombre', 'institucion', 'medio', 'organizacion', 'entidad', 'grupo', 'visitante', 'empresa', 'medio de comunicacion', 'institucion o medio', 'solicitante'],
  personas: ['personas', 'cantidad', 'registros', 'registros en lista', 'asistentes', 'acreditaciones', 'numero de personas', 'cant', 'total', 'participantes', 'invitados'],
  nota: ['observaciones', 'observacion', 'nota', 'notas', 'comentario', 'comentarios', 'detalle', 'observaciones operativas'],
};
const columnaDe = celda => { const n = norm(celda); return Object.keys(SINONIMOS).find(k => SINONIMOS[k].includes(n)) || null; };

/** filas: arreglo de arreglos (lo que sale de una hoja). Devuelve { piezas, avisos }. */
export function leerTabla(filas) {
  const piezas = [], avisos = [];
  let cab = -1, col = {};
  for (let i = 0; i < Math.min(filas.length, 15); i++) {
    const m = {}; (filas[i] || []).forEach((c, j) => { const k = columnaDe(c); if (k && !(k in m)) m[k] = j; });
    if (Object.keys(m).length >= 2 && ('fecha' in m || 'nombre' in m)) { cab = i; col = m; break; }
  }
  if (cab < 0) return { piezas, avisos: ['No encontré los encabezados. La primera fila debe decir cosas como: Fecha, Hora, Nombre, Personas.'] };
  const celda = (f, k) => (k in col ? f[col[k]] : '');
  for (let i = cab + 1; i < filas.length; i++) {
    const f = filas[i] || [];
    if (!f.some(c => String(c == null ? '' : c).trim() !== '')) continue;
    const nombre = String(celda(f, 'nombre') == null ? '' : celda(f, 'nombre')).trim();
    if (/^total/.test(norm(nombre)) || /^total/.test(norm(celda(f, 'fecha')))) continue;
    const crudaFecha = celda(f, 'fecha'), fecha = leerFecha(crudaFecha);
    const hora = leerHora(celda(f, 'hora')) || (typeof crudaFecha === 'number' ? leerHora(crudaFecha) : '');
    const personas = aEntero(celda(f, 'personas'));
    const p = { n: i + 1, nombre, tipoNombre: String(celda(f, 'tipo') || '').trim(), hora, personas, nota: String(celda(f, 'nota') || '').trim() };
    if (String(crudaFecha || '').trim() !== '') piezas.push({ ...p, tipoPieza: 'esperada', fecha, fechaCruda: fecha ? '' : String(crudaFecha) });
    else if (nombre) piezas.push({ ...p, tipoPieza: 'nombre', fecha: '' });
  }
  if (!piezas.length) avisos.push('Encontré los encabezados, pero no hay filas con datos debajo.');
  return { piezas, avisos };
}

// ---------- leer texto (PDF o texto pegado) ----------
const limpiar = l => l.replace(/\s*\|\s*/g, ' ').replace(/\s+/g, ' ').trim();
const FECHA_EN_LINEA = /(\d{1,2}\/\d{1,2}\/\d{4})/;

/** texto: líneas separadas por salto de línea (las celdas de una fila pueden ir separadas por " | "). */
export function leerTexto(texto) {
  const lineas = String(texto || '').split(/\r?\n/).map(limpiar).filter(Boolean);
  const piezas = [], avisos = [], vistos = new Set();
  let grupo = '';
  const nombre = (n, personas, extra = {}) => {
    n = n.replace(/\s*\(incluye[^)]*\)/i, '').replace(/\s+/g, ' ').trim();
    if (!n || vistos.has(norm(n))) return;
    vistos.add(norm(n)); piezas.push({ tipoPieza: 'nombre', nombre: n, personas, grupo, fecha: '', hora: '', nota: '', tipoNombre: '', ...extra });
  };
  lineas.forEach((l, i) => {
    let m = l.match(/^([A-Z])\.\s+(.+?)(?:\s*\(\d+\))?$/);                         // "A. Televisión… (9)"
    if (m && !/\d{4}/.test(l)) { grupo = m[2].trim(); return; }
    m = l.match(/^\d+\.\s+(.+?)\s*\((\d+)\s+acreditaci[oó]n(?:es)?\)\s*$/i);        // "3. Nombre (2 acreditaciones)"
    if (m) { nombre(m[1], +m[2]); return; }
    m = l.match(/^(\d{1,2}:\d{2}\s*[ap]\.?\s*m\.?|\d{1,2}:\d{2})\s+(\d{1,3})(?:\s+(.*))?$/i);   // "10:00 a.m. 14 Observación"
    if (m) {
      const hora = leerHora(m[1]);
      let iF = [i + 1, i - 1, i + 2].find(j => lineas[j] && FECHA_EN_LINEA.test(lineas[j]));
      if (iF == null) return;
      const fl = lineas[iF].match(FECHA_EN_LINEA), fecha = leerFecha(fl[1]);
      const antes = iF > i && lineas[i - 1] && DIAS_SEMANA.test(norm(lineas[i - 1])) ? lineas[i - 1].replace(/^\S+\s*/, '') : '';
      const despues = lineas[iF].slice(lineas[iF].indexOf(fl[1]) + fl[1].length).trim();
      const nota = [antes, m[3] || '', despues].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      piezas.push({ tipoPieza: 'esperada', fecha, fechaCruda: fecha ? '' : fl[1], hora, personas: +m[2], nombre: '', tipoNombre: '', nota, n: i + 1 });
    }
  });
  // "Independientes: 6 registros (Ana Gómez, Luis Pérez y Rosa Díaz en 2 fechas)", que puede venir partido en dos líneas
  const todo = lineas.join(' ');
  const ind = todo.match(/Independientes:?\s*\d+\s+registros\s*\(([^)]+)\)/i);
  if (ind) {
    grupo = 'Independientes';
    ind[1].split(/,|\s+y\s+/).map(s => s.trim()).filter(Boolean).forEach(s => {
      const mm = s.match(/^(.+?)\s+en\s+(\d+)\s+fechas?$/i);
      nombre(mm ? mm[1] : s, mm ? +mm[2] : 1);
    });
  }
  if (!piezas.length) avisos.push('No encontré visitas ni nombres en el texto. Si es un PDF escaneado (una foto), no se puede leer: usa un Excel o pega el texto.');
  return { piezas, avisos };
}

// ---------- parecidos ----------
function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** Un nombre ya existente que se parece (no igual): uno contiene al otro, o difieren en 1–2 letras. */
export function parecido(st, tipoId, nombre) {
  const n = norm(nombre); if (n.length < 4) return null;
  return st.visitas.entidades.find(e => {
    if (e.tipoId !== tipoId) return false;
    const x = norm(e.nombre);
    if (x === n) return false;
    return (x.length >= 4 && (x.includes(n) || n.includes(x))) || distancia(x, n) <= (n.length > 8 ? 2 : 1);
  }) || null;
}

// ---------- vista previa ----------
export const tipoPorDefecto = st => {
  const t = st.visitas.tipos.filter(x => !x.archivado && x.conNombre);
  return (t.find(x => norm(x.nombre).includes('medio')) || t[0] || st.visitas.tipos.find(x => !x.archivado) || {}).id;
};
const tipoDeNombre = (st, txt) => {
  const n = norm(txt); if (!n) return null;
  return st.visitas.tipos.find(t => !t.archivado && (norm(t.nombre) === n || norm(t.nombre).includes(n) || n.includes(norm(t.nombre)))) || null;
};

/** Calcula el estado de una fila según lo que ya hay. Se vuelve a llamar cada vez que se corrige una fila. */
export function evaluar(st, f) {
  const V = st.visitas, tipo = V.tipos.find(t => t.id === f.tipoId);
  f.aviso = ''; f.sugerido = null; f.estado = 'nuevo';
  if (!tipo) { f.estado = 'error'; f.aviso = 'Elige el tipo de visitante.'; return f; }
  const n = norm(f.nombre);
  if (f.tipoPieza === 'esperada') {
    if (!f.fecha) { f.estado = 'error'; f.aviso = f.fechaCruda ? `No entendí la fecha «${f.fechaCruda}».` : 'Falta la fecha.'; return f; }
    if (f.hora && !/^\d{2}:\d{2}$/.test(f.hora)) { f.estado = 'error'; f.aviso = 'La hora no es válida.'; return f; }
    if (tipo.conNombre === false && f.nombre) f.nombre = '';
    const igual = x => x.fecha === f.fecha && norm(x.nombre) === n && (x.hora || '') === (f.hora || '') && x.tipoId === f.tipoId;
    const regs = V.registros.some(r => r.fecha === f.fecha && r.tipoId === f.tipoId && (r.entidadId != null ? norm((V.entidades.find(e => e.id === r.entidadId) || {}).nombre) : '') === n && (!f.hora || deMin(r.hora) === f.hora));
    if ((V.esperadas || []).some(igual) || regs) { f.estado = 'repetido'; f.aviso = 'Ya está anotada.'; f.sel = false; return f; }
    if (f.nombre && tipo.conNombre) { const p = parecido(st, f.tipoId, f.nombre); if (p) { f.estado = 'parecido'; f.sugerido = p.nombre; f.aviso = `Se parece a «${p.nombre}», que ya existe.`; } }
    return f;
  }
  // nombre suelto
  if (!f.nombre) { f.estado = 'error'; f.aviso = 'Falta el nombre.'; return f; }
  if (!tipo.conNombre) { f.estado = 'error'; f.aviso = `«${tipo.nombre}» no lleva nombre: elige otro tipo.`; return f; }
  if (V.entidades.some(e => e.tipoId === f.tipoId && norm(e.nombre) === n)) { f.estado = 'repetido'; f.aviso = 'Ya está en la lista.'; f.sel = false; return f; }
  const p = parecido(st, f.tipoId, f.nombre);
  if (p) { f.estado = 'parecido'; f.sugerido = p.nombre; f.aviso = `Se parece a «${p.nombre}», que ya existe.`; }
  return f;
}

/** Convierte las piezas leídas en filas para revisar. */
export function armarFilas(st, piezas) {
  const porDefecto = tipoPorDefecto(st);
  const filas = piezas.map((p, i) => {
    const t = tipoDeNombre(st, p.tipoNombre);
    const f = { id: i + 1, tipoPieza: p.tipoPieza, fecha: p.fecha || '', fechaCruda: p.fechaCruda || '', hora: p.hora || '', nombre: p.nombre || '', tipoId: t ? t.id : porDefecto,
      personas: p.personas || '', nota: p.nota || '', grupo: p.grupo || '', sel: true, estado: 'nuevo', aviso: '', sugerido: null };
    if (p.tipoNombre && !t) f.avisoTipo = `No conozco el tipo «${p.tipoNombre}»; se usó otro.`;
    evaluar(st, f);
    if (f.avisoTipo && f.estado === 'nuevo') f.aviso = f.avisoTipo;
    if (f.estado === 'error') f.sel = false;
    return f;
  });
  // dentro de la misma carga, dos filas iguales se cuentan una sola vez
  const vistos = new Set();
  for (const f of filas) {
    const k = [f.tipoPieza, f.fecha, f.hora, f.tipoId, norm(f.nombre)].join('|');
    if (vistos.has(k)) { f.estado = 'repetido'; f.aviso = 'Aparece dos veces en el documento.'; f.sel = false; } else vistos.add(k);
  }
  return filas;
}

export function resumenCarga(filas) {
  const sel = filas.filter(f => f.sel && f.estado !== 'error');
  return {
    esperadas: sel.filter(f => f.tipoPieza === 'esperada').length,
    personas: sel.filter(f => f.tipoPieza === 'esperada').reduce((s, f) => s + (Number(f.personas) || 0), 0),
    nombres: sel.filter(f => f.tipoPieza === 'nombre').length,
    errores: filas.filter(f => f.sel && f.estado === 'error').length,
  };
}

// ---------- aplicar y deshacer ----------
/** filas: las de armarFilas, ya corregidas. Valida todo antes de cambiar nada. */
export function aplicarCarga(st, filas, archivo = '') {
  const V = st.visitas, sel = filas.filter(f => f.sel);
  if (!sel.length) return { error: 'No hay nada marcado para cargar.' };
  for (const f of sel) { evaluar(st, f); if (f.estado === 'error') return { error: `Hay una fila con error: ${f.aviso}` }; }
  V.esperadas = V.esperadas || []; V.cargas = V.cargas || [];
  const carga = { id: nuevoId(st), archivo: String(archivo || '').slice(0, 80), creada: new Date().toISOString(), esperadas: [], entidades: [] };
  for (const f of sel) {
    if (f.tipoPieza === 'nombre') {
      const igual = V.entidades.find(e => e.tipoId === f.tipoId && norm(e.nombre) === norm(f.nombre));
      if (igual) { igual.archivado = false; continue; }
      const id = nuevoId(st); V.entidades.push({ id, tipoId: f.tipoId, nombre: f.nombre.trim(), archivado: false }); carga.entidades.push(id);
    } else {
      const id = nuevoId(st);
      V.esperadas.push({ id, fecha: f.fecha, hora: f.hora || '', tipoId: f.tipoId, nombre: (f.nombre || '').trim(), personas: Number(f.personas) || 0, nota: f.nota || '' });
      carga.esperadas.push(id);
    }
  }
  V.cargas.push(carga); if (V.cargas.length > 10) V.cargas.shift();
  return { ok: true, esperadas: carga.esperadas.length, nombres: carga.entidades.length, carga };
}

/** Quita lo que esa carga agregó y todavía no se usó: las esperadas pendientes y los nombres sin visitas. */
export function deshacerCarga(st, id) {
  const V = st.visitas, c = (V.cargas || []).find(x => x.id === id);
  if (!c) return { error: 'Esa carga ya no existe.' };
  const antes = (V.esperadas || []).length;
  V.esperadas = (V.esperadas || []).filter(e => !c.esperadas.includes(e.id));
  const quitadas = antes - V.esperadas.length;
  let nombres = 0;
  V.entidades = V.entidades.filter(e => {
    if (!c.entidades.includes(e.id) || V.registros.some(r => r.entidadId === e.id)) return true;
    nombres++; return false;
  });
  V.cargas = V.cargas.filter(x => x.id !== id);
  return { ok: true, esperadas: quitadas, nombres };
}

// ---------- visitas esperadas ----------
export const esperadasDelDia = (st, fecha) => (st.visitas.esperadas || []).filter(e => e.fecha === fecha).sort((a, b) => (a.hora || '').localeCompare(b.hora || '') || a.id - b.id);
export const esperadasDeOtrosDias = (st, fecha) => (st.visitas.esperadas || []).filter(e => e.fecha !== fecha).sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora || '').localeCompare(b.hora || '') || a.id - b.id);
export const quitarEsperada = (st, id) => { st.visitas.esperadas = (st.visitas.esperadas || []).filter(e => e.id !== id); return { ok: true }; };
