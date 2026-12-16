// Reporte semanal en PDF (se genera en el teléfono, sin internet). Usa jsPDF + autoTable (carpeta vendor/).
import { hTxt, deMin, deMinSalida } from './horas.js';
import { ahora, DIAS_LARGOS, diaSemana, fechaCompleta, fechaCorta, sumarDias, ultimoDiaMes, nombreMes, rangoCorto } from './fechas.js';
import * as S from './servicios.js';

const AZUL = [31, 58, 95], GRIS = [102, 112, 133], SUAVE = [238, 241, 246], VIOLETA_BG = [236, 226, 255], AMBAR = [253, 235, 198];
const TEAL = [15, 118, 110], AZ = [36, 87, 214], VIOLETA = [116, 50, 224], ROSA = [190, 18, 60];

const NOTAS = [
  'Las horas normales son las trabajadas dentro del turno. Las extra son las posteriores al fin del turno.',
  'Encuadre al turno (automático, ver las dos primeras hojas): lo trabajado fuera del turno se pasa a completar las horas que faltaron dentro, como si se corriera el horario. Los totales de esta hoja ya lo incluyen; el total del día no cambia.',
  'Las extra extra son las horas trabajadas después de las 12 a.m. (de madrugada); cuentan para el día en que se entró.',
  'Lo trabajado antes del inicio del turno no se cuenta.',
  'En los días sin turno todas las horas se cuentan como extra.',
  'El total de cada día se redondea: de 0 a 15 min se baja a la hora, de 45 a 59 min se sube. De 16 a 44 min queda exacto (marcado con *).',
];

/** Hojas horizontales con la asistencia de todas las personas en una sola tabla: una fila por persona, una columna por día.
 *  modo 'registrado' (hoja 1): el horario y las horas dentro y fuera del turno tal como se marcaron.
 *  modo 'encuadre' (hoja 2): las horas que rigen después de pasar al turno las horas de fuera que sirven para completarlo. */
