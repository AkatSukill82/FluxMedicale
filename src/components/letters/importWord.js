import { base44 } from '@/api/base44Client';
import { sanitizeRichText } from '@/lib/sanitizeHtml';
import { pageBox, widestImage } from './letterStyle';
import { MAX_LETTER_SIZE } from './picture';

const MAX_SIZE = 10_000_000;
const EMU_PER_PIXEL = 9525;

/** Largeur et hauteur de chaque image dans le fichier Word, dans l'ordre du texte. */
async function sizesInWord(bytes) {
  const { strFromU8, unzipSync } = await import('fflate');
  const { 'word/document.xml': xml } = unzipSync(bytes, { filter: ({ name }) => name === 'word/document.xml' });
  const parsed = new DOMParser().parseFromString(strFromU8(xml), 'application/xml');
  return [...parsed.getElementsByTagNameNS('*', 'drawing')].filter((drawing) => drawing.getElementsByTagNameNS('*', 'blip').length).map((drawing) => {
    const extent = drawing.getElementsByTagNameNS('*', 'extent')[0];
    return ['cx', 'cy'].map((side) => Math.round(Number(extent?.getAttribute(side)) / EMU_PER_PIXEL));
  });
}

/** Donne à chaque image la taille qu'elle avait dans Word ; à défaut, la sienne. */
async function sizeImages(root, bytes) {
  const images = [...root.querySelectorAll('img')];
  if (!images.length) return;
  const known = await sizesInWord(bytes).catch(() => []);
  const box = pageBox();
  await Promise.all(images.map(async (img, i) => {
    let [width, height] = known.length === images.length ? known[i] : [];
    if (!(width > 0 && height > 0)) {
      const image = new Image();
      image.src = img.src;
      await image.decode().catch(() => {});
      [width, height] = [image.naturalWidth, image.naturalHeight];
    }
    // Un format que le navigateur ne sait pas afficher (EMF, TIFF).
    if (!(width > 0 && height > 0)) { img.remove(); return; }
    const shown = Math.min(width, widestImage(width, height, box));
    img.setAttribute('width', shown);
    img.setAttribute('height', Math.round((shown * height) / width));
  }));
}

/**
 * Texte d'un fichier Word : titres, gras, listes, tableaux et images. Les couleurs et les
 * polices n'y sont pas. Le fichier est lu dans le navigateur, il n'est envoyé nulle part.
 */
async function readWord(file) {
  if (!/\.docx$/i.test(file.name)) throw new Error('Choisissez un fichier Word récent (.docx). Un ancien .doc s’enregistre en .docx depuis Word.');
  if (file.size > MAX_SIZE) throw new Error('Ce fichier dépasse 10 Mo.');
  const { default: mammoth } = await import('mammoth');
  const content = await file.arrayBuffer();
  const { value } = await mammoth.convertToHtml({ arrayBuffer: content }).catch(() => { throw new Error("Ce fichier Word n'a pas pu être lu."); });
  const parsed = new DOMParser().parseFromString(sanitizeRichText(value), 'text/html');
  // Une image d'Internet dirait à son site que la lettre est ouverte.
  parsed.querySelectorAll('img:not([src^="data:image/"])').forEach((img) => img.remove());
  await sizeImages(parsed.body, new Uint8Array(content));
  // Dans l'éditeur, une image est un paragraphe à elle seule.
  [...parsed.querySelectorAll('p > img')].reverse().forEach((img) => {
    const line = img.parentElement;
    line.after(img);
    if (!line.textContent.trim() && !line.children.length) line.remove();
  });
  const html = parsed.body.innerHTML || '<p></p>';
  if (html.length > MAX_LETTER_SIZE) throw new Error('Les images de ce fichier sont trop lourdes.');
  return { title: file.name.replace(/\.docx$/i, '').slice(0, 120), content_html: html };
}

/** Ouvre un fichier Word comme une nouvelle lettre. */
export const importWord = async (file) => base44.entities.Letter.create({ ...(await readWord(file)), settings: { header: false } });
