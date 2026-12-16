import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularDia, redondear, hhmm, salidaMin, deMin, deMinSalida } from '../docs/js/horas.js';

const m = (h, mi = 0) => h * 60 + mi;
const GENERAL = [{ inicio: m(9), fin: m(16) }];

test('Ana va y viene: la hora antes del turno no cuenta', () => {
  const r = calcularDia([[m(8), m(11)], [m(14), m(16)]], GENERAL);
  assert.deepEqual([r.normales, r.extraTurno, r.antesTurno, r.total], [m(4), 0, m(1), m(4)]);
  assert.equal(r.porRevisar, false);
});
test('Luis 7:38 queda exacto y por revisar', () => {
  const r = calcularDia([[m(9, 2), m(16, 40)]], GENERAL);
  assert.equal(r.normales, m(6, 58)); assert.equal(r.extraTurno, 40);   // sin encuadre se deja como se registró
  assert.equal(r.totalReal, m(7, 38)); assert.equal(r.total, m(7, 38)); assert.equal(r.porRevisar, true);
});
test('Rosa 6:50 sube a 7:00', () => {
  const r = calcularDia([[m(9), m(15, 50)]], GENERAL);
  assert.equal(r.totalReal, m(6, 50)); assert.equal(r.total, m(7)); assert.equal(r.porRevisar, false);
});
test('día sin turno: todo es extra de día sin turno', () => {
  const r = calcularDia([[m(9), m(14)]], []);
  assert.deepEqual([r.normales, r.extraTurno, r.extraSinTurno, r.total], [0, 0, m(5), m(5)]);
});
test('turno hasta 16:30 es configurable', () => {
  const r = calcularDia([[m(9), m(16, 30)]], [{ inicio: m(9), fin: m(16, 30) }]);
  assert.equal(r.normales, m(7, 30)); assert.equal(r.extraTurno, 0); assert.equal(r.porRevisar, true);
});
test('bordes del redondeo', () => {
  const casos = [[0, 0, false], [15, 0, false], [16, 16, true], [30, 30, true], [44, 44, true], [45, 60, false], [59, 60, false],
    [m(7, 15), m(7), false], [m(7, 45), m(8), false]];
  for (const [min, esperado, revisar] of casos) assert.deepEqual(redondear(min), [esperado, revisar], `min ${min}`);
});
test('tramo invertido o vacío no suma', () => {
  assert.equal(calcularDia([[m(10), m(10)]], GENERAL).total, 0);
  assert.equal(calcularDia([[m(11), m(10)]], GENERAL).total, 0);
});
test('con dos turnos cada tramo se mide contra su turno', () => {
  const r = calcularDia([[m(8), m(11)], [m(14), m(16)]], [{ inicio: m(8), fin: m(12) }, { inicio: m(14), fin: m(18) }]);
  assert.equal(r.normales, m(5)); assert.equal(r.extraTurno, 0);
});
test('formato de horas', () => { assert.equal(hhmm(458), '7:38'); assert.equal(hhmm(0), '0:00'); });

