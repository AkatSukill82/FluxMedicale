import { nissValidator } from '../eid/nissValidator.js';

/**
 * Plusieurs dossiers pour une seule personne : les repérer et dire en quoi ils diffèrent.
 *
 * Quatre points sont comparés : nom, prénom, numéro national et adresse. Tous pareils, l'app réunit les dossiers
 * elle-même ; sinon, elle demande. Le serveur revérifie avec la même règle (base44/shared/patientMerge.ts).
 */

/** Sans majuscules, accents, espaces ni signes : « Van den Berg » et « VANDENBERG » sont le même nom. */
const letters = (text) => String(text || '').normalize('NFD').toLowerCase().replace(/[^\p{L}]/gu, '');
const words = (text) => (String(text || '').normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) || []).join(' ');
const nameOf = (patient) => patient.name?.find((n) => n.use === 'official') || patient.name?.[0];
// Le premier prénom seulement : un dossier sur deux ne garde pas les suivants.
const firstName = (patient) => letters((nameOf(patient)?.given || []).join(' ').trim().split(/\s+/)[0]);
const familyName = (patient) => letters(nameOf(patient)?.family);
const rawNiss = (patient) => nissValidator.normalize(patient.identifier?.find((id) => /ssin/i.test(id?.system || ''))?.value);
const nissOf = (patient) => { const niss = rawNiss(patient); return nissValidator.validate(niss).isValid ? niss : ''; };
const dayOf = (patient) => patient.birthDate?.slice(0, 10) || '';
const streetOf = (patient) => (patient.address?.[0]?.line || []).filter(Boolean).join(', ');
const addressOf = (patient) => {
  const { postalCode, city } = patient.address?.[0] || {};
  return [streetOf(patient), [postalCode, city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
};

const isFilledAndSame = (one, other) => !!one && one === other;
/** Même rue et numéro, et même code postal : « Bruxelles » et « Brussel » sont la même commune. */
function isSamePlace(one, other) {
  if (!isFilledAndSame(words(streetOf(one)), words(streetOf(other)))) return false;
  const [a, b] = [one.address[0], other.address[0]];
  return words(a.postalCode) && words(b.postalCode) ? words(a.postalCode) === words(b.postalCode) : isFilledAndSame(words(a.city), words(b.city));
}

const POINTS = [
  {
    key: 'family', text: (p) => nameOf(p)?.family || '', isSame: (a, b) => isFilledAndSame(familyName(a), familyName(b)),
    same: 'Nom', different: 'Nom différent', missing: 'Nom manquant',
  },
  {
    key: 'given', text: (p) => (nameOf(p)?.given || []).join(' '), isSame: (a, b) => isFilledAndSame(firstName(a), firstName(b)),
    same: 'Prénom', different: 'Prénom différent', missing: 'Prénom manquant',
  },
  {
    key: 'niss', text: (p) => rawNiss(p) && nissValidator.format(rawNiss(p)), isSame: (a, b) => isFilledAndSame(nissOf(a), nissOf(b)), isWrong: (p) => !nissOf(p),
    same: 'Numéro national', different: 'Numéro national différent', missing: 'Numéro national manquant', wrong: 'Numéro national incorrect',
  },
  {
    key: 'address', text: addressOf, isSame: isSamePlace,
    same: 'Adresse', different: 'Adresse différente', missing: 'Adresse manquante',
  },
];

/**
 * Les quatre points, d'un dossier à l'autre.
 *
 * @param {object[]} patients  le dossier gardé, puis les autres
 * @returns {{ key: string, state: 'same'|'different'|'missing'|'wrong', title: string, label: string, texts: string[] }[]}
 */
export function comparePoints(patients) {
  const [first, ...others] = patients;
  return POINTS.map(({ key, text, isSame, isWrong = () => false, ...labels }) => {
    const texts = patients.map(text);
    const state = others.every((other) => isSame(first, other)) ? 'same'
      : texts.some((value) => !value) ? 'missing' : patients.some(isWrong) ? 'wrong' : 'different';
    return { key, state, title: labels.same, label: labels[state], texts };
  });
}

/** Le médecin a déjà répondu que ce sont deux personnes. */
const isToldApart = (one, other) => !!(one.dossiers_distincts?.includes(other.id) || other.dossiers_distincts?.includes(one.id));

/**
 * @returns {'niss' | 'name' | 'number' | ''}  même numéro national ; mêmes nom, prénom et naissance ; ou tout pareil,
 *   adresse et naissance comprises, sauf le numéro : un numéro provisoire remplacé, par exemple
 */
export function hasSamePerson(one, other) {
  const [niss, otherNiss] = [nissOf(one), nissOf(other)];
  if (isFilledAndSame(niss, otherNiss)) return 'niss';
  const isSameName = isFilledAndSame(familyName(one), familyName(other)) && isFilledAndSame(firstName(one), firstName(other)) && isFilledAndSame(dayOf(one), dayOf(other));
  if (!isSameName) return '';
  // Deux numéros valides : deux personnes, sauf à la même adresse.
  if (niss && otherNiss) return isSamePlace(one, other) ? 'number' : '';
  return 'name';
}

const GENDERS = ['female', 'male', 'other'];
/** Rien ne diffère : l'app réunit sans demander. */
export const isSurelySame = (one, other) => comparePoints([one, other]).every(({ state }) => state === 'same')
  && isFilledAndSame(dayOf(one), dayOf(other)) && !isToldApart(one, other)
  && (!GENDERS.includes(one.gender) || !GENDERS.includes(other.gender) || one.gender === other.gender);

/** Parmi ces dossiers, ceux de la même personne que `patient` et qui vont aussi ensemble entre eux. */
export function samePeople(patient, candidates) {
  const group = [patient];
  for (const other of candidates) {
    if (group.every((member) => member.id !== other.id && hasSamePerson(member, other) && !isToldApart(member, other))) group.push(other);
  }
  return group.slice(1);
}

/** Dans toute une patientèle : chaque personne qui a plusieurs dossiers, le plus ancien d'abord. C'est lui qui est gardé. */
export function groupDuplicates(patients) {
  const byClue = new Map();
  const cluesOf = (patient) => [
    nissOf(patient) && `n|${nissOf(patient)}`,
    familyName(patient) && firstName(patient) && dayOf(patient) && `p|${familyName(patient)}|${firstName(patient)}|${dayOf(patient)}`,
  ].filter(Boolean);
  const sorted = [...patients].sort((a, b) => String(a.created_date || '').localeCompare(String(b.created_date || '')) || String(a.id).localeCompare(String(b.id)));
  sorted.forEach((patient) => cluesOf(patient).forEach((clue) => byClue.set(clue, [...(byClue.get(clue) || []), patient])));
  const used = new Set();
  const groups = [];
  for (const patient of sorted) {
    if (used.has(patient.id)) continue;
    const candidates = [...new Set(cluesOf(patient).flatMap((clue) => byClue.get(clue)))].filter(({ id }) => id !== patient.id && !used.has(id));
    const others = samePeople(patient, candidates);
    if (!others.length) continue;
    [patient, ...others].forEach(({ id }) => used.add(id));
    groups.push([patient, ...others]);
  }
  return groups;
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

/**
 * Plusieurs comparaisons du serveur, chacune entre le dossier gardé et un autre, en une seule à lire.
 * Une valeur à choisir porte le numéro de son dossier : 0 pour celui qui est gardé.
 */
export function combinePreviews(previews) {
  const lines = (list, hasKept = true) => {
    const byKey = new Map();
    previews.forEach((preview, index) => preview[list].forEach((line) => {
      const row = byKey.get(line.key) || { key: line.key, label: line.label, isCode: line.isCode, options: hasKept && line.keep ? [{ side: 0, text: line.keep }] : [] };
      if (!row.options.some(({ text }) => text.toLowerCase() === line.other.toLowerCase())) row.options.push({ side: index + 1, text: line.other });
      byKey.set(line.key, row);
    }));
    return [...byKey.values()];
  };
  const filled = lines('filled', false);
  const counts = new Map();
  previews.forEach((preview) => preview.counts.forEach(({ label, count }) => counts.set(label, (counts.get(label) || 0) + count)));
  return {
    people: [previews[0].keep, ...previews.map(({ other }) => other)],
    warnings: [...new Set(previews.flatMap(({ warnings }) => warnings))],
    // Vide dans le dossier gardé, et deux autres dossiers ne disent pas la même chose : à choisir aussi.
    differences: [...lines('differences'), ...filled.filter(({ options }) => options.length > 1)],
    joined: lines('joined'), filled: filled.filter(({ options }) => options.length === 1),
    counts: [...counts].map(([label, count]) => ({ label, count })), same: previews.reduce((sum, { same }) => sum + same, 0),
  };
}

/** Ce que le serveur doit prendre dans le dossier numéro `side`, d'après les valeurs choisies à l'écran. */
export const choicesFor = (choices, side) => Object.fromEntries(Object.entries(choices)
  .map(([key, chosen]) => [key, chosen === side ? 'other' : 'keep']));
