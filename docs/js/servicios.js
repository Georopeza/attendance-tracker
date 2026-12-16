// Consultas sobre los datos (solo lectura). Reciben el estado `st`.
import { calcularDia, aMin, deMin, MIN_DIA, MAX_TRAMO } from './horas.js';
import { ahora, diaSemana, lunesDe, sumarDias, ultimoDiaMes } from './fechas.js';

export const empleadosActivos = st => st.empleados.filter(e => !e.archivado);
export const empleado = (st, id) => st.empleados.find(e => e.id === id);

// ---------- turnos ----------
const rige = (t, f) => (!t.desde || t.desde <= f) && (!t.hasta || f <= t.hasta) && t.dias.includes(diaSemana(f));

/** Turnos que rigen en una fecha, con la excepción de esa fecha aplicada. [{id, nombre, inicio:'HH:MM', fin:'HH:MM'}] */
export function turnosDelDia(st, f) {
  const ex = st.excepciones.find(x => x.fecha === f);
  if (ex) {
    const t = ex.turnoId == null ? null : st.turnos.find(x => x.id === ex.turnoId);
    return t ? [{ id: t.id, nombre: t.nombre, inicio: ex.inicio || t.inicio, fin: ex.fin || t.fin }] : [];
  }
  return st.turnos.filter(t => rige(t, f)).map(t => ({ id: t.id, nombre: t.nombre, inicio: t.inicio, fin: t.fin }));
}
export const turnosCalculo = (st, f) => turnosDelDia(st, f).map(t => ({ inicio: aMin(t.inicio), fin: aMin(t.fin) }));
export function horarioDelDia(st, f) {
  const ts = turnosDelDia(st, f);
  if (!ts.length) return ['', ''];
  return [ts.map(t => t.inicio).sort()[0], ts.map(t => t.fin).sort().slice(-1)[0]];
}

// ---------- asistencia ----------
export const tramosDelDia = (st, empId, f) => st.tramos.filter(t => t.empId === empId && t.fecha === f).sort((a, b) => a.entrada - b.entrada);

export function estadoDe(tramos) {
  if (!tramos.length) return 'sin_llegar';
  return tramos[tramos.length - 1].salida == null ? 'presente' : 'se_fue';
}

/** A quién se le está marcando "ahora": normalmente a las marcas de hoy; pero si entró ayer y sigue dentro pasada la
 *  medianoche (sin salida y hace menos de 18 horas), su jornada sigue siendo la de ayer. base = minutos que hay que
 *  sumar a la hora del reloj para ponerla en el día de la entrada (0 o 1440). */
export function jornadaViva(st, empId) {
  const a = ahora();
  if (!tramosDelDia(st, empId, a.fecha).length) {
    const ayer = sumarDias(a.fecha, -1), tr = tramosDelDia(st, empId, ayer), u = tr[tr.length - 1];
    if (u && u.salida == null && a.min + MIN_DIA - u.entrada <= MAX_TRAMO) return { fecha: ayer, base: MIN_DIA };
  }
  return { fecha: a.fecha, base: 0 };
}

/** ¿Ese día se encuadran las horas al turno? Rige la regla general (Ajustes, encendida de fábrica: el sistema lo hace solo para todas las
 *  personas); un día puede invertirse con el bloque «Encuadre al turno» de la pantalla del día. */
export const encuadreDelDia = (st, empId, f) => ((st.ajustes && st.ajustes.encuadreAuto) !== false) !== (st.encuadres || []).includes(`${empId}|${f}`);

export function resumenDia(st, empId, f, tramos = null) {
  const a = ahora();
  tramos = tramos || tramosDelDia(st, empId, f);
  // Un tramo abierto cuenta hasta "ahora" solo si es hoy (o si entró ayer y sigue dentro de madrugada); en un día pasado no suma hasta que se cierre.
  const ayer = f === sumarDias(a.fecha, -1);
  const pares = tramos.map(t => [t.entrada, t.salida != null ? t.salida : (f === a.fecha ? a.min : ayer && a.min + MIN_DIA - t.entrada <= MAX_TRAMO ? a.min + MIN_DIA : t.entrada)]);
  return calcularDia(pares, turnosCalculo(st, f), encuadreDelDia(st, empId, f));
}

