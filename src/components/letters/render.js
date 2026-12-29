import { findSpecialty } from '@/data/specialites';
import { LANG } from '../../i18n/language.js';
import { tr } from '../../i18n/translate.js';
import { escapeHtml, sanitizeRichText } from '../../lib/sanitizeHtml';
import { LETTER_CSS, pageBox, SIGNATURE_BOX, widestImage } from './letterStyle';
import { doctorName, formatInami, SIGNATURE, valueOf } from './macros';
import { findBreaks, splitPages } from './paginate';

/** En-tête du cabinet, avec ce que le médecin a rempli dans ses paramètres. */
export function letterhead(doctor) {
  if (!doctor) return '';
  const inami = formatInami(doctor.numero_inami);
  const left = [findSpecialty(doctor.specialite)?.label || doctor.specialite, inami && `INAMI ${inami}`].filter(Boolean).map((line) => `<div>${escapeHtml(tr(line))}</div>`).join('');
  const right = [doctor.adresse_cabinet?.trim().replace(/,\s*(?=\d{4}\b)/, '\n'), doctor.telephone_cabinet && tr(`Tél. ${doctor.telephone_cabinet}`), doctor.email, doctor.site_web].filter(Boolean).join('\n');
  const logo = /^https:/.test(doctor.logo_papiers || '') ? `<img src="${escapeHtml(doctor.logo_papiers)}" alt="">` : '';
  return `<div class="entete">${logo}<div><div class="nom">${escapeHtml(doctorName(doctor))}</div>${left}</div><div class="coordonnees">${escapeHtml(right)}</div></div>`;
}

/** Bas de page : le texte choisi à gauche, le numéro à droite dès qu'il y a deux pages. */
export const footer = (settings, page, total) => {
  const text = (settings.footer || '').trim();
  const number = total > 1 ? tr(`Page ${page} sur ${total}`) : '';
  return text || number ? `<span>${escapeHtml(text)}</span><span>${number}</span>` : '';
};

/** Une ligne vide, ou un retour à la ligne final, prend sa place comme dans l'éditeur. */
export function keepEmptyLines(root) {
  root.querySelectorAll('p, h1, h2, h3').forEach((block) => {
    if (block.childNodes.length && block.lastChild.nodeName !== 'BR') return;
    const br = root.ownerDocument.createElement('br');
    br.dataset.ajout = '1';
    block.append(br);
  });
}

/** Une image plus haute que la feuille, après un changement de marges ou de sens, est réduite en entier. */
export function fitImages(root, box) {
  root.querySelectorAll('img[width][height]').forEach((img) => {
    img.style.maxWidth = `${widestImage(Number(img.getAttribute('width')), Number(img.getAttribute('height')), box)}px`;
  });
}

/** @param {{ dataUrl: string, width: number, height: number }} signature  voir `withPictures` */
export function signatureImage(signature) {
  const image = document.createElement('img');
  image.alt = '';
  image.src = signature.dataUrl;
  const ratio = Math.min(SIGNATURE_BOX.width / signature.width, SIGNATURE_BOX.height / signature.height);
  ['width', 'height'].forEach((side) => image.setAttribute(side, Math.round(signature[side] * ratio)));
  return image;
}

/** Met la signature du médecin à sa place. S'il n'en a pas, ou si un autre imprime, il reste une ligne vide pour signer à la main. */
export function signLetter(html, doctor) {
  if (!html.includes(SIGNATURE)) return html;
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  body.querySelectorAll(`[data-macro="${SIGNATURE}"]`).forEach((chip) => chip.replaceWith(...(doctor?.signature ? [signatureImage(doctor.signature)] : [])));
  return body.innerHTML;
}