function hojaTabla(doc, st, lunes, modo) {
  const enc = modo === 'encuadre', M = 10, W = 297, domingo = sumarDias(lunes, 6), t = S.tablaSemana(st, lunes);
  const org = (st.ajustes && st.ajustes.organizacion) || '', desc = (st.ajustes && st.ajustes.descripcion) || '';
  const ts = S.turnosDelDia(st, lunes), turnoTxt = ts.length ? ` · Turno ${ts[0].inicio.replace(/^0/, '')} a ${ts[0].fin.replace(/^0/, '')}` : '';
  if (org || desc) doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...GRIS).text([org, desc].filter(Boolean).join(' · '), M, 10);
  doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(...AZUL).text(enc ? '2. Con encuadre al turno' : '1. Horas registradas', M, 17);
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...GRIS).text(`Semana del ${fechaCompleta(lunes)} al ${fechaCompleta(domingo)}${turnoTxt}`, M, 22);
  const abre = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const textoDia = d => {
    if (!d.hubo) return '-';
    if (!enc) return `${S.horarioTxt(d, '-')}\n${d.sinTurno ? `${hTxt(d.sinTurnoMin)} sin turno` : `${hTxt(d.dentro)} dentro${d.fuera ? `\n${hTxt(d.fuera)} fuera` : ''}`}${d.n > 1 ? `\n(${d.n} tramos)` : ''}${d.porRevisar ? ' *' : ''}`;
    if (d.sinTurno) return `${hTxt(d.sinTurnoMin)}\nsin turno${d.porRevisar ? ' *' : ''}`;
    return `${hTxt(d.normales)}${d.extraMin ? `\n+${hTxt(d.extraMin)} extra` : ''}${d.extraExtraMin ? `\n+${hTxt(d.extraExtraMin)} extra extra` : ''}${d.movidas ? `\npasó ${hTxt(d.movidas)} al turno` : ''}${d.porRevisar ? ' *' : ''}`;
  };
  const totalTxt = f => `${hTxt(f.total)}${f.porRevisar ? '*' : ''}\n` + (enc ? `${hTxt(f.normales)} normales${f.extraMin ? `\n${hTxt(f.extraMin)} extra` : ''}${f.extraExtraMin ? `\n${hTxt(f.extraExtraMin)} extra extra` : ''}` : `${hTxt(f.dentro)} dentro${f.fuera ? `\n${hTxt(f.fuera)} fuera` : ''}`);
  const ancho = (W - 2 * M - 34 - 30) / 7, estilos = { 0: { cellWidth: 34, fontStyle: 'bold', halign: 'left' }, 8: { cellWidth: 30, halign: 'center', fontStyle: 'bold' } };
  for (let i = 1; i <= 7; i++) estilos[i] = { cellWidth: ancho, halign: 'center' };
  doc.autoTable({
    startY: 26, margin: { left: M, right: M }, theme: 'grid', tableWidth: W - 2 * M,
    head: [['Persona', ...abre.map((n, i) => `${n}\n${fechaCorta(sumarDias(lunes, i))}`), 'Total']],
    body: t.filas.map(f => [f.emp.nombre, ...f.dias.map(textoDia), totalTxt(f)]),
    foot: [['Equipo', ...t.equipoDias.map(m => (m ? hTxt(m) : '-')), hTxt(t.total)]],
    styles: { fontSize: 8, cellPadding: 1.6, lineColor: [201, 209, 220], lineWidth: 0.2, valign: 'middle', halign: 'center', minCellHeight: 14 },
    headStyles: { fillColor: AZUL, textColor: 255 }, footStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' }, columnStyles: estilos,
    didParseCell: h => {
      if (h.section !== 'body' || h.column.index < 1 || h.column.index > 7) return;
      const d = t.filas[h.row.index].dias[h.column.index - 1];
      if (!d.hubo) { h.cell.styles.textColor = [180, 190, 200]; return; }
      if (d.sinTurno) { h.cell.styles.fillColor = VIOLETA_BG; h.cell.styles.textColor = VIOLETA; }
      else if (d.porRevisar) { h.cell.styles.fillColor = AMBAR; h.cell.styles.textColor = [146, 64, 14]; }
      else { h.cell.styles.fillColor = [236, 253, 247]; h.cell.styles.textColor = TEAL; }
    },
  });
  const y = doc.lastAutoTable.finalY + 6;
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRIS);
  const nota = enc
    ? (t.auto ? `Encuadre automático: a quien trabajó fuera de su turno sin completar el de adentro, esas horas se le pasan a completarlo (de 14:00 a 19:00 con turno de 9:00 a 17:00 son 5 h normales). Solo lo que sobra después de cumplir el turno es extra (hasta las 12 a.m.) o extra extra (después). ${t.movidas ? `Esta semana se pasaron ${hTxt(t.movidas)} en total.` : 'Esta semana no hubo horas que pasar.'} El total del día no cambia.` : 'El encuadre automático está apagado: las horas quedan como se registraron.')
    : '+1 = salió de madrugada (día siguiente). "Dentro": horas trabajadas dentro del turno. "Fuera": horas trabajadas después del fin del turno (las de madrugada cuentan como extra extra). Lo trabajado antes del inicio del turno no se cuenta. Fondo ámbar y *: minutos por revisar. Fondo violeta: día sin turno.';
  doc.text(doc.splitTextToSize(nota, W - 2 * M), M, y);
}

