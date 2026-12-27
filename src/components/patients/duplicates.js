import { nissValidator } from '../eid/nissValidator.js';

/** Deux dossiers pour une seule personne : les repérer, sans jamais décider à la place du médecin. */

/** Sans majuscules, accents, espaces ni signes : « Van den Berg » et « VANDENBERG » sont le même nom. */
const letters = (text) => String(text || '').normalize('NFD').toLowerCase().replace(/[^\p{L}]/gu, '');
const nameKey = (patient) => {
  const name = patient.name?.find((n) => n.use === 'official') || patient.name?.[0];
  // Le premier prénom seulement : un dossier sur deux ne garde pas les suivants.
  const [family, given] = [letters(name?.family), letters((name?.given || []).join(' ').trim().split(/\s+/)[0])];
  return family && given ? `${family}|${given}` : '';
};
const nissOf = (patient) => {
  const niss = nissValidator.normalize(patient.identifier?.find((id) => /ssin/i.test(id?.system || ''))?.value);
  return nissValidator.validate(niss).isValid ? niss : '';
};
const dayOf = (patient) => patient.birthDate?.slice(0, 10) || '';

/** @returns {'niss' | 'name' | ''}  même numéro national, ou mêmes nom, prénom et date de naissance */
export function hasSamePerson(one, other) {
  const [niss, otherNiss] = [nissOf(one), nissOf(other)];
  if (niss && otherNiss) return niss === otherNiss ? 'niss' : '';
  return nameKey(one) && nameKey(one) === nameKey(other) && dayOf(one) && dayOf(one) === dayOf(other) ? 'name' : '';
}

/** Dossiers à comparer avec celui-ci : même naissance, ou même numéro, écrit avec ou sans signes. Null s'il n'a ni l'un ni l'autre. */
export function samePersonQuery(person) {
  const niss = nissOf(person);
  const clues = [
    dayOf(person) && { birthDate: dayOf(person) },
    niss && { 'identifier.value': { $in: [niss, nissValidator.format(niss)] } },
  ].filter(Boolean);
  return clues.length ? { $or: clues } : null;
}