/** Remplace chaque macro par sa valeur. Une ligne qui ne contenait que des macros vides disparaît. */
function fill(root, context) {
  const document = root.ownerDocument;
  root.querySelectorAll('[data-macro]').forEach((chip) => {
    const block = chip.closest('p, h1, h2, h3');
    block?.setAttribute('data-rempli', '1');
    const parts = valueOf(chip.dataset.macro, context).split('\n');
    chip.replaceWith(...parts.flatMap((part, i) => [...(i ? [document.createElement('br')] : []), document.createTextNode(part)]));
  });
  root.querySelectorAll('[data-rempli]').forEach((block) => {
    block.removeAttribute('data-rempli');
    if (!block.textContent.trim() && !block.querySelector('img') && block.parentNode.children.length > 1) block.remove();
  });
}

/** Zone invisible à la largeur exacte de la feuille, où la lettre se mesure. */
export function openBench(box) {
  const bench = document.createElement('div');
  bench.setAttribute('aria-hidden', 'true');
  bench.style.cssText = 'position:absolute;left:-20000px;top:0;visibility:hidden;pointer-events:none';
  const style = document.createElement('style');
  style.textContent = LETTER_CSS;
  const head = document.createElement('div');
  head.style.width = `${box.innerWidth}px`;
  const body = document.createElement('div');
  body.className = 'lettre';
  body.style.width = `${box.innerWidth}px`;
  bench.append(style, head, body);
  document.body.append(bench);
  return { head, body, close: () => bench.remove() };
}

/** Place prise par l'en-tête sur la première page, espace compris. */
export function headHeight(bench, settings, doctor) {
  bench.head.innerHTML = settings.header === false ? '' : letterhead(doctor);
  const image = bench.head.querySelector('img');
  // Hauteur réservée : le logo n'est pas encore chargé quand la page se calcule.
  if (image) image.style.cssText = 'width:45mm;height:20mm';
  return bench.head.innerHTML ? bench.head.getBoundingClientRect().height + 24 : 0;
}

/** Texte d'une lettre remplie, tel qu'il est gardé dans le dossier du patient. */
export function filledHtml(html, context) {
  const parsed = new DOMParser().parseFromString(signLetter(html, context.doctor), 'text/html');
  fill(parsed.body, context);
  return sanitizeRichText(parsed.body.innerHTML);
}

/**
 * Pages d'une lettre pour un destinataire, prêtes à imprimer. `finish` : dernière retouche
 * du texte déjà nettoyé.
 *
 * @returns {string[]} le HTML de chaque page
 */
export function letterPages({ html, context, settings, bench, finish = (filled) => filled }) {
  const box = pageBox(settings);
  const head = headHeight(bench, settings, context.doctor);
  bench.body.innerHTML = finish(filledHtml(html, context));
  fitImages(bench.body, box);
  keepEmptyLines(bench.body);
  const breaks = findBreaks(bench.body, (page) => box.innerHeight - (page === 0 ? head : 0));
  const pages = splitPages(bench.body, breaks);
  return pages.map((page, i) => {
    const top = i === 0 && head ? `<div style="position:absolute;top:${box.top}px;left:${box.side}px;width:${box.innerWidth}px">${letterhead(context.doctor)}</div>` : '';
    const start = box.top + (i === 0 ? head : 0);
    const foot = footer(settings, i + 1, pages.length);
    return `<section class="page">${top}<div class="lettre" style="position:absolute;top:${start}px;left:${box.side}px;width:${box.innerWidth}px">${page.innerHTML}</div>${foot ? `<div class="pied" style="left:${box.side}px;right:${box.side}px;bottom:${Math.round(box.bottom * 0.4)}px">${foot}</div>` : ''}</section>`;
  });
}

/** Document complet à imprimer. Chaque feuille est déjà coupée : le navigateur n'ajoute ni marge ni saut. */
export function printDocument({ title, pages, settings }) {
  const { landscape } = pageBox(settings);
  const [width, height] = landscape ? [297, 209.8] : [210, 296.8];
  return `<!doctype html><html lang="${LANG}" translate="no"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
.page { position: relative; box-sizing: border-box; width: ${width}mm; height: ${height}mm; overflow: hidden; break-after: page; page-break-after: always; }
.page:last-child { break-after: auto; page-break-after: auto; }
${LETTER_CSS}</style></head><body>${pages.join('')}</body></html>`;
}

export const BLANK_PAGE = '<section class="page"></section>';
