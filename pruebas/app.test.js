import test from 'node:test';
import assert from 'node:assert/strict';
import { estadoInicial } from '../docs/js/store.js';
import { fijarReloj, fijarZona, fijarInicioSemana, diasDeSemana, ahora, lunesDe, sumarDias, diaSemana } from '../docs/js/fechas.js';
import * as A from '../docs/js/acciones.js';
import * as S from '../docs/js/servicios.js';
import { hTxt, difTxt } from '../docs/js/horas.js';
import { datosEjemplo } from '../docs/js/ejemplo.js';

const HOY = '2026-11-26'; // jueves
const reloj = (min, fecha = HOY) => fijarReloj({ fecha, min });
const nuevo = (...nombres) => { const st = estadoInicial(); nombres.forEach(n => A.agregarEmpleado(st, n)); return st; };
const id = (st, n) => st.empleados.find(e => e.nombre === n).id;

test('fechas: día de la semana, lunes y suma de días', () => {
  assert.equal(diaSemana('2026-11-26'), 3); assert.equal(lunesDe('2026-11-26'), '2026-11-23');
  assert.equal(lunesDe('2026-11-22'), '2026-11-16'); assert.equal(sumarDias('2026-11-30', 1), '2026-12-01');
});

test('marcar: entró, salió, volvió; y la salida en el mismo minuto es inválida', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana');
  reloj(9 * 60 + 2); assert.ok(A.marcar(st, ana).ok);
  assert.equal(S.estadoDe(S.tramosDelDia(st, ana, HOY)), 'presente');
  assert.match(A.marcar(st, ana).error, /anterior a la entrada/);
  reloj(12 * 60); assert.ok(A.marcar(st, ana).ok);
  assert.equal(S.estadoDe(S.tramosDelDia(st, ana, HOY)), 'se_fue');
  reloj(14 * 60); assert.ok(A.marcar(st, ana).ok);
  assert.equal(S.tramosDelDia(st, ana, HOY).length, 2);
});

test('ajustar ±15 y deshacer', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana');
  reloj(9 * 60); A.marcar(st, ana); reloj(12 * 60); A.marcar(st, ana);
  A.ajustar(st, ana, 'mas'); assert.equal(S.tramosDelDia(st, ana, HOY)[0].salida, 12 * 60 + 15);
  A.deshacer(st, ana); assert.equal(S.tramosDelDia(st, ana, HOY)[0].salida, null);
  A.deshacer(st, ana); assert.equal(S.tramosDelDia(st, ana, HOY).length, 0);
});

test('bloque: los que faltan entran a la hora del turno, y los presentes salen', () => {
  const st = nuevo('Ana', 'Luis'); reloj(10 * 60);
  assert.equal(A.bloque(st, 'entrada').hechos, 2);
  assert.equal(S.tramosDelDia(st, id(st, 'Ana'), HOY)[0].entrada, 9 * 60);
  assert.equal(A.bloque(st, 'entrada').hechos, 0);          // no se duplican
  assert.equal(A.bloque(st, 'salida').hechos, 2);
  assert.equal(S.tramosDelDia(st, id(st, 'Luis'), HOY)[0].salida, 16 * 60);
});

test('guardarDia crea, edita y quita; con error no guarda nada', () => {
  const st = nuevo('Ana', 'Luis', 'Rosa'), [ana, luis, rosa] = ['Ana', 'Luis', 'Rosa'].map(n => id(st, n));
  const f = '2026-11-23'; reloj(10 * 60);
  st.tramos.push({ id: 900, empId: rosa, fecha: f, entrada: 540, salida: 720 });
  const r = A.guardarDia(st, f, { [ana]: { vino: true, entrada: '09:00', salida: '16:00' }, [luis]: { vino: true, entrada: '09:00', salida: '14:00' }, [rosa]: { vino: false, entrada: '', salida: '' } });
  assert.ok(r.ok); assert.equal(S.resumenDia(st, ana, f).total, 420); assert.equal(S.resumenDia(st, luis, f).total, 300);
  assert.equal(S.tramosDelDia(st, rosa, f).length, 0);       // estaba marcada y se desmarcó
  const mal = A.guardarDia(st, f, { [ana]: { vino: true, entrada: '08:00', salida: '17:00' }, [luis]: { vino: true, entrada: '15:00', salida: '10:00' } });
  assert.ok(mal.error && mal.errores[luis]);
  assert.equal(S.resumenDia(st, ana, f).total, 420);          // lo de Ana tampoco se guardó
  assert.match(A.guardarDia(st, f, { [ana]: { vino: true, entrada: '09:00', salida: '' } }).errores[ana], /salida/); // día pasado exige salida
});

