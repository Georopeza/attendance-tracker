// Prueba de punta a punta: encuadre de horas al turno (opcional, por día) en un celular simulado.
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

  // 1) La semana (tabla) muestra lo registrado: 2 h dentro del turno + 3 h extra = 5 h
  await page.goto(BASE + '#/semana'); await esp(300);
  const celda = page.locator('#tabla-semana tbody tr', { hasText: 'Ana Pérez' }).locator('td').nth(1);
  ok(await celda.locator('text=14:00').count() === 1 && await celda.locator('text=5 h').count() === 1 && await celda.locator('.pt-az').count() === 1, 'sin encuadre la celda del martes muestra 14:00 a 19:00, 5 h y el punto azul de extra');

  // 2) En el día: se ve lo registrado y lo que quedaría con encuadre, y no pasa nada hasta que se pide
  await celda.locator('a').click(); await esp(300);
  ok(await page.locator('#bloque-encuadre').count() === 1, 'el día muestra el bloque de encuadre');
  const filas = await page.locator('#bloque-encuadre tbody tr').allTextContents();
  ok(/3 h.*5 h/.test(filas[0]) && /2 h.*0 h/.test(filas[1]), 'registrado 3 h normales / 2 h extra; con encuadre 5 h normales / 0 h extra -> ' + filas.join(' | '));
  await page.screenshot({ path: `${OUT}/1-bloque.png`, fullPage: true });
  const antes = await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).encuadres || []);
  ok(antes.length === 0, 'todavía no se encuadró nada');

  // 3) Se pide el encuadre
  await page.locator('#bloque-encuadre button:text-is("Encuadrar al turno")').click(); await esp(300);
  const despues = await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).encuadres);
  ok(despues.length === 1 && despues[0].endsWith('|2026-11-24'), 'el día quedó marcado como encuadrado');
  await page.goto(BASE + '#/semana'); await esp(300);
  const celda2 = page.locator('#tabla-semana tbody tr', { hasText: 'Ana Pérez' }).locator('td').nth(1);
  ok(await celda2.locator('.pt-az').count() === 0 && await celda2.locator('text=enc.').count() === 1, 'con encuadre ya no hay extra y la celda dice "enc."');
  await page.screenshot({ path: `${OUT}/2-tabla.png`, fullPage: true });
  await celda2.locator('a').click(); await esp(300);
  ok(await page.locator('#bloque-encuadre >> text=aplicado').count() === 1 && await page.locator('#bloque-encuadre >> text=Quitar el encuadre').count() === 1, 'el bloque dice "aplicado" y ofrece quitarlo');

  // 4) El miércoles (cumplió el turno) no ofrece encuadre
  await page.goto(BASE + `#/dia/${ana}/2026-11-25`); await esp(300);
  ok(await page.locator('#bloque-encuadre').count() === 0, 'un día sin horas fuera del turno no ofrece encuadre');

  // 5) PDF: trae el bloque con lo registrado y lo encuadrado
  await page.goto(BASE + '#/semana'); await esp(300);
  const [descarga] = await Promise.all([page.waitForEvent('download'), page.locator('button:text-is("Descargar PDF")').click()]);
  const ruta = `${OUT}/semana.pdf`; await descarga.saveAs(ruta);
  ok(fs.statSync(ruta).size > 5000, 'el PDF se genera');

  // 6) Se quita el encuadre: vuelve a lo registrado
  await page.goto(BASE + `#/dia/${ana}/2026-11-24`); await esp(300);
  await page.locator('#bloque-encuadre button:text-is("Quitar el encuadre (dejar como se registró)")').click(); await esp(300);
  ok((await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).encuadres)).length === 0, 'al quitarlo vuelve a como se registró');

  ok(errores.length === 0, 'sin errores en consola' + (errores.length ? ': ' + errores.join(' | ') : ''));
  await browser.close();
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO BIEN');
  process.exit(fallos ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
