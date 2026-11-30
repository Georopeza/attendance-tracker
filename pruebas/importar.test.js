import test from 'node:test';
import assert from 'node:assert/strict';
import { estadoInicial, conPorDefecto } from '../docs/js/store.js';
import { fijarReloj } from '../docs/js/fechas.js';
import * as V from '../docs/js/visitas.js';
import * as I from '../docs/js/visitas-importar.js';
import { filasDeCsv } from '../docs/js/leer-archivo.js';

const nuevo = () => { const st = estadoInicial(); fijarReloj({ fecha: '2026-11-26', min: 15 * 60 }); return st; };

// Texto como sale de un PDF: celdas separadas por " | ", filas partidas en varias líneas, números partidos.
const TEXTO = `Desglose
Fecha | Horario | Registros | en | Observaciones
Jueves | Apertura | de | recorridos | (canales | y | portales
10:00 a.m. | 14
26/11/2026 | digitales).
Jueves
1:00 p.m. | 4 | Portales especializados.
26/11/2026
TOTAL | 2 | Sesiones
A. Televisión (2)
1. | Canal Uno | (7 acreditaciones)
2. | Radio Dos | (incluye registro "Rado Dos") (1 acreditación)
B. Prensa (1)
3. | Diario Tres | (2 acreditaciones)
Independientes: 3 registros (Ana Gómez, Luis Pérez y Rosa Díaz en 2
fechas).`;

test('texto de un PDF: reconoce las sesiones (fecha, hora, cantidad, observación) y los nombres con su grupo', () => {
  const r = I.leerTexto(TEXTO);
  const esp = r.piezas.filter(p => p.tipoPieza === 'esperada'), nom = r.piezas.filter(p => p.tipoPieza === 'nombre');
  assert.deepEqual(esp.map(p => [p.fecha, p.hora, p.personas]), [['2026-11-26', '10:00', 14], ['2026-11-26', '13:00', 4]]);
  assert.equal(esp[0].nota, 'Apertura de recorridos (canales y portales digitales).');
  assert.equal(esp[1].nota, 'Portales especializados.');
  assert.deepEqual(nom.map(p => [p.nombre, p.personas, p.grupo]), [['Canal Uno', 7, 'Televisión'], ['Radio Dos', 1, 'Televisión'], ['Diario Tres', 2, 'Prensa'],
    ['Ana Gómez', 1, 'Independientes'], ['Luis Pérez', 1, 'Independientes'], ['Rosa Díaz', 2, 'Independientes']]);
});

test('fechas y horas tal como vienen: texto, números de Excel y a.m./p.m.', () => {
  assert.equal(I.leerFecha('26/11/2026'), '2026-11-26');
  assert.equal(I.leerFecha('2026-11-26'), '2026-11-26');
  assert.equal(I.leerFecha('26 de noviembre de 2026'), '2026-11-26');
  assert.equal(I.leerFecha(46352), '2026-11-26');                 // número de serie de Excel
  assert.equal(I.leerFecha('31/02/2026'), '');                    // no existe
  assert.equal(I.leerFecha('hola'), '');
  assert.equal(I.leerHora('1:00 p.m.'), '13:00');
  assert.equal(I.leerHora('12:30 a.m.'), '00:30');
  assert.equal(I.leerHora('10:00'), '10:00');
  assert.equal(I.leerHora(0.5), '12:00');
  assert.equal(I.leerHora('14'), '');
});

test('tabla de Excel: encabezados en cualquier orden, con o sin fecha, y se ignoran las filas de total', () => {
  const filas = [['Reporte de visitas'], ['Nombre', 'Fecha', 'Hora', 'Cantidad', 'Observaciones', 'Tipo'],
    ['Escuela Uno', '27/11/2026', '9:30', 30, 'Con guía', 'Institución'], ['Diario Dos', '', '', 3, '', 'Medio'], ['', '', '', '', '', ''], ['Total', '', '', 33, '', '']];
  const r = I.leerTabla(filas);
  assert.equal(r.piezas.length, 2);
  assert.deepEqual([r.piezas[0].tipoPieza, r.piezas[0].fecha, r.piezas[0].hora, r.piezas[0].personas, r.piezas[0].nombre], ['esperada', '2026-11-27', '09:30', 30, 'Escuela Uno']);
  assert.equal(r.piezas[1].tipoPieza, 'nombre');
  assert.ok(I.leerTabla([['a', 'b'], [1, 2]]).avisos.length);   // sin encabezados reconocibles: avisa
});