export function generarPdf(st, lunes) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  hojaTabla(doc, st, lunes, 'registrado');
  doc.addPage('a4', 'landscape');
  hojaTabla(doc, st, lunes, 'encuadre');
  doc.addPage('a4', 'portrait');
  const M = 15, ANCHO = 210 - 2 * M, ALTO = 297;
  const { filas } = S.resumenSemana(st, lunes);
  const domingo = sumarDias(lunes, 6), ts = S.turnosDelDia(st, lunes);
  const turnoTxt = ts.length ? `Turno ${ts[0].inicio.replace(/^0/, '')} a ${ts[0].fin.replace(/^0/, '')}` : 'Sin turno definido';
  const a = ahora(), generado = `${fechaCompleta(a.fecha)} ${deMin(a.min)}`;

  const org = (st.ajustes && st.ajustes.organizacion) || '';
  const desc = (st.ajustes && st.ajustes.descripcion) || '';
  if (org || desc) doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...GRIS).text(doc.splitTextToSize([org, desc].filter(Boolean).join(' · '), ANCHO)[0], M, 13);
  doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(...AZUL).text('Resumen semanal de horas', M, 21);
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...GRIS).text(`Semana del ${fechaCompleta(lunes)} al ${fechaCompleta(domingo)} · ${turnoTxt}`, M, 27);

  const sum = c => filas.reduce((s, f) => s + f[c], 0);
  doc.autoTable({
    startY: 32, margin: { left: M, right: M }, theme: 'grid',
    head: [['Persona', 'Días', 'Normales', 'Extra tras turno', 'Extra extra', 'Extra día sin turno', 'Total']],
    body: filas.map(f => [f.emp.nombre, String(f.dias), hTxt(f.normales), hTxt(f.extraTurno), hTxt(f.extraExtra), hTxt(f.extraSinTurno), hTxt(f.total) + (f.porRevisar ? '*' : '')]),
    foot: [['Total del equipo', String(sum('dias')), hTxt(sum('normales')), hTxt(sum('extraTurno')), hTxt(sum('extraExtra')), hTxt(sum('extraSinTurno')), hTxt(sum('total'))]],
    styles: { fontSize: 9, cellPadding: 2.2, lineColor: [201, 209, 220], lineWidth: 0.2 },
    headStyles: { fillColor: AZUL, textColor: 255, halign: 'center' }, footStyles: { fillColor: SUAVE, textColor: 0, fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right', textColor: TEAL }, 3: { halign: 'right', textColor: AZ }, 4: { halign: 'right', textColor: ROSA }, 5: { halign: 'right', textColor: VIOLETA }, 6: { halign: 'right', fontStyle: 'bold' } },
    didParseCell: h => { if (h.section === 'foot' && h.column.index >= 1) h.cell.styles.halign = 'right'; },
  });
  let y = doc.lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...GRIS).text('Criterios', M, y);
  doc.setFont('helvetica', 'normal');
  for (const n of NOTAS) { y += 4; const ls = doc.splitTextToSize('• ' + n, ANCHO); doc.text(ls, M, y); y += (ls.length - 1) * 3.5; }

  y += 10;
  if (y > ALTO - 60) { doc.addPage(); y = 18; }
  doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...AZUL).text('Detalle por persona', M, y);
  y += 4;
  for (const f of filas) {
    const dias = S.desgloseSemana(st, f.emp.id, lunes);
    const alto = 12 + (dias.length + 2) * 7.5;
    if (y + alto > ALTO - 22) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...AZUL).text(f.emp.nombre, M, y + 4);
    const cuerpo = dias.map(d => {
      const r = d.resumen, hubo = d.tramos.length > 0, nombre = DIAS_LARGOS[diaSemana(d.fecha)] + (d.sinTurno ? ' (sin turno)' : '');
      if (!hubo) return [nombre, fechaCorta(d.fecha), 'No asistió', '', '', '', '', ''];
      return [nombre, fechaCorta(d.fecha), d.tramos.map(t => `${deMin(t.entrada)} a ${t.salida != null ? deMinSalida(t.salida) : 'sin salida'}`).join('\n'),
        hTxt(r.normales), hTxt(r.extraTurno), hTxt(r.extraExtra), hTxt(r.extraSinTurno), hTxt(r.total) + (r.porRevisar ? '*' : '')];
    });
    doc.autoTable({
      startY: y + 7, margin: { left: M, right: M }, theme: 'grid', head: [['Día', 'Fecha', 'Entrada / Salida', 'Normales', 'Extra', 'Extra extra', 'Extra s/ turno', 'Total del día']], body: cuerpo,
      foot: [['Total de la semana', '', `${f.dias} ${f.dias === 1 ? 'día asistido' : 'días asistidos'}`, hTxt(f.normales), hTxt(f.extraTurno), hTxt(f.extraExtra), hTxt(f.extraSinTurno), hTxt(f.total)]],
      styles: { fontSize: 8.5, cellPadding: 1.8, lineColor: [201, 209, 220], lineWidth: 0.2, valign: 'middle' },
      headStyles: { fillColor: AZUL, textColor: 255, fontSize: 8 }, footStyles: { fillColor: SUAVE, textColor: 0, fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 36 }, 1: { cellWidth: 13 }, 2: { cellWidth: 38 }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right', fontStyle: 'bold' } },
      didParseCell: h => {
        if (h.section === 'foot' && h.column.index >= 3) h.cell.styles.halign = 'right';
        if (h.section !== 'body') return;
        const d = dias[h.row.index];
        if (!d.tramos.length) h.cell.styles.textColor = [152, 162, 179];
        else if (d.sinTurno) h.cell.styles.fillColor = VIOLETA_BG;
        if (d.resumen.porRevisar && h.column.index === 7) h.cell.styles.fillColor = AMBAR;
      },
    });
    y = doc.lastAutoTable.finalY + 8;
  }
  if (y + 40 > ALTO - 20) { doc.addPage(); y = 20; }
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRIS).text('* Minutos entre 16 y 44 sin redondear: la coordinación decide cómo contarlos.', M, y);
  y += 22;
  doc.setDrawColor(120).line(M, y, M + 70, y).line(M + 95, y, M + 165, y);
  doc.text('Responsable', M, y + 5); doc.text('Fecha de entrega', M + 95, y + 5);

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i).setFontSize(7.5).setTextColor(...GRIS);
    const ancha = doc.internal.pageSize.getWidth(), baja = doc.internal.pageSize.getHeight() - 7, mi = i <= 2 ? 10 : M;
    doc.text(`${org || 'Control de asistencia'} · Semana del ${fechaCompleta(lunes)} al ${fechaCompleta(domingo)} · Generado el ${generado}`, mi, baja);
    doc.text(`Página ${i} de ${n}`, ancha - mi, baja, { align: 'right' });
  }
  return { blob: doc.output('blob'), nombre: `horas-semana-${lunes}.pdf` };
}