export function resumenSemana(st, lunes) {
  const filas = empleadosActivos(st).map(emp => {
    const fila = { emp, dias: 0, normales: 0, extraTurno: 0, extraExtra: 0, extraSinTurno: 0, total: 0, porRevisar: 0 };
    for (let i = 0; i < 7; i++) {
      const r = resumenDia(st, emp.id, sumarDias(lunes, i));
      if (r.totalReal) fila.dias++;
      fila.normales += r.normales; fila.extraTurno += r.extraTurno; fila.extraExtra += r.extraExtra; fila.extraSinTurno += r.extraSinTurno;
      fila.total += r.total; fila.porRevisar += r.porRevisar ? 1 : 0;
    }
    return fila;
  });
  const promedio = filas.length ? Math.round(filas.reduce((s, f) => s + f.total, 0) / filas.length) : 0;
  filas.forEach(f => { f.vs = f.total - promedio; });
  return { filas, promedio };
}

/** Tabla de la semana: una fila por persona y una columna por día (de primer a último día de la semana). Cada día trae la primera entrada,
 *  la última salida (null = sin salida), cuántos tramos hubo, el total redondeado y si hubo extra / extra extra. */
export function tablaSemana(st, lunes) {
  const equipoDias = Array(7).fill(0);
  const filas = resumenSemana(st, lunes).filas.map(f => {
    const dias = desgloseSemana(st, f.emp.id, lunes).map((d, i) => {
      equipoDias[i] += d.resumen.total;
      const tr = d.tramos;
      if (!tr.length) return { fecha: d.fecha, hubo: false };
      const r = d.resumen, g = r.registro;
      return { fecha: d.fecha, hubo: true, e: tr[0].entrada, s: tr[tr.length - 1].salida, n: tr.length, total: r.total,
        porRevisar: r.porRevisar, sinTurno: d.sinTurno, encuadrado: r.encuadrado, extra: r.extraTurno > 0, extraExtra: r.extraExtra > 0,
        // lo registrado: dentro del turno y fuera del turno (después de su fin, con lo de madrugada aparte)
        dentro: g.normales, fuera: g.extraTurno + g.extraExtra, fueraMadrugada: g.extraExtra, sinTurnoMin: r.extraSinTurno,
        // con encuadre (lo que rige): normales, extra, extra extra y lo que se pasó al turno
        normales: r.normales, extraMin: r.extraTurno, extraExtraMin: r.extraExtra, movidas: r.movidas };
    });
    const suma = c => dias.reduce((s, d) => s + (d.hubo ? d[c] || 0 : 0), 0);
    return { emp: f.emp, total: f.total, porRevisar: f.porRevisar, dias, dentro: suma('dentro'), fuera: suma('fuera'), normales: suma('normales'),
      extraMin: suma('extraMin'), extraExtraMin: suma('extraExtraMin'), movidas: suma('movidas'), sinTurnoMin: suma('sinTurnoMin') };
  });
  return { filas, equipoDias, total: filas.reduce((s, f) => s + f.total, 0), movidas: filas.reduce((s, f) => s + f.movidas, 0), auto: (st.ajustes && st.ajustes.encuadreAuto) !== false };
}
/** Horario de un día de la tabla: '09:00–16:00'; una salida de madrugada lleva +1 ('09:00–01:00+1'); sin salida: 'sin salida'. */
export const horarioTxt = (d, sep = '–') => `${deMin(d.e)}${sep}${d.s == null ? 'sin salida' : deMin(d.s) + (d.s >= MIN_DIA ? '+1' : '')}`;

/** Suma los días de `desde` a `hasta` (inclusive) de una persona. */
function sumaDias(st, empId, desde, hasta) {
  const t = { dias: 0, normales: 0, extraTurno: 0, extraExtra: 0, extraSinTurno: 0, total: 0, porRevisar: 0 };
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    const r = resumenDia(st, empId, f);
    if (r.totalReal) t.dias++;
    t.normales += r.normales; t.extraTurno += r.extraTurno; t.extraExtra += r.extraExtra; t.extraSinTurno += r.extraSinTurno;
    t.total += r.total; t.porRevisar += r.porRevisar ? 1 : 0;
  }
  return t;
}

