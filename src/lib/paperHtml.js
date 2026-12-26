import { escapeHtml } from './sanitizeHtml';
import { doctorLines, INK, LINE, SOFT, TONES } from './paperTones';

const rgb = (color) => `rgb(${color.join(' ')})`;

const styleOf = ({ pale, band, edge, ink }) => `
  @page { size: A4; margin: 16mm 18mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font: 10.5pt/1.45 Helvetica, Arial, sans-serif; color: ${rgb(INK)}; }
  h1, h2, h3, p, dl, dd, ul, ol { margin: 0; }
  header { display: flex; justify-content: space-between; gap: 8mm; margin-bottom: 7mm; font-size: 9pt; color: ${rgb(SOFT)}; }
  header strong { display: block; font-size: 14pt; color: ${rgb(INK)}; }
  .title { border: 1px solid ${rgb(edge)}; border-radius: 4mm; overflow: hidden; margin-bottom: 7mm; break-inside: avoid; }
  .title > div { background: ${rgb(band)}; padding: 5mm 7mm; }
  .title p { color: ${rgb(ink)}; }
  h1 { font-size: 17pt; line-height: 1.2; }
  h2 { font-size: 12pt; color: ${rgb(ink)}; margin: 6mm 0 1.5mm; break-after: avoid; }
  h3 { font-size: 10.5pt; margin: 4mm 0 1mm; break-after: avoid; }
  main p { margin-bottom: 2mm; }
  main ul, main ol { padding-left: 6mm; margin-bottom: 2mm; }
  .facts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm 5mm; }
  .title .facts { padding: 4mm 7mm; border-top: 1px solid ${rgb(edge)}; }
  main .facts { margin-bottom: 5mm; }
  main .facts > div { background: ${rgb(pale)}; border-radius: 3mm; padding: 2.5mm 4mm; break-inside: avoid; }
  dt { font-size: 8.5pt; color: ${rgb(SOFT)}; }
  dd { font-size: 11pt; font-weight: bold; overflow-wrap: anywhere; }
  table { width: 100%; border-collapse: collapse; margin: 0 0 5mm; }
  thead { display: table-header-group; }
  th { background: ${rgb(pale)}; color: ${rgb(ink)}; font-size: 8.5pt; }
  th, td { text-align: left; vertical-align: top; padding: 2mm 3mm; border-bottom: 1px solid ${rgb(LINE)}; }
  tr, article { break-inside: avoid; }
  .amount { text-align: right; white-space: nowrap; }
  .totals { margin-left: auto; width: 95mm; break-inside: avoid; }
  .totals p { display: flex; justify-content: space-between; gap: 6mm; margin: 0; padding: 1mm 4mm; }
  .totals .due { background: ${rgb(band)}; border-radius: 3mm; padding: 2.5mm 4mm; margin-top: 1mm; font-size: 12pt; font-weight: bold; }
  footer { margin-top: 9mm; padding-top: 3mm; border-top: 1px solid ${rgb(LINE)}; font-size: 8.5pt; color: ${rgb(SOFT)}; }`;

/** Des libellés et leur valeur, échappés. `isOwn` : la valeur vient du médecin ou du patient, elle ne se traduit pas. */
export const factsHtml = (facts) => {
  const known = facts.filter(([, value]) => value !== undefined && value !== null && value !== '');
  return known.length ? `<dl class="facts">${known.map(([label, value, isOwn = true]) => `<div><dt>${escapeHtml(label)}</dt><dd${isOwn ? ' translate="no"' : ''}>${escapeHtml(value)}</dd></div>`).join('')}</dl>` : '';
};

/**
 * La même mise en page que les PDF (paper.js), pour ce qui s'imprime depuis l'écran.
 *
 * @param {string} body  HTML déjà échappé ou nettoyé ; tout le reste est échappé ici
 * @param {[string, string, boolean?][]} [who]  le patient et ce qui l'identifie : voir `factsHtml`
 */
export function paperHtml({ title, isOwnTitle = false, subtitle, tone = TONES.neutre, doctor, date, who = [], body, footer }) {
  const own = isOwnTitle ? ' translate="no"' : '';
  const lines = doctorLines(doctor).map(({ text, isOwn }) => `<div${isOwn ? ' translate="no"' : ''}>${escapeHtml(text)}</div>`).join('');
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title${own}>${escapeHtml(title)}</title><style>${styleOf(tone)}</style></head>
<body>
  ${doctor?.full_name || date ? `<header><div>${doctor?.full_name ? `<strong translate="no">${escapeHtml(doctor.full_name)}</strong>` : ''}${lines}</div><div>${escapeHtml(date || '')}</div></header>` : ''}
  <section class="title"><div><h1${own}>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div>${factsHtml(who)}</section>
  <main>${body}</main>
  ${footer ? `<footer>${escapeHtml(footer)}</footer>` : ''}
</body></html>`;
}
