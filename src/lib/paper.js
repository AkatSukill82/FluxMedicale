/**
 * La mise en page commune des papiers imprimés : qui l'écrit en haut, le titre et le patient dans une carte de la couleur
 * du sujet, des rubriques, la signature, et le numéro de page. Tout reste lisible imprimé en noir et blanc.
 *
 * `say` traduit un libellé de l'app ; ce que le médecin a écrit passe par `plain` et reste tel quel.
 */
import { format } from 'date-fns';
import { tr } from '../i18n/translate.js';
import { doctorLines, INK, LINE, SOFT, TONES } from './paperTones.js';
import { autoTable, jsPDF } from './pdf.js';

export { INK, LINE, SOFT, TONES };

/** Les polices d'un PDF simple ne connaissent que l'alphabet occidental : le reste est écrit autrement, jamais perdu en carrés. */
const REPLACED = { 'μ': 'µ', '≥': '>=', '≤': '<=', '→': '->', '⁶': '6', '⁹': '9', '−': '-', '\u202f': ' ', '\u00a0': ' ', '\u2011': '-', '₂': '2', '√': 'racine ', '✓': 'oui', '\t': '  ' };
export const plain = (value) => String(value ?? '').replace(/[^\n\x20-\x7E\u00A1-\u00FF\u0152\u0153\u0160\u0161\u0178\u017D\u017E\u0192\u2013\u2014\u2018-\u201E\u2020-\u2022\u2026\u2030\u2039\u203A\u20AC\u2122]/gu, (char) => {
  if (char in REPLACED) return REPLACED[char];
  const bare = char.normalize('NFD').replace(/\p{M}/gu, '');
  return /^[\x20-\x7E]+$/.test(bare) ? bare : /\p{M}|\p{C}/u.test(char) ? '' : '?';
});
export const say = (label) => plain(tr(label));

const WHITE = [255, 255, 255];

/** La couleur que le médecin a choisie pour ses papiers. Trop claire pour être lue, elle ne sert qu'aux fonds. */
export function toneOf(hex) {
  const parts = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
  if (!parts) return null;
  const color = parts.slice(1).map((part) => parseInt(part, 16));
  const mixed = (share) => color.map((c) => Math.round(255 - (255 - c) * share));
  const light = (0.299 * color[0] + 0.587 * color[1] + 0.114 * color[2]) / 255;
  return { pale: mixed(0.05), band: mixed(0.14), edge: mixed(0.35), ink: light > 0.5 ? INK : color };
}

export const X = 18;
export const WIDTH = 174;
const TOP = 20;
const BOTTOM = 276;
const PAD = 7;
const step = (size) => size * 0.48;

/** Nom et coordonnées d'un compte de médecin, pour le haut d'une page. */
export const letterhead = (doctor) => ({ name: doctor?.full_name || '', lines: doctorLines(doctor).map(({ text, isOwn }) => (isOwn ? plain(text) : say(text))) });

export function drawImage(doc, image, x, y, maxWidth, maxHeight) {
  if (!image) return 0;
  const ratio = Math.min(maxWidth / image.width, maxHeight / image.height);
  try {
    doc.addImage(image.dataUrl, x, y, image.width * ratio, image.height * ratio);
    return image.width * ratio;
  } catch {
    return 0; // image illisible : le papier reste imprimable
  }
}

/**
 * Commence un papier, sur la page courante de `doc` ou dans un nouveau document. `finish()` écrit les pieds de page.
 *
 * @param {object} [doc]  document jsPDF déjà commencé
 * @param {object} [tone]  une valeur de TONES, ou de `toneOf`
 * @param {string} title  déjà passé par `say` ou `plain`, comme tous les textes reçus ici
 * @param {{ name: string, lines: string[] }} [from]  qui écrit : voir `letterhead`
 * @param {[string, string][]} [who]  le patient et ce qui l'identifie
 * @param {string} [footer]  en bas à gauche de chaque page
 */
