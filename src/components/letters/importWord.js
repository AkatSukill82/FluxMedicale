import { base44 } from '@/api/base44Client';
import { sanitizeRichText } from '@/lib/sanitizeHtml';
import { MAX_LETTER_SIZE } from './picture';

const MAX_SIZE = 10_000_000;

/**
 * Texte d'un fichier Word : titres, gras, listes, tableaux et images. Les couleurs et les
 * polices n'y sont pas. Le fichier est lu dans le navigateur, il n'est envoyé nulle part.
 */
async function readWord(file) {
  if (!/\.docx$/i.test(file.name)) throw new Error('Choisissez un fichier Word récent (.docx). Un ancien .doc s’enregistre en .docx depuis Word.');
  if (file.size > MAX_SIZE) throw new Error('Ce fichier dépasse 10 Mo.');
  const { default: mammoth } = await import('mammoth');
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }).catch(() => { throw new Error("Ce fichier Word n'a pas pu être lu."); });
  const parsed = new DOMParser().parseFromString(sanitizeRichText(value), 'text/html');
  // Une image d'Internet dirait à son site que la lettre est ouverte.
  parsed.querySelectorAll('img:not([src^="data:image/"])').forEach((img) => img.remove());
  // Dans l'éditeur, une image est un paragraphe à elle seule.
  parsed.querySelectorAll('p > img').forEach((img) => img.parentElement.after(img));
  const html = parsed.body.innerHTML || '<p></p>';
  if (html.length > MAX_LETTER_SIZE) throw new Error('Les images de ce fichier sont trop lourdes.');
  return { title: file.name.replace(/\.docx$/i, '').slice(0, 120), content_html: html };
}

/** Ouvre un fichier Word comme une nouvelle lettre. */
export const importWord = async (file) => base44.entities.Letter.create({ ...(await readWord(file)), settings: { header: false } });
