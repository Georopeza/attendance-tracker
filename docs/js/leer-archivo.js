// Lee un archivo elegido en el teléfono (PDF, Excel, CSV o texto) y lo entrega como piezas para revisar.
// Todo ocurre en el teléfono: el archivo no sale de él.
import { leerTabla, leerTexto } from './visitas-importar.js';

/** Agrupa los pedazos de texto de una página por renglón (misma altura) y los ordena de izquierda a derecha. */
export function renglonesDePagina(items) {
  const filas = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const y = Math.round(it.transform[5]);
    let r = filas.find(x => Math.abs(x.y - y) <= 3);
    if (!r) { r = { y, it: [] }; filas.push(r); }
    r.it.push({ x: it.transform[4], s: it.str });
  }
  filas.sort((a, b) => b.y - a.y);
  return filas.map(r => r.it.sort((a, b) => a.x - b.x).map(i => i.s).join(' | '));
}

export async function textoDePdf(datos, pdfjs) {
  const doc = await pdfjs.getDocument({ data: datos, isEvalSupported: false }).promise;
  const lineas = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    lineas.push(...renglonesDePagina(tc.items));
  }
  return lineas.join('\n');
}

/** Separa un CSV en filas de celdas (coma o punto y coma, con comillas). */
export function filasDeCsv(texto) {
  texto = String(texto).replace(/^﻿/, '');
  const primera = texto.split(/\r?\n/, 1)[0] || '';
  const sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ';' : (primera.includes('\t') ? '\t' : ',');
  const filas = []; let fila = [], cel = '', q = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (q) { if (c === '"') { if (texto[i + 1] === '"') { cel += '"'; i++; } else q = false; } else cel += c; }
    else if (c === '"') q = true;
    else if (c === sep) { fila.push(cel); cel = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && texto[i + 1] === '\n') i++; fila.push(cel); filas.push(fila); fila = []; cel = ''; }
    else cel += c;
  }
  if (cel !== '' || fila.length) { fila.push(cel); filas.push(fila); }
  return filas;
}

/** archivo: un File del navegador. Devuelve { piezas, avisos }. */
export async function leerArchivo(archivo) {
  const nombre = archivo.name.toLowerCase();
  if (nombre.endsWith('.pdf') || archivo.type === 'application/pdf') {
    const pdfjs = await import('../vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
    return leerTexto(await textoDePdf(new Uint8Array(await archivo.arrayBuffer()), pdfjs));
  }
  if (/\.(xlsx|xlsm|xls|ods)$/.test(nombre)) {
    const X = window.XLSX; if (!X) throw new Error('No se cargó el lector de Excel.');
    const libro = X.read(new Uint8Array(await archivo.arrayBuffer()), { type: 'array' });
    const piezas = [], avisos = [];
    for (const hoja of libro.SheetNames) {
      const filas = X.utils.sheet_to_json(libro.Sheets[hoja], { header: 1, raw: true, defval: '' });
      const r = leerTabla(filas);
      piezas.push(...r.piezas);
      if (!r.piezas.length && libro.SheetNames.length === 1) avisos.push(...r.avisos);
    }
    if (!piezas.length && !avisos.length) avisos.push('Ninguna hoja tiene encabezados como Fecha, Hora, Nombre, Personas.');
    return { piezas, avisos };
  }
  const texto = await archivo.text();
  if (nombre.endsWith('.csv')) return leerTabla(filasDeCsv(texto));
  return leerTexto(texto);
}