export function createPaper({ doc = new jsPDF({ unit: 'mm', format: 'a4' }), tone = TONES.neutre, title, subtitle, from, logo, date = format(new Date(), 'dd/MM/yyyy'), who = [], footer = '' }) {
  doc.isVerbatim = true;
  const first = doc.getCurrentPageInfo().pageNumber;
  let y = TOP;

  const font = (size, style = 'normal', color = INK) => doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color);
  const split = (text, width, size, style) => { font(size, style); return doc.splitTextToSize(text, width); };
  const box = (x, top, width, height, { fill, line, radius = 3 } = {}) => {
    if (fill) doc.setFillColor(...fill);
    if (line) doc.setDrawColor(...line).setLineWidth(0.3);
    doc.roundedRect(x, top, width, height, radius, radius, fill && line ? 'FD' : fill ? 'F' : 'S');
  };
  const room = (height) => { if (y + height > BOTTOM) { doc.addPage(); y = TOP; } };

  /** Écrit un texte qui continue à la page suivante s'il le faut. */
  const write = (text, { size = 10.5, style = 'normal', color = INK, x = X, width = X + WIDTH - x, gap = 0, align = 'left' } = {}) => {
    if (!text) return;
    for (const line of split(text, width, size, style)) {
      room(step(size));
      // Une nouvelle page reprend la police par défaut : elle est redite à chaque ligne.
      font(size, style, color);
      doc.text(line, align === 'right' ? x + width : x, y + size * 0.34, { align });
      y += step(size);
    }
    y += gap;
  };

  /** Des libellés et leur valeur, en colonnes. Rend la hauteur prise ; `isDrawn` faux : la mesure seulement. */
  const columns = (facts, { x, top, width, perRow, isDrawn = true, size = 11, isWide = false }) => {
    let height = 0;
    for (let at = 0; at < facts.length; at += perRow) {
      const row = facts.slice(at, at + perRow);
      // `isWide` : le premier fait, un nom, a plus de place.
      // Plusieurs lignes gardent les mêmes colonnes.
      const across = facts.length > perRow ? perRow : row.length;
      const unit = width / (across + (isWide && across > 1 ? 0.5 : 0));
      let tallest = 0;
      let left = x;
      row.forEach(([label, value], i) => {
        const wide = unit * (isWide && i === 0 && across > 1 ? 1.5 : 1);
        const lines = split(value, wide - 4, size, 'bold');
        if (isDrawn) {
          font(8.5, 'normal', SOFT);
          doc.text(label, left, top + height + 3);
          font(size, 'bold');
          lines.forEach((line, n) => doc.text(line, left, top + height + 8 + n * step(size)));
        }
        tallest = Math.max(tallest, 5.5 + lines.length * step(size));
        left += wide;
      });
      height += tallest + (at + perRow < facts.length ? 3 : 0);
    }
    return height;
  };

  // En-tête : qui écrit, et quand.
  if (from?.name || logo) {
    const taken = drawImage(doc, logo, X, y, 34, 22);
    const x = taken ? X + taken + 5 : X;
    const top = y;
    write(plain(from?.name), { size: 14, style: 'bold', x, width: X + WIDTH - 34 - x, gap: 0.6 });
    (from?.lines || []).forEach((line) => write(line, { size: 9, color: SOFT, x, width: X + WIDTH - 34 - x }));
    y = Math.max(y, taken ? top + 22 : 0) + 6;
  }
  font(9.5, 'normal', SOFT);
  if (date) doc.text(date, X + WIDTH, from?.name || logo ? TOP + 4 : TOP - 4, { align: 'right' });

  // La carte du titre : le fond de couleur en haut, le patient sur du blanc en dessous.
  {
    const names = split(title, WIDTH - 2 * PAD, 17, 'bold');
    const under = subtitle ? split(subtitle, WIDTH - 2 * PAD, 10, 'normal') : [];
    const band = PAD + names.length * step(17) + under.length * step(10) + (under.length ? 1.5 : 0) + PAD - 3;
    const people = who.filter(([, value]) => value);
    const perRow = people.length === 4 ? 2 : 3;
    const inside = { x: X + PAD, width: WIDTH - 2 * PAD, perRow, isWide: true };
    const below = people.length ? columns(people, { ...inside, top: 0, isDrawn: false }) + 6 : 0;
    room(band + below);
    box(X, y, WIDTH, band + below, { fill: below ? WHITE : tone.band, line: tone.edge, radius: 4 });
    if (below) {
      box(X, y, WIDTH, band, { fill: tone.band, radius: 4 });
      doc.setFillColor(...tone.band).rect(X, y + band - 5, WIDTH, 5, 'F');
      doc.setDrawColor(...tone.edge).setLineWidth(0.3).line(X, y + band, X + WIDTH, y + band);
      box(X, y, WIDTH, band + below, { line: tone.edge, radius: 4 });
    }
    names.forEach((line, i) => { font(17, 'bold'); doc.text(line, X + PAD, y + PAD + 4.6 + i * step(17)); });
    under.forEach((line, i) => { font(10, 'normal', tone.ink); doc.text(line, X + PAD, y + PAD + 1.5 + names.length * step(17) + 3 + i * step(10)); });
    if (below) columns(people, { ...inside, top: y + band + 3.5 });
    y += band + below + 7;
  }

  const paper = {
    isNumbered: true, doc, tone, room, write, box, font, split,
    get y() { return y; },
    set y(value) { y = value; },
    space(height) { y += height; },

    section(label) {
      room(18);
      y += 2;
      write(label, { size: 12, style: 'bold', color: tone.ink, gap: 1.2 });
    },
    /** Une rubrique et le texte du médecin. Rien d'écrit : rien sur le papier. */
    note(label, text) {
      if (!String(text ?? '').trim()) return;
      paper.section(label);
      write(plain(text).trim(), { gap: 4 });
    },
    /** Des réponses courtes et leur libellé, trois par ligne. */
    facts(list, perRow = 3) {
      for (let at = 0; at < list.length; at += perRow) {
        const row = list.slice(at, at + perRow);
        const place = { x: X, width: (WIDTH * row.length) / perRow, perRow: row.length };
        room(columns(row, { ...place, top: 0, isDrawn: false }) + 4);
        y += columns(row, { ...place, top: y }) + 4;
      }
      if (list.length) y += 2;
    },
    /** Des valeurs courtes dans de petites cases, quatre par ligne. */
    tiles(values) {
      const wide = (WIDTH - 9) / 4;
      for (let at = 0; at < values.length; at += 4) {
        const row = values.slice(at, at + 4).map(([label, value]) => ({ label: split(label, wide - 7, 8.5), value: split(value, wide - 7, 12, 'bold') }));
        const height = 5 + Math.max(...row.map((tile) => tile.label.length * step(8.5) + tile.value.length * step(12))) + 1;
        room(height + 3);
        row.forEach((tile, i) => {
          const x = X + i * (wide + 3);
          box(x, y, wide, height, { fill: tone.pale });
          tile.label.forEach((line, n) => { font(8.5, 'normal', SOFT); doc.text(line, x + 3.5, y + 5.5 + n * step(8.5)); });
          tile.value.forEach((line, n) => { font(12, 'bold'); doc.text(line, x + 3.5, y + 6.8 + tile.label.length * step(8.5) + n * step(12)); });
        });
        y += height + 3;
      }
      y += 2;
    },
    /** @param {number[]} [right]  colonnes de chiffres, alignées à droite */
    table(head, body, { right = [] } = {}) {
      autoTable(doc, {
        startY: y, margin: { left: X, right: X, top: TOP, bottom: 297 - BOTTOM }, head: [head], body, theme: 'plain', rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontSize: 9.5, textColor: INK, cellPadding: { top: 2.2, bottom: 2.2, left: 3, right: 3 }, lineColor: LINE, lineWidth: { bottom: 0.2 }, valign: 'top' },
        headStyles: { fillColor: tone.pale, textColor: tone.ink, fontStyle: 'bold', fontSize: 8.5 },
        didParseCell: ({ cell, column }) => { if (right.includes(column.index)) cell.styles.halign = 'right'; },
      });
      y = doc.lastAutoTable.finalY + 6;
    },
    /** Des montants, à droite. La ligne `strong` compte le plus. */
    totals(rows, strong = rows.length - 1) {
      const wide = 88;
      const x = X + WIDTH - wide;
      room(rows.length * 6.5 + 4);
      rows.forEach(([label, value], i) => {
        const isStrong = i === strong;
        if (isStrong) box(x, y, wide, 10, { fill: tone.band });
        font(isStrong ? 11.5 : 10, isStrong ? 'bold' : 'normal', isStrong ? INK : SOFT);
        doc.text(label, x + 4, y + (isStrong ? 6.4 : 4.3));
        font(isStrong ? 11.5 : 10, isStrong ? 'bold' : 'normal');
        doc.text(value, x + wide - 4, y + (isStrong ? 6.4 : 4.3), { align: 'right' });
        y += isStrong ? 11.5 : 6.5;
      });
      y += 3;
    },
    /** La place pour signer et poser le cachet. `isLast` : en bas de la page, comme sur une ordonnance. */
    signature({ name, image, isLast = false, note }) {
      const [wide, height] = [78, 36];
      room(height + 6);
      y = isLast ? Math.max(y + 4, BOTTOM - height - 2) : y + 6;
      const x = X + WIDTH - wide;
      if (note) { font(10.5); split(note, WIDTH - wide - 8, 10.5).forEach((line, i) => doc.text(line, X, y + 5 + i * step(10.5))); }
      box(x, y, wide, height, { line: LINE });
      font(8.5, 'normal', SOFT);
      doc.text(say('Signature et cachet'), x + 4, y + 5.5);
      drawImage(doc, image, x + 4, y + 8, wide - 8, height - 17);
      if (name) { font(10, 'bold'); doc.text(split(plain(name), wide - 8, 10, 'bold')[0], x + 4, y + height - 4); }
      y += height + 4;
    },
    /** Pied de chaque page. Rend le document jsPDF. */
    finish() {
      const last = doc.getNumberOfPages();
      for (let page = first; page <= last; page += 1) {
        doc.setPage(page);
        const number = paper.isNumbered && last > first ? say(`Page ${page - first + 1} sur ${last - first + 1}`) : '';
        const lines = footer ? split(footer, WIDTH - 26, 8).slice(0, 2) : [];
        if (!number && !lines.length) continue;
        doc.setDrawColor(...LINE).setLineWidth(0.2).line(X, 283, X + WIDTH, 283);
        font(8, 'normal', SOFT);
        lines.forEach((line, i) => doc.text(line, X, 287.5 + i * 3.6));
        doc.text(number, X + WIDTH, 287.5, { align: 'right' });
      }
      return doc;
    },
  };
  return paper;
}

/**
 * Charge une image ; null si elle est inaccessible (le papier reste imprimable).
 * Par une balise image et non par `fetch`, que la page réserve à Base44 : voir scripts/csp.mjs.
 */
export async function loadImage(url) {
  if (!url) return null;
  try {
    const image = new Image();
    // Demande au serveur de fichiers le droit de relire l'image, comme le faisait `fetch`.
    image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) return null;
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width, height });
    canvas.getContext('2d').drawImage(image, 0, 0);
    return { dataUrl: canvas.toDataURL('image/png'), width, height };
  } catch {
    return null;
  }
}
