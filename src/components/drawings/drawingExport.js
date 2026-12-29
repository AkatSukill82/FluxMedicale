import { tr } from '../../i18n/translate.js';
import { COLORS, marksOf, readPoints, strokesOf } from './drawing.js';
import { modelOf } from './models.js';

/** Un dessin hors de l'écran : tracé dans un PDF, ou écrit en SVG dans une page à imprimer. */

const colorOf = (key) => (COLORS[key] || COLORS.noir)[1];
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const linesOf = (drawing) => [
  ...modelOf(drawing.modele).lines.map(({ points, fine }) => ({ points, color: fine ? '#A9A4B8' : '#504B5F', width: fine ? 1 : 1.5 })),
  ...strokesOf(drawing).map(({ couleur, points }) => ({ points: readPoints(points), color: colorOf(couleur), width: 2.6 })),
].filter(({ points }) => points.length > 1);

/** Taille du dessin dans un cadre, en gardant ses proportions. */
export function sizeIn(drawing, maxWidth, maxHeight) {
  const { width, height } = modelOf(drawing.modele);
  const scale = Math.min(maxWidth / width, maxHeight / height);
  return { scale, width: width * scale, height: height * scale };
}

/** Trace le dessin dans un document jsPDF, en millimètres. */
export function drawOnPaper(doc, drawing, x, y, maxWidth, maxHeight) {
  const { scale, width, height } = sizeIn(drawing, maxWidth, maxHeight);
  const place = ([px, py]) => [x + px * scale, y + py * scale];
  doc.setLineCap('round').setLineJoin('round');
  doc.setDrawColor(227, 224, 233).setLineWidth(0.2).roundedRect(x, y, width, height, 1.5, 1.5, 'S');
  linesOf(drawing).forEach(({ points, color, width: thickness }) => {
    const [first, ...others] = points;
    const steps = others.map(([px, py], i) => [(px - points[i][0]) * scale, (py - points[i][1]) * scale]);
    doc.setDrawColor(...rgb(color)).setLineWidth(thickness * scale).lines(steps, ...place(first));
  });
  // Une police se compte en points : un millimètre en vaut 2,83.
  const size = Math.max(6, 11 * scale * 2.83);
  doc.setFont('helvetica', 'normal').setFontSize(size).setTextColor(100, 95, 115);
  modelOf(drawing.modele).texts.forEach(({ x: px, y: py, text, anchor }) => doc.text(tr(text), ...place([px, py]), { align: { end: 'right', middle: 'center' }[anchor] || 'left' }));
  marksOf(drawing).forEach(({ x: px, y: py, number }) => {
    const [cx, cy] = place([px, py]);
    const radius = Math.max(1.6, 8.5 * scale);
    doc.setFillColor(33, 29, 48).setDrawColor(255, 255, 255).setLineWidth(0.25).circle(cx, cy, radius, 'FD');
    doc.setFont('helvetica', 'bold').setFontSize(radius * 3.6).setTextColor(255, 255, 255).text(String(number), cx, cy + radius * 0.44, { align: 'center' });
  });
  doc.setLineCap('butt').setLineJoin('miter');
  return { width, height };
}

const escape = (text) => String(text).replace(/[&<>"]/g, (sign) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[sign]));

/** Le dessin en SVG. Rien de ce que le médecin a écrit n'y entre : ses mots sont dans la légende. */
export function drawingSvg(drawing) {
  const { width, height, texts } = modelOf(drawing.modele);
  const number = (value) => Math.round(Number(value) * 10) / 10 || 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="max-width:100%;height:auto">${[
    ...linesOf(drawing).map(({ points, color, width: thickness }) => `<path d="M${points.map((point) => point.map(number).join(' ')).join('L')}" fill="none" stroke="${color}" stroke-width="${thickness}" stroke-linecap="round" stroke-linejoin="round"/>`),
    ...texts.map(({ x, y, text, anchor }) => `<text x="${x}" y="${y}" text-anchor="${anchor || 'start'}" font-size="11" fill="#645F73">${escape(tr(text))}</text>`),
    ...marksOf(drawing).map(({ x, y, number: rank }) => `<circle cx="${number(x)}" cy="${number(y)}" r="8.5" fill="#211D30"/><text x="${number(x)}" y="${number(y + 3.8)}" text-anchor="middle" font-size="11" font-weight="600" fill="#FFFFFF">${rank}</text>`),
  ].join('')}</svg>`;
}
