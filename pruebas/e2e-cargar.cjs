// Prueba de punta a punta: cargar visitas desde un documento (Excel y PDF) con vista previa (celular simulado).
// Antes: cd docs && python3 -m http.server 8780      Uso: node pruebas/e2e-cargar.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = require('os').tmpdir() + '/control-asistencia-e2e-cargar';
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
  await page.clock.setFixedTime(new Date('2026-11-30T16:00:00Z')); // lunes 12:00 en Venezuela
  await page.goto(BASE); await page.waitForSelector('main');
  await page.evaluate(async () => { const m = await import('./js/ejemplo.js'); const st = m.datosEjemplo(); st.ajustes.bienvenida = true; st.tramos = []; st.visitas.activo = true; st.visitas.elegido = true; localStorage.setItem('asistencia:v1', JSON.stringify(st)); });
  await page.reload(); await page.waitForSelector('main'); await esp(300);
  const toastTxt = () => page.locator('#toast').textContent();

  // --- un Excel con visitas de varios días, una repetida y una con fecha mala
  const xlsx = await page.evaluate(() => {
    const X = window.XLSX;
    const filas = [['Fecha', 'Hora', 'Tipo', 'Nombre', 'Personas', 'Observaciones'],
      ['26/11/2026', '10:00', 'Institución', 'Escuela Uno', 30, 'Con guía'], ['26/11/2026', '1:00 p.m.', 'Medio', 'Diario Dos', 4, ''],
      ['27/11/2026', '', 'Particulares', '', 6, ''], ['mañana', '', 'Medio', 'Canal Tres', 2, ''], ['01/12/2026', '9:00', 'Institución', 'Liceo Cuatro', 25, 'Próxima semana'],
      ['', '', 'Medio', 'Radio Cinco', 2, '']];
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(filas), 'Visitas');
    return Array.from(new Uint8Array(X.write(wb, { type: 'array', bookType: 'xlsx' })));
  });
  await page.click('nav >> text=Visitas'); await esp(250);
  await page.click('text=Cargar visitas desde un documento'); await esp(250);
  ok(await page.locator('h1:has-text("Cargar desde un documento")').count() === 1, 'se abre la pantalla de carga');
  await page.screenshot({ path: `${OUT}/1-elegir.png` });
  await page.setInputFiles('input[type=file]', { name: 'visitas.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(xlsx) }); await esp(600);
  ok(await page.locator('h1:has-text("Revisa antes de cargar")').count() === 1, 'muestra la vista previa y todavía no guarda nada');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).visitas.esperadas.length) === 0, 'antes de confirmar no hay nada guardado');
  ok(await page.locator('text=No entendí la fecha «mañana»').count() === 1, 'la fecha mala se marca con error');
  ok(await page.locator('text=Visitas esperadas (5)').count() === 1, '5 filas con fecha leídas');
  ok(await page.locator('text=1 nombre nuevo').count() === 1 || await page.locator('text=Se va a cargar').textContent().then(t => /4 visitas esperadas/.test(t)), 'el resumen cuenta lo marcado');
  await page.screenshot({ path: `${OUT}/2-previa.png`, fullPage: true });
  // corregir la fecha mala y desmarcar una
  await page.locator('button[data-a="imp-editar"]').nth(3).click(); await esp(250);
  await page.fill('#f-fecha', '2026-11-28'); await page.click('dialog >> button:has-text("Guardar")'); await esp(300);
  ok(await page.locator('text=No entendí la fecha').count() === 0, 'corregir la fecha quita el error');
  await page.locator('input[data-a="imp-sel"]').nth(4).uncheck(); await esp(200);   // Liceo Cuatro (próxima semana)
  await page.click('button[data-a="imp-confirmar"]'); await esp(400);
  ok(await toastTxt().then(t => /4 visitas esperadas/.test(t) && /1 nombre nuevo/.test(t)), 'se cargaron 4 esperadas y 1 nombre: ' + await toastTxt());
  const st1 = await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).visitas);
  ok(st1.esperadas.length === 4 && st1.entidades.some(e => e.nombre === 'Radio Cinco'), 'quedaron guardadas');

  // --- el día muestra lo esperado y "Llegaron" abre el registro ya lleno
  for (let i = 0; i < 4; i++) await page.click('[aria-label="Día anterior"]');
  await esp(250);
  ok(await page.locator('text=Esperadas este día (2)').count() === 1, 'el jueves 26 muestra 2 esperadas');
  await page.screenshot({ path: `${OUT}/3-dia.png`, fullPage: true });
  await page.locator('button[data-a="v-llegaron"]').first().click(); await esp(300);
  ok(await page.inputValue('#v-nombre') === 'Escuela Uno' && await page.inputValue('#v-personas') === '30', 'el registro viene con nombre y personas');
  await page.click('details:has-text("Fecha y hora")>>summary'); 
  ok(await page.inputValue('#v-fecha') === '2026-11-26' && await page.inputValue('#v-hora') === '10:00', 'y con la fecha y la hora');
  await page.fill('#v-personas', '28');
  await page.click('button:text-is("Guardar")'); await esp(400);
  ok(await page.locator('text=Escuela Uno').count() >= 1 && await page.locator('text=Esperadas este día (1)').count() === 1, 'al guardar queda registrada y sale de las esperadas');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).visitas.registros[0].personas) === 28, 'con las 28 personas corregidas');

  // --- volver a cargar el mismo archivo: todo "Ya está"
  await page.click('text=Cargar visitas desde un documento'); await esp(250);
  await page.setInputFiles('input[type=file]', { name: 'visitas.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(xlsx) }); await esp(600);
  ok(await page.locator('text=Ya está').count() >= 4, 'cargar el mismo archivo otra vez marca lo repetido');
  await page.click('button:text-is("Elegir otro archivo")'); await esp(200);

  // --- deshacer la carga
  await page.click('button[data-a="imp-deshacer"]'); await page.click('dialog >> text=Sí, deshacer'); await esp(300);
  const st2 = await page.evaluate(() => JSON.parse(localStorage.getItem('asistencia:v1')).visitas);
  ok(st2.esperadas.length === 0 && st2.registros.length === 1, 'deshacer quita las esperadas pendientes y no toca lo registrado');

  // --- un PDF con la forma de un informe
  const pdf = await page.evaluate(() => {
    const { jsPDF } = window.jspdf, d = new jsPDF();
    const l = ['Fecha  Horario  Registros  Observaciones', 'Jueves', '10:00 a.m.  14', '26/11/2026', 'Jueves', '1:00 p.m.  4  Portales', '26/11/2026', 'A. Medios (2)', '1. Canal Uno (2 acreditaciones)', '2. Diario Dos (1 acreditación)'];
    l.forEach((t, i) => d.text(t, 20, 20 + i * 8));
    return Array.from(new Uint8Array(d.output('arraybuffer')));
  });
  await page.setInputFiles('input[type=file]', { name: 'informe.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) }); await esp(1500);
  ok(await page.locator('h1:has-text("Revisa antes de cargar")').count() === 1, 'un PDF se lee en el teléfono (sin internet)');
  ok(await page.locator('text=Visitas esperadas (2)').count() === 1 && await page.locator('text=Canal Uno').count() >= 1, 'el PDF dio 2 sesiones y los nombres');
  // desde Drive o WhatsApp el archivo puede llegar sin extensión ni tipo: se reconoce por su contenido
  await page.click('button:text-is("Elegir otro archivo")'); await esp(200);
  await page.setInputFiles('input[type=file]', { name: 'documento-compartido', mimeType: '', buffer: Buffer.from(pdf) }); await esp(1500);
  ok(await page.locator('text=Visitas esperadas (2)').count() === 1, 'un PDF sin extensión también se lee');
  await page.click('button:text-is("Elegir otro archivo")'); await esp(200);
  await page.setInputFiles('input[type=file]', { name: 'archivo', mimeType: '', buffer: Buffer.from(xlsx) }); await esp(600);
  ok(await page.locator('text=Visitas esperadas (5)').count() === 1, 'un Excel sin extensión también se lee');
  await page.click('button:text-is("Elegir otro archivo")'); await esp(200);
  await page.setInputFiles('input[type=file]', { name: 'raro.bin', mimeType: '', buffer: Buffer.from([1, 2, 3, 4]) }); await esp(500);
  ok(await page.locator('text=No encontré visitas ni nombres en «raro.bin»').count() === 1, 'si no se entiende, el motivo se ve en la pantalla');
  await page.screenshot({ path: `${OUT}/4-pdf.png`, fullPage: true });
  ok(errores.length === 0, 'sin errores en consola' + (errores.length ? ': ' + errores.join(' | ') : ''));
  await browser.close();
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO BIEN');
  process.exit(fallos ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