test('guardarDia no toca a quien tiene varios tramos', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'), f = '2026-11-23'; reloj(10 * 60);
  st.tramos.push({ id: 901, empId: ana, fecha: f, entrada: 480, salida: 660 }, { id: 902, empId: ana, fecha: f, entrada: 840, salida: 960 });
  A.guardarDia(st, f, { [ana]: { vino: false, entrada: '', salida: '' } });
  assert.equal(S.tramosDelDia(st, ana, f).length, 2);
});

test('corregir un día; en una semana cerrada exige motivo y deja rastro', () => {
  const st = nuevo('Luis'), luis = id(st, 'Luis'), f = '2026-11-17'; reloj(10 * 60);
  st.tramos.push({ id: 903, empId: luis, fecha: f, entrada: 542, salida: 1000 });
  assert.ok(A.corregirDia(st, luis, f, { tramos: [{ id: 903, entrada: 540, salida: 960 }], motivo: '' }).ok);
  assert.equal(S.resumenDia(st, luis, f).total, 420);
  A.cerrarSemana(st, '2026-11-16');
  assert.match(A.corregirDia(st, luis, f, { tramos: [{ id: 903, salida: 1020 }], motivo: '' }).error, /motivo/);
  assert.ok(A.corregirDia(st, luis, f, { tramos: [{ id: 903, salida: 1020 }], motivo: 'olvidó marcar' }).ok);
  assert.equal(st.correcciones.length, 1);
  assert.deepEqual(S.diferenciasContraCierre(st, '2026-11-16'), [{ nombre: 'Luis', dif: 60 }]);
  assert.equal(A.cerrarSemana(st, '2026-11-16').version, 2);
  assert.deepEqual(S.diferenciasContraCierre(st, '2026-11-16'), []);
});

test('corregir: tramo nuevo, quitar y cruces', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'), f = '2026-11-23'; reloj(10 * 60);
  assert.ok(A.corregirDia(st, ana, f, { tramos: [], nuevo: { entrada: 480, salida: 660 } }).ok);
  assert.ok(A.corregirDia(st, ana, f, { tramos: [{ id: S.tramosDelDia(st, ana, f)[0].id }], nuevo: { entrada: 840, salida: 960 } }).ok);
  assert.equal(S.resumenDia(st, ana, f).total, 240);
  assert.match(A.corregirDia(st, ana, f, { tramos: [], nuevo: { entrada: 500, salida: 600 } }).error, /cruza/);
  assert.match(A.corregirDia(st, ana, f, { tramos: [], nuevo: { entrada: 700, salida: 600 } }).error, /anterior/);
});

test('turnos: excepción por fecha, día sin turno y cambio de horario sin alterar el pasado', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'); reloj(10 * 60);
  assert.deepEqual(S.turnosDelDia(st, '2026-11-28'), []);                   // sábado
  A.agregarExcepcion(st, { fecha: '2026-11-30', turnoId: 1, fin: '16:30' });
  assert.equal(S.turnosDelDia(st, '2026-11-30')[0].fin, '16:30');
  A.agregarExcepcion(st, { fecha: '2026-12-01', turnoId: '' });
  assert.deepEqual(S.turnosDelDia(st, '2026-12-01'), []);
  A.cambiarHorario(st, 1, '2026-12-07', '09:00', '16:30');
  assert.equal(S.turnosDelDia(st, '2026-12-04')[0].fin, '16:00');            // antes: igual
  assert.equal(S.turnosDelDia(st, '2026-12-07')[0].fin, '16:30');
  assert.match(A.crearTurno(st, { nombre: 'X', inicio: '16:00', fin: '09:00', dias: [0] }).error, /posterior/);
  assert.equal(ana > 0, true);
});

test('empleados: nombres únicos, archivar y eliminar solo sin horas', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana');
  assert.match(A.agregarEmpleado(st, 'ana').error, /Ya existe/);
  assert.match(A.editarEmpleado(st, ana, '  ').error, /vacío/);
  st.tramos.push({ id: 904, empId: ana, fecha: '2026-11-23', entrada: 540, salida: 600 });
  assert.match(A.eliminarEmpleado(st, ana).error, /archivar/);
  A.archivarEmpleado(st, ana);
  assert.equal(S.empleadosActivos(st).length, 0);
  A.archivarEmpleado(st, ana, false); assert.equal(S.empleadosActivos(st).length, 1);
  const b = nuevo('Beto'); assert.ok(A.eliminarEmpleado(b, id(b, 'Beto')).ok);
});

