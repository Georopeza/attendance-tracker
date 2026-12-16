// Prueba de punta a punta: trabajar pasada la medianoche (extra extra) en un celular simulado.
// Antes: cd docs && python3 -m http.server 8780      Uso: node pruebas/e2e-madrugada.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = require('os').tmpdir() + '/control-asistencia-e2e-madrugada';
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8780/';
let fallos = 0;
const ok = (c, m) => { if (!c) { fallos++; console.log('FALLO:', m); } else console.log('ok   ', m); };
const esp = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-VE', timezoneId: 'America/Caracas', acceptDownloads: true });
  const page = await ctx.newPage();
  const capturar = page.screenshot.bind(page);
  page.screenshot = async o => { await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; }); return capturar(o); };
  const errores = [];
  page.on('pageerror', e => errores.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date('2026-11-25T13:00:00Z')); // miércoles 09:00 en Venezuela (UTC-4): entra al inicio del turno
  await page.goto(BASE); await page.waitForSelector('main');
  await page.evaluate(async () => {
    const m = await import('./js/ejemplo.js'); const st = m.datosEjemplo(); st.ajustes.bienvenida = true; st.tramos = [];
    st.turnos = [{ id: 1, nombre: 'General', inicio: '09:00', fin: '17:00', dias: [0, 1, 2, 3, 4, 5, 6], desde: null, hasta: null }];
    localStorage.setItem('asistencia:v1', JSON.stringify(st));
  });
  await page.reload(); await page.waitForSelector('main'); await esp(300);
  const tarjeta = n => page.locator('article', { hasText: n });

  // 09:00 entra Ana
  await tarjeta('Ana Pérez').locator('button:text-is("Entró")').click(); await esp(250);
  ok(await tarjeta('Ana Pérez').locator('text=Presente desde 09:00').count() === 1, 'a las 09:00 Ana queda presente');

  // pasa la medianoche: 00:40 del jueves; Ana sigue presente (jornada de ayer) y la tarjeta lo dice
  await page.clock.setFixedTime(new Date('2026-11-26T04:40:00Z')); await page.reload(); await page.waitForSelector('main'); await esp(300);
  ok(await tarjeta('Ana Pérez').locator('text=Presente desde 09:00').count() === 1, 'a las 00:40 sigue presente desde las 09:00');
  ok(await tarjeta('Ana Pérez').locator('button:text-is("Salió")').count() === 1, 'y el botón es "Salió" (no "Entró")');
  await tarjeta('Ana Pérez').locator('summary').click(); await esp(150);
  ok(await tarjeta('Ana Pérez').locator('text=Extra extra (después de las 12 a.m.): 40 min').count() === 1, 'lleva 40 min de extra extra');
  await page.screenshot({ path: `${OUT}/1-presente-madrugada.png`, fullPage: true });
  await tarjeta('Ana Pérez').locator('button:text-is("Salió")').click(); await esp(300);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).tramos);
  ok(st.length === 1 && st[0].fecha === '2026-11-25' && st[0].entrada === 540 && st[0].salida === 1480, 'la salida quedó en el día de la entrada (00:40 = 1480 min)');

  // resumen semanal (tarjetas): 8 h normales + 7 h extra + 40 min extra extra
  await page.click('nav >> text=Semana'); await esp(300);
  ok(await page.locator('#tabla-semana tbody tr', { hasText: 'Ana Pérez' }).locator('text=00:40').count() === 1, 'la tabla muestra la salida de madrugada (00:40)');
  await page.click('[data-a="sem-vista"][data-v="tarjetas"]'); await esp(250);
  const ana = page.locator('article', { hasText: 'Ana Pérez' });
  ok(await ana.locator('text=extra extra').count() === 1 && await ana.locator('text=40 min').count() >= 1, 'el resumen semanal muestra el extra extra (40 min)');
  ok(await ana.locator('text=15 h 40 min').count() >= 1, 'total de la jornada: 15 h 40 min');
  await page.screenshot({ path: `${OUT}/2-semana.png`, fullPage: true });
  await ana.locator('text=Ver semana día por día').click(); await esp(300);
  ok(await page.locator('text=09:00 a 00:40 (día siguiente)').count() === 1, 'el día por día muestra "09:00 a 00:40 (día siguiente)"');
  await page.screenshot({ path: `${OUT}/3-dia-por-dia.png`, fullPage: true });

  // corregir el día escribiendo la salida como hora del reloj
  await page.goto(BASE + '#/dia/' + (await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).tramos[0].empId)) + '/2026-11-25'); await esp(300);
  await page.fill('input[name^="salida-"]:not([name="salida-nuevo"])', '01:15');
  await page.screenshot({ path: `${OUT}/4-corregir.png`, fullPage: true });
  await page.click('button:text-is("Guardar corrección")'); await esp(400);
  await page.screenshot({ path: `${OUT}/5-despues.png`, fullPage: true });
  const st2 = await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).tramos[0].salida);
  ok(st2 === 1515, 'corregir el día: salida 01:15 se guarda como del día siguiente (1515 min)');
  ok(errores.length === 0, 'sin errores en consola' + (errores.length ? ': ' + errores.join(' | ') : ''));
  await browser.close();
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO BIEN');
  process.exit(fallos ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
