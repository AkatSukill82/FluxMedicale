/**
 * Lit les trois PDF du thésaurus de l'ANSM et rend ce qu'ils contiennent, sans
 * rien interpréter : protagonistes, couples, index des substances et des classes.
 */
import { readFileSync } from 'node:fs';
import { readPdf } from './pdf.mjs';

/** Clé de comparaison : sans accents, en majuscules, espaces simples. */
export const key = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'")
  .toUpperCase().replace(/Œ/g, 'OE').replace(/\s+/g, ' ').trim();

/** Fragments d'une page → morceaux de ligne (même ligne de base, même police, contigus). */
function segments(page, number) {
  const out = [];
  for (const item of page.items) {
    const last = out.at(-1);
    const gap = last ? item.x - last.x2 : 0;
    if (last && Math.abs(last.y - item.y) < 0.5 && last.font === item.font && last.size === item.size && gap < 8 && gap > -2) {
      last.str += item.str;
      last.x2 = item.x2;
    } else out.push({ ...item, page: number });
  }
  return out.filter((s) => s.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
}

const clean = (s) => s.replace(/\s+/g, ' ').trim();

/** Recolle deux lignes : « anti- » + « inflammatoires » ne prend pas d'espace, un tiret isolé la garde. */
const join = (a, b) => (!a || !b || /\p{L}-$/u.test(a) ? a + b : `${a} ${b}`);

/** Lignes d'une cellule → texte : retour à la ligne avant un tiret, une ligne vide ou après « : ». */
function paragraph(lines) {
  let text = '';
  let previous = null;
  for (const line of lines) {
    const str = clean(line.str);
    const blank = previous && (previous.page !== line.page ? false : previous.y - line.y > 12);
    const breaks = previous && (/^- /.test(str) || blank || /(^| ):$/.test(clean(previous.str)));
    text = breaks ? `${text}\n${str}` : join(text, str);
    previous = line;
  }
  return text;
}

/** Une cellule peut mêler deux polices sur une ligne : on recolle les morceaux de même hauteur. */
function lines(segs) {
  const out = [];
  for (const s of segs) {
    const last = out.at(-1);
    if (last && last.page === s.page && Math.abs(last.y - s.y) < 0.5) last.str += s.str;
    else out.push({ ...s });
  }
  return out;
}

/**
 * Colonnes du document : protagoniste A à x 29 (corps 10), « + » à x 32 et
 * protagoniste B à x 40 (corps 8), texte d'en-tête à x 37, risque à x 97, niveau
 * (gras) et conduite à tenir à x 317 (corps 7).
 */
export function readInteractions(path) {
  const pages = readPdf(readFileSync(path));
  const heads = [];
  const couples = [];
  let head = null;
  let current = null;
  const orphans = [];
  pages.forEach((page, index) => {
    if (index < 2) return; // couverture et informations générales
    // Le niveau est sur la même ligne que le début du risque : on le lit en premier.
    const isLevel = (s) => Math.round(s.size) === 7 && s.font.endsWith('F1');
    const rank = (s) => s.y + (isLevel(s) ? 0.5 : 0);
    const segs = segments(page, index + 1).filter((s) => s.y < 795).sort((a, b) => rank(b) - rank(a) || a.x - b.x);
    const partners = segs.filter((s) => Math.round(s.size) === 8 && s.str.trim() !== '+');
    for (const s of segs) {
      const x = Math.round(s.x);
      const size = Math.round(s.size);
      if (size === 10) {
        if (head && head.page === s.page && head.last - s.y < 16) head.name = join(head.name, clean(s.str));
        else { head = { name: clean(s.str), info: [], page: s.page }; heads.push(head); }
        head.last = s.y;
        current = null;
      } else if (size === 8 && s.str.trim() === '+') {
        // « + » et nom ne sont pas exactement sur la même ligne de base ; un nom long occupe deux lignes.
        const name = partners.filter((p) => !p.used && p.y < s.y + 1 && s.y - p.y < 11);
        name.forEach((p) => { p.used = true; });
        current = { a: head.name, b: name.map((p) => clean(p.str)).reduce(join, ''), page: s.page, cells: [] };
        couples.push(current);
      } else if (size === 8) {
        // nom du protagoniste B, lu avec son « + »
      } else if (x === 37) head.info.push(clean(s.str));
      else if (current && isLevel(s)) current.cells.push({ level: clean(s.str), risk: [], action: [] });
      else if (current?.cells.length && x === 97) current.cells.at(-1).risk.push(s);
      else if (current?.cells.length) current.cells.at(-1).action.push(s);
      else orphans.push(s);
    }
    orphans.push(...partners.filter((p) => !p.used));
  });
  return {
    pages: pages.length,
    heads: heads.map(({ name, info, page }) => ({ name, info, page })),
    orphans: orphans.map((o) => `p${o.page} ${o.str}`),
    couples: couples.map(({ a, b, page, cells }) => {
      const read = cells.map((c) => ({ level: c.level, risk: paragraph(lines(c.risk)), action: paragraph(lines(c.action)) }));
      // Metformine + produits de contraste : la même case est imprimée trois fois.
      const distinct = read.filter((c, i) => read.findIndex((d) => JSON.stringify(d) === JSON.stringify(c)) === i);
      return { a, b, page, cells: distinct };
    }),
  };
}

/** Index : une entrée en gras à gauche, sa description en retrait dessous. */
function readIndex(path) {
  const entries = [];
  readPdf(readFileSync(path)).forEach((page, index) => {
    if (index === 0) return;
    for (const s of segments(page, index + 1)) {
      if (/^Page \d+ sur/.test(s.str.trim())) continue;
      if (Math.round(s.x) === 29) entries.push({ name: clean(s.str), text: '', page: index + 1 });
      else entries.at(-1).text = join(entries.at(-1).text, clean(s.str));
    }
  });
  return entries;
}

export const readClassIndex = (path) => readIndex(path);

export function readSubstanceIndex(path) {
  return readIndex(path).map((e) => ({
    name: e.name,
    page: e.page,
    own: /^Interactions en propre/.test(e.text),
    classes: /voir(?: aussi)? : ?(.*)$/i.exec(e.text)?.[1] ?? '',
    text: e.text,
  }));
}
