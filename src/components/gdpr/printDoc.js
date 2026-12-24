import { printHtml } from '@/lib/printHtml';
import { escapeHtml } from '@/lib/sanitizeHtml';

const STYLE = `
  @page { margin: 16mm; }
  body { font-family: system-ui, sans-serif; font-size: 11pt; line-height: 1.45; }
  h1 { font-size: 17pt; margin: 0 0 2mm; }
  h2 { font-size: 13pt; margin: 7mm 0 2mm; border-bottom: 1px solid; padding-bottom: 1mm; }
  h3 { font-size: 11pt; margin: 4mm 0 1mm; }
  p { margin: 0 0 2mm; white-space: pre-wrap; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; vertical-align: top; border-bottom: 1px solid; padding: 1.5mm 2mm 1.5mm 0; font-size: 10pt; }
  article, tr { break-inside: avoid; }`;

/** Texte à plusieurs paragraphes, échappé. */
export const paragraphs = (lines) =>
  lines.filter(Boolean).map((line) => `<p>${escapeHtml(line)}</p>`).join('');

/** Tableau échappé : `rows` est une liste de listes de textes. */
export const table = (headers, rows) => `
<table><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/** Fiche échappée : une ligne « libellé : valeur » par champ rempli. */
export const fields = (pairs) => pairs
  .filter(([, value]) => value !== undefined && value !== null && value !== '')
  .map(([label, value]) => `<p><strong>${escapeHtml(label)} :</strong> ${escapeHtml(value)}</p>`)
  .join('');

/** Imprime un document. `body` est du HTML déjà échappé par les fonctions ci-dessus. */
export const printDoc = ({ title, body }) => printHtml(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${STYLE}</style></head>
<body><h1>${escapeHtml(title)}</h1>${body}</body></html>`);