test('disponibilidad: franjas, cruces, copiar y vigencias', () => {
  const st = nuevo('Ana', 'Luis'), [ana, luis] = ['Ana', 'Luis'].map(n => id(st, n)); reloj(10 * 60);
  assert.ok(A.agregarFranja(st, ana, 2, '09:00', '12:00', HOY).ok);
  assert.ok(A.agregarFranja(st, ana, 2, '14:00', '16:00', HOY).ok);
  assert.match(A.agregarFranja(st, ana, 2, '11:00', '13:00', HOY).error, /cruzar/);
  assert.match(A.agregarFranja(st, ana, 2, '10:00', '09:00', HOY).error, /posterior/);
  assert.equal(A.copiarDisponibilidad(st, ana, luis).copiadas, 2);
  assert.equal(S.franjasVigentes(st, luis, HOY).length, 2);
  A.nuevaVigencia(st, ana, '2026-12-07');
  st.disponibilidad = st.disponibilidad.filter(d => !(d.empId === ana && d.vigente === '2026-12-07' && d.hasta === '12:00'));
  assert.equal(S.franjasVigentes(st, ana, HOY).length, 2);                    // hoy no cambia
  assert.equal(S.franjasVigentes(st, ana, '2026-12-07').length, 1);
  assert.match(A.nuevaVigencia(st, ana, '2026-12-07').error, /Ya existe/);
});

test('semana, promedio y sugerencia: los de menos horas primero, solo disponibles', () => {
  const st = datosEjemplo(); reloj(15 * 60 + 30);
  const lunes = lunesDe(HOY);
  const { filas, promedio } = S.resumenSemana(st, lunes);
  assert.equal(filas.length, 6); assert.ok(promedio >= 0);
  const sug = S.sugerencia(st, '2026-11-26');                                  // jueves
  const nombres = sug.con.map(x => x.emp.nombre);
  assert.ok(!nombres.includes('Ana Pérez') && !nombres.includes('José Silva'));
  const totales = sug.con.map(x => x.total);
  assert.deepEqual(totales, [...totales].sort((a, b) => a - b));
  assert.ok(sug.sin.some(x => x.emp.nombre === 'Ana Pérez'));
  A.ciclarAviso(st, '2026-11-26', sug.con[0].emp.id); assert.equal(st.avisos[`2026-11-26|${sug.con[0].emp.id}`], 1);
});

test('desglose semanal suma igual que el resumen', () => {
  const st = datosEjemplo(); reloj(15 * 60 + 30);
  const ant = sumarDias(lunesDe(HOY), -7);
  const { filas } = S.resumenSemana(st, ant);
  for (const f of filas) assert.equal(S.desgloseSemana(st, f.emp.id, ant).reduce((s, d) => s + d.resumen.total, 0), f.total);
  const luis = filas.find(f => f.emp.nombre === 'Luis Mora');
  assert.equal(luis.total, 7 * 60 * 4 + 458 + 240); assert.equal(luis.porRevisar, 1); assert.equal(luis.dias, 6);
});

test('copia de seguridad: exportar e importar, y rechazo de archivos ajenos', () => {
  const st = datosEjemplo(), r = A.importarCopia(A.exportarCopia(st));
  assert.ok(r.ok); assert.equal(r.datos.empleados.length, 6);
  assert.ok(A.importarCopia('hola').error); assert.ok(A.importarCopia('{"app":"otra"}').error);
});

test('un tramo abierto de un día pasado no suma hasta cerrarse', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'); reloj(15 * 60);
  st.tramos.push({ id: 905, empId: ana, fecha: '2026-11-23', entrada: 540, salida: null });
  assert.equal(S.resumenDia(st, ana, '2026-11-23').total, 0);
  st.tramos.push({ id: 906, empId: ana, fecha: HOY, entrada: 540, salida: null });
  assert.equal(S.resumenDia(st, ana, HOY).totalReal, 360);                      // hoy cuenta hasta ahora
});

test('ajustes: nombre, zona válida e inválida', () => {
  const st = nuevo('Ana');
  assert.ok(A.guardarAjustes(st, { organizacion: '  Mi grupo ', zona: 'America/Bogota' }).ok);
  assert.equal(st.ajustes.organizacion, 'Mi grupo'); assert.equal(st.ajustes.zona, 'America/Bogota');
  assert.match(A.guardarAjustes(st, { organizacion: '', zona: 'Marte/Olimpo' }).error, /zona/);
  assert.equal(st.ajustes.zona, 'America/Bogota');              // lo inválido no se guardó
  assert.ok(A.guardarAjustes(st, { organizacion: '', zona: '' }).ok);   // '' = la del teléfono
});

