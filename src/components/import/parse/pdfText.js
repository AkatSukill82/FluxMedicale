import { plain } from './values.js';
import { ImportError } from './xml.js';

/**
 * Texte d'un PDF, ligne par ligne, comme on le voit sur la page. Tout se passe dans le navigateur.
 *
 * Un PDF ne contient pas de lignes : seulement des morceaux de texte posés à un endroit. Ils sont remis dans
 * l'ordre de lecture ; un grand espace dans une ligne devient une tabulation, qui sépare les colonnes d'un tableau.
 */
export const PDF_LIMITS = { bytes: 40 * 1024 * 1024, pages: 1500, lines: 60_000 };

const later = () => new Promise((resolve) => { setTimeout(resolve); });

/** pdf.js ne se charge qu'ici : il pèse lourd et sert rarement. */
async function openPdf(bytes) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (typeof window !== 'undefined' && !pdfjs.GlobalWorkerOptions.workerPort) {
    const { default: PdfWorker } = await import('pdfjs-dist/legacy/build/pdf.worker.mjs?worker');
    pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
  }
  return pdfjs.getDocument({ data: bytes, verbosity: 0, isEvalSupported: false, disableFontFace: true, enableXfa: false, stopAtErrors: false }).promise;
}

/** Morceaux d'une page, rangés en lignes : { text, xs, size, top }. `xs` : début de chaque colonne ; `top` va de 0 (haut) à 1 (bas). */
export function toLines(items, height) {
  const pieces = items.filter((item) => item.str?.trim() && item.transform).map((item) => {
    const [a, b, , d, x, y] = item.transform;
    // Un texte tourné (filigrane, marge) n'est pas une ligne du dossier.
    return Math.abs(b) > Math.abs(a) ? null : { text: item.str, x, y, width: item.width || 0, size: Math.abs(d) || item.height || 10 };
  }).filter(Boolean).sort((a, b) => b.y - a.y || a.x - b.x);

  const rows = [];
  pieces.forEach((piece) => {
    const row = rows.at(-1);
    if (row && Math.abs(row.y - piece.y) <= Math.min(row.size, piece.size) * 0.45) row.pieces.push(piece);
    else rows.push({ y: piece.y, size: piece.size, pieces: [piece] });
  });
  return rows.map(({ y, pieces: parts }) => {
    parts.sort((a, b) => a.x - b.x);
    const size = Math.max(...parts.map((part) => part.size));
    let text = '';
    let end = null;
    const xs = [parts[0].x]; // début de chaque colonne
    parts.forEach((part) => {
      const gap = end === null ? 0 : part.x - end;
      if (gap > size * 1.6) { text = `${text.trimEnd()}\t`; xs.push(part.x); }
      else if (gap > size * 0.15 && !/\s$/.test(text)) text += ' ';
      text += part.text;
      end = Math.max(end ?? -Infinity, part.x + part.width);
    });
    return { text: text.replace(/[^\S\t]+/g, ' ').replace(/ ?\t ?/g, '\t').trim(), xs, size, top: 1 - y / height };
  }).filter(({ text }) => text);
}

const PAGE_NUMBER = /^(?:.*\b(?:page|pagina|blz|p)\.?\s*)?\d+\s*(?:\/|sur|van|of|de)\s*\d+$/i;
/**
 * En-têtes et pieds de page : le même texte, au même endroit, sur la plupart des pages.
 * Ils ne font pas partie du dossier : « Marc Delvaux, né le… » en bas d'une liste de médicaments n'en est pas un.
 * Ceux de la première page sont gardés à part (`edge`), car ils nomment souvent le patient ou le laboratoire.
 */
function markEdges(pages) {
  const isEdge = ({ top }) => top < 0.12 || top > 0.9;
  // Seul le numéro de page peut changer : deux consultations du même motif ne sont pas un en-tête.
  const keyOf = ({ text, top }) => `${Math.round(top * 100)}|${plain(text.replace(/\b(?:page|pagina|blz)\.?\s*\d+(?:\s*(?:\/|sur|van|of|de)\s*\d+)?/gi, 'page'))}`;
  const seen = new Map();
  pages.forEach((lines) => new Set(lines.filter(isEdge).map(keyOf)).forEach((key) => seen.set(key, (seen.get(key) || 0) + 1)));
  const wanted = Math.max(2, Math.ceil(pages.length * 0.6));
  const isMargin = (line) => isEdge(line) && ((pages.length > 1 && seen.get(keyOf(line)) >= wanted) || PAGE_NUMBER.test(line.text));
  return pages.map((lines, page) => (page ? lines.filter((line) => !isMargin(line)) : lines.map((line) => (isMargin(line) ? { ...line, edge: true } : line))));
}

/**
 * @param {Uint8Array} bytes
 * @returns {Promise<{ lines: { page: number, text: string, size: number, xs: number[], edge?: boolean }[], pages: number, emptyPages: number }>}
 *   `emptyPages` : pages sans texte, le plus souvent des images scannées
 */
export async function readPdfLines(bytes, { signal, onProgress, limits = PDF_LIMITS } = {}) {
  if (bytes.length > limits.bytes) throw new ImportError('Ce PDF est trop lourd pour être lu ici (40 Mo au maximum).', 'too-big');
  let pdf;
  try {
    pdf = await openPdf(bytes);
  } catch (error) {
    if (error?.name === 'PasswordException') throw new ImportError('Ce PDF est protégé par un mot de passe. Enregistrez-le sans mot de passe, puis recommencez.', 'encrypted');
    throw new ImportError("Ce PDF est abîmé : il ne s'ouvre pas.", 'unreadable');
  }
  try {
    if (pdf.numPages > limits.pages) throw new ImportError(`Ce PDF a trop de pages (${limits.pages} au maximum).`, 'too-big');
    const pages = [];
    let count = 0;
    for (let number = 1; number <= pdf.numPages; number += 1) {
      signal?.throwIfAborted();
      const page = await pdf.getPage(number);
      const { items } = await page.getTextContent({ includeMarkedContent: false });
      const lines = toLines(items, page.getViewport({ scale: 1 }).height || 842);
      page.cleanup();
      count += lines.length;
      if (count > limits.lines) throw new ImportError('Ce PDF contient trop de texte pour être lu ici.', 'too-big');
      pages.push(lines);
      onProgress?.(number / pdf.numPages);
      if (number % 5 === 0) await later();
    }
    const emptyPages = pages.filter((lines) => !lines.length).length;
    return { lines: markEdges(pages).flatMap((lines, page) => lines.map(({ text, size, xs, edge }) => ({ page: page + 1, text, size, xs, ...(edge && { edge }) }))), pages: pages.length, emptyPages };
  } finally {
    await pdf.loadingTask?.destroy?.();
  }
}
