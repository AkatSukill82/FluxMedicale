import { findSpecialty, fitOf } from '../../data/specialites.js';
import { competencesOf } from '../facturation/tarifs.js';

const MAX_RESULTS = 50;
const RANKS = { own: 0, open: 1, other: 2 };

/** Sans accents ni majuscules : « echographie » trouve « Échographie ». */
const plain = (text) => String(text || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Texte de recherche de chaque code, préparé une fois : la liste en compte près de 3 000. */
const texts = new WeakMap();
const textOf = (code) => {
  if (!texts.has(code)) texts.set(code, plain([code.code, code.title_fr, code.title_nl, code.description_fr].join(' ')));
  return texts.get(code);
};

/**
 * Codes qui contiennent tous les mots cherchés : d'abord la consultation du médecin, puis les codes
 * de sa spécialité, ceux ouverts à tous, enfin les autres.
 */
export function searchCodes(codes, term, specialty) {
  const words = plain(term).split(/\s+/).filter(Boolean);
  if (words.join('').length < 2) return [];
  const { code: usual, accredited } = findSpecialty(specialty) || {};
  const rankOf = ({ code }) => ([usual, accredited].includes(code) ? -1 : RANKS[fitOf(competencesOf(code), specialty)]);
  return codes
    .filter((code) => words.every((word) => textOf(code).includes(word)))
    .map((code) => ({ code, rank: rankOf(code) }))
    .sort((a, b) => a.rank - b.rank) // tri stable : l'ordre des codes reste
    .slice(0, MAX_RESULTS)
    .map(({ code }) => code);
}
