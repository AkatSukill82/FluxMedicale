import { tr } from '../i18n/translate.js';

/** Sans accents ni majuscules : « echographie » trouve « Échographie ». */
export const plain = (text) => String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Vrai si chaque mot cherché se trouve dans ces textes. Un texte de l'app se retrouve aussi par sa
 * traduction : un médecin qui travaille en néerlandais cherche « astma », pas « asthme ».
 */
export function matchesSearch(term, ...texts) {
  const words = plain(term).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const known = texts.filter((text) => typeof text === 'string' && text);
  const all = plain([...known, ...known.map((text) => tr(text))].join(' '));
  return words.every((word) => all.includes(word));
}