export function generarPdfMes(st, mes) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const M = 15, ANCHO = 210 - 2 * M, ALTO = 297, fin = ultimoDiaMes(mes);
  const { filas } = S.resumenMes(st, mes);
  const a = ahora(), generado = `${fechaCompleta(a.fecha)} ${deMin(a.min)}`;
  const org = (st.ajustes && st.ajustes.organizacion) || '', desc = (st.ajustes && st.ajustes.descripcion) || '';
  if (org || desc) doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...GRIS).text(doc.splitTextToSize([org, desc].filter(Boolean).join(' · '), ANCHO)[0], M, 13);
  doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(...AZUL).text('Resumen mensual de horas', M, 21);
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...GRIS).text(`Mes de ${nombreMes(mes)} · del ${fechaCompleta(mes)} al ${fechaCompleta(fin)}`, M, 27);

  const sum = c => filas.reduce((s, f) => s + f[c], 0);
  doc.autoTable({
    startY: 32, margin: { left: M, right: M }, theme: 'grid',
    head: [['Persona', 'Días', 'Normales', 'Extra tras turno', 'Extra extra', 'Extra día sin turno', 'Total']],
    body: filas.map(f => [f.emp.nombre, String(f.dias), hTxt(f.normales), hTxt(f.extraTurno), hTxt(f.extraExtra), hTxt(f.extraSinTurno), hTxt(f.total) + (f.porRevisar ? '*' : '')]),
    foot: [['Total del equipo', String(sum('dias')), hTxt(sum('normales')), hTxt(sum('extraTurno')), hTxt(sum('extraExtra')), hTxt(sum('extraSinTurno')), hTxt(sum('total'))]],
    styles: { fontSize: 9, cellPadding: 2.2, lineColor: [201, 209, 220], lineWidth: 0.2 },
    headStyles: { fillColor: AZUL, textColor: 255, halign: 'center' }, footStyles: { fillColor: SUAVE, textColor: 0, fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right', textColor: TEAL }, 3: { halign: 'right', textColor: AZ }, 4: { halign: 'right', textColor: ROSA }, 5: { halign: 'right', textColor: VIOLETA }, 6: { halign: 'right', fontStyle: 'bold' } },
    didParseCell: h => { if (h.section === 'foot' && h.column.index >= 1) h.cell.styles.halign = 'right'; },
  });
  let y = doc.lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...GRIS).text('Criterios', M, y);
  doc.setFont('helvetica', 'normal');
  const notas = [...NOTAS, 'Se suman los días del mes, del 1 al último. Una semana que cruza dos meses se reparte según la fecha de cada día.'];
  for (const n of notas) { y += 4; doc.text(doc.splitTextToSize('• ' + n, ANCHO), M, y); if (n.length > 120) y += 3.5; }

  y += 10;
  doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...AZUL).text('Detalle por persona, semana por semana', M, y);
  y += 4;
  for (const f of filas) {
    const semanas = S.semanasDelMes(st, f.emp.id, mes).filter(w => w.dias > 0);
    if (y + 12 + (semanas.length + 2) * 7.5 > ALTO - 22) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...AZUL).text(f.emp.nombre, M, y + 4);
    doc.autoTable({
      startY: y + 7, margin: { left: M, right: M }, theme: 'grid',
      head: [['Semana', 'Días', 'Normales', 'Extra tras turno', 'Extra extra', 'Extra sin turno', 'Total']],
      body: semanas.length ? semanas.map(w => [`${rangoCorto(w.desde, w.hasta)}${w.completa ? '' : ' (parcial)'}`, String(w.dias), hTxt(w.normales), hTxt(w.extraTurno), hTxt(w.extraExtra), hTxt(w.extraSinTurno), hTxt(w.total) + (w.porRevisar ? '*' : '')]) : [['Sin asistencia en el mes', '', '', '', '', '', '']],
      foot: [['Total del mes', String(f.dias), hTxt(f.normales), hTxt(f.extraTurno), hTxt(f.extraExtra), hTxt(f.extraSinTurno), hTxt(f.total)]],
      styles: { fontSize: 8.5, cellPadding: 1.8, lineColor: [201, 209, 220], lineWidth: 0.2 },
      headStyles: { fillColor: AZUL, textColor: 255, fontSize: 8 }, footStyles: { fillColor: SUAVE, textColor: 0, fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 52 }, 1: { halign: 'right', cellWidth: 12 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right', fontStyle: 'bold' } },
      didParseCell: h => { if (h.section === 'foot' && h.column.index >= 1) h.cell.styles.halign = 'right'; },
    });
    y = doc.lastAutoTable.finalY + 8;
  }
  if (y + 40 > ALTO - 20) { doc.addPage(); y = 20; }
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRIS).text('* Hay días con minutos entre 16 y 44 sin redondear: la coordinación decide cómo contarlos.', M, y);
  y += 22;
  doc.setDrawColor(120).line(M, y, M + 70, y).line(M + 95, y, M + 165, y);
  doc.text('Responsable', M, y + 5); doc.text('Fecha de entrega', M + 95, y + 5);
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i).setFontSize(7.5).setTextColor(...GRIS);
    doc.text(`${org || 'Control de asistencia'} · ${nombreMes(mes)} · Generado el ${generado}`, M, 290);
    doc.text(`Página ${i} de ${n}`, 210 - M, 290, { align: 'right' });
  }
  return { blob: doc.output('blob'), nombre: `horas-mes-${mes.slice(0, 7)}.pdf` };
}

export function descargarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function descargarPdf(st, lunes) { const { blob, nombre } = generarPdf(st, lunes); descargarBlob(blob, nombre); }

/** Abre la hoja de compartir del teléfono (WhatsApp, correo...). Si no existe, descarga el archivo. */
export async function compartirBlob(blob, nombre, titulo) {
  const file = new File([blob], nombre, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: titulo }); return 'compartido'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelado'; }
  }
  descargarBlob(blob, nombre);
  return 'descargado';
}
export const descargarPdfMes = (st, mes) => { const { blob, nombre } = generarPdfMes(st, mes); descargarBlob(blob, nombre); };
export const compartirPdfMes = async (st, mes) => { const { blob, nombre } = generarPdfMes(st, mes); return compartirBlob(blob, nombre, 'Resumen mensual de horas'); };
export const compartirPdf = async (st, lunes) => { const { blob, nombre } = generarPdf(st, lunes); return compartirBlob(blob, nombre, 'Resumen semanal de horas'); };
export const compartirArchivo = (texto, nombre, tipo, titulo) => compartirBlob(new Blob([texto], { type: tipo }), nombre, titulo);
