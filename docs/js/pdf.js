// Reporte semanal en PDF (se genera en el teléfono, sin internet). Usa jsPDF + autoTable (carpeta vendor/).
import { hTxt, deMin, deMinSalida } from './horas.js';
import { ahora, DIAS_LARGOS, diaSemana, fechaCompleta, fechaCorta, sumarDias, ultimoDiaMes, nombreMes, rangoCorto } from './fechas.js';
import * as S from './servicios.js';

const AZUL = [31, 58, 95], GRIS = [102, 112, 133], SUAVE = [238, 241, 246], VIOLETA_BG = [236, 226, 255], AMBAR = [253, 235, 198];
const TEAL = [15, 118, 110], AZ = [36, 87, 214], VIOLETA = [116, 50, 224], ROSA = [190, 18, 60];

const NOTAS = [
  'Las horas normales son las trabajadas dentro del turno. Las extra son las posteriores al fin del turno.',
  'Encuadre (opcional, día por día): si la persona lo pide, lo trabajado fuera del turno completa las horas que faltaron dentro, como si se corriera el horario (de 14:00 a 19:00 con turno de 9:00 a 17:00 son 5 h normales). Los días encuadrados se listan abajo con las horas registradas y las encuadradas; el total del día no cambia.',
  'Las extra extra son las horas trabajadas después de las 12 a.m. (de madrugada); cuentan para el día en que se entró.',
  'Lo trabajado antes del inicio del turno no se cuenta.',
  'En los días sin turno todas las horas se cuentan como extra.',
  'El total de cada día se redondea: de 0 a 15 min se baja a la hora, de 45 a 59 min se sube. De 16 a 44 min queda exacto (marcado con *).',
];

/** Primera hoja (horizontal): una sola tabla con la asistencia de todas las personas. Una fila por persona, una columna por día;
 *  en cada celda el horario (primera entrada y última salida) y debajo las horas del día. */
function hojaTabla(doc, st, lunes) {
  const M = 10, W = 297, domingo = sumarDias(lunes, 6), t = S.tablaSemana(st, lunes);
  const org = (st.ajustes && st.ajustes.organizacion) || '', desc = (st.ajustes && st.ajustes.descripcion) || '';
  const ts = S.turnosDelDia(st, lunes), turnoTxt = ts.length ? ` · Turno ${ts[0].inicio.replace(/^0/, '')} a ${ts[0].fin.replace(/^0/, '')}` : '';
  if (org || desc) doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...GRIS).text([org, desc].filter(Boolean).join(' · '), M, 10);
  doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(...AZUL).text('Asistencia de la semana', M, 17);
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...GRIS).text(`Semana del ${fechaCompleta(lunes)} al ${fechaCompleta(domingo)}${turnoTxt}`, M, 22);
  const abre = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const textoDia = d => !d.hubo ? '-' : `${S.horarioTxt(d, '-')}\n${hTxt(d.total)}${d.porRevisar ? '*' : ''}${d.n > 1 ? `  (${d.n} tramos)` : ''}${d.encuadrado ? '  enc.' : ''}`;
  const ancho = (W - 2 * M - 34 - 24) / 7, estilos = { 0: { cellWidth: 34, fontStyle: 'bold', halign: 'left' }, 8: { cellWidth: 24, halign: 'center', fontStyle: 'bold' } };
  for (let i = 1; i <= 7; i++) estilos[i] = { cellWidth: ancho, halign: 'center' };
  doc.autoTable({
    startY: 26, margin: { left: M, right: M }, theme: 'grid', tableWidth: W - 2 * M,
    head: [['Persona', ...abre.map((n, i) => `${n}\n${fechaCorta(sumarDias(lunes, i))}`), 'Total']],
    body: t.filas.map(f => [f.emp.nombre, ...f.dias.map(textoDia), hTxt(f.total) + (f.porRevisar ? '*' : '')]),
    foot: [['Equipo', ...t.equipoDias.map(m => (m ? hTxt(m) : '-')), hTxt(t.total)]],
    styles: { fontSize: 9, cellPadding: 2, lineColor: [201, 209, 220], lineWidth: 0.2, valign: 'middle', halign: 'center', minCellHeight: 13 },
    headStyles: { fillColor: AZUL, textColor: 255 }, footStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' }, columnStyles: estilos,
    didParseCell: h => {
      if (h.section !== 'body' || h.column.index < 1 || h.column.index > 7) return;
      const d = t.filas[h.row.index].dias[h.column.index - 1];
      if (!d.hubo) { h.cell.styles.textColor = [180, 190, 200]; return; }
      if (d.sinTurno) { h.cell.styles.fillColor = VIOLETA_BG; h.cell.styles.textColor = VIOLETA; }
      else if (d.porRevisar) { h.cell.styles.fillColor = AMBAR; h.cell.styles.textColor = [146, 64, 14]; }
      else { h.cell.styles.fillColor = [236, 253, 247]; h.cell.styles.textColor = TEAL; }
    },
    didDrawCell: h => {
      if (h.section !== 'body' || h.column.index < 1 || h.column.index > 7) return;
      const d = t.filas[h.row.index].dias[h.column.index - 1];
      if (!d.hubo) return;
      let x = h.cell.x + h.cell.width - 3;
      for (const [on, col] of [[d.extraExtra, ROSA], [d.extra, AZ]]) if (on) { doc.setFillColor(...col).circle(x, h.cell.y + h.cell.height - 2.2, 0.9, 'F'); x -= 2.6; }
    },
  });
  const y = doc.lastAutoTable.finalY + 6;
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRIS);
  doc.text(doc.splitTextToSize('En cada día: arriba la primera entrada y la última salida (+1 = salió de madrugada, del día siguiente); abajo las horas del día. Punto azul: hubo horas extra. Punto rojo: hubo horas extra extra (después de las 12 a.m.). Fondo ámbar: minutos por revisar (*). Fondo violeta: día sin turno. enc. = horas encuadradas al turno (ver el detalle en la hoja siguiente): lo trabajado fuera del turno se pasó a completar las horas que faltaron dentro.', W - 2 * M), M, y);
}

