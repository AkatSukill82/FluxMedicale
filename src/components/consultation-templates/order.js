import { findSpecialty, GENERAL_PRACTICE } from '../../data/specialites.js';
import { tr } from '../../i18n/translate.js';
import { DEFAULT_CONSULTATION_TEMPLATES } from './defaultTemplates.js';

const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'fr');

let ready;
/** Modèles fournis, dans la langue de l'interface. Leur catégorie reste en français : elle les relie à une spécialité. */
const readyTemplates = () => {
  ready ??= DEFAULT_CONSULTATION_TEMPLATES.map((t) => ({
    ...t, name: tr(t.name), content: Object.fromEntries(Object.entries(t.content).map(([field, text]) => [field, tr(text)])),
  })).sort(byName);
  return ready;
};

/** Catégorie des modèles de ce médecin, ou undefined si sa spécialité n'est pas connue. */
export const categoryOf = (specialty) => findSpecialty(specialty)?.label;

const GENERAL = categoryOf(GENERAL_PRACTICE);
/** Sans spécialité connue, ou sans modèle fourni pour elle : la médecine générale. */
const readyCategory = (specialty) => {
  const category = categoryOf(specialty);
  return readyTemplates().some((t) => t.category === category) ? category : GENERAL;
};

/**
 * Ce que le médecin voit sans rien chercher : ses modèles, ceux de sa spécialité, puis ceux de tout médecin.
 *
 * @param {object[]} own  modèles du médecin (User.consultation_templates)
 * @param {string} [specialty]  User.specialite
 * @returns {{ title: string, templates: object[] }[]}
 */
export function myGroups(own, specialty) {
  const category = readyCategory(specialty);
  const isGeneral = category === GENERAL;
  return [
    { title: 'Mes modèles', templates: [...own].sort(byName) },
    { title: category, templates: readyTemplates().filter((t) => t.category === category || (isGeneral && t.general)) },
    { title: 'Pour tout médecin', templates: isGeneral ? [] : readyTemplates().filter((t) => t.everyone) },
  ].filter((group) => group.templates.length);
}

/** Les modèles fournis des autres spécialités, par ordre alphabétique. */
export function otherGroups(specialty) {
  const own = readyCategory(specialty);
  return [...new Set(readyTemplates().map((t) => t.category))]
    .filter((category) => category !== own)
    .sort((a, b) => tr(a).localeCompare(tr(b), 'fr'))
    .map((category) => ({ title: category, templates: readyTemplates().filter((t) => t.category === category) }));
}

/** Sans accents ni majuscules : « oeil » trouve « Œil », dont la ligature ne se tape pas au clavier. */
const plain = (text) => String(text || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/\p{M}/gu, '');

/**
 * Tous les modèles, toutes spécialités, qui contiennent tous les mots cherchés : ceux du médecin en premier,
 * et chaque fois ceux qui portent ces mots dans leur nom d'abord. Null sous deux lettres : rien n'est encore cherché.
 */
export function searchTemplates(own, specialty, term) {
  const words = plain(term).split(/[^a-z0-9]+/).filter(Boolean);
  if (words.join('').length < 2) return null;
  const has = (texts) => { const text = plain(texts.join(' ')); return words.every((word) => text.includes(word)); };
  const mine = new Set(myGroups(own, specialty).flatMap((group) => group.templates));
  const rank = (t) => (mine.has(t) ? 0 : 2) + (has([t.name]) ? 0 : 1);
  return [...new Set([...mine, ...readyTemplates()])]
    .filter((t) => has([t.name, t.category, t.category && tr(t.category), t.content?.motif, t.content?.diagnostic]))
    .sort((a, b) => rank(a) - rank(b)); // tri stable : l'ordre des noms reste
}
