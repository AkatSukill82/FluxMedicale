import { format } from 'date-fns';
import { LOCALE } from '@/i18n/language';
import { paperHtml } from '@/lib/paperHtml';
import { printHtml } from '@/lib/printHtml';
import { escapeHtml } from '@/lib/sanitizeHtml';

/** Texte à plusieurs paragraphes, échappé. */
export const paragraphs = (lines) =>
  lines.filter(Boolean).map((line) => `<p>${escapeHtml(line)}</p>`).join('');

/** Tableau échappé : `rows` est une liste de listes de textes. */
export const table = (headers, rows) => `
<table><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/** « 86,5 » et pas « 86.5 ». Un texte reste comme il est écrit. */
export const numberText = (value) => (typeof value === 'number' ? new Intl.NumberFormat(LOCALE, { useGrouping: false, maximumFractionDigits: 6 }).format(value) : value);

/** Fiche échappée : une ligne « libellé : valeur » par champ rempli. */
export const fields = (pairs) => pairs
  .filter(([, value]) => value !== undefined && value !== null && value !== '' && value !== false)
  .map(([label, value]) => `<p><strong>${escapeHtml(label)} :</strong> ${escapeHtml(numberText(value))}</p>`)
  .join('');

/** Imprime un document. `body` est du HTML déjà échappé par les fonctions ci-dessus. */
export const printDoc = ({ title, body }) => printHtml(paperHtml({ title, body, date: format(new Date(), 'dd/MM/yyyy') }));