test('CSV con punto y coma y comillas', () => {
  assert.deepEqual(filasDeCsv('Fecha;Nombre\n26/11/2026;"Escuela; Uno"\n'), [['Fecha', 'Nombre'], ['26/11/2026', 'Escuela; Uno']]);
});

test('vista previa: estados nuevo, parecido, repetido y error', () => {
  const st = nuevo();
  V.agregarTipo(st, { nombre: 'Empresa', conNombre: true });
  st.visitas.entidades.push({ id: 900, tipoId: 'medio', nombre: 'Diario Tres', archivado: false }, { id: 901, tipoId: 'medio', nombre: 'Canal Unoo', archivado: false });
  const f = I.armarFilas(st, I.leerTexto(TEXTO).piezas);
  const por = n => f.find(x => x.nombre === n);
  assert.equal(por('Diario Tres').estado, 'repetido'); assert.equal(por('Diario Tres').sel, false);
  assert.equal(por('Canal Uno').estado, 'parecido'); assert.equal(por('Canal Uno').sugerido, 'Canal Unoo');
  assert.equal(por('Radio Dos').estado, 'nuevo');
  assert.equal(f.filter(x => x.tipoPieza === 'esperada').length, 2);
  assert.equal(f[0].tipoId, 'medio');                              // por defecto: el tipo "Medio"
  f[0].fecha = ''; I.evaluar(st, f[0]); assert.equal(f[0].estado, 'error');
});

test('cargar: crea esperadas y nombres, no repite al cargar dos veces y se puede deshacer', () => {
  const st = nuevo();
  let f = I.armarFilas(st, I.leerTexto(TEXTO).piezas);
  const r = I.aplicarCarga(st, f, 'informe.pdf');
  assert.ok(r.ok); assert.equal(r.esperadas, 2); assert.equal(r.nombres, 6);
  assert.equal(st.visitas.esperadas.length, 2); assert.equal(st.visitas.entidades.length, 6);
  f = I.armarFilas(st, I.leerTexto(TEXTO).piezas);                       // el mismo documento otra vez
  assert.ok(f.every(x => x.estado === 'repetido' && !x.sel));
  assert.ok(I.aplicarCarga(st, f).error);
  // una esperada se usa: ya no cuenta como pendiente y el nombre usado se conserva al deshacer
  V.guardarVisita(st, { tipoId: 'medio', nombre: 'Canal Uno', personas: 7, hora: '10:00', fecha: '2026-11-26', recorrido: { modo: 'ninguno' } });
  I.quitarEsperada(st, st.visitas.esperadas[0].id);
  const d = I.deshacerCarga(st, r.carga.id);
  assert.ok(d.ok); assert.equal(d.esperadas, 1); assert.equal(d.nombres, 5);
  assert.deepEqual(st.visitas.entidades.map(e => e.nombre), ['Canal Uno']);
  assert.equal(st.visitas.registros.length, 1);
});

test('cargar: si hay una fila con error no se cambia nada', () => {
  const st = nuevo();
  const f = I.armarFilas(st, I.leerTexto(TEXTO).piezas);
  f[0].fecha = ''; f[0].sel = true;
  const antes = JSON.stringify(st);
  assert.ok(I.aplicarCarga(st, f).error);
  assert.equal(JSON.stringify(st), antes);
});

test('copias y datos viejos sin esperadas ni cargas siguen abriendo', () => {
  const st = conPorDefecto({ visitas: { tipos: [{ id: 'x', nombre: 'X', conNombre: true }] } });
  assert.deepEqual(st.visitas.esperadas, []); assert.deepEqual(st.visitas.cargas, []);
});
