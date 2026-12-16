// Cálculo de horas de un día. Módulo puro (sin pantalla ni almacenamiento).
// Todo en minutos desde la medianoche (hora local de la persona que usa la app).
//
//  - Dentro de un turno: normales.            - Después del fin del último turno y hasta las 12 a.m.: extra, pero solo si se
//    cumplió el turno: si la persona lo decide, lo trabajado fuera del turno completa las horas que faltaron dentro ("encuadre").
//  - Después de las 12 a.m. (trabajo que pasa la medianoche): "extra extra". Una salida de madrugada se guarda como
//    minutos desde la medianoche del día de la entrada (1:00 a.m. del día siguiente = 1500) y cuenta para el día en que entró.
//  - Antes del inicio del primer turno: no cuenta.
//  - Día sin turnos: todo es extra de día sin turno.
//  - Redondeo del total del día: 0-15 min baja, 45-59 sube, 16-44 queda exacto ("por revisar").

export const MIN_DIA = 1440;
export const MAX_TRAMO = 18 * 60;   // un tramo no puede durar más de 18 horas (evita confundir un error de tecleo con un turno de madrugada)

export const solape = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));

export function redondear(total) {
  const resto = total % 60, base = total - resto;
  if (resto <= 15) return [base, false];
  if (resto >= 45) return [base + 60, false];
  return [total, true];
}

/** tramos: [[entrada, salida], ...] en minutos. turnos: [{inicio, fin}] en minutos. */
export function calcularDia(tramos, turnos, encuadrar = false) {
  let dentro = 0, despues = 0, extraExtra = 0, extraSinTurno = 0, antesTurno = 0;
  const finUltimo = turnos.length ? Math.max(...turnos.map(t => t.fin)) : null;
  const inicioPrimero = turnos.length ? Math.min(...turnos.map(t => t.inicio)) : null;
  for (const [entrada, salida] of tramos) {
    if (salida <= entrada) continue;
    if (!turnos.length) { extraSinTurno += salida - entrada; continue; }
    dentro += turnos.reduce((s, t) => s + solape(entrada, salida, t.inicio, t.fin), 0);
    despues += solape(entrada, salida, finUltimo, MIN_DIA);
    extraExtra += solape(entrada, salida, MIN_DIA, 2 * MIN_DIA);
    antesTurno += solape(entrada, salida, 0, inicioPrimero);
  }
  // Lo registrado: dentro del turno = normales, después del fin = extra, de madrugada = extra extra.
  const registro = { normales: dentro, extraTurno: despues, extraExtra };
  // Encuadre (opcional, lo decide la persona día por día): las horas extra solo existen si se cumplió el turno, así que lo
  // trabajado después del fin del turno puede llenar lo que faltó dentro, como si se corriera el horario (de 14:00 a 19:00
  // cuenta como 5 h normales). Solo lo que sobra es extra; lo que sobra son las últimas horas del día: las de antes de las
  // 12 a.m. se agotan primero. Sin encuadre se deja todo como se registró. El total del día no cambia.
  let conEncuadre = { ...registro }, posible = 0;
  if (turnos.length) {
    const largo = turnos.reduce((s, t) => s + (t.fin - t.inicio), 0);
    posible = Math.min(Math.max(0, largo - dentro), despues + extraExtra);
    const deAntes = Math.min(posible, despues);
    conEncuadre = { normales: dentro + posible, extraTurno: despues - deAntes, extraExtra: extraExtra - (posible - deAntes) };
  }
  const encuadrable = posible > 0, aplica = encuadrar && encuadrable, movidas = aplica ? posible : 0;
  const { normales, extraTurno } = aplica ? conEncuadre : registro;
  if (aplica) extraExtra = conEncuadre.extraExtra;
  const totalReal = normales + extraTurno + extraExtra + extraSinTurno;
  const [total, porRevisar] = redondear(totalReal);
  return { normales, extraTurno, extraExtra, extraSinTurno, antesTurno, totalReal, total, porRevisar, registro, movidas, encuadrable, encuadrado: aplica, posible, conEncuadre };
}

/** Duración en palabras, sin dos puntos: '7 h 38 min', '22 h', '45 min', '0 h'. */
export function hTxt(m) {
  m = Math.round(m);
  if (m === 0) return '0 h';
  const h = Math.floor(m / 60), r = m % 60;
  return h === 0 ? `${r} min` : r ? `${h} h ${r} min` : `${h} h`;
}
/** Diferencia en palabras: 'igual que el promedio', '2 h 20 min más que el promedio', '45 min menos que lo entregado'. */
export function difTxt(m, ref = 'el promedio') {
  return m === 0 ? `igual que ${ref}` : `${hTxt(Math.abs(m))} ${m > 0 ? 'más' : 'menos'} que ${ref}`;
}

export const hhmm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
export const conSigno = m => (m < 0 ? '-' : '+') + hhmm(Math.abs(m));
export const aMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
/** Hora del reloj ('09:02'). Pasada la medianoche vuelve a empezar: 1500 -> '01:00'. */
export const deMin = m => { m = ((m % MIN_DIA) + MIN_DIA) % MIN_DIA; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
/** Hora de una salida, avisando si es de madrugada (del día siguiente). */
export const deMinSalida = m => (m >= MIN_DIA ? `${deMin(m)} (día siguiente)` : deMin(m));
/** Minutos de una salida escrita como 'HH:MM' para una entrada dada. Si es anterior a la entrada y es de madrugada
 *  (hasta las 6:00 a.m.), es del día siguiente: 21:00 a 01:00. Una salida "anterior" de otra hora (16:00 a 09:00)
 *  se deja como está para que se avise como error de tecleo. */
export const salidaMin = (entrada, texto) => { const m = aMin(texto); return m < entrada && m <= 6 * 60 ? m + MIN_DIA : m; };
