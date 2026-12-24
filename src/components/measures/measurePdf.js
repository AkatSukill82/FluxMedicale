import { format, parseISO } from 'date-fns';
import { scaleFor } from '../lab/labData.js';
import { tr } from '../../i18n/translate.js';
import { showNumber } from './measures.js';
import { beforeAfter, entriesOf } from './measureSeries.js';

/** Les polices standard du PDF n'ont pas tous les signes : on les remplace plutôt que de les perdre. */
export const plainPdf = (text) => String(tr(text) ?? '').replace(/[\u202f\u00a0]/g, ' ').replace(/[−–]/g, '-').replace(/√/g, 'racine ').replace(/₂/g, '2').replace(/≥/g, 'au moins ').replace(/≤/g, 'au plus ');
const day = (date) => format(parseISO(date), 'dd/MM/yyyy');
const time = (date) => new Date(date).getTime();
const INKS = [[45, 35, 66], [58, 153, 166]];

function drawCurve(doc, row, { x, y, width, height, mark }) {
  const points = row.lines.flatMap((line) => line.points);
  const ticks = scaleFor(points.map((p) => p.number), 3);
  const times = points.map((p) => time(p.date));
  const [start, end] = [Math.min(...times), Math.max(...times)];
  const px = (date) => x + 14 + ((time(date) - start) / (end - start || 1)) * (width - 18);
  const py = (value) => y + height - ((value - ticks[0]) / (ticks.at(-1) - ticks[0])) * height;
  doc.setFontSize(8).setTextColor(110);
  ticks.forEach((tick) => {
    doc.setDrawColor(222).setLineWidth(0.2).line(x + 12, py(tick), x + width, py(tick));
    doc.text(plainPdf(showNumber(tick)), x + 10, py(tick) + 1, { align: 'right' });
  });
  doc.text(day(new Date(start).toISOString()), x + 14, y + height + 4.5);
  doc.text(day(new Date(end).toISOString()), x + width, y + height + 4.5, { align: 'right' });
  if (mark && time(mark) > start && time(mark) < end) {
    doc.setDrawColor(90).setLineWidth(0.3).setLineDashPattern([1, 1], 0).line(px(mark), y - 2, px(mark), y + height).setLineDashPattern([], 0);
    doc.text(day(mark), px(mark) + 1, y - 0.5);
  }
  row.lines.forEach((line, index) => {
    doc.setDrawColor(...INKS[index]).setFillColor(...INKS[index]).setLineWidth(0.6);
    line.points.forEach((p, i) => {
      if (i) doc.line(px(line.points[i - 1].date), py(line.points[i - 1].number), px(p.date), py(p.number));
      doc.circle(px(p.date), py(p.number), 0.9, 'F');
    });
  });
}

/** Bilan des mesures à remettre au patient. Des chiffres et des courbes ; la conclusion est celle du médecin. */
export async function measureReport({ rows, mark, conclusion, patientName, birthDate, doctor }) {
  const { jsPDF } = await import('@/lib/pdf');
  const doc = new jsPDF();
  const [left, right, bottom] = [18, 192, 280];
  let y = 20;
  const room = (needed) => { if (y + needed > bottom) { doc.addPage(); y = 20; } };
  const write = (text, { size = 10, bold = false, gap = 5, color = 0 } = {}) => {
    if (!text) return;
    doc.setFontSize(size).setFont('helvetica', bold ? 'bold' : 'normal').setTextColor(color);
    doc.splitTextToSize(plainPdf(text), right - left).forEach((line) => { room(gap); doc.setFontSize(size).setFont('helvetica', bold ? 'bold' : 'normal').setTextColor(color).text(line, left, y); y += gap; });
  };

  write(doctor?.full_name, { size: 13, bold: true, gap: 6 });
  write(doctor?.numero_inami && `N° INAMI : ${doctor.numero_inami}`);
  write(doctor?.adresse_cabinet);
  y += 6;
  write('Bilan des mesures', { size: 17, bold: true, gap: 8 });
  write(`${patientName}${birthDate ? `, né(e) le ${day(birthDate)}` : ''}`, { size: 11, gap: 5.5 });
  write(`Établi le ${format(new Date(), 'dd/MM/yyyy')}`, { size: 11, gap: 5.5 });
  y += 5;

  rows.forEach((row) => {
    const hasCurve = row.lines.some((line) => line.points.length > 1);
    room(hasCurve ? 62 : 20);
    const entries = entriesOf(row);
    const [latest] = entries;
    doc.setDrawColor(222).setLineWidth(0.2).line(left, y - 4, right, y - 4);
    doc.setFontSize(12).setFont('helvetica', 'bold').setTextColor(0).text(plainPdf(row.name), left, y + 2);
    doc.text(plainPdf(`${latest.text} ${row.unit}`.trim()), right, y + 2, { align: 'right' });
    doc.setFontSize(9).setFont('helvetica', 'normal').setTextColor(110).text(`le ${day(latest.date)}`, right, y + 7, { align: 'right' });
    y += 11;
    if (hasCurve) {
      drawCurve(doc, row, { x: left, y, width: right - left, height: 28, mark });
      y += 38;
      if (row.lines.length > 1) write(row.lines.map((line, i) => `${line.name} : trait ${i ? 'clair' : 'foncé'}`).join('. '), { size: 9, gap: 4.5, color: 110 });
    }
    const values = entries.slice(0, 8).map(({ date, text }) => `${day(date)} : ${text}`);
    if (values.length > 1) write(`${values.length < entries.length ? 'Dernières valeurs. ' : ''}${values.join('   ')}`, { size: 9, gap: 4.5 });
    if (hasCurve && mark) {
      row.lines.forEach((line) => {
        const { before, after, change } = beforeAfter(line.points, mark);
        if (change !== null) write(`${row.lines.length > 1 ? `${line.name}, moyenne` : 'Moyenne'} avant le ${day(mark)} : ${showNumber(Number(before.toFixed(1)))} ${row.unit} ; après : ${showNumber(Number(after.toFixed(1)))} ${row.unit}`, { size: 9, gap: 4.5 });
      });
    }
    const { formula } = row.lines[0].latest;
    if (formula) write(`Calcul : ${formula}`, { size: 9, gap: 4.5, color: 110 });
    y += 6;
  });

  if (conclusion?.trim()) {
    room(20);
    write('Conclusion du médecin', { size: 12, bold: true, gap: 6 });
    write(conclusion.trim(), { size: 11, gap: 5.5 });
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page).setFontSize(8).setFont('helvetica', 'normal').setTextColor(130);
    doc.text('Valeurs mesurées ou calculées. Seul le médecin les interprète.', left, 290);
    doc.text(`${page} / ${pages}`, right, 290, { align: 'right' });
  }
  return doc;
}