export function generarPdf(st, lunes) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  hojaTabla(doc, st, lunes);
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

  const encuadres = filas.flatMap(f => S.desgloseSemana(st, f.emp.id, lunes).filter(d => d.resumen.encuadrado).map(d => ({ f, d })));
  if (encuadres.length) {
    y += 8;
    doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...AZUL).text('Encuadre de horas', M, y);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRIS).text('Primero las horas tal como se registraron; después, las horas encuadradas al turno a pedido de la persona.', M, y + 4.5);
    doc.autoTable({
      startY: y + 7, margin: { left: M, right: M }, theme: 'grid',
      head: [['', '', '', 'Registrado', '', '', 'Con encuadre', '', '', ''], ['Persona', 'Día', 'Horario', 'Normales', 'Extra', 'Extra extra', 'Normales', 'Extra', 'Extra extra', 'Pasadas al turno']],
      body: encuadres.map(({ f, d }) => { const g = d.resumen.registro, c = d.resumen.conEncuadre;
        return [f.emp.nombre, DIAS_LARGOS[diaSemana(d.fecha)] + ' ' + fechaCorta(d.fecha), d.tramos.map(t => `${deMin(t.entrada)} a ${t.salida != null ? deMinSalida(t.salida) : 's/s'}`).join('\n'),
          hTxt(g.normales), hTxt(g.extraTurno), hTxt(g.extraExtra), hTxt(c.normales), hTxt(c.extraTurno), hTxt(c.extraExtra), hTxt(d.resumen.posible)]; }),
      styles: { fontSize: 7.5, cellPadding: 1.6, lineColor: [201, 209, 220], lineWidth: 0.2, halign: 'right' },
      headStyles: { fillColor: AZUL, textColor: 255, halign: 'center' },
      columnStyles: { 0: { halign: 'left' }, 1: { halign: 'left' }, 2: { halign: 'left' } },
      didParseCell: h => { if (h.section === 'head' && h.row.index === 0) { h.cell.styles.fillColor = h.column.index >= 6 && h.column.index <= 8 ? TEAL : h.column.index >= 3 && h.column.index <= 5 ? GRIS : AZUL; }
        if (h.section === 'body' && h.column.index >= 6 && h.column.index <= 8) h.cell.styles.fillColor = [236, 253, 247]; },
    });
    y = doc.lastAutoTable.finalY;
  }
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
    const ancha = doc.internal.pageSize.getWidth(), baja = doc.internal.pageSize.getHeight() - 7, mi = i === 1 ? 10 : M;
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
