import { escapeHtml } from './sanitizeHtml';
import { doctorLines, INK, LINE, paperName, SOFT, TONES } from './paperTones';

const rgb = (color) => `rgb(${color.join(' ')})`;

const styleOf = ({ pale, band, edge, ink }) => `
  /* Sans marge, le navigateur n'ajoute ni la date ni l'adresse du site. La marge vient de .sheet, répétée sur chaque page. */
  @page { size: A4; margin: 0; }
  .sheet { width: 100%; border-collapse: collapse; }
  .sheet > thead > tr > td, .sheet > tfoot > tr > td { height: 15mm; padding: 0; }
  .sheet > tbody > tr > td { padding: 0 18mm; vertical-align: top; }
  /* L'iPhone et l'iPad n'ajoutent rien, et y répéter la marge ne marche pas. */
  @supports (-webkit-touch-callout: none) {
    @page { margin: 15mm 18mm; }
    .sheet > thead, .sheet > tfoot { display: none; }
    .sheet > tbody > tr > td { padding: 0; }
  }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font: 10.5pt/1.45 Helvetica, Arial, sans-serif; color: ${rgb(INK)}; }
  h1, h2, h3, p, dl, dd, ul, ol { margin: 0; }
  header { display: flex; justify-content: space-between; gap: 8mm; margin-bottom: 7mm; font-size: 9pt; color: ${rgb(SOFT)}; }
  header .from { display: flex; gap: 5mm; min-width: 0; }
  header img { display: block; max-width: 34mm; max-height: 22mm; object-fit: contain; }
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
  main table { width: 100%; border-collapse: collapse; margin: 0 0 5mm; }
  thead { display: table-header-group; }
  tfoot { display: table-footer-group; }
  main th { background: ${rgb(pale)}; color: ${rgb(ink)}; font-size: 8.5pt; }
  main th, main td { text-align: left; vertical-align: top; padding: 2mm 3mm; border-bottom: 1px solid ${rgb(LINE)}; }
  main tr, article, .sign { break-inside: avoid; }
  .amount { text-align: right; white-space: nowrap; }
  .totals { margin-left: auto; width: 95mm; break-inside: avoid; }
  .totals p { display: flex; justify-content: space-between; gap: 6mm; margin: 0; padding: 1mm 4mm; }
  .totals p > :last-child { white-space: nowrap; }
  .totals .due { background: ${rgb(band)}; border-radius: 3mm; padding: 2.5mm 4mm; margin-top: 1mm; font-size: 12pt; font-weight: bold; }
  .sign { width: 78mm; height: 36mm; margin: 8mm 0 0 auto; padding: 3mm 4mm; border: 1px solid ${rgb(LINE)}; border-radius: 3mm; display: flex; flex-direction: column; font-size: 8.5pt; color: ${rgb(SOFT)}; }
  .sign span { flex: 1; min-height: 0; padding: 1mm 0; }
  .sign img { display: block; max-width: 100%; max-height: 100%; }
  .sign strong { font-size: 10pt; color: ${rgb(INK)}; }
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
 * @param {object} [doctor]  passé par `withPictures` s'il signe
 * @param {boolean} [isSigned]  ajoute la place pour signer et poser le cachet
 * @param {[string, string, boolean?][]} [who]  le patient et ce qui l'identifie : voir `factsHtml`
 */
export function paperHtml({ title, isOwnTitle = false, subtitle, tone = TONES.neutre, doctor, date, who = [], body, footer, isSigned = false }) {
  const own = isOwnTitle ? ' translate="no"' : '';
  const lines = doctorLines(doctor).map(({ text, isOwn }) => `<div${isOwn ? ' translate="no"' : ''}>${escapeHtml(text)}</div>`).join('');
  const name = paperName(doctor);
  const strong = name ? `<strong translate="no">${escapeHtml(name)}</strong>` : '';
  const logo = /^https:/.test(doctor?.logo_papiers || '') ? `<img src="${escapeHtml(doctor.logo_papiers)}" alt="">` : '';
  const signed = doctor?.signature ? `<img src="${escapeHtml(doctor.signature.dataUrl)}" alt="">` : '';
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title${own}>${escapeHtml(title)}</title><style>${styleOf(tone)}</style></head>
<body>
  <table class="sheet"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td>
  ${name || date ? `<header><div class="from">${logo}<div>${strong}${lines}</div></div><div>${escapeHtml(date || '')}</div></header>` : ''}
  <section class="title"><div><h1${own}>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div>${factsHtml(who)}</section>
  <main>${body}</main>
  ${isSigned ? `<div class="sign">Signature et cachet<span>${signed}</span>${strong}</div>` : ''}
  ${footer ? `<footer>${escapeHtml(footer)}</footer>` : ''}
  </td></tr></tbody></table>
</body></html>`;
}