/** Resumen de un mes ('AAAA-MM-01'). Se suman los días del 1 al último: una semana que cruza dos meses
 *  se reparte según la fecha de cada día. Cada semana empieza en cero; aquí se acumula todo el mes. */
export function resumenMes(st, mes) {
  const fin = ultimoDiaMes(mes);
  const filas = empleadosActivos(st).map(emp => ({ emp, ...sumaDias(st, emp.id, mes, fin) }));
  const promedio = filas.length ? Math.round(filas.reduce((s, f) => s + f.total, 0) / filas.length) : 0;
  filas.forEach(f => { f.vs = f.total - promedio; });
  return { filas, promedio };
}

/** El mes de una persona partido por semanas (la primera y la última pueden ser parciales). */
export function semanasDelMes(st, empId, mes) {
  const fin = ultimoDiaMes(mes), semanas = [];
  for (let f = mes; f <= fin;) {
    const lunes = lunesDe(f), domingo = sumarDias(lunes, 6), hasta = domingo < fin ? domingo : fin;
    semanas.push({ lunes, desde: f, hasta, completa: f === lunes && hasta === domingo, ...sumaDias(st, empId, f, hasta) });
    f = sumarDias(hasta, 1);
  }
  return semanas;
}

export function desgloseSemana(st, empId, lunes) {
  return Array.from({ length: 7 }, (_, i) => {
    const fecha = sumarDias(lunes, i), tramos = tramosDelDia(st, empId, fecha);
    return { fecha, tramos, resumen: resumenDia(st, empId, fecha, tramos), sinTurno: !turnosDelDia(st, fecha).length };
  });
}

// ---------- disponibilidad ----------
export function vigenciaDe(st, empId, f) {
  const v = st.disponibilidad.filter(d => d.empId === empId && d.vigente <= f).map(d => d.vigente).sort();
  return v.length ? v[v.length - 1] : null;
}
export function franjasVigentes(st, empId, f) {
  const v = vigenciaDe(st, empId, f);
  return v ? st.disponibilidad.filter(d => d.empId === empId && d.vigente === v) : [];
}
export const vigencias = (st, empId) => [...new Set(st.disponibilidad.filter(d => d.empId === empId).map(d => d.vigente))].sort().reverse();

// ---------- sugerencia ----------
export function sugerencia(st, f) {
  const a = ahora(), lunes = lunesDe(f);
  const { filas, promedio } = resumenSemana(st, lunes);
  const dia = diaSemana(f);
  const con = [], sin = [];
  for (const fila of filas) {
    const franjas = franjasVigentes(st, fila.emp.id, f).filter(x => x.dia === dia);
    (franjas.length ? con : sin).push({ ...fila, franjas });
  }
  con.sort((x, y) => x.total - y.total || x.emp.nombre.localeCompare(y.emp.nombre));
  return { con, sin, promedio, hoy: a.fecha };
}

// ---------- cierre de semana ----------
export const cierresDe = (st, lunes) => st.cierres.filter(c => c.semana === lunes).sort((a, b) => a.version - b.version);
export const ultimoCierre = (st, lunes) => cierresDe(st, lunes).slice(-1)[0] || null;

export function filasParaCierre(st, lunes) {
  return resumenSemana(st, lunes).filas.map(f => ({
    empId: f.emp.id, nombre: f.emp.nombre, dias: f.dias, normales: f.normales,
    extra: f.extraTurno, extraExtra: f.extraExtra, sinTurno: f.extraSinTurno, total: f.total,
  }));
}

/** Diferencias entre lo entregado en el último cierre y lo que hay hoy: [{nombre, dif}] */
export function diferenciasContraCierre(st, lunes) {
  const c = ultimoCierre(st, lunes);
  if (!c) return [];
  const hoy = filasParaCierre(st, lunes), out = [];
  for (const f of hoy) {
    const antes = c.filas.find(x => x.empId === f.empId);
    const dif = f.total - (antes ? antes.total : 0);
    if (dif) out.push({ nombre: f.nombre, dif });
  }
  for (const antes of c.filas) if (!hoy.some(f => f.empId === antes.empId) && antes.total) out.push({ nombre: antes.nombre, dif: -antes.total });
  return out;
}