test('"ahora" usa la zona elegida y no una fija', () => {
  fijarReloj(null);
  fijarZona('Asia/Tokyo'); const t = ahora();
  fijarZona('Pacific/Honolulu'); const h = ahora();
  fijarZona('');
  assert.match(t.fecha, /^\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(t.min, h.min);                                // 19 horas de diferencia entre ambas zonas
});

test('datos incompletos (de versiones anteriores) se completan al importar', () => {
  const viejo = JSON.stringify({ app: 'control-asistencia', datos: { v: 1, empleados: [], tramos: [], turnos: [] } });
  const r = A.importarCopia(viejo);
  assert.ok(r.ok); assert.deepEqual(r.datos.ajustes, { organizacion: '', descripcion: '', zona: '', bienvenida: false, encuadreAuto: true, inicioSemana: 0 }); assert.ok(Array.isArray(r.datos.excepciones));
});

test('primer paso: nombre, descripción y personas (una por línea, sin repetir)', () => {
  const st = estadoInicial();
  const r = A.configuracionInicial(st, { organizacion: ' Taller San José ', descripcion: 'Asistencia del taller', personas: 'Ana Pérez\nLuis Mora\n\n ana pérez ,  Rosa Linares' });
  assert.ok(r.ok); assert.equal(r.agregadas, 3); assert.equal(r.repetidas, 1);
  assert.deepEqual(st.empleados.map(e => e.nombre), ['Ana Pérez', 'Luis Mora', 'Rosa Linares']);
  assert.equal(st.ajustes.organizacion, 'Taller San José'); assert.equal(st.ajustes.descripcion, 'Asistencia del taller');
  assert.equal(st.ajustes.bienvenida, true);
  assert.ok(A.configuracionInicial(estadoInicial(), { organizacion: '', descripcion: '', personas: '' }).ok);  // todo es opcional
});

test('duraciones en palabras, sin dos puntos', () => {
  assert.equal(hTxt(0), '0 h'); assert.equal(hTxt(45), '45 min'); assert.equal(hTxt(60), '1 h');
  assert.equal(hTxt(458), '7 h 38 min'); assert.equal(hTxt(1320), '22 h');
});
test('comparaciones en palabras', () => {
  assert.equal(difTxt(0), 'igual que el promedio');
  assert.equal(difTxt(140), '2 h 20 min más que el promedio');
  assert.equal(difTxt(-45), '45 min menos que el promedio');
  assert.equal(difTxt(22, 'lo entregado'), '22 min más que lo entregado');
});

test('marcar a otra hora: entrada olvidada, salida y regreso', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'); reloj(9 * 60);                 // son las 9:00 y se olvidó marcar la entrada de las 8:00
  assert.ok(A.marcarA(st, ana, '08:00').ok);
  assert.equal(S.tramosDelDia(st, ana, HOY)[0].entrada, 8 * 60);
  assert.equal(S.estadoDe(S.tramosDelDia(st, ana, HOY)), 'presente');
  assert.match(A.marcarA(st, ana, '07:00').error, /anterior a la entrada/);     // la salida no puede ser antes de la entrada
  assert.match(A.marcarA(st, ana, '09:30').error, /todavía no ha llegado/);     // ni una hora futura
  assert.ok(A.marcarA(st, ana, '08:45').ok);                                    // salida a las 8:45
  assert.equal(S.tramosDelDia(st, ana, HOY)[0].salida, 8 * 60 + 45);
  assert.match(A.marcarA(st, ana, '08:30').error, /cruza/);                     // regreso dentro del tramo anterior
  assert.ok(A.marcarA(st, ana, '08:50').ok);                                    // regreso a las 8:50
  assert.equal(S.tramosDelDia(st, ana, HOY).length, 2);
  assert.match(A.marcarA(st, ana, '').error, /hora/);
});

test('cambiar la hora exacta de la última marca', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'); reloj(9 * 60);
  assert.match(A.cambiarUltimaMarca(st, ana, '08:00').error, /No hay marcas/);
  A.marcar(st, ana);                                                            // entró a las 9:00 (tarde)
  assert.ok(A.cambiarUltimaMarca(st, ana, '08:00').ok);                         // en realidad llegó a las 8:00
  assert.equal(S.tramosDelDia(st, ana, HOY)[0].entrada, 8 * 60);
  reloj(12 * 60); A.marcar(st, ana);
  assert.ok(A.cambiarUltimaMarca(st, ana, '11:40').ok);
  assert.equal(S.tramosDelDia(st, ana, HOY)[0].salida, 11 * 60 + 40);
  assert.match(A.cambiarUltimaMarca(st, ana, '07:00').error, /anterior a la entrada/);
  assert.match(A.cambiarUltimaMarca(st, ana, '13:00').error, /todavía no ha llegado/);
});

