// Prueba de punta a punta: encuadre automático de las horas al turno (dos tablas: registrado y con encuadre) en un celular simulado.
// Antes: cd docs && python3 -m http.server 8780      Uso: node pruebas/e2e-encuadre.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = require('os').tmpdir() + '/control-asistencia-e2e-encuadre';
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8780/';
let fallos = 0;
const ok = (c, m) => { if (!c) { fallos++; console.log('FALLO:', m); } else console.log('ok   ', m); };
const esp = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-VE', timezoneId: 'America/Caracas', acceptDownloads: true });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date('2026-11-26T19:00:00Z')); // jueves 15:00 en Venezuela
  await page.goto(BASE); await page.waitForSelector('main');
  await page.evaluate(async () => {
    const m = await import('./js/ejemplo.js'); const st = m.datosEjemplo(); st.ajustes.bienvenida = true; st.tramos = []; st.cierres = [];
    st.turnos = [{ id: 1, nombre: 'General', inicio: '09:00', fin: '17:00', dias: [0, 1, 2, 3, 4, 5, 6], desde: null, hasta: null }];
    const ana = st.empleados.find(e => e.nombre === 'Ana Pérez').id;
    st.tramos.push({ id: 9001, empId: ana, fecha: '2026-11-24', entrada: 14 * 60, salida: 19 * 60 });   // martes 14:00 a 19:00 (3 h dentro del turno, 2 h después)
    st.tramos.push({ id: 9002, empId: ana, fecha: '2026-11-25', entrada: 9 * 60, salida: 17 * 60 });    // miércoles: cumplió, sin horas de fuera
    localStorage.setItem('asistencia:v1', JSON.stringify(st)); window.__ana = ana;
  });
  await page.reload(); await page.waitForSelector('main'); await esp(300);
  const ana = await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).empleados.find(e => e.nombre === 'Ana Pérez').id);

  // 1) La semana trae dos tablas. Registrado: el martes 14:00 a 19:00 = 3 h dentro del turno + 2 h fuera
  await page.goto(BASE + '#/semana'); await esp(300);
  const reg = page.locator('#tabla-semana tbody tr', { hasText: 'Ana Pérez' }).locator('td').nth(1);
  ok(await reg.locator('text=14:00').count() === 1 && await reg.locator('text=3 h dentro').count() === 1 && await reg.locator('text=2 h fuera').count() === 1, 'tabla 1 (registrado): 14:00 a 19:00, 3 h dentro y 2 h fuera del turno');
  // 2) Con encuadre (automático, sin que nadie lo pida): 5 h normales, nada de extra, y marca de lo pasado
  const enc = page.locator('#tabla-encuadre tbody tr', { hasText: 'Ana Pérez' }).locator('td').nth(1);
  ok(await enc.locator('text=5 h').count() >= 1 && await enc.locator('text=extra').count() === 0 && await enc.locator('text=pasó 2 h').count() === 1, 'tabla 2 (con encuadre): 5 h normales, sin extra, pasaron 2 h al turno');
  ok(await page.locator('text=Esta semana se pasaron').count() === 1, 'la pantalla dice cuántas horas se pasaron en total');
  const total1 = await page.locator('#tabla-semana tbody tr', { hasText: 'Ana Pérez' }).locator('td.tot').first().innerText();
  const total2 = await page.locator('#tabla-encuadre tbody tr', { hasText: 'Ana Pérez' }).locator('td.tot').first().innerText();
  ok(total1.split('\n')[0] === total2.split('\n')[0], 'el total de la persona es el mismo en las dos tablas -> ' + total1.split('\n')[0]);
  await page.screenshot({ path: `${OUT}/1-dos-tablas.png`, fullPage: true });
  // el miércoles (cumplió el turno) queda igual en las dos
  const enc2 = page.locator('#tabla-encuadre tbody tr', { hasText: 'Ana Pérez' }).locator('td').nth(2);
  ok(await enc2.locator('text=pasó').count() === 0, 'un día que cumplió el turno no tiene horas pasadas');

  // 3) El día muestra registrado vs con encuadre y se puede dejar como se registró
  await reg.locator('a').click(); await esp(300);
  const filas = await page.locator('#bloque-encuadre tbody tr').allTextContents();
  ok(/3 h.*5 h/.test(filas[0]) && /2 h.*0 h/.test(filas[1]), 'registrado 3 h normales / 2 h extra; con encuadre 5 h / 0 h -> ' + filas.join(' | '));
  ok(await page.locator('#bloque-encuadre >> text=automático').count() === 1, 'el bloque dice que lo hizo el sistema');
  await page.screenshot({ path: `${OUT}/2-bloque.png`, fullPage: true });
  await page.locator('#bloque-encuadre button:text-is("Dejar este día como se registró")').click(); await esp(300);
  await page.goto(BASE + '#/semana'); await esp(300);
  const enc3 = page.locator('#tabla-encuadre tbody tr', { hasText: 'Ana Pérez' }).locator('td').nth(1);
  ok(await enc3.locator('text=+2 h extra').count() === 1 && await enc3.locator('text=pasó').count() === 0, 'dejando el día como se registró vuelve el extra de 2 h');

  // 4) PDF: hoja 1 registrado, hoja 2 con encuadre
  const [descarga] = await Promise.all([page.waitForEvent('download'), page.locator('button:text-is("Descargar PDF")').click()]);
  const ruta = `${OUT}/semana.pdf`; await descarga.saveAs(ruta);
  ok(fs.statSync(ruta).size > 5000, 'el PDF se genera');

  // 5) Apagar el encuadre automático en Ajustes: todo queda como se registró
  await page.goto(BASE + '#/ajustes'); await esp(300);
  await page.locator('input[name=encuadreAuto]').uncheck(); await page.locator('button:text-is("Guardar ajustes")').click(); await esp(300);
  await page.goto(BASE + '#/semana'); await esp(300);
  ok(await page.locator('text=Con encuadre al turno (apagado)').count() === 1 && await page.locator('#tabla-encuadre').locator('text=pasó').count() === 0, 'con el encuadre apagado no se pasa ninguna hora');

  ok(errores.length === 0, 'sin errores en consola' + (errores.length ? ': ' + errores.join(' | ') : ''));
  await browser.close();
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO BIEN');
  process.exit(fallos ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
