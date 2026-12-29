import { loadImage } from '@/lib/loadImage';
import { plain } from '@/lib/paper';
import { jsPDF } from '@/lib/pdf';
import { MM, pageBox } from './letterStyle';
import { letterPages, openBench, printDocument } from './render';

const VISIBLE = /^rgb\((\d+), (\d+), (\d+)\)$/;
/** [rouge, vert, bleu], ou null si la couleur est transparente. */
const colorOf = (value) => VISIBLE.exec(value)?.slice(1).map(Number) || null;
const SIDES = ['Top', 'Right', 'Bottom', 'Left'];

/** Les polices d'un PDF simple : la plus proche de celle de la lettre. */
const fontOf = ({ fontFamily, fontWeight, fontStyle }) => [
  /courier|mono/i.test(fontFamily) ? 'courier' : /times|georgia|cambria/i.test(fontFamily) ? 'times' : 'helvetica',
  [Number(fontWeight) >= 600 && 'bold', fontStyle === 'italic' && 'italic'].filter(Boolean).join('') || 'normal',
];

/** Les morceaux d'un texte, un par ligne à l'écran, avec leur place. */
function linesOf(node) {
  const range = node.ownerDocument.createRange();
  const lines = [];
  let at = 0;
  for (const char of node.data) {
    range.setStart(node, at);
    range.setEnd(node, at + char.length);
    at += char.length;
    const rect = range.getClientRects()[0];
    if (!rect?.width) continue;
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.top - rect.top) < 2) Object.assign(last, { text: last.text + char, right: rect.right });
    else lines.push({ text: char, left: rect.left, right: rect.right, top: rect.top, height: rect.height });
  }
  return lines.filter(({ text }) => text.trim());
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
/** « • », « 2. » ou « b. » : la puce n'est pas dans le texte de la page. */
function markerOf(item) {
  const type = item.ownerDocument.defaultView.getComputedStyle(item).listStyleType;
  if (type === 'none') return '';
  const list = item.parentElement;
  if (list.tagName !== 'OL') return type === 'circle' ? 'o' : '•';
  const number = item.value || (list.start || 1) + [...list.children].filter((one) => one.tagName === 'LI').indexOf(item);
  return `${type === 'lower-alpha' ? LETTERS[(number - 1) % 26] : number}.`;
}

/** Dessine une feuille déjà mise en page : chaque trait, image et ligne de texte garde sa place exacte. */
async function drawPage(doc, page) {
  const view = page.ownerDocument.defaultView;
  const origin = page.getBoundingClientRect();
  const x = (value) => (value - origin.left) / MM;
  const y = (value) => (value - origin.top) / MM;
  const ink = view.document.createElement('canvas').getContext('2d');

  const elements = [...page.querySelectorAll('*')];
  elements.forEach((element) => {
    const style = view.getComputedStyle(element);
    const fill = colorOf(style.backgroundColor);
    if (fill) [...element.getClientRects()].forEach((rect) => doc.setFillColor(...fill).rect(x(rect.left), y(rect.top), rect.width / MM, rect.height / MM, 'F'));
    const rect = element.getBoundingClientRect();
    SIDES.forEach((side) => {
      const width = parseFloat(style[`border${side}Width`]);
      const color = width && style[`border${side}Style`] !== 'none' && colorOf(style[`border${side}Color`]);
      if (!color) return;
      const [left, top, right, bottom] = { Top: [rect.left, rect.top, rect.right, rect.top], Right: [rect.right, rect.top, rect.right, rect.bottom], Bottom: [rect.left, rect.bottom, rect.right, rect.bottom], Left: [rect.left, rect.top, rect.left, rect.bottom] }[side];
      doc.setDrawColor(...color).setLineWidth(width / MM).line(x(left), y(top), x(right), y(bottom));
    });
  });

  for (const image of page.querySelectorAll('img')) {
    const rect = image.getBoundingClientRect();
    const picture = await loadImage(image.src);
    if (picture) doc.addImage(picture.dataUrl, 'PNG', x(rect.left), y(rect.top), rect.width / MM, rect.height / MM, undefined, 'FAST');
  }

  const write = (text, { left, right, top, height }, style) => {
    const size = parseFloat(style.fontSize);
    const written = plain(text).replace(/[\n\u00a0]/g, ' ');
    doc.setFont(...fontOf(style)).setFontSize((size * 72) / 96).setTextColor(...(colorOf(style.color) || [0, 0, 0]));
    ink.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ink.measureText('x');
    const base = y(top + (height * up) / (up + down));
    // La police du PDF est un peu plus large ou plus étroite : les lettres s'écartent pour finir au même endroit.
    const charSpace = right ? ((right - left) / MM - doc.getTextWidth(written)) / Math.max(1, written.length - 1) : 0;
    doc.text(written, x(left), base, { charSpace });
    return base;
  };
  const walker = view.document.createTreeWalker(page, view.NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    const style = view.getComputedStyle(parent);
    linesOf(node).forEach((line) => {
      const base = write(line.text, line, style);
      const bar = (up) => doc.setDrawColor(...(colorOf(style.color) || [0, 0, 0])).setLineWidth(0.2).line(x(line.left), base - up, x(line.right), base - up);
      if (parent.closest('u, a')) bar(-0.6);
      if (parent.closest('s')) bar((parseFloat(style.fontSize) / MM) * 0.28);
    });
  }

  page.querySelectorAll('li').forEach((item) => {
    const marker = markerOf(item);
    const first = view.document.createTreeWalker(item, view.NodeFilter.SHOW_TEXT);
    const line = marker && first.nextNode() && linesOf(first.currentNode)[0];
    if (!line) return;
    const style = view.getComputedStyle(first.currentNode.parentElement);
    doc.setFont(...fontOf(style)).setFontSize((parseFloat(style.fontSize) * 72) / 96);
    write(marker, { ...line, left: item.getBoundingClientRect().left - (doc.getTextWidth(marker) + 1.4) * MM, right: 0 }, style);
  });
}

/**
 * Le PDF d'une lettre, le même que sur le papier imprimé : il se joint à un message.
 *
 * @param {{ html: string, context: object, settings: object, title: string }} letter  `context.doctor` : voir `withPictures`
 * @returns document jsPDF
 */
export async function letterPdf({ html, context, settings, title }) {
  const { landscape } = pageBox(settings);
  const bench = openBench(pageBox(settings));
  let pages;
  try {
    pages = letterPages({ html, context, settings, bench });
  } finally {
    bench.close();
  }

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-20000px;top:0;width:1200px;height:1200px;border:0;visibility:hidden';
  try {
    await new Promise((resolve) => {
      frame.onload = resolve;
      frame.srcdoc = printDocument({ title, pages, settings });
      document.body.append(frame);
    });
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: landscape ? 'landscape' : 'portrait' });
    // La lettre est déjà dans sa langue.
    doc.isVerbatim = true;
    for (const [i, page] of [...frame.contentDocument.querySelectorAll('.page')].entries()) {
      if (i) doc.addPage('a4', landscape ? 'landscape' : 'portrait');
      await drawPage(doc, page);
    }
    doc.setProperties({ title: plain(title), creator: 'FluxMed' });
    return doc;
  } finally {
    frame.remove();
  }
}