test('resumen del mes: suma por fecha y reparte la semana que cruza dos meses', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'); reloj(10 * 60, '2026-12-15');
  // Semana del lun 26/10 al dom 1/11: jueves 29/10 (7 h), viernes 30/10 (7 h), domingo 1/11 (4 h, sin turno)
  st.tramos.push({ id: 950, empId: ana, fecha: '2026-10-29', entrada: 540, salida: 960 }, { id: 951, empId: ana, fecha: '2026-10-30', entrada: 540, salida: 960 },
    { id: 952, empId: ana, fecha: '2026-11-01', entrada: 540, salida: 780 }, { id: 953, empId: ana, fecha: '2026-11-03', entrada: 540, salida: 960 });
  const oct = S.resumenMes(st, '2026-10-01').filas[0], nov = S.resumenMes(st, '2026-11-01').filas[0];
  assert.equal(oct.total, 14 * 60); assert.equal(oct.dias, 2);
  assert.equal(nov.total, 4 * 60 + 7 * 60); assert.equal(nov.extraSinTurno, 4 * 60); assert.equal(nov.dias, 2);
  // la semana de transición se parte: lo del 29 y 30 de octubre no entra en noviembre
  const semOct = S.semanasDelMes(st, ana, '2026-10-01'), semNov = S.semanasDelMes(st, ana, '2026-11-01');
  assert.equal(semOct[semOct.length - 1].completa, false); assert.equal(semOct[semOct.length - 1].total, 14 * 60);
  assert.equal(semNov[0].completa, false); assert.equal(semNov[0].desde, '2026-11-01'); assert.equal(semNov[0].total, 4 * 60);
  // el mes completo = suma de sus semanas; y octubre + noviembre = lo que suman las semanas completas que los contienen
  assert.equal(semNov.reduce((s, w) => s + w.total, 0), nov.total);
  const completa = S.resumenSemana(st, '2026-10-26').filas[0].total;
  assert.equal(completa, oct.total + 4 * 60);
});

test('cada semana empieza en cero: lo del mes no se arrastra a la semana siguiente', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'); reloj(10 * 60, '2026-12-15');
  for (let i = 0; i < 5; i++) st.tramos.push({ id: 960 + i, empId: ana, fecha: sumarDias('2026-11-23', i), entrada: 540, salida: 960 });
  assert.equal(S.resumenSemana(st, '2026-11-23').filas[0].total, 35 * 60);
  assert.equal(S.resumenSemana(st, '2026-11-30').filas[0].total, 0);              // la semana siguiente arranca en cero
  assert.equal(S.resumenMes(st, '2026-11-01').filas[0].total, 35 * 60);           // y el mes conserva lo acumulado
});

test('marcar a varias personas a la misma hora: entradas y salidas, y por qué se omite alguna', () => {
  const st = nuevo('Ana', 'Luis', 'Rosa', 'Beto'), ids = ['Ana', 'Luis', 'Rosa', 'Beto'].map(n => id(st, n)); reloj(10 * 60);
  const r = A.marcarVarios(st, ids.slice(0, 3), 'entrada', '08:00');                    // Ana, Luis y Rosa entraron a las 8:00
  assert.ok(r.ok); assert.equal(r.hechos, 3); assert.equal(r.omitidos.length, 0);
  assert.ok(ids.slice(0, 3).every(i => S.tramosDelDia(st, i, HOY)[0].entrada === 8 * 60));
  assert.equal(S.tramosDelDia(st, ids[3], HOY).length, 0);                               // Beto no estaba elegido
  const otra = A.marcarVarios(st, [ids[0], ids[3]], 'entrada', '09:00');                 // Ana ya está presente: se omite
  assert.equal(otra.hechos, 1); assert.deepEqual(otra.omitidos, [{ nombre: 'Ana', motivo: 'ya está presente' }]);
  const sal = A.marcarVarios(st, ids, 'salida', '09:30');                                // salen todos los presentes
  assert.equal(sal.hechos, 4); assert.equal(S.tramosDelDia(st, ids[1], HOY)[0].salida, 9 * 60 + 30);
  const nadie = A.marcarVarios(st, [ids[1]], 'salida', '09:45');                         // Luis ya salió
  assert.equal(nadie.hechos, 0); assert.equal(nadie.omitidos[0].motivo, 'no está presente');
});

test('marcar a varios: validaciones y nada a medias', () => {
  const st = nuevo('Ana', 'Luis'), [ana, luis] = ['Ana', 'Luis'].map(n => id(st, n)); reloj(10 * 60);
  assert.match(A.marcarVarios(st, [], 'entrada', '08:00').error, /al menos una/);
  assert.match(A.marcarVarios(st, [ana], 'entrada', '').error, /hora/);
  assert.match(A.marcarVarios(st, [ana], 'entrada', '11:00').error, /todavía no ha llegado/);
  assert.equal(st.tramos.length, 0);
  A.marcarVarios(st, [ana], 'entrada', '09:00');
  const e = A.marcarVarios(st, [ana, luis], 'salida', '08:00');                          // salida antes de la entrada de Ana: se omite; Luis no estaba
  assert.equal(e.hechos, 0); assert.match(e.omitidos[0].motivo, /anterior a la entrada/);
  assert.equal(S.tramosDelDia(st, ana, HOY)[0].salida, null);                            // lo de Ana no se alteró
});

test('guardarDia en una semana ya entregada pide motivo y lo deja anotado', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'), f = '2026-11-17'; reloj(10 * 60);
  A.cerrarSemana(st, '2026-11-16');
  const sin = A.guardarDia(st, f, { [ana]: { vino: true, entrada: '09:00', salida: '16:00' } });
  assert.ok(sin.motivoRequerido); assert.match(sin.error, /motivo/); assert.equal(st.tramos.length, 0);
  const con = A.guardarDia(st, f, { [ana]: { vino: true, entrada: '09:00', salida: '16:00' } }, 'se olvidó anotar');
  assert.ok(con.ok); assert.equal(st.correcciones.length, 1); assert.equal(st.correcciones[0].motivo, 'se olvidó anotar');
});