// ---- turno de 9 a.m. a 5 p.m.: extra de 5 p.m. a 12 a.m.; "extra extra" después de las 12 a.m. ----
const DE_9_A_17 = [{ inicio: m(9), fin: m(17) }];
test('de 9:00 a 17:00 todo es normal; hasta las 24:00 es extra; después de las 12 a.m. es extra extra', () => {
  let r = calcularDia([[m(9), m(17)]], DE_9_A_17);
  assert.deepEqual([r.normales, r.extraTurno, r.extraExtra, r.total], [m(8), 0, 0, m(8)]);
  r = calcularDia([[m(9), m(22)]], DE_9_A_17);
  assert.deepEqual([r.normales, r.extraTurno, r.extraExtra, r.total], [m(8), m(5), 0, m(13)]);
  r = calcularDia([[m(9), m(24) + 60]], DE_9_A_17);                     // salió a la 1:00 a.m. del día siguiente
  assert.deepEqual([r.normales, r.extraTurno, r.extraExtra, r.total], [m(8), m(7), m(1), m(16)]);
  r = calcularDia([[m(21), m(24) + 90]], DE_9_A_17);                    // entró tarde y salió a la 1:30 a.m. (sin encuadre: se deja como se registró)
  assert.deepEqual([r.normales, r.extraTurno, r.extraExtra, r.total], [0, m(3), m(1, 30), m(4, 30)]);
  assert.equal(r.porRevisar, true);                                       // 4 h 30 min: entre 16 y 44, queda exacto
});
// ---- encuadre (opcional): las horas extra solo existen si se cumplió el turno; lo de fuera puede llenarlo (se "desplaza") ----
test('entra a las 16:00 y sale a las 20:00: 4 h no completan las 8 h del turno, todo es normal', () => {
  const r = calcularDia([[m(16), m(20)]], DE_9_A_17, true);
  assert.deepEqual([r.normales, r.extraTurno, r.extraExtra, r.total], [m(4), 0, 0, m(4)]);
  const sin = calcularDia([[m(16), m(20)]], DE_9_A_17);                    // sin encuadre queda como se registró
  assert.deepEqual([sin.normales, sin.extraTurno, sin.total, sin.encuadrable, sin.encuadrado], [m(1), m(3), m(4), true, false]);
  assert.deepEqual([r.registro, r.encuadrado, r.movidas], [{ normales: m(1), extraTurno: m(3), extraExtra: 0 }, true, m(3)]);
});
test('de 14:00 a 19:00 cuenta como 5 h normales; de 14:00 a 23:00, 8 h normales y 1 h extra', () => {
  let r = calcularDia([[m(14), m(19)]], DE_9_A_17, true);
  assert.deepEqual([r.normales, r.extraTurno], [m(5), 0]);
  r = calcularDia([[m(14), m(23)]], DE_9_A_17, true);
  assert.deepEqual([r.normales, r.extraTurno, r.total], [m(8), m(1), m(9)]);
});
test('lo que sobra del desplazamiento son las últimas horas: primero se agotan las de antes de las 12 a.m.', () => {
  const r = calcularDia([[m(14), m(24) + 120]], DE_9_A_17, true);         // 12 h: 8 normales; sobran 4 = 2 extra + 2 extra extra
  assert.deepEqual([r.normales, r.extraTurno, r.extraExtra], [m(8), m(2), m(2)]);
  const q = calcularDia([[m(20), m(24) + 240]], DE_9_A_17, true);               // 8 h: todas normales aunque sean de noche
  assert.deepEqual([q.normales, q.extraTurno, q.extraExtra], [m(8), 0, 0]);
});
test('el tiempo antes del inicio del turno sigue sin contar, y no completa el turno', () => {
  const r = calcularDia([[m(7), m(11)]], DE_9_A_17);
  assert.deepEqual([r.normales, r.antesTurno, r.total], [m(2), m(2), m(2)]);
});
test('un día sin turno con trabajo de madrugada: todo es extra de día sin turno', () => {
  const r = calcularDia([[m(22), m(24) + 60]], []);
  assert.deepEqual([r.extraSinTurno, r.extraExtra, r.totalReal], [m(3), 0, m(3)]);
});
test('salida escrita como hora del reloj: de madrugada es del día siguiente; otra hora anterior es un error', () => {
  assert.equal(salidaMin(m(21), '01:00'), m(25));
  assert.equal(salidaMin(m(9), '01:00'), m(25));                          // 9:00 a 1:00 a.m.: 16 horas
  assert.equal(salidaMin(m(9), '17:00'), m(17));                          // lo normal no cambia
  assert.equal(salidaMin(m(16), '09:00'), m(9));                          // 16:00 a 09:00 no es de madrugada: se deja para avisar el error
  assert.equal(deMin(m(25)), '01:00'); assert.equal(deMinSalida(m(25)), '01:00 (día siguiente)'); assert.equal(deMinSalida(m(17)), '17:00');
});
