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
  const { createPaper, letterhead, plain, say, SOFT, TONES, WIDTH, X } = await import('../../lib/paper.js');
  const paper = createPaper({
    tone: TONES.mesure, title: say('Bilan des mesures'), from: letterhead(doctor),
    who: [[say('Patient'), plain(patientName)], [say('Né(e) le'), birthDate ? day(birthDate) : '']],
    footer: say('Valeurs mesurées ou calculées. Seul le médecin les interprète.'),
  });
  const { doc, font, box } = paper;
  const small = { size: 9, x: X + 6, width: WIDTH - 12 };

  rows.forEach((row) => {
    const hasCurve = row.lines.some((line) => line.points.length > 1);
    const entries = entriesOf(row);
    const [latest] = entries;
    paper.room(hasCurve ? 66 : 24);
    box(X, paper.y, WIDTH, 13, { fill: paper.tone.pale });
    font(12, 'bold');
    doc.text(say(row.name), X + 6, paper.y + 8.2);
    doc.text(plain(`${latest.text} ${row.unit}`.trim()), X + WIDTH - 6, paper.y + 6, { align: 'right' });
    font(8.5, 'normal', SOFT);
    doc.text(say(`le ${day(latest.date)}`), X + WIDTH - 6, paper.y + 10.4, { align: 'right' });
    paper.space(17);
    if (hasCurve) {
      drawCurve(doc, row, { x: X + 4, y: paper.y, width: WIDTH - 10, height: 28, mark });
      paper.space(37);
      if (row.lines.length > 1) paper.write(row.lines.map((line, i) => say(`${line.name} : trait ${i ? 'clair' : 'foncé'}`)).join('. '), { ...small, color: SOFT, gap: 1 });
    }
    const values = entries.slice(0, 8).map(({ date, text }) => `${day(date)} : ${text}`);
    if (values.length > 1) paper.write(plain(`${values.length < entries.length ? `${say('Dernières valeurs.')} ` : ''}${values.join('   ')}`), { ...small, gap: 1 });
    if (hasCurve && mark) {
      row.lines.forEach((line) => {
        const { before, after, change } = beforeAfter(line.points, mark);
        if (change !== null) paper.write(say(`${row.lines.length > 1 ? `${line.name}, moyenne` : 'Moyenne'} avant le ${day(mark)} : ${showNumber(Number(before.toFixed(1)))} ${row.unit} ; après : ${showNumber(Number(after.toFixed(1)))} ${row.unit}`), { ...small, gap: 1 });
      });
    }
    const { formula } = row.lines[0].latest;
    if (formula) paper.write(say(`Calcul : ${formula}`), { ...small, color: SOFT });
    paper.space(6);
  });

  paper.note(say('Conclusion du médecin'), conclusion);
  return paper.finish();
}