test('registrar una semana que ya pasó: varios días y varias personas de una vez', () => {
  const st = nuevo('Ana', 'Luis'), [ana, luis] = ['Ana', 'Luis'].map(n => id(st, n)); reloj(10 * 60);
  const lunes = '2026-11-16', dia = n => sumarDias(lunes, n);
  const items = [];
  for (let d = 0; d < 5; d++) items.push({ empId: ana, fecha: dia(d), vino: true, entrada: '09:00', salida: '16:00' });
  items.push({ empId: luis, fecha: dia(0), vino: true, entrada: '09:02', salida: '16:40' }, { empId: luis, fecha: dia(5), vino: true, entrada: '09:00', salida: '13:00' },
    { empId: luis, fecha: dia(1), vino: false, entrada: '', salida: '' });                                    // "no vino" y sin datos: no hace nada
  const r = A.guardarSemana(st, items);
  assert.ok(r.ok); assert.equal(r.cambios, 7);
  assert.equal(S.resumenSemana(st, lunes).filas.find(f => f.emp.id === ana).total, 35 * 60);
  assert.equal(S.resumenSemana(st, lunes).filas.find(f => f.emp.id === luis).total, 7 * 60 + 38 + 4 * 60);
  // corregir un error de esa semana (Ana salió a las 15:00 el miércoles) y quitar un día mal puesto
  const c = A.guardarSemana(st, [{ empId: ana, fecha: dia(2), vino: true, entrada: '09:00', salida: '15:00' }, { empId: ana, fecha: dia(4), vino: false, entrada: '', salida: '' }]);
  assert.ok(c.ok); assert.equal(c.cambios, 2);
  assert.equal(S.resumenSemana(st, lunes).filas.find(f => f.emp.id === ana).total, (7 + 7 + 6 + 7) * 60);
});

test('guardar una semana es todo o nada, y no acepta fechas futuras ni a quien tiene varios tramos', () => {
  const st = nuevo('Ana', 'Luis'), [ana, luis] = ['Ana', 'Luis'].map(n => id(st, n)); reloj(10 * 60);
  st.tramos.push({ id: 970, empId: luis, fecha: '2026-11-17', entrada: 480, salida: 660 }, { id: 971, empId: luis, fecha: '2026-11-17', entrada: 840, salida: 960 });
  const r = A.guardarSemana(st, [
    { empId: ana, fecha: '2026-11-16', vino: true, entrada: '09:00', salida: '16:00' },       // bien
    { empId: ana, fecha: '2026-11-17', vino: true, entrada: '16:00', salida: '09:00' },       // salida antes de la entrada
    { empId: ana, fecha: '2026-11-18', vino: true, entrada: '09:00', salida: '' },            // falta la salida (día pasado)
    { empId: ana, fecha: '2026-11-30', vino: true, entrada: '09:00', salida: '16:00' },       // futuro
    { empId: luis, fecha: '2026-11-17', vino: false, entrada: '', salida: '' }]);              // varios tramos: se respeta
  assert.ok(r.error); assert.equal(Object.keys(r.errores).length, 3);
  assert.match(r.errores[`${ana}|2026-11-17`], /anterior a la entrada/); assert.match(r.errores[`${ana}|2026-11-18`], /salida/); assert.match(r.errores[`${ana}|2026-11-30`], /futura/);
  assert.equal(S.tramosDelDia(st, ana, '2026-11-16').length, 0);                              // lo bueno tampoco se guardó
  assert.equal(S.tramosDelDia(st, luis, '2026-11-17').length, 2);
  const ok2 = A.guardarSemana(st, [{ empId: luis, fecha: '2026-11-17', vino: false, entrada: '', salida: '' }]);
  assert.ok(ok2.ok); assert.deepEqual(ok2.omitidos, [`${luis}|2026-11-17`]); assert.equal(ok2.cambios, 0);
});

test('hoy: no se aceptan horas que todavía no han llegado al guardar el día', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'); reloj(10 * 60);
  const r = A.guardarDia(st, HOY, { [ana]: { vino: true, entrada: '09:00', salida: '11:00' } });
  assert.match(r.errores[ana], /todavía no ha llegado/);
  assert.ok(A.guardarDia(st, HOY, { [ana]: { vino: true, entrada: '09:00', salida: '' } }).ok);   // sigue presente
});

