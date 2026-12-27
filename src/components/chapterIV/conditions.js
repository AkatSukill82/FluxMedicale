/**
 * Conditions officielles de remboursement du Chapitre IV, tirées de SAM par scripts/medicaments/generer.mjs.
 * Ce fichier les lit et compte les cases cochées. Il ne dit jamais si le patient y a droit : c'est le médecin qui l'atteste.
 */

const FORM_URL = 'https://webappsa.riziv-inami.fgov.be/ssp/{lang}/Public/RequestForm/GetRequestForm?requestFormId=';

/** « 12M » : douze mois. */
const readTerm = (value) => {
  const [, quantity, unit] = /^(\d+)([DWMY])$/.exec(value || '') || [];
  return quantity ? { quantity: Number(quantity), unit } : null;
};
const DAYS = { D: 1, W: 7, M: 30.4375, Y: 365.25 };
const UNITS = { D: ['jour', 'jours'], W: ['semaine', 'semaines'], M: ['mois', 'mois'], Y: ['an', 'ans'] };
export const termText = ({ quantity, unit }) => `${quantity} ${UNITS[unit][quantity > 1 ? 1 : 0]}`;
/** Durée en mois entiers, au moins un : c'est ainsi que les demandes la gardent. */
export const termMonths = ({ quantity, unit }) => Math.max(1, Math.round((quantity * DAYS[unit]) / DAYS.M));
const inYears = ({ quantity, unit }) => (quantity * DAYS[unit]) / DAYS.Y;

/**
 * Un paragraphe prêt à afficher.
 *
 * @param {object} file  chapitre4.fr.json ou chapitre4.nl.json
 * @param {'fr' | 'nl'} lang  langue du fichier
 */
export function readParagraph(file, code, lang = 'fr') {
  if (!file || !Object.hasOwn(file.paragraphs, code)) return null;
  const row = file.paragraphs[code];
  const [title, version, from, model, lines, forms] = row;
  const levels = new Map([[0, -1]]);
  const verses = lines.map(([text, id, parent = 0, isBox = 0, minimum = 0, type = 0, term = 0, minAge = 0, maxAge = 0, sex = 0, doctors = 0]) => {
    const level = (levels.get(parent) ?? -1) + 1;
    levels.set(id, level);
    return {
      id, parent, level, text, minimum, type: type || null, isBox: isBox === 1,
      term: readTerm(term), minAge: readTerm(minAge), maxAge: readTerm(maxAge), sex: sex || null, doctors: doctors || null,
    };
  });
  return {
    code, title, version, from, model: model || null, date: file.date, verses,
    forms: forms.map(([verse, id, name, annex]) => ({ verse, id, name, annex, url: FORM_URL.replace('{lang}', lang) + id })),
    doctorsOf: (list) => (file.doctors[list] || []).map((one) => file.professions[one]).filter(Boolean),
    allows: (list, inami) => (file.doctors[list] || []).includes(String(inami || '').replace(/\D/g, '').slice(-3)),
  };
}

/** Ce qui concerne une première demande (N) ou une prolongation (P). Ce qui est commun reste dans les deux. */
export function versesFor({ verses }, type) {
  const other = type === 'N' ? 'P' : 'N';
  const dropped = new Set();
  return verses.filter((verse) => {
    // Une phrase et tout ce qui en dépend.
    if (verse.type !== other && !dropped.has(verse.parent)) return true;
    dropped.add(verse.id);
    return false;
  });
}

/** Le paragraphe distingue-t-il la première demande de la prolongation ? */
export const hasRenewal = ({ verses }) => verses.some((verse) => verse.type === 'P');

/**
 * Les phrases où il manque des cases, avec le nombre demandé.
 *
 * Une phrase sans case compte comme remplie quand ce qui se trouve dessous l'est.
 *
 * @param {Set<number>} checked  numéros des phrases cochées
 * @returns {{ verse: object, count: number, needed: number }[]}
 */
export function missingChecks(verses, checked) {
  const below = verses.reduce((map, v) => map.set(v.parent, [...(map.get(v.parent) || []), v]), new Map());
  const children = (verse) => below.get(verse.id) || [];
  const hasBox = (verse) => verse.isBox || children(verse).some(hasBox);
  const isMet = (verse) => {
    if (verse.isBox) return checked.has(verse.id);
    const useful = children(verse).filter(hasBox);
    const count = useful.filter(isMet).length;
    return count >= Math.min(verse.minimum || 1, useful.length);
  };
  const search = (verse) => {
    if (verse.isBox && !checked.has(verse.id)) return [];
    const useful = children(verse).filter(hasBox);
    const needed = Math.min(verse.minimum, useful.length);
    const count = useful.filter(isMet).length;
    // Tout ce qui est dessous est demandé : on montre l'endroit exact plutôt que la phrase du haut.
    if (count < needed && !(needed === useful.length && useful.every((one) => !one.isBox))) return [{ verse, count, needed }];
    return needed && count >= needed ? useful.filter(isMet).flatMap(search) : useful.flatMap(search);
  };
  return (below.get(0) || []).flatMap(search);
}

/** La durée d'accord prévue : celle des cases cochées, sinon celle écrite pour ce type de demande. */
export function agreementTerm(verses, checked) {
  const longest = (list) => list.map((v) => v.term).filter(Boolean).sort((a, b) => inYears(b) - inYears(a))[0] || null;
  return longest(verses.filter((v) => checked.has(v.id))) || longest(verses.filter((v) => !v.isBox)) || null;
}

/**
 * Âge et sexe prévus par ce qui est coché, quand le patient n'y correspond pas.
 *
 * @param {{ years: number | null, sex: 'M' | 'F' | null }} patient
 */
export function limitsNotMet(verses, checked, { years, sex }) {
  const found = verses.filter((v) => checked.has(v.id)).flatMap((v) => [
    v.minAge && years !== null && years < Math.floor(inYears(v.minAge) * 100) / 100 && { kind: 'minAge', text: termText(v.minAge) },
    v.maxAge && years !== null && years >= inYears(v.maxAge) + (v.maxAge.unit === 'Y' ? 1 : 0) && { kind: 'maxAge', text: termText(v.maxAge) },
    v.sex && sex && v.sex !== sex && { kind: 'sex', text: v.sex },
  ]).filter(Boolean);
  return found.filter((one, at) => found.findIndex((other) => other.kind === one.kind && other.text === one.text) === at);
}

/** Les listes de médecins qui peuvent faire cette demande, sans doublon. */
export const doctorLists = (verses) => [...new Set(verses.map((v) => v.doctors).filter(Boolean))];

/** Ce que le médecin atteste : ses cases, avec la phrase dont chacune dépend. */
export function attested(verses, checked) {
  const byId = new Map(verses.map((v) => [v.id, v]));
  const groups = new Map();
  verses.filter((v) => v.isBox && checked.has(v.id)).forEach((v) => {
    const above = byId.get(v.parent);
    // La première phrase n'est que « Paragraphe 6330000 ».
    const heading = above && above.level > 0 ? above.text : '';
    groups.set(heading, [...(groups.get(heading) || []), v.text]);
  });
  return [...groups].map(([heading, texts]) => ({ heading, texts }));
}
