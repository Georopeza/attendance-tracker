// Prueba de punta a punta: elegir el día en que empieza la semana (Ajustes) en un celular simulado.
// Antes: cd docs && python3 -m http.server 8780      Uso: node pruebas/e2e-inicio-semana.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = require('os').tmpdir() + '/control-asistencia-e2e-inicio';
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
  await page.clock.setFixedTime(new Date('2026-12-16T19:00:00Z')); // miércoles 15:00 en Venezuela
  await page.goto(BASE); await page.waitForSelector('main');
  await page.evaluate(async () => {
    const m = await import('./js/ejemplo.js'); const st = m.datosEjemplo(); st.ajustes.bienvenida = true; st.tramos = []; st.cierres = [];
    const ana = st.empleados.find(e => e.nombre === 'Ana Pérez').id;
    st.tramos.push({ id: 9001, empId: ana, fecha: '2026-12-15', entrada: 9 * 60, salida: 16 * 60 });   // martes 15
    st.tramos.push({ id: 9002, empId: ana, fecha: '2026-12-16', entrada: 9 * 60, salida: 16 * 60 });   // miércoles 16
    localStorage.setItem('asistencia:v1', JSON.stringify(st));
  });
  await page.reload(); await page.waitForSelector('main'); await esp(300);

  // de fábrica: lunes a domingo
  await page.goto(BASE + '#/semana'); await esp(300);
  ok(await page.locator('text=Semana 14/12 al 20/12').count() === 1, 'de fábrica la semana va del lunes 14/12 al domingo 20/12');
  ok((await page.locator('#tabla-semana thead th').nth(1).innerText()).startsWith('Lun'), 'la primera columna es Lun');

  // Ajustes: la semana empieza el miércoles
  await page.goto(BASE + '#/ajustes'); await esp(300);
  await page.selectOption('select[name=inicioSemana]', '2');
  await page.locator('button:text-is("Guardar ajustes")').click(); await esp(300);
  await page.goto(BASE + '#/semana'); await esp(300);
  ok(await page.locator('text=Semana 16/12 al 22/12').count() === 1 && await page.locator('text=de miércoles a martes').count() === 1, 'ahora la semana va del miércoles 16/12 al martes 22/12');
  const cab = await page.locator('#tabla-semana thead th').allInnerTexts();
  ok(cab[1].startsWith('Mié') && cab[7].startsWith('Mar'), 'las columnas van de Mié a Mar -> ' + cab.map(c => c.split('\n')[0]).join(' '));
  const fila = page.locator('#tabla-semana tbody tr', { hasText: 'Ana Pérez' });
  ok(await fila.locator('td').nth(0).locator('text=09:00').count() === 1, 'el miércoles 16 de Ana aparece en la primera columna');
  await page.screenshot({ path: `${OUT}/semana-miercoles.png`, fullPage: true });
  await page.click('[aria-label="Semana anterior"]'); await esp(300);
  ok(await page.locator('text=Semana 09/12 al 15/12').count() === 1, 'la semana anterior va del miércoles 09/12 al martes 15/12');
  ok(await page.locator('#tabla-semana tbody tr', { hasText: 'Ana Pérez' }).locator('td').nth(6).locator('text=09:00').count() === 1, 'el martes 15 queda al final de la semana anterior');

  // El PDF y el Excel se generan con ese orden de días
  await page.goto(BASE + '#/semana'); await esp(300);
  const [d1] = await Promise.all([page.waitForEvent('download'), page.locator('button:text-is("Descargar PDF")').click()]);
  await d1.saveAs(`${OUT}/semana.pdf`); ok(fs.statSync(`${OUT}/semana.pdf`).size > 5000, 'el PDF se genera');
  const [d2] = await Promise.all([page.waitForEvent('download'), page.locator('button:text-is("Descargar Excel")').click()]);
  await d2.saveAs(`${OUT}/semana.xlsx`); ok(fs.statSync(`${OUT}/semana.xlsx`).size > 3000, 'el Excel se genera');

  // Se recuerda al recargar
  await page.reload(); await page.waitForSelector('main'); await esp(300);
  await page.goto(BASE + '#/semana'); await esp(300);
  ok(await page.locator('text=Semana 16/12 al 22/12').count() === 1, 'al recargar sigue empezando el miércoles');

  ok(errores.length === 0, 'sin errores en consola' + (errores.length ? ': ' + errores.join(' | ') : ''));
  await browser.close();
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO BIEN');
  process.exit(fallos ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