// ---- trabajar pasada la medianoche ----
test('marcar de madrugada: quien entró anoche y sigue dentro cierra su salida del día de la entrada', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'), AYER = '2026-11-25';
  reloj(9 * 60, AYER); assert.ok(A.marcar(st, ana).ok);                        // entra a las 9:00
  reloj(30, HOY);                                                              // 00:30 del día siguiente
  assert.deepEqual(S.jornadaViva(st, ana), { fecha: AYER, base: 1440 });
  assert.equal(S.estadoDe(S.tramosDelDia(st, ana, S.jornadaViva(st, ana).fecha)), 'presente');
  assert.equal(S.resumenDia(st, ana, AYER).extraExtra, 30);                    // ya cuenta lo que lleva de madrugada
  assert.ok(A.marcar(st, ana).ok);                                             // "Salió" a las 00:30
  assert.equal(st.tramos[0].salida, 1470); assert.equal(S.tramosDelDia(st, ana, HOY).length, 0);
  const r = S.resumenDia(st, ana, AYER);
  assert.deepEqual([r.normales, r.extraTurno, r.extraExtra], [7 * 60, 8 * 60, 30]);   // entró a las 9:00: cumplió el turno (7 h), 8 h hasta las 24:00 son extra y 30 min de madrugada son extra extra
});
test('marcar a una hora anterior de madrugada; una salida de madrugada que todavía no llega se rechaza', () => {
  const st = nuevo('Ana', 'Luis'), [ana, luis] = ['Ana', 'Luis'].map(n => id(st, n)), AYER = '2026-11-25';
  reloj(22 * 60, AYER); A.marcar(st, ana); A.marcar(st, luis);
  reloj(60, HOY);                                                              // 01:00
  assert.match(A.marcarA(st, ana, '02:00').error, /todavía no ha llegado/);
  assert.ok(A.marcarA(st, ana, '00:20').ok); assert.equal(st.tramos.find(t => t.empId === ana).salida, 1460);
  const r = A.marcarVarios(st, [luis], 'salida', '23:30');                     // antes de medianoche: es la salida de ayer
  assert.equal(r.hechos, 1); assert.equal(st.tramos.find(t => t.empId === luis).salida, 23 * 60 + 30);
});
test('quien se olvidó de marcar la salida no sigue "presente" al día siguiente después de 18 horas', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'), AYER = '2026-11-25';
  reloj(9 * 60, AYER); A.marcar(st, ana);
  reloj(10 * 60, HOY);                                                         // pasaron 25 horas
  assert.deepEqual(S.jornadaViva(st, ana), { fecha: HOY, base: 0 });
  assert.equal(S.resumenDia(st, ana, AYER).totalReal, 0);                      // y lo abierto no suma
});
test('guardar un día con salida de madrugada (21:00 a 01:00) y un error de tecleo (16:00 a 09:00)', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'); reloj(10 * 60);
  const r = A.guardarSemana(st, [{ empId: ana, fecha: '2026-11-17', vino: true, entrada: '21:00', salida: '01:00' }]);
  assert.ok(r.ok); assert.equal(S.tramosDelDia(st, ana, '2026-11-17')[0].salida, 1500);
  assert.deepEqual([S.resumenDia(st, ana, '2026-11-17').normales, S.resumenDia(st, ana, '2026-11-17').extraExtra], [240, 0]);   // el sistema encuadra solo: 4 h no completan el turno, todo es normal
  assert.equal(S.resumenDia(st, ana, '2026-11-17').registro.extraExtra, 60);                                              // y lo registrado sigue a la vista
  const mal = A.guardarSemana(st, [{ empId: ana, fecha: '2026-11-18', vino: true, entrada: '16:00', salida: '09:00' }]);
  assert.match(mal.errores[`${ana}|2026-11-18`], /anterior a la entrada/);
  assert.match(A.corregirDia(st, ana, '2026-11-17', { tramos: [{ id: S.tramosDelDia(st, ana, '2026-11-17')[0].id, salida: 1260 + 19 * 60 }] }).error, /18 horas/);
});
test('el resumen semanal y el cierre incluyen la extra extra', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'); reloj(10 * 60);
  st.tramos.push({ id: 900, empId: ana, fecha: '2026-11-17', entrada: 9 * 60, salida: 25 * 60 });
  const f = S.resumenSemana(st, '2026-11-16').filas[0];
  assert.equal(f.extraExtra, 60); assert.equal(S.filasParaCierre(st, '2026-11-16')[0].extraExtra, 60);
});

test('encuadre al turno: el sistema lo hace solo para todos; la regla general se apaga y un día se puede invertir', () => {
  const st = nuevo('Ana', 'Luis'), [ana, luis] = ['Ana', 'Luis'].map(n => id(st, n)); reloj(10 * 60);
  const F = '2026-11-17';                                                              // martes; turno de fábrica 9:00 a 16:00 (7 h)
  st.tramos.push({ id: 901, empId: ana, fecha: F, entrada: 14 * 60, salida: 19 * 60 });    // Ana 14:00 a 19:00
  st.tramos.push({ id: 902, empId: luis, fecha: F, entrada: 15 * 60, salida: 21 * 60 });   // Luis 15:00 a 21:00
  // automático (de fábrica): sin hacer nada por persona, a las dos se les completa el turno
  let a = S.resumenDia(st, ana, F), l = S.resumenDia(st, luis, F);
  assert.deepEqual([a.normales, a.extraTurno, a.encuadrado, a.movidas], [5 * 60, 0, true, 3 * 60]);
  assert.deepEqual([l.normales, l.extraTurno, l.encuadrado], [6 * 60, 0, true]);
  assert.deepEqual([a.registro.normales, a.registro.extraTurno], [2 * 60, 3 * 60]);     // lo registrado sigue a la vista
  assert.equal(S.resumenSemana(st, '2026-11-16').filas.find(f => f.emp.id === ana).extraTurno, 0);
  const t = S.tablaSemana(st, '2026-11-16'), fa = t.filas.find(f => f.emp.id === ana), da = fa.dias[1];
  assert.deepEqual([da.dentro, da.fuera, da.normales, da.extraMin, da.movidas], [2 * 60, 3 * 60, 5 * 60, 0, 3 * 60]);
  assert.equal(t.auto, true);
  // un día se deja como se registró
  assert.ok(A.encuadrarDia(st, ana, F, false).ok);
  assert.deepEqual([S.resumenDia(st, ana, F).normales, S.resumenDia(st, ana, F).extraTurno], [2 * 60, 3 * 60]);
  assert.ok(A.encuadrarDia(st, ana, F, true).ok); assert.deepEqual(st.encuadres, []);     // volver a la regla general no guarda nada
  // apagar la regla general: todo queda como se registró y un día se puede encuadrar aparte
  assert.ok(A.guardarAjustes(st, { organizacion: '', descripcion: '', zona: '', encuadreAuto: false }).ok);
  assert.equal(S.resumenDia(st, luis, F).encuadrado, false); assert.equal(S.tablaSemana(st, '2026-11-16').auto, false);
  assert.ok(A.encuadrarDia(st, luis, F, true).ok); assert.equal(S.resumenDia(st, luis, F).normales, 6 * 60);
  // un día sin horas fuera del turno no se puede encuadrar
  st.tramos.push({ id: 903, empId: ana, fecha: '2026-11-18', entrada: 9 * 60, salida: 16 * 60 });
  assert.match(A.encuadrarDia(st, ana, '2026-11-18', true).error, /no hay horas fuera del turno/i);
  // semana entregada: pide motivo
  A.cerrarSemana(st, '2026-11-16');
  assert.match(A.encuadrarDia(st, luis, F, false).error, /motivo/);
  assert.ok(A.encuadrarDia(st, luis, F, false, 'la persona lo pidió').ok);
  assert.equal(st.correcciones.at(-1).motivo, 'la persona lo pidió');
});

test('la semana puede empezar cualquier día: lunesDe, la tabla y las semanas guardadas siguen ese día', () => {
  const st = nuevo('Ana'), ana = id(st, 'Ana'); reloj(10 * 60, '2026-12-16');            // miércoles
  assert.equal(lunesDe('2026-12-16'), '2026-12-14');                                         // de fábrica: lunes
  assert.ok(A.guardarAjustes(st, { organizacion: '', descripcion: '', zona: '', inicioSemana: 2 }).ok);
  fijarInicioSemana(st.ajustes.inicioSemana);
  try {
    assert.equal(lunesDe('2026-12-16'), '2026-12-16'); assert.equal(lunesDe('2026-12-15'), '2026-12-09'); assert.equal(lunesDe('2026-12-22'), '2026-12-16');
    assert.deepEqual(diasDeSemana(), ['Mié', 'Jue', 'Vie', 'Sáb', 'Dom', 'Lun', 'Mar']);
    st.tramos.push({ id: 950, empId: ana, fecha: '2026-12-21', entrada: 9 * 60, salida: 16 * 60 });   // lunes: cae en la semana que empezó el miércoles 16
    const t = S.tablaSemana(st, '2026-12-16');
    assert.deepEqual(t.filas[0].dias.map(d => d.fecha), ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22']);
    assert.equal(t.filas[0].dias[5].hubo, true); assert.equal(S.resumenSemana(st, '2026-12-16').filas[0].total, 7 * 60);
    assert.equal(S.resumenSemana(st, '2026-12-09').filas[0].total, 0);
    assert.match(A.guardarAjustes(st, { organizacion: '', descripcion: '', zona: 'Zona/Mala' }).error, /zona/i);
    assert.ok(A.guardarAjustes(st, { organizacion: '', descripcion: '', zona: '', inicioSemana: 9 }).ok); assert.equal(st.ajustes.inicioSemana, 0);   // un valor inválido vuelve a lunes
  } finally { fijarInicioSemana(0); }
});
